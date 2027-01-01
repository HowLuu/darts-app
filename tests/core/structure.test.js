/* Trennung von Kern, Spielzustand und Oberfläche. */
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
  test('Nur Spielzustand und Datenschicht benutzen den Kern, die Oberfläche nur die Trefferfelder', async () => {
    const list = await readText('service-worker.js');
    const app = [...list.matchAll(/'\.\/(js\/[^']+)'/g)].map((m) => m[1]).filter((f) => !f.startsWith('js/core/'));
    ok(app.length > 15, 'Dateiliste nicht gefunden');
    const users = [];
    for (const file of app) for (const spec of importsOf(await readText(file))) if (spec.includes('/core/')) users.push(`${file} > ${spec}`);
    eq([...new Set(users)].sort(), [
      'js/data/matches.js > ../core/model.js',
      'js/data/matches.js > ../core/x01.js',
      'js/data/validate.js > ../core/model.js',
      'js/data/validate.js > ../core/segments.js',
      'js/data/validate.js > ../core/x01.js',
      'js/state/correction.js > ../core/correction.js',
      'js/state/correction.js > ../core/model.js',
      'js/state/correction.js > ../core/x01.js',
      'js/state/match-setup.js > ../core/model.js',
      'js/state/match-view.js > ../core/checkout.js',
      'js/state/match-view.js > ../core/model.js',
      'js/state/match-view.js > ../core/stats.js',
      'js/state/match-view.js > ../core/x01.js',
      'js/state/match.js > ../core/model.js',
      'js/state/match.js > ../core/x01.js',
      'js/state/storage.js > ../core/model.js',
      'js/ui/segments.js > ../core/segments.js',
    ]);
  });
  test('Die alte Vorschau-Rechnung (bis 0.4.0) kommt nicht zurück: weder ausgeliefert noch in App oder Tests benutzt', async () => {
    const list = await readText('service-worker.js');
    ok(!list.includes('preview'), 'Vorschau in der Dateiliste');
    const files = [...list.matchAll(/'\.\/([^']+\.(?:js|html))'/g)].map((m) => m[1]);
    ok(files.length > 30, 'Dateiliste nicht gefunden');
    const tests = ['tests/run-logic.mjs', 'tests/state/match.test.js', 'tests/state/setup.test.js', 'tests/state/correction.test.js'];
    for (const file of [...files, ...tests]) ok(!/x01-preview|js\/preview|parseGameParams/.test(await readText(file)), file);
  });
  test('Der Spielbildschirm enthält keine Spielregel und kennt nur den Spielzustand', async () => {
    const source = code(await readText('js/ui/pages/spiel.js'));
    const states = importsOf(source).filter((spec) => /state|core/.test(spec));
    eq(states, ['../../state/checkout-help.js', '../../state/match.js', '../../state/quickpicks.js', '../../state/storage.js']);
    for (const rule of [/\b(170|180|301|501)\b/, /isDouble|parseSegment|suggestRoute|suggestCheckout/, /\.rest\s*[-+<>=]/, /getMatch/]) ok(!rule.test(source), `Regel im Spielbildschirm: ${rule}`);
  });
  test('Die Ergebnisanzeige enthält keine Spielregel und benutzt nur die übergebenen Anzeigewerte', async () => {
    const source = code(await readText('js/ui/game/result.js'));
    eq(importsOf(source), ['../../texts/de.js', '../dom.js', '../match-text.js']);
    for (const rule of [/legsWon\s*[-+*/<>=]/, /[<>]=?\s*\d/, /Math\.|\.sort|\.reduce/, /\/\s*2|%/, /bestOf|fixedLegs/, /matchStore|getMatch/]) ok(!rule.test(source.replace(/=>/g, '')), `Regel in der Ergebnisanzeige: ${rule}`);
  });
  test('Das Menü enthält keine Spielregel und kennt weder Kern noch Spielzustand', async () => {
    const source = code(await readText('js/ui/game/menu.js'));
    eq(importsOf(source), ['../../texts/de.js', '../components.js', '../dom.js']);
    ok(!/matchStore|getView|getMatch|hasDarts|suggestRoute|\d{2,}/.test(source), 'Regel im Menü');
  });
  test('Korrektur und Tastenfeld enthalten keine Spielregel und kennen weder Kern noch laufendes Spiel', async () => {
    const correction = code(await readText('js/ui/game/correction.js'));
    eq(importsOf(correction).filter((spec) => /state|core/.test(spec)), [], 'Korrektur');
    const keypad = code(await readText('js/ui/game/keypad.js'));
    eq(importsOf(keypad).filter((spec) => /state|core/.test(spec)), ['../../state/quickpicks.js'], 'Tastenfeld');
    for (const source of [correction, keypad]) for (const rule of [/\b(170|180|301|501)\b/, /isDouble|parseSegment|suggestRoute/, /\.rest\s*[-+<>]/, /matchStore|getMatch|getView/]) ok(!rule.test(source), `Regel in der Anzeige: ${rule}`);
  });
  test('Spielschutz: Rückfrage, Wake Lock und Update-Anbindung wissen nichts vom Spiel; nur js/state/storage.js speichert den Spielstand', async () => {
    for (const file of ['js/ui/reload-guard.js', 'js/ui/wake-lock.js', 'js/pwa/register.js']) {
      const source = code(await readText(file));
      eq(importsOf(source), [], file);
      ok(!/matchStore|getView|hasDarts|phase/.test(source), `${file} kennt das Spiel`);
    }
    const app = code(await readText('js/app.js'));
    for (const rule of [/getMatch|\.rest\b|legsWon|activePlayer|matchFinished/, /\b(301|501)\b/]) ok(!rule.test(app), `Regel in js/app.js: ${rule}`);
    const page = code(await readText('js/ui/pages/spielen.js'));
    const pages = [page, code(await readText('js/ui/pages/start.js')), code(await readText('js/ui/game/open-game.js'))];
    for (const source of pages) for (const rule of [/getMatch|matchFinished|legWinnerId|bestOf\b.*[<>]/, /\.rest\s*[-+<>=]/, /legsWon\s*[-+*/<>=]/]) ok(!rule.test(source), `Regel auf Start oder Spielen: ${rule}`);
    const storage = code(await readText('js/state/storage.js'));
    ok(!/\b(301|501)\b|\.rest\b|legsWon|getView|segmentKey|x01\.js/.test(storage), 'Regel in der Speicherung');
    for (const file of ['js/state/match.js', 'js/state/match-view.js', 'js/app.js', 'js/ui/pages/spiel.js', 'js/ui/pages/spielen.js', 'js/ui/pages/start.js', 'js/ui/game/open-game.js']) ok(!/localStorage|sessionStorage|indexedDB/.test(code(await readText(file))), `${file} speichert dauerhaft`);
  });
  test('Der Spielzustand der Korrektur enthält keine eigene Wertung', async () => {
    const source = code(await readText('js/state/correction.js'));
    for (const rule of [/\b(170|180|301|501)\b/, /isDouble|parseSegment|judgeDart|evaluateTurn/, /\bpoints\s*[-+*]/]) ok(!rule.test(source), `Regel: ${rule}`);
  });
  test('Alle Dateien des Kerns sind für den Offline-Betrieb eingetragen', async () => {
    const list = await readText('service-worker.js');
    for (const file of CORE) ok(list.includes(`'./${file}'`), `${file} fehlt`);
  });
});
