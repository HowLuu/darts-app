/*
 * Statische Tests. Brauchen nur Node.js (kein Browser, keine Pakete).
 * Aufruf im Projektordner:  node tests/run-static.mjs
 *
 * Geprüft wird: Dateien und Verweise, Service-Worker-Dateiliste, Manifest und Icons,
 * JavaScript-Syntax, Importe, verwendete Texte, Kontraste der Farben, Router-Adressen,
 * Windows-Startskripte.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => relative(ROOT, p).split(sep).join('/');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

let passed = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  OK    ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`  FEHLER ${name}\n         ${err.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
/** Alle Dateien des Projekts, ohne Git-Verwaltung, GitHub-Ablauf und Testprogramme. */
const SKIP = ['.git', '.github', 'node_modules'];
function walk(dir) {
  return readdirSync(dir).filter((name) => !SKIP.includes(name)).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

globalThis.DARTS_APP = undefined;
const allFiles = walk(ROOT).map(rel);
const jsFiles = allFiles.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));

// ---------------------------------------------------------------- Dateien
console.log('\nDateien und Verweise');

const swSource = read('service-worker.js');
const precache = [...swSource.matchAll(/^\s*'(\.\/[^']*)',?\s*$/gm)].map((m) => m[1]);

check('Service-Worker-Dateiliste: jede Datei existiert', () => {
  assert(precache.length > 10, 'Liste nicht gefunden');
  for (const url of precache) {
    const path = url === './' ? 'index.html' : url.slice(2);
    assert(existsSync(join(ROOT, path)), `fehlt: ${url}`);
  }
});

check('Service-Worker-Dateiliste: jede App-Datei ist enthalten', () => {
  const appFiles = allFiles.filter(
    (f) =>
      !f.startsWith('tests/') &&
      !f.startsWith('docs/') &&
      !f.startsWith('tools/') &&
      !f.endsWith('.gitkeep') &&
      !f.endsWith('.md') &&
      !f.endsWith('.bat') &&
      f !== 'service-worker.js',
  );
  const listed = new Set(precache.map((u) => (u === './' ? 'index.html' : u.slice(2))));
  const missing = appFiles.filter((f) => !listed.has(f));
  assert(missing.length === 0, `nicht in der Liste: ${missing.join(', ')}`);
});

check('index.html: alle lokalen Verweise (href, src) existieren', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]).filter((r) => !/^(https?:|data:)/.test(r));
  assert(refs.length >= 8, 'zu wenige Verweise gefunden');
  for (const r of refs) assert(existsSync(join(ROOT, r)), `fehlt: ${r}`);
});

check('index.html: Pflichtangaben (Sprache, Viewport mit Safe Area, helles Farbschema)', () => {
  const html = read('index.html');
  assert(/<html lang="de">/.test(html), 'lang="de" fehlt');
  assert(/viewport-fit=cover/.test(html), 'viewport-fit=cover fehlt');
  assert(/name="color-scheme" content="light"/.test(html), 'color-scheme light fehlt');
  assert(!/user-scalable=no|maximum-scale/.test(html), 'Zoomsperre gefunden (Barrierefreiheit)');
});

// ---------------------------------------------------------------- Manifest
console.log('\nManifest und Icons');

function pngSize(path) {
  const b = readFileSync(join(ROOT, path));
  assert(b.subarray(1, 4).toString() === 'PNG', `${path} ist kein PNG`);
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
}

check('Manifest: gültiges JSON mit Pflichtfeldern', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  for (const key of ['name', 'short_name', 'start_url', 'scope', 'display', 'icons', 'background_color', 'theme_color']) {
    assert(m[key] !== undefined, `${key} fehlt`);
  }
  assert(m.display === 'standalone', 'display muss standalone sein');
  assert(m.start_url.startsWith('./') && m.scope.startsWith('./'), 'start_url und scope müssen relativ sein (GitHub Pages)');
});

check('Manifest: Icons existieren und haben die angegebene Größe', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  for (const icon of m.icons) {
    assert(existsSync(join(ROOT, icon.src)), `fehlt: ${icon.src}`);
    assert(pngSize(icon.src) === icon.sizes, `${icon.src}: ${pngSize(icon.src)} statt ${icon.sizes}`);
  }
  assert(m.icons.some((i) => i.purpose === 'maskable'), 'kein maskable-Icon');
  assert(m.icons.some((i) => i.sizes === '512x512'), 'kein 512er-Icon');
  assert(pngSize('assets/icons/apple-touch-icon-180.png') === '180x180', 'apple-touch-icon ist nicht 180x180');
});

