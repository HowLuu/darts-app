/*
 * Zugang zur lokalen Datenbank (IndexedDB). Kennt nur Tabellen und Datensätze, keine Spielregeln.
 *
 *   const db = createDatabase();
 *   await db.write(['darts', 'turns'], (table) => { table('darts').put(dart); table('turns').put(turn); });
 *   const darts = await db.read(['darts'], (table) => table('darts').index('sessionId').getAll(id));
 *
 * Geöffnet wird beim ersten Zugriff. Schließt das System oder ein anderes Fenster die Verbindung, verbindet sich der
 * nächste Zugriff neu. Alle Fehler sind ein StorageError mit einem festen code (siehe unten).
 */

import { latestVersion, migrate, MIGRATIONS } from './migrations.js';
import { DB_NAME } from './schema.js';

/**
 * code:
 *   unavailable  Browser hat keine Datenbank oder sperrt sie
 *   timeout      keine Antwort innerhalb der Zeitgrenze
 *   blocked      ein anderes Fenster hält eine ältere Version offen
 *   newer        Datenbank stammt von einer neueren App; sie bleibt unverändert
 *   migration    Umwandlung gescheitert; die Datenbank bleibt auf dem alten Stand
 *   full         kein Speicherplatz
 *   connection   Verbindung verloren, auch eine neue half nicht
 *   failed       anderer Fehler
 */
export class StorageError extends Error {
  constructor(code, cause) {
    super(`Datenbank: ${code}${cause ? ` (${cause.name ?? 'Fehler'}: ${cause.message ?? cause})` : ''}`);
    this.name = 'StorageError';
    this.code = code;
    this.cause = cause;
  }
}

/** Zeitgrenzen in ms. Eine Umwandlung vieler Datensätze darf deutlich länger dauern als das Öffnen. */
const LIMITS = Object.freeze({ open: 4000, upgrade: 60000 });

/** Fehler, nach denen eine neue Verbindung helfen kann. UnknownError meldet WebKit, wenn sein Datenbankprozess neu startet. */
const isConnectionLoss = (err) => err?.name === 'InvalidStateError' || err?.name === 'UnknownError' || /connection.*(lost|clos)/i.test(err?.message ?? '');

/** options sind für Tests: eigener Name, eigene Umwandlungen, nachgestellter Browser, kürzere Zeitgrenzen. */
export function createDatabase({ name = DB_NAME, migrations = MIGRATIONS, factory = () => globalThis.indexedDB, limits = LIMITS } = {}) {
  const version = latestVersion(migrations);
  let opening = null; // Promise der laufenden oder bestehenden Verbindung

  function connect() {
    if (opening) return opening;
    const attempt = open({ name, version, migrations, factory, limits }, () => forget(attempt));
    opening = attempt;
    attempt.catch(() => forget(attempt)); // der nächste Zugriff versucht es neu
    return attempt;
  }
  /** Verwirft genau diese Verbindung. Eine inzwischen neu geöffnete bleibt. */
  function forget(attempt) {
    if (opening === attempt) opening = null;
  }

  async function run(tables, mode, work) {
    for (let retry = false; ; retry = true) {
      const attempt = connect();
      const db = await attempt;
      try {
        return await transact(db, tables, mode, work);
      } catch (err) {
        if (err instanceof WorkError) throw err.cause; // Fehler im Aufrufer, kein Speicherproblem
        if (isConnectionLoss(err)) {
          forget(attempt);
          db.close();
          if (!retry) continue;
          throw new StorageError('connection', err);
        }
        throw new StorageError(err?.name === 'QuotaExceededError' ? 'full' : 'failed', err);
      }
    }
  }

  return Object.freeze({
    name,
    version,
    /** Öffnet die Datenbank und wandelt sie bei Bedarf um. Die Zugriffe unten tun das auch von selbst. */
    open: async () => void (await connect()),
    /**
     * Eine Transaktion: ganz oder gar nicht. work(table) stellt sofort alle Anfragen, ohne await, und gibt eine Anfrage,
     * eine Liste von Anfragen oder nichts zurück. Fertig ist read/write erst, wenn der Browser die Transaktion bestätigt.
     * Nach einem Verbindungsverlust läuft work ein zweites Mal, deshalb mit put statt add schreiben.
     */
    read: (tables, work) => run(tables, 'readonly', work),
    write: (tables, work) => run(tables, 'readwrite', work),
    async close() {
      const attempt = opening;
      opening = null;
      (await attempt?.catch(() => null))?.close();
    },
  });
}

