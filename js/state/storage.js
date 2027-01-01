/*
 * Dauerhafte Speicherung der offenen Spiele (Phase 4): speichern, wiederherstellen, Fehler auffangen.
 *
 * Speichern: Jeder neue Stand aus match.js kommt nach pending. Es läuft immer nur ein Schreibvorgang, danach geht gleich der
 * neueste Stand hinein. Verglichen wird mit dem zuletzt bestätigten Stand, übersprungene Zwischenstände kosten also keinen Dart.
 *
 * Offene Spiele: listed kennt von jedem nur die Session. Ganz geladen ist höchstens eines, das zuletzt gespielte in match.js. Ist dort
 * keines mehr ("Fertig", "Spiel abbrechen"), rückt das nächste nach. Ein Wechsel schreibt beide Spiele in einer Transaktion.
 * Ein Spiel ohne aktiven Dart steht nie in der Liste (E11), eines mit Darts verschwindet daraus nur, wenn es geschlossen oder
 * abgebrochen ist.
 *
 * Fehler: Meldet die Datenbank einen Fehler oder antwortet sie nicht rechtzeitig, läuft das Spiel weiter. Die App warnt, legt alles
 * noch nicht Bestätigte als Notfallkopie in den localStorage und versucht es wieder: nach jeder Aktion, bei der Rückkehr in die
 * App und in wachsenden Abständen. Weil dann unklar ist, was angekommen ist, wird das Spiel dabei vollständig neu geschrieben.
 *
 * Reihenfolge: Jeder Stand trägt eine wachsende Nummer. Sie steht in der Tabelle device (in derselben Transaktion wie das Spiel) und
 * in der Notfallkopie. Beim Start gilt der höhere Stand, eine alte Kopie ersetzt nie ein neueres Spiel.
 *
 * Fenster: Nur ein Fenster darf speichern (Web Locks). Ein zweites wartet, bis das erste geschlossen ist, und lädt dann.
 */

import { createId } from '../core/model.js';
import { createDatabase } from '../data/db.js';
import { isOpen, loadMatch, saveMatches, storableMatch } from '../data/matches.js';
import { validateMatch } from '../data/validate.js';
import { matchStore } from './match.js';

/** Zeitgrenzen in ms. window: ab wann das Warten auf ein anderes Fenster gemeldet wird (beim Neuladen ist es kurz noch das eigene). */
const LIMITS = Object.freeze({ window: 1000, start: 4000, write: 5000, retry: Object.freeze([2000, 5000, 15000, 60000]) });

export const COPY_KEY = 'darts.notfallkopie';
const COPY_FORMAT = 1;
const LOCK_NAME = 'darts-app';
/** Datensätze in der Tabelle device: { number, open: Kennung des zuletzt gespielten offenen Spiels oder null } und die Kennung des Geräts. */
const MARK = 'lastSave';
const DEVICE = 'deviceId';

const defaults = {
  store: matchStore,
  area: () => globalThis.localStorage,
  locks: () => globalThis.navigator?.locks,
  persist: () => globalThis.navigator?.storage?.persist?.(),
  clock: () => Date.now(),
  limits: LIMITS,
};

