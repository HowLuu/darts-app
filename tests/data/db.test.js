/*
 * Datenbank mit echter IndexedDB. Läuft nur im Browser (tests/index.html).
 * Jeder Test benutzt eine eigene Datenbank "darts-test-…" und löscht sie danach. Die Datenbank der App bleibt unberührt.
 */
import { eq, ok, suite, test } from '../core/harness.js';
import { createDatabase, StorageError } from '../../js/data/db.js';
import { MIGRATIONS } from '../../js/data/migrations.js';
import { DB_NAME, TABLES } from '../../js/data/schema.js';

const codeOf = (promise) => promise.then(() => 'kein Fehler', (err) => (err instanceof StorageError ? err.code : `falscher Fehler: ${err}`));
const done = (request) => new Promise((resolve, reject) => ((request.onsuccess = () => resolve(request.result)), (request.onerror = () => reject(request.error))));

/** Test mit eigener Datenbank. make(optionen) legt weitere Zugänge zu derselben Datenbank an. */
function dbTest(name, fn) {
  test(name, async () => {
    const dbName = `darts-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const opened = []; // echte Verbindungen, auch für nachgestellte Abbrüche
    const factory = () => ({
      open: (...args) => {
        const request = indexedDB.open(...args);
        request.addEventListener('success', () => opened.push(request.result));
        return request;
      },
    });
    const used = [];
    const make = (options = {}) => (used.push(createDatabase({ name: dbName, factory, ...options })), used.at(-1));
    try {
      await fn({ db: make(), make, opened, dbName });
    } finally {
      for (const d of used) await d.close();
      for (const c of opened) c.close();
      await done(indexedDB.deleteDatabase(dbName));
    }
  });
}

/** Tatsächlicher Aufbau in derselben Form wie TABLES. */
function layoutOf(connection) {
  const tx = connection.transaction([...connection.objectStoreNames]);
  return Object.fromEntries([...connection.objectStoreNames].map((name) => {
    const store = tx.objectStore(name);
    return [name, { key: store.keyPath, indexes: Object.fromEntries([...store.indexNames].map((i) => [i, store.index(i).keyPath])) }];
  }));
}
const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, { key: o[k].key, indexes: Object.fromEntries(Object.entries(o[k].indexes).sort()) }]));

const dart = (n, more) => ({ id: `d${n}`, sessionId: 's1', playerId: 'p1', createdAt: `2026-01-01T00:00:0${n}.000Z`, segmentKey: 'T20', ...more });
const all = (db, table = 'darts') => db.read([table], (t) => t(table).getAll());

/** Künstliches Schema 2: neues Feld in jedem Dart, neuer Suchindex, neue Tabelle. */
const V2 = {
  to: 2,
  structure(db, tx) {
    db.createObjectStore('trainings', { keyPath: 'id' });
    tx.objectStore('darts').createIndex('segmentKey', 'segmentKey');
  },
  records: { darts: (d) => ({ ...d, extra: d.segmentKey.length }), sessions: (s) => ({ ...s, neu: true }) },
};

suite('Datenbank: Anlegen, Schreiben, Lesen (echte Datenbank)', () => {
  dbTest('Neu angelegt entspricht der Aufbau genau der Beschreibung in schema.js', async ({ db, opened }) => {
    await db.open();
    eq(opened[0].version, 1, 'Version');
    eq(sorted(layoutOf(opened[0])), sorted(TABLES), 'Aufbau');
  });
  dbTest('Geschriebene Datensätze sind nach Schließen und erneutem Öffnen unverändert da', async ({ db, make }) => {
    const record = dart(1, { target: null, corrected: false, list: [1, 2], text: 'Äöü 🎯' });
    await db.write(['darts', 'settings'], (t) => {
      t('darts').put(record);
      t('settings').put({ key: 'theme', value: 'green' });
    });
    await db.close();
    const again = make();
    eq(await all(again), [record], 'Darts');
    eq(await again.read(['settings'], (t) => t('settings').get('theme')), { key: 'theme', value: 'green' }, 'Einstellung');
  });
  dbTest('Suchindizes: Darts eines Spiels, Darts eines Spielers nach Zeit; mehrere Anfragen auf einmal', async ({ db }) => {
    await db.write(['darts'], (t) => [dart(3), dart(1), dart(2, { sessionId: 's2' }), dart(4, { playerId: 'p2' })].forEach((d) => t('darts').put(d)));
    const [game, player] = await db.read(['darts'], (t) => [
      t('darts').index('sessionId').getAll('s1'),
      t('darts').index('playerTime').getAll(IDBKeyRange.bound(['p1', ''], ['p1', '9'])),
    ]);
    eq(game.map((d) => d.id).sort(), ['d1', 'd3', 'd4'], 'Spiel');
    eq(player.map((d) => d.id), ['d1', 'd2', 'd3'], 'Spieler');
  });
  dbTest('Geschrieben wird streng (durability: strict), gelesen normal', async ({ db, opened }) => {
    await db.open();
    const original = opened[0].transaction.bind(opened[0]);
    const seen = [];
    opened[0].transaction = (...args) => {
      const tx = original(...args);
      seen.push([tx.mode, args[2]?.durability ?? null, tx.durability === undefined || tx.durability === (args[2]?.durability ?? 'default')]);
      return tx;
    };
    await db.write(['darts'], (t) => t('darts').put(dart(1)));
    await all(db);
    eq(seen, [['readwrite', 'strict', true], ['readonly', null, true]]);
  });
  dbTest('Ganz oder gar nicht: Fehler mittendrin, falscher Datensatz und async schreiben nichts', async ({ db }) => {
    await db.write(['darts'], (t) => t('darts').put(dart(1)));
    const own = new Error('eigener Fehler');
    let caught;
    await db.write(['darts', 'legs'], (t) => {
      t('darts').put(dart(2));
      throw own;
    }).catch((err) => (caught = err));
    ok(caught === own, `Fehler des Aufrufers kommt unverändert an: ${caught}`);
    eq(await codeOf(db.write(['darts'], (t) => { t('darts').put(dart(3)); t('darts').add(dart(1)); })), 'failed', 'doppelte Kennung');
    await db.write(['darts'], (t) => { t('darts').put(dart(4)); t('darts').put({ ohne: 'id' }); }).then(() => ok(false, 'ohne Kennung angenommen'), () => {});
    await db.write(['darts'], async (t) => t('darts').put(dart(5))).then(() => ok(false, 'async angenommen'), () => {});
    eq((await all(db)).map((d) => d.id), ['d1'], 'Bestand');
  });
  dbTest('Nur Lesen kann nicht schreiben, eine unbekannte Tabelle ist ein Fehler', async ({ db }) => {
    await db.read(['darts'], (t) => t('darts').put(dart(1))).then(() => ok(false, 'geschrieben'), () => {});
    eq(await codeOf(all(db, 'gibtsnicht')), 'failed');
    eq(await all(db), []);
  });
  dbTest('Kein Speicherplatz: „full“', async ({ db, opened }) => {
    await db.open();
    opened[0].transaction = () => { throw new DOMException('voll', 'QuotaExceededError'); };
    eq(await codeOf(db.write(['darts'], (t) => t('darts').put(dart(1)))), 'full');
  });
});

suite('Datenbank: Verbindung verloren', () => {
  dbTest('Verbindung geschlossen: Der nächste Zugriff verbindet sich neu und schreibt', async ({ db, opened }) => {
    await db.open();
    opened[0].close();
    await db.write(['darts'], (t) => t('darts').put(dart(1)));
    eq([opened.length, (await all(db)).length], [2, 1], 'Verbindungen und Darts');
  });
  dbTest('Vom System geschlossen (Ereignis close): neue Verbindung', async ({ db, opened }) => {
    await db.open();
    opened[0].onclose();
    eq(await all(db), []);
    eq(opened.length, 2, 'Verbindungen');
  });
  for (const [label, error] of [
    ['UnknownError', () => new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError')],
    ['nur am Text erkennbar', () => new DOMException('Connection to Indexed Database server lost.', 'AbortError')],
  ]) {
    dbTest(`Fehler wie in WebKit (${label}): einmal neu verbinden, danach ist der Dart genau einmal da`, async ({ db, opened }) => {
      await db.open();
      opened[0].transaction = () => { throw error(); };
      await db.write(['darts'], (t) => t('darts').put(dart(1)));
      eq([opened.length, (await all(db)).length], [2, 1], 'Verbindungen und Darts');
    });
  }
  dbTest('Hilft auch die neue Verbindung nicht: „connection“ nach zwei Versuchen', async ({ make }) => {
    let tries = 0;
    const broken = () => ({
      open: (...args) => {
        const request = indexedDB.open(...args);
        request.addEventListener('success', () => {
          tries++;
          request.result.transaction = () => { throw new DOMException('lost', 'UnknownError'); };
        });
        return request;
      },
    });
    const db = make({ factory: broken });
    eq(await codeOf(db.write(['darts'], (t) => t('darts').put(dart(1)))), 'connection');
    eq(tries, 2, 'Versuche');
  });
});

suite('Datenbank: Umwandlung und Versionen', () => {
  const two = [...MIGRATIONS, V2];
  const fill = (db) => db.write(['darts', 'sessions'], (t) => {
    for (let i = 1; i <= 5; i++) t('darts').put(dart(i));
    t('sessions').put({ id: 's1', startedAt: 'x' });
  });

  dbTest('Version 1 auf 2: alle Datensätze umgewandelt, nichts verloren, neuer Aufbau', async ({ db, make }) => {
    await fill(db);
    await db.close();
    const next = make({ migrations: two });
    eq(await all(next), [1, 2, 3, 4, 5].map((i) => dart(i, { extra: 3 })), 'Darts');
    eq(await all(next, 'sessions'), [{ id: 's1', startedAt: 'x', neu: true }], 'Spiele');
    eq((await next.read(['darts'], (t) => t('darts').index('segmentKey').getAll('T20'))).length, 5, 'neuer Suchindex');
    eq(await all(next, 'trainings'), [], 'neue Tabelle');
  });
  dbTest('Über mehrere Versionen: Schritte laufen der Reihe nach, jeder nur einmal', async ({ db, make }) => {
    await fill(db);
    await db.close();
    const three = [...two, { to: 3, records: { darts: (d) => ({ ...d, extra: d.extra * 10 }) } }];
    const next = make({ migrations: three });
    eq((await all(next)).map((d) => d.extra), [30, 30, 30, 30, 30]);
    await next.close();
    eq((await all(make({ migrations: three }))).map((d) => d.extra), [30, 30, 30, 30, 30], 'erneut geöffnet');
  });
  dbTest('Eine neue Datenbank durchläuft alle Schritte und hat denselben Aufbau wie eine umgewandelte', async ({ make, opened }) => {
    await make({ migrations: two }).open();
    eq([opened[0].version, opened[0].objectStoreNames.contains('trainings'), opened[0].objectStoreNames.contains('players')], [2, true, true]);
  });
  for (const [label, step] of [
    ['Fehler bei einem Datensatz mittendrin', { ...V2, records: { darts: (d) => { if (d.id === 'd3') throw new Error('kaputt'); return { ...d, extra: 1 }; } } }],
    ['verlorene Kennung', { ...V2, records: { darts: ({ id, ...rest }) => rest } }],
    ['Datensatz geht verloren', { ...V2, records: { darts: () => undefined } }],
    ['Fehler im Aufbau', { to: 2, structure: (db) => db.createObjectStore('darts') }],
    ['nicht speicherbarer Wert', { ...V2, records: { darts: (d) => ({ ...d, extra: () => {} }) } }],
  ]) {
    dbTest(`Umwandlung scheitert (${label}): „migration“, der alte Stand bleibt vollständig`, async ({ db, make, opened }) => {
      await fill(db);
      await db.close();
      eq(await codeOf(make({ migrations: [...MIGRATIONS, step] }).open()), 'migration');
      eq(await all(db), [1, 2, 3, 4, 5].map((i) => dart(i)), 'Darts');
      eq(opened.at(-1).version, 1, 'Version');
      eq(sorted(layoutOf(opened.at(-1))), sorted(TABLES), 'Aufbau');
    });
  }
  dbTest('Datenbank einer neueren App: „newer“, sie bleibt unverändert', async ({ db, make }) => {
    const newer = make({ migrations: two });
    await newer.write(['darts'], (t) => t('darts').put(dart(1, { extra: 3 })));
    await newer.close();
    eq(await codeOf(all(db)), 'newer', 'lesen');
    eq(await codeOf(db.write(['darts'], (t) => t('darts').clear())), 'newer', 'schreiben');
    eq(await all(newer), [dart(1, { extra: 3 })], 'Bestand');
  });
  dbTest('Zweites Fenster mit neuer Version: Das alte macht Platz und meldet danach „newer“', async ({ db, make }) => {
    await fill(db);
    eq((await all(make({ migrations: two }))).length, 5, 'neues Fenster');
    eq(await codeOf(all(db)), 'newer', 'altes Fenster');
  });
  dbTest('Zwei Fenster derselben Version sehen dieselben Daten', async ({ db, make }) => {
    const second = make();
    await db.write(['darts'], (t) => t('darts').put(dart(1)));
    await second.write(['darts'], (t) => t('darts').put(dart(2)));
    eq((await all(db)).map((d) => d.id), ['d1', 'd2']);
  });
  dbTest('Ein Fenster macht nicht Platz: „blocked“; danach gelingt das Öffnen', async ({ make, opened, dbName }) => {
    await make().open();
    const stubborn = await done(indexedDB.open(dbName, 1)); // schließt sich bei versionchange nicht
    opened.push(stubborn);
    const next = make({ migrations: two, limits: { open: 200, upgrade: 5000 } });
    eq(await codeOf(next.open()), 'blocked');
    stubborn.close();
    eq(await codeOf(next.open()), 'kein Fehler', 'nach dem Schließen');
  });
  dbTest('2.000 Darts werden vollständig umgewandelt', async ({ db, make }) => {
    await db.write(['darts'], (t) => { for (let i = 0; i < 2000; i++) t('darts').put(dart(1, { id: `d${i}` })); });
    await db.close();
    const list = await all(make({ migrations: two }));
    eq([list.length, list.filter((d) => d.extra === 3).length], [2000, 2000]);
  });
});

suite('Datenbank: App unverändert', () => {
  test('Schritt 2: Nach allen Oberflächentests gibt es keine Datenbank der App (entfällt mit Schritt 4)', async () => {
    if (!indexedDB.databases) return;
    ok(!(await indexedDB.databases()).some((d) => d.name === DB_NAME), `${DB_NAME} wurde angelegt`);
  });
});