// ---------------------------------------------------------------- JavaScript
console.log('\nJavaScript');

check('Syntax aller JavaScript-Dateien', () => {
  for (const f of jsFiles) {
    try {
      execFileSync(process.execPath, ['--check', join(ROOT, f)], { stdio: 'pipe' });
    } catch (err) {
      throw new Error(`${f}: ${String(err.stderr).split('\n').slice(0, 4).join(' ')}`);
    }
  }
  assert(jsFiles.length >= 15, 'zu wenige Dateien geprüft');
});

check('Alle Importe zeigen auf vorhandene Dateien', () => {
  let count = 0;
  for (const f of jsFiles.filter((x) => x.startsWith('js/'))) {
    const src = read(f);
    const specs = [...src.matchAll(/(?:from\s+|import\()\s*'(\.[^']+)'/g)].map((m) => m[1]);
    for (const spec of specs) {
      const target = resolve(ROOT, dirname(f), spec);
      assert(existsSync(target), `${f}: Import ${spec} nicht gefunden`);
      count++;
    }
  }
  assert(count > 20, 'zu wenige Importe gefunden');
});

check('Alle Seiten der Router-Tabelle existieren und sind im Cache gelistet', () => {
  const app = read('js/app.js');
  const pages = [...app.matchAll(/import\('\.\/(ui\/pages\/[a-z]+\.js)'\)/g)].map((m) => m[1]);
  assert(pages.length === 9, `erwartet 9 Seiten, gefunden ${pages.length}`);
  for (const p of pages) {
    assert(existsSync(join(ROOT, 'js', p)), `fehlt: ${p}`);
    assert(precache.includes(`./js/${p}`), `nicht im Service Worker: ${p}`);
    const src = read(`js/${p}`);
    assert(/export const title\b/.test(src) && /export function render\b/.test(src), `${p}: title/render fehlen`);
  }
});

const { T } = await import(pathToFileURL(join(ROOT, 'js/texts/de.js')));

check('Alle verwendeten Texte sind definiert (T.bereich.schluessel und Kurzform t.schluessel)', () => {
  let count = 0;
  for (const f of jsFiles.filter((x) => x.startsWith('js/') && x !== 'js/texts/de.js')) {
    const src = read(f);
    for (const m of src.matchAll(/\bT\.(\w+)\.(\w+)/g)) {
      assert(T[m[1]] !== undefined && T[m[1]][m[2]] !== undefined, `${f}: T.${m[1]}.${m[2]} fehlt in de.js`);
      count++;
    }
    // Kurzform: const t = T.bereich;  ... t.schluessel
    for (const decl of src.matchAll(/const t = T\.(\w+);/g)) {
      assert(T[decl[1]] !== undefined, `${f}: T.${decl[1]} fehlt`);
      for (const use of src.matchAll(/\bt\.(\w+)\b/g)) {
        assert(T[decl[1]][use[1]] !== undefined, `${f}: t.${use[1]} (T.${decl[1]}.${use[1]}) fehlt in de.js`);
        count++;
      }
    }
  }
  assert(count > 60, `zu wenige Textverweise gefunden (${count})`);
});

check('Phasen-Hinweise: jeder verwendete Schlüssel in T.phase existiert', () => {
  for (const [, phaseKey] of T.einstellungen.soon) assert(T.phase[phaseKey], `T.phase.${phaseKey} fehlt`);
  for (const key of Object.keys(T.nav)) assert(typeof T.nav[key] === 'string', `T.nav.${key} ist kein Text`);
});

{
  const cfg = await import(pathToFileURL(join(ROOT, 'js/config.js')));
  const { ICON_NAMES } = await import(pathToFileURL(join(ROOT, 'js/ui/icons.js')));
  check('Navigation: jeder Eintrag hat Text, Icon und Seite', () => {
    assert(cfg.NAV_ITEMS.length === 5, 'es müssen fünf Navigationspunkte sein');
    for (const item of cfg.NAV_ITEMS) {
      assert(T.nav[item.id], `Text für ${item.id} fehlt`);
      assert(ICON_NAMES.includes(item.icon), `Icon ${item.icon} fehlt`);
      assert(existsSync(join(ROOT, `js/ui/pages/${item.id}.js`)), `Seite ${item.id} fehlt`);
    }
    assert(cfg.NAV_ITEMS.map((i) => i.id).join() === 'start,spielen,training,statistik,einstellungen', 'Reihenfolge laut Konzept');
  });
}

// ---------------------------------------------------------------- Router
console.log('\nRouter-Adressen');
{
  const { parseHash } = await import(pathToFileURL(join(ROOT, 'js/ui/router.js')));
  const cases = [
    ['', { route: 'start', rest: [] }],
    ['#', { route: 'start', rest: [] }],
    ['#/', { route: 'start', rest: [] }],
    ['#/start', { route: 'start', rest: [] }],
    ['#/statistik/spiel/12', { route: 'statistik', rest: ['spiel', '12'] }],
    ['#/einstellungen/', { route: 'einstellungen', rest: [] }],
    ['#/%C3%A4x', { route: 'äx', rest: [] }],
    ['#/kaputt%', { route: 'kaputt%', rest: [] }], // ungültige Prozent-Kodierung darf nicht abstürzen
    ['#/%E0%A4%A', { route: '%E0%A4%A', rest: [] }],
  ];
  for (const [input, expected] of cases) {
    check(`parseHash(${JSON.stringify(input)})`, () => {
      const got = parseHash(input);
      assert(JSON.stringify(got) === JSON.stringify(expected), `erhalten ${JSON.stringify(got)}`);
    });
  }
}

// ---------------------------------------------------------------- Design
console.log('\nDesign: Kontraste (WCAG, Ziel mindestens 4,5:1 für Text)');
{
  const css = read('css/variables.css');
  /** Variablen eines Blocks, z. B. "[data-theme="dark"] {". */
  const block = (selector) => {
    const start = css.indexOf(`${selector} {`);
    assert(start >= 0, `Block ${selector} nicht gefunden`);
    const body = css.slice(start, css.indexOf('\n}', start));
    return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
  };
  const light = block('[data-theme]');
  const themes = Object.fromEntries(['green', 'dark', 'blue', 'red'].map((id) => [id, id === 'green' ? light : { ...light, ...block(`[data-theme="${id}"]`) }]));
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  const pairs = [
    ['Text auf Hintergrund', 'c-text', 'c-bg'],
    ['Text auf Fläche', 'c-text', 'c-surface'],
    ['Text 2 auf Hintergrund', 'c-text-2', 'c-bg'],
    ['Text 3 auf Hintergrund (Abschnittstitel)', 'c-text-3', 'c-bg'],
    ['Text 3 auf Fläche', 'c-text-3', 'c-surface'],
    ['Text 2 auf Fläche 2 (Badge, Umschalter)', 'c-text-2', 'c-surface-2'],
    ['Text auf gewähltem Umschalter', 'c-text', 'c-segment-on'],
    ['Text auf Akzent kräftig (Button, Trefferart)', 'c-on-accent', 'c-accent-strong'],
    ['Text auf Akzent kräftig, Hover', 'c-on-accent', 'c-accent-strong-hover'],
    ['Akzenttext auf Fläche (Link)', 'c-accent-text', 'c-surface'],
    ['Akzenttext auf Hintergrund (Zurück-Link)', 'c-accent-text', 'c-bg'],
    ['Akzenttext auf Akzent hell (aktives Tab)', 'c-accent-text', 'c-accent-soft'],
    ['Akzenttext auf Schnellwahl-Taste', 'c-accent-text', 'c-accent-soft-2'],
    ['Aktiver Spieler: Name und Rest', 'c-active-text', 'c-active-bg'],
    ['Aktiver Spieler: Average und Beschriftung', 'c-text-2', 'c-active-bg'],
    ['Aktiver Spieler: Bust', 'c-danger', 'c-active-bg'],
    ['Aktiver Spieler: Erfolg', 'c-success', 'c-active-bg'],
    ['Inaktiver Spieler: Rest', 'c-text-3', 'c-inactive-bg'],
    ['Inaktiver Spieler: Bust', 'c-danger', 'c-inactive-bg'],
    ['Dart in der letzten Aufnahme', 'c-text', 'c-chip'],
    ['Checkout-Text auf Checkout-Fläche (orange)', 'c-checkout-text', 'c-checkout-bg'],
    ['Checkout-Text auf Chip', 'c-checkout-text', 'c-surface'],
    ['Taste', 'c-text', 'c-key'],
    ['Taste, kleine Schrift', 'c-text-3', 'c-key'],
    ['Taste Single/Double/Triple', 'c-text', 'c-key-soft'],
    ['Taste Rückgängig', 'c-text', 'c-key-strong'],
    ['Taste Miss mit Umrandung', 'c-text-2', 'c-surface-3'],
    ['Treffertaste beim Antippen', 'c-text', 'c-key-hit'],
    ['Summe der Aufnahme', 'c-sum-text', 'c-sum-bg'],
    ['Summe der Aufnahme, Beschriftung', 'c-sum-text-2', 'c-sum-bg'],
    ['Statuszeile', 'c-status', 'c-bg'],
    ['Erfolg auf Hintergrund', 'c-success', 'c-bg'],
    ['Erfolg auf Fläche', 'c-success', 'c-surface'],
    ['Fehlertext auf Hintergrund (Bust)', 'c-danger', 'c-bg'],
    ['Fehlertext auf Fehler hell', 'c-danger', 'c-danger-soft'],
    ['Warntext auf Warnung hell', 'c-warn', 'c-warn-soft'],
    ['Hinweis-Toast', 'c-toast-text', 'c-toast-bg'],
  ];
  for (const [id, colors] of Object.entries(themes)) {
    const contrast = (fg, bg) => {
      assert(colors[fg] && colors[bg], `${id}: --${fg} oder --${bg} fehlt`);
      return ratio(colors[fg], colors[bg]);
    };
    for (const [name, fg, bg] of pairs) {
      check(`${id}: ${name}`, () => {
        const r = contrast(fg, bg);
        assert(r >= 4.5, `nur ${r.toFixed(2)}:1`);
        console.log(`         ${r.toFixed(2)}:1`);
      });
    }
    check(`${id}: Akzent und Rahmen des aktiven Spielers auf Hintergrund mindestens 3:1`, () => {
      for (const fg of ['c-accent', 'c-accent-line']) {
        const r = contrast(fg, 'c-bg');
        assert(r >= 3, `--${fg}: nur ${r.toFixed(2)}:1`);
      }
    });
  }
  check('Checkout-Orange ist in allen hellen Designs gleich', () => {
    for (const id of ['blue', 'red']) assert(themes[id]['c-checkout-text'] === light['c-checkout-text'], id);
  });
}

check('Farben stehen nur in variables.css (keine festen Hex-Farben in anderen Stylesheets)', () => {
  for (const f of allFiles.filter((x) => x.endsWith('.css') && x !== 'css/variables.css')) {
    const m = read(f).match(/#[0-9a-fA-F]{3,8}\b(?=[^{}]*;)/);
    assert(!m, `${f}: ${m?.[0]}`);
  }
});

check('Erscheinungsbild: Kennungen, Texte und CSS-Blöcke passen zusammen', () => {
  const boot = read('js/theme-boot.js');
  const ids = boot.match(/IDS = Object\.freeze\(\[([^\]]+)\]\)/)[1].replace(/[' ]/g, '').split(',');
  assert(ids.join() === 'green,dark,blue,red', `Kennungen: ${ids}`);
  assert(/DEFAULT_ID = 'green'/.test(boot), 'Standard ist nicht green');
  for (const id of ids) assert(T.erscheinungsbild.names[id] && T.erscheinungsbild.hints[id], `Texte für ${id} fehlen`);
});

check('Dark nur nach Auswahl: keine prefers-color-scheme: dark-Regeln', () => {
  for (const f of allFiles.filter((x) => x.endsWith('.css'))) {
    assert(!/prefers-color-scheme:\s*dark/.test(read(f)), `${f} enthält Dunkelmodus`);
  }
});

// ---------------------------------------------------------------- Windows
console.log('\nWindows-Startskripte');

check('start.bat, start-iphone.bat, start-tests.bat und serve.ps1: nur ASCII, Windows-Zeilenenden', () => {
  for (const f of ['start.bat', 'start-iphone.bat', 'start-tests.bat', 'tools/serve.ps1']) {
    const b = readFileSync(join(ROOT, f));
    assert([...b].every((c) => c < 128), `${f}: Nicht-ASCII-Zeichen`);
    assert(b.toString().includes('\r\n') && !/[^\r]\n/.test(b.toString()), `${f}: Zeilenenden nicht durchgehend CRLF`);
  }
});

check('start.bat: alle Sprungmarken (goto) sind vorhanden', () => {
  const bat = read('start.bat');
  const gotos = [...bat.matchAll(/goto (\w+)/gi)].map((m) => m[1]);
  assert(gotos.length >= 4, 'zu wenige goto-Befehle');
  for (const label of gotos) assert(new RegExp(`^:${label}\\s*$`, 'mi').test(bat), `Marke :${label} fehlt`);
});

check('version.js: gültige Version', () => {
  const m = read('version.js').match(/version:\s*'(\d+\.\d+\.\d+)'/);
  assert(m, 'keine Version im Format x.y.z');
});

// ---------------------------------------------------------------- Ergebnis
console.log(`\n${passed} Prüfungen bestanden, ${failures.length} fehlgeschlagen.`);
if (failures.length) {
  console.log('Fehlgeschlagen:\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