/** options sind für Tests, die App benutzt storage. */
export function createStorage(options = {}) {
  const { store, area, locks, persist, clock, limits } = { ...defaults, ...options };
  const db = options.db ?? createDatabase();
  const listeners = new Set();

  const pending = new Map(); // Kennung → neuester Stand, den die Datenbank noch nicht bestätigt hat
  let confirmed = new Map(); // Kennung → bestätigter Stand
  let listed = new Map(); // offene Spiele mit mindestens einem Dart: Kennung → { id, session, damaged }
  let openId = null; // das zuletzt gespielte davon
  let number = 0;
  let deviceId = null;

  let started = false;
  let loaded = false;
  let touched = false; // seit dem Start gab es eine Aktion
  let onLate = () => {};
  let late = false; // der gespeicherte Stand kam erst nach dem Start der App
  let job = 0; // laufender Versuch; ein abgelöster darf nichts mehr schreiben
  let busy = false;
  let failures = 0; // gescheiterte Versuche in Folge
  let timer;
  let offering = false; // ein Spiel rückt gerade nach
  let misses = 0; // gescheiterte Versuche dabei
  let missTimer;
  let opening = false; // ein gewähltes Spiel lädt gerade

  let copy = null; // gültige Notfallkopie, die beim Start vorlag
  let hasCopy = false;
  let copyFailed = false;
  let persistAsked = false;
  let otherWindow = false;

  const idOf = (match) => match.session.id;

  /**
   * warning: null, 'copy' (nur in der Notfallkopie), 'memory' (nur im Arbeitsspeicher) oder 'off' (Datenbank antwortet nicht, es ist
   * aber nichts offen). damaged: Mindestens ein offenes Spiel ist gespeichert, aber nicht lesbar.
   */
  function getState() {
    const warning = !failures ? null : !pending.size ? 'off' : copyFailed ? 'memory' : 'copy';
    return { otherWindow, warning, damaged: [...listed.values()].some((entry) => entry.damaged), unsaved: pending.size > 0 };
  }
  function tell() {
    const state = getState();
    for (const fn of listeners) fn(state);
  }

  // ---------- Offene Spiele ----------

  /** Zuletzt gespielt zuerst. Beim Pausieren ändert sich updatedAt der Session, ein hart beendetes Spiel nennt openId. */
  const sorted = () =>
    [...listed.values()].sort((a, b) => (b.id === openId) - (a.id === openId) || String(b.session?.updatedAt).localeCompare(String(a.session?.updatedAt)));

  /** Nimmt den neuesten Stand eines Spiels in die Liste auf oder streicht es. Liefert, ob es darin steht. */
  function enlist(match) {
    const open = isOpen(match.session) && storableMatch(match) !== null;
    if (open) listed.set(idOf(match), { id: idOf(match), session: match.session, damaged: false });
    else listed.delete(idOf(match));
    return open;
  }

  /** Lädt ein Spiel der Liste, wie loadMatch(). Wirft, wenn die Datenbank nicht antwortet. */
  async function fetchMatch(id) {
    const waiting = pending.get(id);
    if (waiting) return { ok: true, match: waiting };
    const found = await within(loadMatch(db, id), limits.start);
    if (found.ok && !pending.has(id)) confirmed.set(id, found.stored);
    return found;
  }

  /** Ein Spiel der Liste ist nicht lesbar: Es bleibt gespeichert und wird so genannt. Gibt es gar nichts davon, entfällt der Eintrag. */
  function markUnreadable(entry, reason) {
    if (reason === 'notFound') listed.delete(entry.id);
    else listed.set(entry.id, { ...entry, damaged: true });
  }

  /** Ist kein Spiel geladen, rückt das zuletzt gespielte lesbare nach. Schreibt nie. */
  async function offerNext() {
    if (offering) return;
    offering = true;
    clearTimeout(missTimer);
    try {
      while (!store.getMatch()) {
        const entry = sorted().find((e) => !e.damaged);
        if (!entry) break;
        const found = await fetchMatch(entry.id);
        if (store.getMatch()) break; // inzwischen hat ein anderes begonnen
        if (listed.get(entry.id) !== entry) continue;
        if (found.ok) store.restore(found.match, entry.id !== openId);
        else markUnreadable(entry, found.reason);
      }
      misses = 0;
    } catch (err) {
      console.warn('Offenes Spiel nicht geladen:', err);
      if (err instanceof LateError) db.close();
      missTimer = setTimeout(offerNext, limits.retry[Math.min(misses++, limits.retry.length - 1)]);
    } finally {
      offering = false;
    }
    tell();
  }

  // ---------- Notfallkopie ----------

  function writeCopy() {
    if (!pending.size) return;
    try {
      area().setItem(COPY_KEY, JSON.stringify({ format: COPY_FORMAT, number, open: openId, matches: [...pending.values()] }));
      hasCopy = true;
      copyFailed = false;
    } catch {
      copyFailed = true; // voll oder gesperrt; eine ältere Kopie bleibt dabei stehen
    }
  }
  function dropCopy() {
    if (!hasCopy) return;
    try {
      area().removeItem(COPY_KEY);
      hasCopy = false;
    } catch {
      // bleibt liegen, ihre Nummer ist kleiner als die der Datenbank
    }
  }
  /** Die Notfallkopie oder null. Eine unvollständige oder fremde bleibt unbeachtet. */
  function readCopy() {
    try {
      const found = JSON.parse(area().getItem(COPY_KEY));
      const valid =
        found?.format === COPY_FORMAT &&
        Number.isFinite(found.number) &&
        Array.isArray(found.matches) &&
        found.matches.length > 0 &&
        found.matches.every((match) => validateMatch(match).length === 0) &&
        (found.open === null || found.matches.some((match) => idOf(match) === found.open));
      return valid ? found : null;
    } catch {
      return null;
    }
  }

  // ---------- Laden ----------

  /** Übernimmt die Spiele der Notfallkopie. Sie gelten als noch nicht gespeichert. */
  function adoptCopy() {
    pending.clear();
    for (const match of copy.matches) {
      pending.set(idOf(match), match);
      enlist(match);
    }
    openId = copy.open;
    number = Math.max(number, copy.number);
    store.restore(pending.get(openId) ?? null);
  }

  /** Liest den letzten Stand und die Liste der offenen Spiele. Schreibt nie. Gelingt das erst, nachdem schon gespielt wurde, bleibt das laufende Spiel. */
  async function load(mine) {
    const [mark, device, sessions] = await db.read(['device', 'sessions'], (table) => [table('device').get(MARK), table('device').get(DEVICE), table('sessions').getAll()]);
    if (mine !== job) return;
    const saved = mark?.value ?? { number: 0, open: null };
    const copyIsNewer = copy !== null && copy.number > saved.number;

    deviceId = device?.value ?? createId();
    store.setDeviceId(deviceId);
    number = Math.max(number, saved.number);
    loaded = true;
    if (!copyIsNewer) for (const match of copy?.matches ?? []) if (pending.get(idOf(match)) === match) pending.delete(idOf(match));
    listed = new Map(sessions.filter(isOpen).map((session) => [session.id, { id: session.id, session, damaged: !hasFacts(session) }]));
    if (!touched) {
      if (copyIsNewer) adoptCopy();
      else {
        openId = saved.open;
        // Fehlt die Session des letzten Spiels, klärt das Laden, ob noch etwas davon da ist
        if (openId !== null && !sessions.some((session) => session.id === openId)) listed.set(openId, { id: openId, session: null, damaged: false });
        if (store.getMatch()) store.restore(null); // stammt aus einer überholten Kopie
      }
      late = started;
    }
    for (const match of pending.values()) enlist(match);
  }

  // ---------- Speichern ----------

  /** Neue Stände aus match.js, beim Wechsel zwei. Sie landen immer zusammen in einer Transaktion. open: das Spiel, das offen bleibt. */
  function record(states, open) {
    touched = true;
    openId = null;
    for (const match of states) {
      pending.set(idOf(match), match);
      if (enlist(match) && match === open) openId = idOf(match);
    }
    number = Math.max(number + 1, clock()); // die Uhr hält die Nummer auch dann wachsend, wenn die Datenbank nicht lesbar war
    if (failures) writeCopy();
    tell();
    save();
  }

  async function write(mine) {
    if (!loaded) await load(mine);
    if (mine !== job || !pending.size) return [];
    const batch = [...pending.values()];
    const mark = { number, open: openId };
    await saveMatches(
      db,
      batch.map((match) => ({ match, previous: confirmed.get(idOf(match)) ?? null })),
      (table) => {
        if (mine !== job) throw new Error('Von einem neueren Versuch abgelöst'); // nach einem Verbindungsverlust läuft das ein zweites Mal
        table('device').put({ key: MARK, value: mark });
        table('device').put({ key: DEVICE, value: deviceId });
      },
    );
    return batch;
  }

  /** Die Datenbank hat diese Stände bestätigt. */
  function settle(batch) {
    for (const match of batch) if (pending.get(idOf(match)) === match) pending.delete(idOf(match));
  }

  /** Lädt, falls noch nötig, und schreibt, bis nichts mehr offen ist oder ein Versuch scheitert. */
  async function save() {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    while (!loaded || pending.size) {
      const mine = ++job;
      const attempt = write(mine);
      try {
        // Nach jedem Fehlschlag länger warten: Auch eine dauerhaft langsame Datenbank kommt so ans Ziel
        const batch = await within(attempt, (loaded ? limits.write : limits.start) * Math.min(failures + 1, 4));
        settle(batch);
        if (batch.length) confirmed = new Map(batch.map((match) => [idOf(match), match]));
        failures = 0;
        copyFailed = false;
        if (batch.length) askPersist();
      } catch (err) {
        job++; // was von diesem Versuch noch unterwegs ist, darf keine neue Transaktion mehr beginnen
        if (!failures) console.warn('Speichern gescheitert, das Spiel läuft weiter:', err);
        confirmed = new Map();
        if (!loaded && !touched && copy && !pending.size) adoptCopy();
        writeCopy();
        timer = setTimeout(save, limits.retry[Math.min(failures, limits.retry.length - 1)]);
        failures++;
        if (err instanceof LateError) {
          db.close(); // für den nächsten Versuch eine neue Verbindung
          attempt.then((batch) => (settle(batch), save()), () => {}); // antwortet sie doch noch, gilt das und es geht gleich weiter
        }
        break;
      }
    }
    busy = false;
    if (loaded && !pending.size) {
      failures = 0;
      clearTimeout(timer);
      dropCopy();
    }
    tell();
    if (loaded && !failures) await offerNext();
    if (late) {
      late = false;
      onLate();
    }
  }

  /** Bittet den Browser einmal, den Speicher nicht von selbst zu leeren. Eine Absage ändert nichts am Speichern. */
  function askPersist() {
    if (persistAsked) return;
    persistAsked = true;
    Promise.resolve()
      .then(persist)
      .catch(() => {});
  }

  // ---------- Start ----------

  /** Löst auf, sobald dieses Fenster das einzige ist. Ohne Web Locks (http im WLAN) sofort, dann gibt es keine Sperre. */
  function ownWindow() {
    const manager = locks();
    if (!manager) return Promise.resolve();
    return new Promise((resolve) => {
      const waiting = setTimeout(() => {
        otherWindow = true;
        tell();
      }, limits.window);
      const go = () => {
        clearTimeout(waiting);
        otherWindow = false;
        resolve();
      };
      // Die Sperre bleibt, bis das Fenster geschlossen oder neu geladen wird
      manager.request(LOCK_NAME, () => (go(), new Promise(() => {}))).catch(go);
    });
  }

  return {
    /**
     * Wartet auf das Fenster und lädt den letzten Stand in match.js. Danach darf die App zeigen, was da ist. Antwortet die Datenbank
     * nicht, geht es trotzdem weiter, mit Warnung. Kommt der Stand erst später, ruft late() die Anzeige.
     */
    async start(late = () => {}) {
      onLate = late;
      await ownWindow();
      store.connect(record);
      copy = readCopy();
      hasCopy = copy !== null;
      await save();
      started = true;
    },
    /** App geht in den Hintergrund oder wird geschlossen: Was noch nicht bestätigt ist, kommt sofort in die Notfallkopie. */
    hide() {
      writeCopy();
      if (failures) tell();
    },
    /** App ist wieder da: Ein gescheiterter Versuch wird sofort wiederholt. */
    show: () => void (failures && save()),
    getState,
    /**
     * Die offenen Spiele außer dem in match.js, zuletzt gespielt zuerst. damaged: gespeichert, aber nicht lesbar; dann können
     * die anderen Angaben null sein. playedAt: wann zuletzt gespielt.
     */
    getOpenGames: () =>
      sorted()
        .filter(({ id }) => id !== store.getMatch()?.session.id)
        .map(({ id, session, damaged }) => {
          const known = session !== null && hasFacts(session);
          return { id, damaged, playedAt: session?.updatedAt ?? null, startScore: known ? session.settings.startScore : null, format: known ? { ...session.settings.format } : null, players: known ? session.players.length : null };
        }),
    /**
     * Wechselt zu einem Spiel der Liste und setzt es fort. wanted() sagt nach dem Laden, ob das noch gewünscht ist.
     * Liefert { ok } und sonst reason: busy (ein anderes lädt schon), unavailable (Datenbank antwortet nicht), invalid, notFound oder cancelled.
     */
    async open(id, wanted = () => true) {
      const entry = listed.get(id);
      if (!entry) return { ok: false, reason: 'notFound' };
      if (opening) return { ok: false, reason: 'busy' };
      opening = true;
      try {
        const found = await fetchMatch(id);
        if (!wanted() || listed.get(id) !== entry) return { ok: false, reason: 'cancelled' };
        if (found.ok) {
          store.switchTo(found.match);
          return { ok: true };
        }
        markUnreadable(entry, found.reason);
        tell();
        return { ok: false, reason: found.reason };
      } catch (err) {
        console.warn('Spiel nicht geladen:', err);
        if (err instanceof LateError) db.close();
        return { ok: false, reason: 'unavailable' };
      } finally {
        opening = false;
      }
    },
    /** Ruft fn(getState()) nach jeder Änderung auf. Liefert die Abmeldung. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** Hat die Session alles, was die Liste zeigt? Ob das Spiel gültig ist, prüft erst loadMatch(). */
const hasFacts = ({ settings, players }) => Number.isInteger(settings?.format?.legs) && Array.isArray(players);

class LateError extends Error {}

function within(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new LateError(`Keine Antwort nach ${ms} ms`)), ms)));
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** Die Speicherung der App. */
export const storage = createStorage();
