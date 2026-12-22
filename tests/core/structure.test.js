/* Trennung von Kern, Vorschau und Oberfläche. */
import { eq, ok, readText, suite, test } from './harness.js';

const CORE = ['segments', 'model', 'x01', 'correction', 'checkout-table', 'checkout', 'stats'].map((n) => `js/core/${n}.js`);
const importsOf = (source) => [...source.matchAll(/(?:from\s+|import\s*\(?\s*)'([^']+)'/g)].map((m) => m[1]);
const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

suite('Aufbau', () => {
  test('Der Kern importiert nur Dateien aus js/core', async () => {
    for (const file of CORE) for (const spec of importsOf(await readText(file))) ok(/^\.\/[\w-]+\.js$/.test(spec), `${file}: ${spec}`);
  });
  test('Der Kern benutzt weder Oberfläche noch Speicher', async () => {
    for (const file of CORE) ok(!/\b(document|window|localStorage|sessionStorage|indexedDB|fetch)\b/.test(code(await readText(file))), file);
  });
  test('Die App benutzt aus dem Kern bis Phase 3 nur die Trefferfelder', async () => {
    const list = await readText('service-worker.js');
    const app = [...list.matchAll(/'\.\/(js\/[^']+)'/g)].map((m) => m[1]).filter((f) => !f.startsWith('js/core/'));
    ok(app.length > 15, 'Dateiliste nicht gefunden');
    const users = [];
    for (const file of app) for (const spec of importsOf(await readText(file))) if (spec.includes('/core/')) users.push(`${file} > ${spec}`);
    eq([...new Set(users)], ['js/ui/segments.js > ../core/segments.js']);
  });
  test('Alle Dateien des Kerns sind für den Offline-Betrieb eingetragen', async () => {
    const list = await readText('service-worker.js');
    for (const file of CORE) ok(list.includes(`'./${file}'`), `${file} fehlt`);
  });
});
