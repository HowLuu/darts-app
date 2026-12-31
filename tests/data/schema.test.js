/* Aufbau der Datenbank und Fehler beim Öffnen, mit nachgestelltem Browser. Läuft in Node und im Browser. */
import { bestOf, eq, makeEnv, newMatch, ok, play, readText, suite, test, throws } from '../core/harness.js';
import { undo } from '../../js/core/x01.js';
import { createDatabase, StorageError } from '../../js/data/db.js';
import { latestVersion, MIGRATIONS } from '../../js/data/migrations.js';
import { DB_NAME, SCHEMA_VERSION, TABLES } from '../../js/data/schema.js';

const codeOf = (promise) => promise.then(() => 'kein Fehler', (err) => (err instanceof StorageError ? err.code : `falscher Fehler: ${err}`));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Nachgestellter Browser: open liefert eine Anfrage, deren Ereignisse der Test selbst auslöst. */
function fakeBrowser() {
  const requests = [];
  return { requests, factory: () => ({ open: (name, version) => (requests.push({ name, version }), requests.at(-1)) }) };
}
const fakeConnection = () => ({ closed: 0, close() { this.closed++; } });

suite('Datenbank: Aufbau', () => {
  test('Version und Umwandlungen passen zusammen, der Name ist fest', () => {
    eq([DB_NAME, SCHEMA_VERSION, latestVersion(MIGRATIONS)], ['darts-app', 1, 1]);
  });
  test('Alle Tabellen aus dem Plan sind da', () => {
    eq(Object.keys(TABLES), ['players', 'sessions', 'legs', 'turns', 'darts', 'dartRevisions', 'settings', 'device']);
  });
  test('Fehlende, doppelte oder vertauschte Umwandlungen werden abgelehnt', () => {
    for (const list of [[], [{ to: 2 }], [{ to: 1 }, { to: 1 }], [{ to: 1 }, { to: 3 }], [{ to: 2 }, { to: 1 }]]) throws(() => latestVersion(list), JSON.stringify(list));
  });
  test('Die Datensätze des Kerns haben alle Felder für Kennung und Suche', () => {
    const env = makeEnv();
    const state = undo(play(newMatch(env, { format: bestOf(3) }), 'T20 S5', env).state, env).state;
    const records = { sessions: [state.session], legs: state.legs, turns: state.turns, darts: state.darts, dartRevisions: state.revisions };
    for (const [table, list] of Object.entries(records)) {
      ok(list.length > 0, `${table}: kein Beispiel`);
      const { key, indexes } = TABLES[table];
      for (const field of [key, ...Object.values(indexes).flat()]) for (const r of list) ok(typeof r[field] === 'string' && r[field], `${table}.${field} fehlt`);
    }
  });
});

suite('Datenbank: Öffnen (nachgestellter Browser)', () => {
  test('Kein IndexedDB oder gesperrter Speicher: „unavailable“, ohne Absturz', async () => {
    eq(await codeOf(createDatabase({ factory: () => undefined }).open()), 'unavailable', 'fehlt');
    const locked = () => ({ open: () => { throw Object.assign(new Error('gesperrt'), { name: 'SecurityError' }); } });
    eq(await codeOf(createDatabase({ factory: locked }).open()), 'unavailable', 'wirft sofort');
    const { requests, factory } = fakeBrowser();
    const code = codeOf(createDatabase({ factory }).open());
    requests[0].error = { name: 'InvalidStateError' };
    requests[0].onerror({ preventDefault() {} });
    eq(await code, 'unavailable', 'meldet den Fehler später');
  });
  test('Keine Antwort: „timeout“; eine zu späte Verbindung wird geschlossen', async () => {
    const { requests, factory } = fakeBrowser();
    const db = createDatabase({ factory, limits: { open: 20, upgrade: 20 } });
    eq(await codeOf(db.open()), 'timeout');
    requests[0].result = fakeConnection();
    requests[0].onsuccess();
    eq(requests[0].result.closed, 1, 'geschlossen');
  });
  test('Nach einer Zeitüberschreitung beginnt keine Umwandlung mehr', async () => {
    const { requests, factory } = fakeBrowser();
    let started = 0;
    const migrations = [{ to: 1, structure: () => started++ }];
    eq(await codeOf(createDatabase({ factory, migrations, limits: { open: 20, upgrade: 20 } }).open()), 'timeout');
    let aborted = 0;
    requests[0].transaction = { abort: () => aborted++ };
    requests[0].onupgradeneeded({ oldVersion: 0 });
    eq([started, aborted], [0, 1], 'begonnen, abgebrochen');
  });
  test('Eine Umwandlung hat ihre eigene, längere Zeitgrenze', async () => {
    const { requests, factory } = fakeBrowser();
    const code = codeOf(createDatabase({ factory, migrations: [{ to: 1 }], limits: { open: 30, upgrade: 5000 } }).open());
    requests[0].transaction = {};
    requests[0].onupgradeneeded({ oldVersion: 0 });
    await wait(80);
    requests[0].result = fakeConnection();
    requests[0].onsuccess();
    eq(await code, 'kein Fehler');
  });
  test('Nach einem Fehler versucht der nächste Zugriff das Öffnen neu', async () => {
    const { requests, factory } = fakeBrowser();
    const db = createDatabase({ factory, limits: { open: 20, upgrade: 20 } });
    eq(await codeOf(db.open()), 'timeout');
    const second = codeOf(db.open());
    eq(requests.length, 2, 'Versuche');
    requests[1].result = fakeConnection();
    requests[1].onsuccess();
    eq(await second, 'kein Fehler');
  });
  test('Mehrere gleichzeitige Zugriffe öffnen nur einmal', async () => {
    const { requests, factory } = fakeBrowser();
    const db = createDatabase({ factory });
    const both = [codeOf(db.open()), codeOf(db.open())];
    eq(requests.length, 1, 'Versuche');
    requests[0].result = fakeConnection();
    requests[0].onsuccess();
    eq(await Promise.all(both), ['kein Fehler', 'kein Fehler']);
    await db.close();
    eq(requests[0].result.closed, 1, 'geschlossen');
  });
});

suite('Datenbank: Trennung', () => {
  const FILES = ['db', 'matches', 'migrations', 'schema', 'validate'].map((n) => `js/data/${n}.js`);
  const importsOf = (source) => [...source.matchAll(/(?:from\s+|import\s*\(?\s*)'([^']+)'/g)].map((m) => m[1]);
  test('Die Datenschicht kennt nur sich selbst und den Kern (diesen nur matches.js und validate.js), keine Oberfläche', async () => {
    for (const file of FILES) {
      const source = await readText(file);
      const allowed = /matches|validate/.test(file) ? /^\.(\.\/core)?\/[\w-]+\.js$/ : /^\.\/[\w-]+\.js$/;
      for (const spec of importsOf(source)) ok(allowed.test(spec), `${file}: ${spec}`);
      ok(!/\b(document|window|localStorage|sessionStorage)\b/.test(source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), file);
    }
  });
  test('Nur js/state/storage.js benutzt die Datenbank, sonst kein Teil der App', async () => {
    const list = [...(await readText('service-worker.js')).matchAll(/'\.\/(js\/[^']+)'/g)].map((m) => m[1]);
    for (const file of FILES) ok(list.includes(file), `${file} fehlt in der Offline-Liste`);
    for (const file of list.filter((f) => !FILES.includes(f))) {
      const source = await readText(file);
      eq([importsOf(source).some((spec) => /(^|\/)data\//.test(spec)), /indexedDB/.test(source)], [file === 'js/state/storage.js', false], file);
    }
  });
});