function open({ name, version, migrations, factory, limits }, onLost) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let blocked = false;
    let migrationError = null;
    let timer;
    const settle = (action, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      action(value);
    };
    const fail = (code, cause) => settle(reject, new StorageError(code, cause));
    const limit = (ms) => {
      clearTimeout(timer);
      timer = setTimeout(() => fail(blocked ? 'blocked' : 'timeout'), ms);
    };

    let request;
    try {
      request = factory().open(name, version); // ohne Datenbank oder bei gesperrtem Speicher wirft schon diese Zeile
    } catch (err) {
      return fail('unavailable', err);
    }
    limit(limits.open);
    // Kein sofortiger Abbruch: Das andere Fenster schließt meist gleich, dann geht es von selbst weiter
    request.onblocked = () => (blocked = true);
    request.onupgradeneeded = (event) => {
      blocked = false;
      if (settled) return request.transaction.abort(); // Zeitgrenze vorbei, die App läuft schon ohne Speicher
      limit(limits.upgrade);
      const tx = request.transaction;
      tx.onabort = () => (migrationError ??= tx.error); // Fehler der Datenbank selbst, zum Beispiel kein Platz
      migrate(request.result, tx, event.oldVersion, migrations, (err) => (migrationError = err));
    };
    request.onerror = (event) => {
      event.preventDefault(); // sonst meldet Firefox den Fehler zusätzlich in der Konsole
      const err = request.error;
      if ((migrationError ?? err)?.name === 'QuotaExceededError') return fail('full', migrationError ?? err);
      if (migrationError) return fail('migration', migrationError);
      if (err?.name === 'VersionError') return fail('newer', err);
      if (err?.name === 'SecurityError' || err?.name === 'InvalidStateError') return fail('unavailable', err);
      return fail('failed', err);
    };
    request.onsuccess = () => {
      const db = request.result;
      if (settled) return db.close(); // zu spät, sonst bliebe eine Verbindung ohne Besitzer offen
      // Ein anderes Fenster will umwandeln oder löschen: Platz machen, sonst wartet es ewig
      db.onversionchange = () => {
        db.close();
        onLost();
      };
      db.onclose = onLost; // vom System geschlossen
      settle(resolve, db);
    };
  });
}

/** Trennt Fehler aus work() von Fehlern der Datenbank. */
class WorkError extends Error {
  constructor(cause) {
    super('Fehler in work()');
    this.cause = cause;
  }
}

function transact(db, tables, mode, work) {
  return new Promise((resolve, reject) => {
    // strict: Der Browser meldet "fertig" erst, wenn die Daten wirklich auf dem Speicher liegen. Ältere Browser übergehen das.
    const tx = db.transaction(tables, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
    let result;
    let workError = null;
    tx.oncomplete = () => resolve(Array.isArray(result) ? result.map(valueOf) : valueOf(result));
    tx.onabort = () => reject(workError ?? tx.error ?? new DOMException('Transaktion abgebrochen', 'AbortError'));
    try {
      result = work((table) => tx.objectStore(table));
      if (typeof result?.then === 'function') throw new Error('work() darf nicht warten (kein async).');
    } catch (err) {
      workError = new WorkError(err);
      tx.abort();
    }
  });
}

const valueOf = (x) => (x instanceof IDBRequest ? x.result : x);
