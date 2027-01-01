/*
 * Browser-Tests der ganzen App (nur für die Entwicklung; die App selbst braucht das nicht).
 * Laufen automatisch bei GitHub in Chromium und WebKit: .github/workflows/tests.yml
 * Von Hand: Node.js, Python 3 und Playwright (npm i playwright), dann  node tests/run-browser.mjs
 *   BROWSER=chromium oder webkit nimmt den Browser von Playwright; ohne Angabe wird ein installierter Chrome benutzt.
 *   Optional: CHROME_PATH=... für einen anderen Chrome, SHOTS=ordner für Bildschirmfotos.
 *
 * WebKit von Playwright ist näher an Safari als Chrome, ersetzt aber kein iPhone. NICHT geprüft werden iOS-Safari,
 * Safe Areas (Notch), echte Touch-Bedienung und die Installation auf dem Home-Bildschirm.
 * Service Worker, Offline-Betrieb, Update-Ablauf und die Rückfrage beim Neuladen laufen nur in Chromium (Abschnitte C, D, D2 und J).
 */
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require('/opt/npm-tools/node_modules/playwright');
}

const BROWSER = process.env.BROWSER || 'chromium';
if (!['chromium', 'webkit'].includes(BROWSER)) throw new Error(`Unbekannter Browser: ${BROWSER}`);
const isChromium = BROWSER === 'chromium';
const CHROME = process.env.CHROME_PATH || (process.env.BROWSER ? undefined : ['/usr/bin/google-chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync));
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let passed = 0;
const failures = [];
let step = 'vor der ersten Prüfung'; // laufende oder zuletzt beendete Prüfung, nur für die Diagnose in watch()
async function check(name, fn) {
  step = `in „${name}“`;
  try {
    await fn();
    passed++;
    console.log(`  OK    ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`  FEHLER ${name}\n         ${String(err.message).split('\n')[0]}`);
  }
  step = `nach „${name}“`;
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const eq = (got, want, what) => assert(JSON.stringify(got) === JSON.stringify(want), `${what}: erwartet ${JSON.stringify(want)}, erhalten ${JSON.stringify(got)}`);

// ---------------------------------------------------------------- Server
function startServer(dir, port) {
  // -u: Python gibt die Startmeldung sofort aus, statt sie in einem Zwischenspeicher zurückzuhalten
  const proc = spawn('python3', ['-u', join(dir, 'tools/serve.py'), '--port', String(port), '--no-browser'], { stdio: ['ignore', 'pipe', 'pipe'] });
  // Ausgaben immer auslesen, sonst bleibt der Server stehen, sobald die Leitung voll ist. Das Ende reicht für Fehlermeldungen.
  let log = '';
  const collect = (chunk) => {
    log = (log + chunk).slice(-4000);
  };
  proc.stdout.setEncoding('utf8').on('data', collect);
  proc.stderr.setEncoding('utf8').on('data', collect);
  return new Promise((resolveStart, reject) => {
    let started = false;
    const fail = (reason) => {
      clearTimeout(timer);
      reject(new Error(`${reason}\nAusgabe des Servers:\n${log.trim() || '(keine)'}`));
    };
    const timer = setTimeout(() => {
      proc.kill();
      fail('Server startet nicht innerhalb von 8 Sekunden');
    }, 8000);
    proc.stdout.on('data', () => {
      if (started || !log.includes('läuft')) return;
      started = true;
      clearTimeout(timer);
      resolveStart(proc);
    });
    proc.on('error', (err) => fail(`Server lässt sich nicht starten: ${err.message}`));
    // "close" kommt erst, wenn alle Ausgaben gelesen sind
    proc.on('close', (code, signal) => {
      if (proc.killed) return; // absichtlich beendet
      const reason = `Server abgestürzt (Code ${code ?? signal})`;
      if (!started) return fail(reason);
      console.error(`\n${reason}\nAusgabe des Servers:\n${log.trim()}`);
      process.exit(1); // ohne Server würden alle weiteren Prüfungen nur noch ablaufen
    });
  });
}

const APP_VERSION = readFileSync(join(ROOT, 'version.js'), 'utf8').match(/version:\s*'([^']+)'/)[1];
const PORT = 8765;
const BASE = `http://localhost:${PORT}/`;
const server = await startServer(ROOT, PORT);
const browser = await playwright[BROWSER].launch(isChromium ? { executablePath: CHROME, args: ['--no-sandbox'] } : {});
console.log(`Browser: ${BROWSER} ${browser.version()}`);

const problems = []; // Konsolenfehler, Seitenfehler, fehlgeschlagene Anfragen
/** Startet über „Neues Spiel“ ein Spiel mit den vorausgewählten Einstellungen (501, zwei Spieler, Best of 3). */
async function openGame(page) {
  await page.goto(`${BASE}#/spielen`);
  await pressStart(page);
  await page.waitForSelector('.game .key--num');
}
const pressStart = (page) => page.getByRole('link', { name: /Spiel starten/ }).click();
function watch(page, label) {
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${label} console.${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${label} pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`${label} requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${label} HTTP ${r.status()}: ${r.url()}`));

  // Diagnose: hört nur mit, wertet erst ganz am Ende aus und ändert nichts an `problems`, also nichts am Prüfergebnis
  const events = [];
  watched.push({ label, events });
  const note = (type, text, more) => events.push({ at: Date.now(), type, text, step, ...more });
  const file = (r, type, text, more) => note(type, `${text}: ${r.url()}`, { url: r.url(), request: r, ...more });
  let call = ''; // Navigation, die der Test gerade selbst auslöst
  const by = () => (call ? `während ${call} des Tests` : 'ohne Aufruf des Tests');
  for (const [target, name] of [[page, 'goto'], [page, 'reload'], [page, 'goBack'], [page, 'goForward'], [page.context(), 'close']]) {
    const original = target[name].bind(target);
    target[name] = (...args) => {
      call = name === 'close' ? 'Schließen der Seite' : `page.${name}(${typeof args[0] === 'string' ? args[0] : ''})`;
      note('seite', `Test ruft auf: ${call}`);
      return original(...args).finally(() => (call = ''));
    };
  }
  page.on('request', (r) => {
    file(r, 'angefordert', 'angefordert');
    if (r.isNavigationRequest()) note('dokument', `neues Dokument angefordert, ${by()}: ${r.url()}`);
  });
  page.on('response', (r) => file(r.request(), 'antwort', 'Antwort', { answer: `${r.status()}${r.fromServiceWorker() ? ' vom Service Worker' : ''}` }));
  page.on('requestfinished', (r) => file(r, 'geladen', 'vollständig geladen'));
  page.on('requestfailed', (r) => file(r, 'fehler', 'FEHLGESCHLAGEN', { error: r.failure()?.errorText, page: page.url() }));
  page.on('framenavigated', (fr) => note('seite', `Adresse der Seite, ${by()}: ${fr.url()}`)); // auch beim bloßen Hash-Wechsel
  page.on('domcontentloaded', () => note('dokument', `neues Dokument aufgebaut, ${by()}`));
  page.on('close', () => note('dokument', 'Seite geschlossen'));
}
/**
 * Eigener Chromium ohne Playwright, direkt über das DevTools-Protokoll. Playwright hält seine Tabs dauerhaft als "sichtbar" fest
 * (Fokus-Nachbildung), und eine zweite Verbindung kann das nicht aufheben. Ein sichtbarer Tab lässt sich nicht einfrieren.
 */
async function openOwnBrowser(label, profile = mkdtempSync(join(tmpdir(), 'darts-chromium-'))) {
  const proc = spawn(CHROME ?? playwright.chromium.executablePath(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-sandbox', '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ended = new Promise((r) => proc.on('close', r));
  const address = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error(`eigener Chromium startet nicht: ${log.slice(-500)}`)), 15000);
    proc.on('error', reject);
    proc.stderr.setEncoding('utf8').on('data', (chunk) => {
      log = (log + chunk).slice(-4000);
      const found = log.match(/DevTools listening on (ws:\S+)/);
      if (found) resolve(found[1], clearTimeout(timer));
    });
  }).catch((err) => (proc.kill(), Promise.reject(err)));
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => ((socket.onopen = resolve), (socket.onerror = () => reject(new Error('keine Verbindung zum eigenen Chromium')))));
  const calls = new Map();
  const urls = new Map(); // Adresse je Anfrage, für Fehlermeldungen
  let dialogs = 0; // Rückfragen des Browsers
  let lastId = 0;
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++lastId;
      const timer = setTimeout(() => calls.delete(id) && reject(new Error(`${label}: keine Antwort auf ${method} ${params.expression ?? ''}`)), 10000);
      calls.set(id, (d) => (clearTimeout(timer), d.error ? reject(new Error(d.error.message)) : resolve(d.result)));
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  socket.onmessage = ({ data }) => {
    const { method, params: p, sessionId, ...answer } = JSON.parse(data);
    if (answer.id) {
      calls.get(answer.id)?.(answer);
      calls.delete(answer.id);
    }
    if (method === 'Runtime.exceptionThrown') problems.push(`${label} pageerror: ${p.exceptionDetails.exception?.description ?? p.exceptionDetails.text}`);
    if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(p.type)) problems.push(`${label} console.${p.type}: ${p.args.map((x) => x.value ?? x.description).join(' ')}`);
    if (method === 'Page.javascriptDialogOpening') {
      dialogs++;
      send('Page.handleJavaScriptDialog', { accept: true }, sessionId).catch(() => {});
    }
    if (method === 'Network.requestWillBeSent') urls.set(p.requestId, p.request.url);
    if (method === 'Network.loadingFailed') problems.push(`${label} requestfailed: ${urls.get(p.requestId)} ${p.errorText}`);
    if (method === 'Network.responseReceived' && p.response.status >= 400) problems.push(`${label} HTTP ${p.response.status}: ${p.response.url}`);
  };
  const open = async (url) => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const tab = (method, params) => send(method, params, sessionId);
    for (const domain of ['Page', 'Runtime', 'Network']) await tab(`${domain}.enable`);
    const run = async (fn, arg) => {
      const r = await tab('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(arg) ?? ''})`, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const until = async (fn, arg) => {
      const end = Date.now() + 10000;
      while (!(await run(fn, arg).catch(() => false))) { // während des Neuladens gibt es kurz kein Dokument
        assert(Date.now() < end, `${label}: Zeit abgelaufen bei ${fn}`);
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    await tab('Page.navigate', { url });
    return { send: tab, run, until };
  };
  const close = async () => {
    await send('Browser.close').catch(() => proc.kill());
    await ended;
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  /** Beendet den Browser ohne Vorwarnung, wie wenn das System die App beendet. Das Profil bleibt für den nächsten Start. */
  const kill = async () => {
    if (proc.exitCode !== null || proc.signalCode !== null) return;
    const gone = new Promise((r) => proc.on('exit', r)); // nicht 'close': Unterprozesse halten die Ausgabe kurz länger offen
    proc.kill('SIGKILL');
    await gone;
  };
  return { open, close, kill, profile, dialogs: () => dialogs };
}
const watched = []; // je beobachteter Seite: { label, events }

/** Gibt zu jeder fehlgeschlagenen Anfrage aus, was davor, gleichzeitig und danach auf derselben Seite geschah. */
function printDiagnosis() {
  const NEAR = 1500; // ms vor und nach dem Fehler
  const time = (at) => new Date(at).toISOString().slice(11, 23);
  let count = 0;
  for (const { label, events } of watched) {
    const failed = events.filter((e) => e.type === 'fehler');
    if (!failed.length) continue;
    for (const e of failed) {
      const i = events.indexOf(e);
      const [before, later] = [events.slice(0, i), events.slice(i + 1)];
      const same = (type) => (x) => x.type === type && x.url === e.url;
      const after = (x) => (x ? `ja, ${x.at - e.at} ms danach` : 'nein');
      const asked = before.find((x) => x.type === 'angefordert' && x.request === e.request);
      const loaded = later.find(same('geladen'));
      const answer = (request) => events.find((x) => x.type === 'antwort' && x.request === request)?.answer ?? 'keine Antwort';
      const documents = events.filter((x) => x.type === 'dokument' && Math.abs(x.at - e.at) <= NEAR);
      console.log(`
  ${++count}. ${e.url}
     Fehlertext:            ${e.error}
     Zeitpunkt (UTC):       ${time(e.at)}${asked ? `, ${e.at - asked.at} ms nach der Anforderung` : ''}, bis dahin: ${answer(e.request)}
     Testabschnitt:         ${label}, ${e.step}
     Adresse der Seite:     ${e.page}
     Navigation (±${NEAR} ms): ${documents.map((x) => `${x.at - e.at} ms ${x.text}`).join(' | ') || 'kein neues Dokument'}
     Vorher schon geladen:  ${before.some(same('geladen')) ? 'ja' : 'nein'}
     Erneut angefordert:    ${after(later.find(same('angefordert')))}
     Danach vollständig:    ${after(loaded)}${loaded ? ` (${answer(loaded.request)})` : ''}`);
    }
    // Ablauf einmal je Seite: Aufrufe, Navigation und nur die betroffenen Dateien
    console.log(`\n  Ablauf auf der Seite „${label}“:`);
    const urls = new Set(failed.map((e) => e.url));
    for (const x of events) {
      if ((x.url && !urls.has(x.url)) || !failed.some((e) => Math.abs(x.at - e.at) <= NEAR)) continue;
      console.log(`    ${time(x.at)}  ${x.text}${x.answer || x.error ? ` (${x.answer ?? x.error})` : ''}`);
    }
  }
  console.log(`\nDiagnose: ${count} fehlgeschlagene Anfragen auf ${watched.length} beobachteten Seiten (ohne die Testseite aus Abschnitt T).`);
}

/**
 * Hört mit, wie weit die Testseite ist, und ändert nichts am Ergebnis. Die Meldungen kommen laufend über die Konsole an. So sind sie auch
 * dann da, wenn die Seite hängt, neu lädt oder verschwindet. Liefert printProgress() für den letzten Stand nach einem Abbruch und
 * printTimes() für die Laufzeiten. Gemessen wird mit der Uhr der Testseite.
 */
async function followTestPage(page) {
  const MARK = 'TESTSEITE ';
  let now = null; // Stand des aktuellen Seitenaufrufs: { at, url, test, step, tests }
  let loads = 0;
  const reloads = []; // Stand unmittelbar vor jedem Neuladen
  const other = [];
  page.on('console', (m) => {
    if (!m.text().startsWith(MARK)) return;
    const [kind, data, clock] = JSON.parse(m.text().slice(MARK.length));
    const at = Date.now();
    if (kind === 'laden') {
      if (loads++) reloads.push({ ...now, until: at });
      now = { at, url: data, test: null, step: null, tests: [] };
    } else if (kind === 'beginnt') {
      now.test = { ...data, at, end: null, from: clock, to: null, frames: 0 };
      now.tests.push(now.test);
      now.step = null;
    } else if (kind === 'endet') Object.assign(now.test, { end: at, to: clock });
    else if (kind === 'rahmen') now?.test && now.test.frames++;
    else now.step = { at, place: data };
  });
  page.on('crash', () => other.push('Die Seite ist abgestürzt.'));
  page.on('close', () => other.push('Die Seite wurde geschlossen.'));

  await page.addInitScript((mark) => {
    if (window !== window.top) return; // nicht in den Rahmen mit der App
    const { debug } = console;
    const tell = (kind, data = null) => debug.call(console, mark + JSON.stringify([kind, data, Math.round(performance.now())]));
    tell('laden', location.href);
    // Zählt die Rahmen mit der App, die eine Prüfung öffnet
    new MutationObserver((changes) => changes.forEach((c) => c.addedNodes.forEach((el) => el.nodeName === 'IFRAME' && tell('rahmen')))).observe(document, { childList: true, subtree: true });

    // tests/core/harness.js sammelt die Prüfungen mit push({ suite, name, fn }). Hier meldet jede zusätzlich Beginn und Ende.
    const { push } = Array.prototype;
    let total = 0;
    Array.prototype.push = function (...items) {
      for (const item of items) {
        if (typeof item?.fn !== 'function' || typeof item.suite !== 'string' || typeof item.name !== 'string') continue;
        const { suite, name, fn } = item;
        const number = ++total;
        item.fn = async () => {
          Array.prototype.push = push; // alle sind gesammelt
          tell('beginnt', { number, total, suite, name });
          try {
            return await fn();
          } finally {
            tell('endet');
          }
        };
      }
      return push.apply(this, items);
    };

    // Testschritt: die Zeile der Testdatei, die zuletzt auf etwas gewartet hat
    const { setTimeout: original } = window;
    let last = '';
    window.setTimeout = function (...args) {
      const limit = Error.stackTraceLimit;
      Error.stackTraceLimit = 50;
      const place = new Error().stack?.match(/tests\/[\w/-]+\.test\.js:\d+/)?.[0];
      Error.stackTraceLimit = limit;
      if (place && place !== last) tell('wartet', (last = place));
      return original.apply(window, args);
    };
  }, MARK);

  const seconds = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
  const printProgress = () => {
    const end = Date.now();
    const describe = ({ test, step }, until) => {
      if (!test) return ['keine, die Seite war noch beim Laden', 'keiner'];
      const state = test.end ? `beendet nach ${seconds(test.end - test.at)}` : `nicht beendet, lief seit ${seconds(until - test.at)}`;
      return [`Nr. ${test.number} von ${test.total}, ${state}: ${test.suite}: ${test.name}`, step ? `${step.place}, ${seconds(until - step.at)} vorher` : 'noch keine Wartestelle erreicht'];
    };
    console.log('\n  Die Testseite ist nicht fertig geworden. Letzter bekannter Stand:');
    if (!now) return console.log('    Die Seite hat sich nie gemeldet.');
    const [test, step] = describe(now, end);
    console.log(`    Zuletzt begonnene Prüfung: ${test}
    Letzter Testschritt:       ${step}
    Seite neu geladen:         ${reloads.length ? `ja, ${reloads.length}-mal, zuletzt vor ${seconds(end - now.at)}` : 'nein'}
    Adresse der Seite:         ${now.url}`);
    for (const [i, before] of reloads.slice(0, 5).entries()) {
      const [lastTest, lastStep] = describe(before, before.until);
      console.log(`    Vor dem ${i + 1}. Neuladen:       ${lastTest}\n                               ${lastStep}`);
    }
    for (const line of other) console.log(`    ${line}`);
  };

  const printTimes = () => {
    if (!now?.tests.length) return console.log('\n  Laufzeiten der Testseite: keine, es hat keine Prüfung begonnen.');
    const { tests } = now;
    const end = Date.now() - now.at; // seit dem Laden der Seite
    const last = tests.at(-1);
    const took = (t) => (t.to ?? Math.max(end, t.from)) - t.from; // eine nicht beendete zählt bis jetzt
    const sum = (list, value) => list.reduce((n, t) => n + value(t), 0);
    const line = (ms, frames, text) => console.log(`    ${seconds(ms).padStart(8)}  ${String(frames).padStart(4)} Rahmen  ${text}`);
    console.log(`\n  Laufzeiten der Testseite in ${BROWSER}: gesamt ${seconds(end)} von höchstens 300 s, ${tests.length} von ${last.total} Prüfungen begonnen`);
    line(tests[0].from, 0, 'Laden bis zur ersten Prüfung');
    line(sum(tests, took), sum(tests, (t) => t.frames), 'alle Prüfungen zusammen');
    if (last.to !== null && last.number === last.total) line(Math.max(0, end - last.to), 0, 'danach: tests/run-logic.mjs und Abschluss');
    console.log('\n  Zeit je Gruppe:');
    const groups = Map.groupBy(tests, (t) => t.suite);
    for (const [suite, list] of [...groups].sort(([, a], [, b]) => sum(b, took) - sum(a, took))) line(sum(list, took), sum(list, (t) => t.frames), `${suite} (${list.length})`);
    console.log('\n  Die 15 langsamsten Prüfungen:');
    for (const t of [...tests].sort((a, b) => took(b) - took(a)).slice(0, 15)) line(took(t), t.frames, `Nr. ${t.number}${t.to === null ? ', NICHT BEENDET' : ''}: ${t.suite}: ${t.name}`);
    console.log('');
  };
  return { printProgress, printTimes };
}

/**
 * Misst, wie lange ein Seitenwechsel der App dauert und ob sie dabei stehen bleibt. Nur Diagnose: Nichts davon zählt als Prüfung.
 * Anlass: In WebKit steht die Testseite rund 19 s, wenn „Fertig“ oder „Spiel abbrechen“ die Adresse mit location.replace ersetzen.
 * Gemessen wird aus einem offenen Spiel heraus, je Art zweimal, auf einer echten Seite und im Rahmen der Oberflächentests.
 */
async function measureNavigation() {
  const KINDS = {
    hash: 'location.hash = …',
    replace: 'location.replace(…)',
    replaceState: 'history.replaceState(…) + hashchange',
    button: 'Taste „Spiel abbrechen“ der App',
  };
  const LIMIT = 150000; // je Messung
  const ms = (value) => (value === null ? 'nie' : `${Math.round(value)} ms`).padStart(9);
  console.log(`\nW. Messung: Seitenwechsel aus einem offenen Spiel in ${BROWSER} (nur Diagnose, keine Prüfung)`);
  console.log('    Ereignis = hashchange, Seite = neue Seite steht, Pause = längster Stillstand der Zeitgeber');
  for (const inFrame of [false, true]) {
    console.log(`\n  ${inFrame ? 'Im Rahmen der Oberflächentests' : 'Auf einer echten Seite'}:`);
    for (const [kind, label] of Object.entries(KINDS)) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      let timer;
      try {
        const page = await ctx.newPage();
        // Für den Rahmen eine leere Seite derselben Adresse: die Fehlerseite des Servers
        if (inFrame) await page.goto(`${BASE}tests/leere-seite`);
        else await openGame(page);
        const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(`keine Antwort nach ${LIMIT / 1000} s`)), LIMIT)));
        const rows = await Promise.race([page.evaluate(measureInPage, { kind, inFrame, app: `${BASE}tests/ui/app.js` }), late]);
        for (const [i, r] of rows.entries()) {
          console.log(`    ${label.padEnd(38)} ${i + 1}. Mal  Ereignis ${ms(r.event)}  Seite ${ms(r.shown)}  Pause ${ms(r.pause)}  Verlauf ${r.history}${r.left ? `  APP VERLASSEN, geöffnet wurde ${r.left}` : ''}`);
        }
      } catch (err) {
        console.log(`    ${label.padEnd(38)} nicht messbar: ${String(err.message).split('\n')[0]}`);
      } finally {
        clearTimeout(timer);
        await ctx.close();
      }
    }
  }
}

/** Läuft im Browser. Liefert je Seitenwechsel die Zeiten in ms ab dem Befehl, null heißt: nicht geschehen. Endet nach 60 s oder wenn die App verschwindet. */
async function measureInPage({ kind, inFrame, app }) {
  const sleep = (time) => new Promise((resolve) => setTimeout(resolve, time));
  async function measure(win) {
    const doc = win.document;
    const main = () => doc.querySelector('#main').firstElementChild;
    /** Löst action aus und beobachtet, bis die Seite route steht, und noch eine Sekunde danach. */
    async function observe(route, action) {
      const r = { event: null, shown: null, pause: 0, left: '', history: '' };
      const before = [main(), win.history.length];
      let unloaded = false;
      const start = performance.now();
      const since = () => performance.now() - start;
      const onHash = () => (r.event ??= since());
      const onUnload = () => (unloaded = true);
      win.addEventListener('hashchange', onHash);
      win.addEventListener('pagehide', onUnload);
      let running = true;
      for (const own of new Set([window, win])) {
        let last = start;
        const tick = () => {
          r.pause = Math.max(r.pause, performance.now() - last);
          last = performance.now();
          if (running) own.setTimeout(tick, 5);
        };
        own.setTimeout(tick, 5);
      }
      action();
      while (r.shown === null && !unloaded && since() < 60000) {
        if (doc.body.dataset.route === route && main() !== before[0]) r.shown = since();
        else await sleep(5);
      }
      await sleep(1000);
      running = false;
      await sleep(20);
      win.removeEventListener('hashchange', onHash);
      win.removeEventListener('pagehide', onUnload);
      r.history = `${before[1]} → ${win.history.length}`;
      if (unloaded) r.left = win.location.href;
      return r;
    }
    const byHash = (hash) => () => (win.location.hash = hash);
    if (kind === 'button') {
      const press = (label) => [...doc.querySelectorAll('.game button')].find((el) => el.innerText.trim() === label && el.getClientRects().length).click();
      press('Menü');
      await sleep(600); // Sperre gegen Doppeltipp
      press('Spiel abbrechen');
      await sleep(600);
      return [await observe('start', () => press('Spiel abbrechen'))];
    }
    const change = {
      hash: byHash,
      // Als eigener Aufruf der App: Den Teil hinter # ergänzt der Browser sonst zur Adresse der Testseite statt zu der der App
      replace: (hash) => () => win.setTimeout(new win.Function('hash', 'location.replace(hash)'), 0, hash),
      replaceState: (hash) => () => {
        win.history.replaceState(null, '', hash);
        win.dispatchEvent(new win.HashChangeEvent('hashchange'));
      },
    }[kind];
    const rows = [await observe('start', change('#/start'))];
    if (rows[0].left) return rows;
    await observe('spiel', byHash('#/spiel'));
    rows.push(await observe('start', change('#/start')));
    return rows;
  }

  const play = (doc) => doc.querySelector('.key--num[data-num="20"]').click();
  if (!inFrame) {
    play(document);
    await sleep(300);
    return measure(window);
  }
  const { withApp, startGame, saved } = await import(app);
  let rows;
  await withApp({}, async (frame) => {
    await startGame(frame);
    play(frame.doc);
    await saved(frame);
    rows = await measure(frame.win);
  });
  return rows;
}

const ROUTES = [
  ['start', 'Start', 'Darts', 'Darts'],
  ['spielen', 'Spielen', 'Neues Spiel', 'Spielen · Darts'],
  ['training', 'Training', 'Training', 'Training · Darts'],
  ['statistik', 'Statistik', 'Statistik', 'Statistik · Darts'],
  ['einstellungen', 'Einstellungen', 'Einstellungen', 'Einstellungen · Darts'],
];

try {
  // ============================================================ W. Messung der Seitenwechsel
  await measureNavigation();

  // ============================================================ T. Testseite
  console.log('\nT. Testseite (tests/index.html): Spiellogik und Oberfläche');
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 } });
    const page = await ctx.newPage();
    const { printProgress, printTimes } = await followTestPage(page);
    await page.goto(`${BASE}tests/index.html`);
    await page.waitForFunction(() => globalThis.TEST_RESULTS, null, { timeout: 300000 }).catch((err) => {
      printProgress();
      printTimes();
      throw err;
    });
    printTimes();
    const results = await page.evaluate(() => globalThis.TEST_RESULTS);
    await check('Testseite ist vollständig gelaufen (Spiellogik, Oberfläche, bestehende Prüfungen)', async () => {
      assert(results.length >= 150, `nur ${results.length} Prüfungen`);
      assert(results.some((r) => r.suite.startsWith('Oberfläche')), 'Oberflächentests fehlen');
    });
    for (const r of results) {
      await check(`${r.suite}: ${r.name}`, async () => assert(r.ok, r.message));
    }
    await ctx.close();
  }

  // ============================================================ A. Navigation (Desktop)
  console.log('\nA. Navigation und Seiten (Desktop 1440x900)');
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    watch(page, 'A');
    await page.goto(BASE);
    await page.waitForSelector('[data-page-title]');

    await check('Start: Adresse wird zu #/start, Titel und Überschrift stimmen', async () => {
      assert(page.url().endsWith('#/start'), page.url());
      eq(await page.title(), 'Darts', 'Titel');
      eq(await page.locator('h1').innerText(), 'Darts', 'h1');
    });

    await check('Navigation: fünf Punkte in der richtigen Reihenfolge', async () => {
      eq(await page.locator('.nav__link .nav__label').allInnerTexts(), ['Start', 'Spielen', 'Training', 'Statistik', 'Einstellungen'], 'Beschriftungen');
      eq(await page.locator('.nav__link[aria-current="page"]').allInnerTexts(), ['Start'], 'aktiver Punkt');
    });

    for (const [id, label, h1, title] of ROUTES) {
      await check(`Klick auf "${label}": Adresse, Titel, Überschrift, aktiver Punkt, Fokus`, async () => {
        const wasHere = page.url().endsWith(`#/${id}`);
        await page.locator(`.nav__link[data-route="${id}"]`).click();
        await page.waitForFunction((hash) => location.hash === hash, `#/${id}`);
        await page.waitForFunction((t) => document.querySelector('h1')?.innerText === t, h1);
        await page.waitForTimeout(60);
        eq(await page.title(), title, 'Titel');
        eq(await page.locator('h1').innerText(), h1, 'h1');
        eq(await page.locator('.nav__link[aria-current="page"]').allInnerTexts(), [label], 'aktiver Punkt');
        if (!wasHere) eq(await page.evaluate(() => document.activeElement?.matches('[data-page-title]')), true, 'Fokus auf Überschrift');
        eq(await page.locator('.page').count(), 1, 'genau eine Seite im Inhaltsbereich');
      });
    }

    await check('Unbekannte Adresse: Seite "nicht gefunden", kein aktiver Navigationspunkt', async () => {
      await page.goto(`${BASE}#/gibtsnicht`);
      await page.waitForSelector('[data-page-title]');
      eq(await page.locator('h1').innerText(), 'Seite nicht gefunden', 'h1');
      eq(await page.locator('.nav__link[aria-current="page"]').count(), 0, 'aktive Punkte');
      await page.getByRole('link', { name: 'Zur Startseite' }).click();
      await page.waitForFunction(() => location.hash === '#/start');
    });

    await check('Ungültige Adresse mit kaputter Kodierung stürzt nicht ab', async () => {
      await page.goto(`${BASE}#/%E0%A4%A`);
      await page.waitForSelector('[data-page-title]');
      eq(await page.locator('h1').innerText(), 'Seite nicht gefunden', 'h1');
    });

    await check('Ungültige Route wie "constructor" oder "__proto__" wird als unbekannt behandelt', async () => {
      for (const bad of ['constructor', '__proto__', 'toString']) {
        await page.goto(`${BASE}#/${bad}`);
        await page.waitForSelector('[data-page-title]');
        eq(await page.locator('h1').innerText(), 'Seite nicht gefunden', `h1 bei ${bad}`);
      }
    });

    await check('Zurück/Vor im Browser funktioniert', async () => {
      await page.goto(`${BASE}#/start`);
      await page.waitForSelector('[data-page-title]');
      await page.locator('.nav__link[data-route="training"]').click();
      await page.waitForFunction(() => location.hash === '#/training');
      await page.locator('.nav__link[data-route="statistik"]').click();
      await page.waitForFunction(() => location.hash === '#/statistik');
      await page.goBack();
      await page.waitForFunction(() => location.hash === '#/training');
      eq(await page.locator('h1').innerText(), 'Training', 'h1 nach Zurück');
      await page.goForward();
      await page.waitForFunction(() => location.hash === '#/statistik');
      eq(await page.locator('h1').innerText(), 'Statistik', 'h1 nach Vor');
    });

    await check('Schnelles Hin-und-her-Klicken endet auf der zuletzt gewählten Seite', async () => {
      await page.goto(`${BASE}#/start`);
      await page.waitForSelector('[data-page-title]');
      for (const id of ['spielen', 'training', 'statistik', 'einstellungen', 'start', 'training']) {
        await page.evaluate((r) => {
          location.hash = `#/${r}`;
        }, id);
      }
      await page.waitForTimeout(300);
      eq(await page.locator('h1').innerText(), 'Training', 'h1');
      eq(await page.locator('.page').count(), 1, 'Anzahl Seiten');
      eq(await page.locator('.nav__link[aria-current="page"]').allInnerTexts(), ['Training'], 'aktiver Punkt');
    });

    await check('Design-Vorschau: 14 Farbfelder (inkl. Checkout-Orange), Navigation markiert "Einstellungen", Zurück-Link', async () => {
      await page.goto(`${BASE}#/einstellungen`);
      await page.waitForSelector('[data-page-title]');
      await page.getByRole('link', { name: /Design-Vorschau/ }).click();
      await page.waitForFunction(() => location.hash === '#/design');
      await page.waitForSelector('.swatch');
      eq(await page.locator('.swatch').count(), 14, 'Farbfelder');
      eq(await page.locator('.nav__link[aria-current="page"]').allInnerTexts(), ['Einstellungen'], 'aktiver Punkt');
      const firstValue = await page.locator('.swatch__meta').first().innerText();
      assert(/#f2f3f5/i.test(firstValue), `Farbwert fehlt: ${firstValue}`);
      await page.locator('.back-link').click();
      await page.waitForFunction(() => location.hash === '#/einstellungen');
    });

    await check('Tastatur: Skip-Link ist erster Tab-Stopp, Navigation erreichbar, Fokusring sichtbar', async () => {
      await page.goto('about:blank');
      await page.goto(`${BASE}#/start`);
      await page.waitForSelector('[data-page-title]');
      await page.keyboard.press('Tab');
      eq(await page.evaluate(() => document.activeElement?.className), 'skip-link', 'erster Fokus');
      let reachedNav = false;
      for (let i = 0; i < 12 && !reachedNav; i++) {
        await page.keyboard.press('Tab');
        reachedNav = await page.evaluate(() => document.activeElement?.classList.contains('nav__link'));
      }
      assert(reachedNav, 'Navigation per Tab nicht erreichbar');
      const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineWidth);
      eq(outline, '3px', 'Fokusring');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(80);
      assert(page.url().includes('#/'), 'Enter auf Navigationspunkt ohne Wirkung');
    });

    await check('Seitenwechsel per Tastatur (Enter auf Navigationspunkt)', async () => {
      await page.goto(`${BASE}#/start`);
      await page.waitForSelector('[data-page-title]');
      await page.locator('.nav__link[data-route="statistik"]').focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => location.hash === '#/statistik');
      await page.waitForFunction(() => document.querySelector('h1')?.innerText === 'Statistik');
    });

    await check('Hilfsfunktion h(): Text wird nie als HTML ausgewertet, Ereignisse und Attribute funktionieren', async () => {
      const result = await page.evaluate(async () => {
        const { h } = await import('./js/ui/dom.js');
        let clicks = 0;
        const el = h('div', { class: 'x', 'data-a': 1, hidden: true, onClick: () => clicks++, nichts: null, nein: false }, '<img src=x onerror="window.pwned=1">', [null, ['a', ['b']], 0]);
        el.click();
        return { html: el.innerHTML, imgs: el.querySelectorAll('img').length, pwned: window.pwned ?? null, cls: el.className, attr: el.getAttribute('data-a'), hidden: el.hasAttribute('hidden'), clicks, text: el.textContent, hasNichts: el.hasAttribute('nichts'), hasNein: el.hasAttribute('nein') };
      });
      eq(result.imgs, 0, 'eingeschleuste Elemente');
      eq(result.pwned, null, 'ausgeführter Code');
      eq(result.cls, 'x', 'Klasse');
      eq(result.attr, '1', 'Attribut');
      eq(result.hidden, true, 'boolesches Attribut');
      eq(result.clicks, 1, 'Klick-Ereignis');
      eq(result.hasNichts || result.hasNein, false, 'null/false setzt kein Attribut');
      assert(result.text.endsWith('ab0'), `Kindelemente: ${result.text}`);
    });

    await ctx.close();
  }

  // ============================================================ B. Layouts
  console.log('\nB. Layouts je Gerät (Navigation, Tippflächen, kein seitliches Überlaufen)');
  const VIEWPORTS = [
    { name: 'iPhone hoch 390x844', w: 390, h: 844, mobile: true, mode: 'tabbar' },
    { name: 'iPhone klein 320x568', w: 320, h: 568, mobile: true, mode: 'tabbar' },
    { name: 'iPhone quer 844x390', w: 844, h: 390, mobile: true, mode: 'tabbar-low' },
    { name: 'iPhone SE 375x667', w: 375, h: 667, mobile: true, mode: 'tabbar' },
    { name: 'iPhone Pro Max 430x932', w: 430, h: 932, mobile: true, mode: 'tabbar' },
    { name: 'iPad hoch 820x1180', w: 820, h: 1180, mobile: true, mode: 'tabbar' },
    { name: 'iPad Pro hoch 1024x1366', w: 1024, h: 1366, mobile: true, mode: 'tabbar' },
    { name: 'iPad quer 1180x820', w: 1180, h: 820, mobile: true, mode: 'sidebar' },
    { name: 'iPad quer 1024x768', w: 1024, h: 768, mobile: true, mode: 'sidebar' },
    { name: 'PC schmal 600x800', w: 600, h: 800, mobile: false, mode: 'tabbar' },
    { name: 'PC 1440x900', w: 1440, h: 900, mobile: false, mode: 'sidebar' },
    { name: 'PC groß 1920x1080', w: 1920, h: 1080, mobile: false, mode: 'sidebar' },
  ];
  const ALL_ROUTES = ['start', 'spielen', 'training', 'statistik', 'einstellungen', 'erscheinungsbild', 'schnellwahl', 'design'];

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.mobile ? 2 : 1, isMobile: vp.mobile, hasTouch: vp.mobile });
    const page = await ctx.newPage();
    watch(page, vp.name);
    await page.goto(`${BASE}#/start`);
    await page.waitForSelector('[data-page-title]');

    await check(`${vp.name}: Navigation als ${vp.mode.startsWith('tabbar') ? 'Tab-Leiste unten' : 'Seitenleiste links'}`, async () => {
      const n = await page.locator('#nav').boundingBox();
      const brandVisible = await page.locator('.nav__brand').isVisible();
      if (vp.mode.startsWith('tabbar')) {
        assert(Math.abs(n.y + n.height - vp.h) < 1.5, `Leiste endet nicht am unteren Rand (${n.y + n.height} von ${vp.h})`);
        eq(Math.round(n.width), vp.w, 'Breite der Leiste');
        eq(brandVisible, false, 'Markenname sichtbar');
        const expectedH = vp.mode === 'tabbar-low' ? 44 : 50;
        assert(Math.abs(n.height - expectedH) <= 2, `Höhe der Leiste ${n.height}, erwartet ${expectedH}`);
      } else {
        eq(Math.round(n.x), 0, 'x');
        eq(Math.round(n.width), 248, 'Breite der Seitenleiste');
        eq(Math.round(n.height), vp.h, 'Höhe der Seitenleiste');
        eq(brandVisible, true, 'Markenname sichtbar');
      }
    });

    if (vp.mode === 'tabbar' && vp.w >= 360) {
      await check(`${vp.name}: Beschriftungen der Tab-Leiste vollständig lesbar (nicht abgeschnitten)`, async () => {
        const cut = await page.evaluate(() => [...document.querySelectorAll('.nav__label')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
        eq(cut, [], 'abgeschnitten');
      });
    }

    await check(`${vp.name}: Navigationspunkte mindestens 44 px breit und 44 px hoch`, async () => {
      for (const box of await Promise.all((await page.locator('.nav__link').all()).map((l) => l.boundingBox()))) {
        assert(box.height >= 44 && box.width >= 44, `zu klein: ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
    });

    await check(`${vp.name}: alle Seiten ohne seitliches Überlaufen, Inhalt erreichbar`, async () => {
      for (const id of ALL_ROUTES) {
        await page.evaluate((r) => {
          location.hash = `#/${r}`;
        }, id);
        // Erst messen, wenn diese Seite angezeigt wird und ihre Einblend-Animation wirklich beendet ist
        await page.waitForFunction((r) => document.body.dataset.route === r && document.getAnimations().every((a) => a.playState === 'finished'), id);
        const m = await page.evaluate(() => {
          const main = document.getElementById('main');
          return { docW: document.documentElement.scrollWidth, innerW: innerWidth, mainSW: main.scrollWidth, mainCW: main.clientWidth, h1: !!document.querySelector('h1') };
        });
        assert(m.docW <= m.innerW, `${id}: Dokument breiter als Fenster (${m.docW} > ${m.innerW})`);
        assert(m.mainSW <= m.mainCW, `${id}: Inhalt läuft seitlich über (${m.mainSW} > ${m.mainCW})`);
        assert(m.h1, `${id}: keine Überschrift`);
        if (SHOTS) await page.screenshot({ path: join(SHOTS, `${vp.name.replace(/[^a-z0-9]+/gi, '_')}__${id}.png`) });
      }
    });

    await check(`${vp.name}: Listenzeilen ohne Überlappung von Bezeichnung und Wert (Einstellungen)`, async () => {
      await page.evaluate(() => {
        location.hash = '#/einstellungen';
      });
      await page.waitForSelector('.list__value');
      const over = await page.evaluate(() =>
        [...document.querySelectorAll('.list__row')]
          .filter((r) => {
            const a = r.querySelector('.list__main')?.getBoundingClientRect();
            const v = r.querySelector('.list__value')?.getBoundingClientRect();
            return a && v && v.width > 0 && a.right > v.left + 1;
          })
          .map((r) => r.innerText.replace(/\n/g, ' | ')),
      );
      eq(over, [], 'überlappende Zeilen');
    });

    await check(`${vp.name}: Hauptaktion und Buttons mindestens 48 px hoch`, async () => {
      await page.evaluate(() => {
        location.hash = '#/start';
      });
      await page.waitForTimeout(300);
      const btn = await page.locator('.page').getByRole('link', { name: 'Neues Spiel' }).boundingBox();
      assert(btn.height >= 56 - 1, `Neues Spiel nur ${btn.height}px hoch`);
      await page.evaluate(() => {
        location.hash = '#/design';
      });
      await page.waitForTimeout(300);
      for (const b of await page.locator('.btn:not(.btn--sm)').all()) {
        const box = await b.boundingBox();
        assert(box.height >= 47.5, `Button nur ${box.height}px hoch`);
      }
    });

    await check(`${vp.name}: Inhalt scrollt, Navigation bleibt sichtbar`, async () => {
      await page.evaluate(() => {
        location.hash = '#/design';
      });
      await page.waitForTimeout(300);
      const before = await page.locator('#nav').boundingBox();
      await page.evaluate(() => {
        document.getElementById('main').scrollTop = 600;
      });
      const after = await page.locator('#nav').boundingBox();
      eq(JSON.stringify(after), JSON.stringify(before), 'Position der Navigation');
      assert(await page.evaluate(() => document.getElementById('main').scrollTop > 0), 'Inhalt scrollt nicht');
      assert(await page.evaluate(() => document.documentElement.scrollTop === 0 && document.body.scrollTop === 0), 'Dokument scrollt statt Inhaltsbereich');
    });

    await ctx.close();
  }

  // ============================================================ C. PWA
  console.log(`\nC. PWA: Manifest, Installierbarkeit, Service Worker, Offline${isChromium ? '' : ' – nur in Chromium, übersprungen'}`);
  if (isChromium) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    watch(page, 'C');
    await page.goto(BASE);
    await page.waitForSelector('[data-page-title]');
    await page.evaluate(() => navigator.serviceWorker.ready);

    const swSource = readFileSync(join(ROOT, 'service-worker.js'), 'utf8');
    const precacheCount = [...swSource.matchAll(/^\s*'(\.\/[^']*)',?\s*$/gm)].length;
    const version = readFileSync(join(ROOT, 'version.js'), 'utf8').match(/version:\s*'([^']+)'/)[1];

    await check('Service Worker ist aktiv und steuert die Seite (nach erstem Laden)', async () => {
      await page.reload();
      await page.waitForSelector('[data-page-title]');
      eq(await page.evaluate(() => !!navigator.serviceWorker.controller), true, 'Controller');
    });

    await check(`Cache "darts-shell-${version}" enthält alle ${precacheCount} Dateien`, async () => {
      const info = await page.evaluate(async () => {
        const names = await caches.keys();
        const out = {};
        for (const n of names) out[n] = (await (await caches.open(n)).keys()).length;
        return out;
      });
      eq(info, { [`darts-shell-${version}`]: precacheCount }, 'Caches');
    });

    await check('Manifest wird mit richtigem Dateityp ausgeliefert', async () => {
      const r = await ctx.request.get(`${BASE}manifest.webmanifest`);
      assert(r.ok(), `Status ${r.status()}`);
      assert((r.headers()['content-type'] || '').includes('manifest+json'), r.headers()['content-type']);
      const js = await ctx.request.get(`${BASE}js/app.js`);
      assert((js.headers()['content-type'] || '').includes('text/javascript'), js.headers()['content-type']);
    });

    await check('Chrome meldet keine Installationsfehler (Manifest, Icons, Service Worker)', async () => {
      const cdp = await ctx.newCDPSession(page);
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
      eq(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito'), [], 'Installationsfehler'); // Test-Browser läuft im Inkognito-Modus: das ist kein App-Fehler
      const { errors } = await cdp.send('Page.getAppManifest');
      eq(errors.map((e) => e.message), [], 'Manifest-Meldungen');
    });

    await check('Einstellungen zeigen Version, Entwicklungsstand und "Bereit" für den Offline-Betrieb', async () => {
      await page.goto(`${BASE}#/einstellungen`);
      await page.waitForSelector('[data-page-title]');
      await page.waitForFunction(() => document.querySelector('[data-value="offline"]')?.textContent === 'Bereit');
      const text = await page.locator('.page').innerText();
      assert(text.includes(version), 'Version fehlt');
      assert(text.includes('Phase 3 – Spielbildschirm'), 'Entwicklungsstand fehlt');
      eq(await page.locator('[data-value="online"]').innerText(), 'Online', 'Verbindung');
      eq(await page.locator('[data-value="installed"]').innerText(), 'Nein, im Browser', 'Installation');
    });

    await check('Offline: Seite lädt neu, Navigation und Seitenwechsel funktionieren', async () => {
      await ctx.setOffline(true);
      await page.goto(`${BASE}#/start`);
      await page.reload();
      await page.waitForSelector('[data-page-title]');
      eq(await page.locator('.nav__link').count(), 5, 'Navigationspunkte');
      await page.locator('.nav__link[data-route="einstellungen"]').click();
      await page.waitForFunction(() => location.hash === '#/einstellungen');
      // Beweis, dass wirklich kein Netz da ist (navigator.onLine meldet nach einem Neuladen in Playwright nicht zuverlässig)
      eq(await page.evaluate(() => fetch(`./nicht-im-cache-${Math.random()}.txt`).then((r) => (r.status === 503 ? 'kein Netz' : `erreichbar (${r.status})`), () => 'kein Netz')), 'kein Netz', 'Netzwerk (Service Worker antwortet offline mit 503)');
      await page.getByRole('link', { name: /Design-Vorschau/ }).click(); // lädt ein bisher ungeladenes Modul aus dem Cache
      await page.waitForSelector('.swatch');
      eq(await page.locator('.swatch').count(), 14, 'Farbfelder offline');
      await ctx.setOffline(false);
    });

    await ctx.close();
  }

  // ============================================================ D. Update-Ablauf
  console.log(`\nD. Update-Ablauf (neue Version erscheint, wird angeboten und übernommen)${isChromium ? '' : ' – nur in Chromium, übersprungen'}`);
  if (isChromium) {
    const tmp = mkdtempSync(join(tmpdir(), 'darts-update-'));
    cpSync(ROOT, tmp, { recursive: true, filter: (src) => !/[\\/](node_modules|\.git)([\\/]|$)/.test(src) });
    const updPort = 8766;
    const updServer = await startServer(tmp, updPort);
    const url = `http://localhost:${updPort}/`;
    // Wann hat zuletzt jemand nach einer neuen Version gesucht? Jede Suche holt service-worker.js, das steht in der Ausgabe des Servers.
    let lastSearch = 0;
    updServer.stderr.on('data', (chunk) => {
      if (chunk.includes('GET /service-worker.js')) lastSearch = Date.now();
    });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    watch(page, 'D');
    /**
     * Liefert eine neue Version aus: Versionsnummer und Titel der Startseite ändern sich, dazu beliebige weitere Dateien.
     * `run` führt eine Funktion in dem Tab aus, der danach nach dem Update sucht.
     */
    const deliver = async (version, hero, run = (fn) => page.evaluate(fn), more = {}) => {
      // Der lokale Server vergleicht Änderungszeiten sekundengenau: kurz warten, damit die Änderung sicher als neu erkannt wird
      await new Promise((r) => setTimeout(r, 1500));
      // Chromium sucht nach jedem Laden einmal von selbst. Erst wenn diese Suche begonnen hat und beendet ist, kommt die neue Version:
      // Sonst schließt sich die Suche des Tests der alten an und erfährt nichts von der neuen Version.
      const loaded = await run(() => performance.timeOrigin);
      const end = Date.now() + 15000;
      while (lastSearch < loaded && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
      // Sucht der Browser gar nicht von selbst, gibt es auch keine Überschneidung. Das Update muss danach trotzdem angeboten werden.
      if (lastSearch < loaded) console.log(`  Hinweis: Auslieferung ${version} ohne eigene Update-Suche des Browsers`);
      const idle = await run(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration.update(); // schließt sich einer laufenden Suche an und endet mit ihr
        return !registration.installing && !registration.waiting;
      });
      assert(idle, `Auslieferung ${version}: Es wartet schon eine andere Version`);
      // Erst vollständig daneben schreiben, dann umbenennen: Niemand liest eine leere oder halbe Datei. version.js zuletzt, denn sie löst das Update aus.
      const change = (file, from, to) => {
        const old = readFileSync(join(tmp, file), 'utf8');
        const text = old.replace(from, to);
        assert(text !== old, `Auslieferung ${version}: ${file} unverändert`);
        return [file, text];
      };
      const files = [...Object.entries(more), change('js/texts/de.js', /heroTitle: '[^']+'/, `heroTitle: '${hero}'`), change('version.js', /version: '[^']+'/, `version: '${version}'`)];
      for (const [file, text] of files) writeFileSync(join(tmp, `${file}.neu`), text);
      for (const [file] of files) renameSync(join(tmp, `${file}.neu`), join(tmp, file));
    };
    try {
      await page.goto(url);
      await page.waitForSelector('[data-page-title]');
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload();
      await page.waitForSelector('[data-page-title]');

      /** Wechselt die Seite und wartet, bis wirklich sie zu sehen ist: Eine Überschrift hat auch die Seite davor. */
      const go = async (route, selector = '[data-page-title]') => {
        await page.evaluate((hash) => (location.hash = hash), `#/${route}`);
        await page.waitForFunction((r) => document.body.dataset.route === r, route);
        await page.waitForSelector(selector);
      };
      await check('Alte Version läuft weiter, bis das Update bestätigt wird (kein automatischer Wechsel)', async () => {
        await deliver('9.9.9', 'NEUE VERSION');
        await page.goto(`${url}#/einstellungen`);
        await page.waitForSelector('[data-page-title]');
        // Die App kann das Update schon von selbst gefunden haben (Prüfung beim Seitenaufruf); dann gibt es den Knopf nicht mehr
        await page.getByRole('button', { name: 'Nach Update suchen' }).click({ timeout: 3000 }).catch(() => {});
        await page.waitForSelector('.toast', { timeout: 8000 }).catch(async (e) => {
          throw new Error('kein Hinweis; Zustand: ' + (await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return JSON.stringify({ w: r?.waiting?.state, i: r?.installing?.state, caches: await caches.keys(), btn: document.body.innerText.slice(0, 300) }); })) + ' | ' + problems.slice(-3).join(' | '));
        });
        assert((await page.locator('.toast').innerText()).includes('neue Version'), 'Hinweistext');
        assert((await page.locator('.page').innerText()).includes(APP_VERSION), `Version sollte noch ${APP_VERSION} sein`);
        eq(await page.getByRole('button', { name: 'Jetzt aktualisieren', exact: true }).count(), 1, 'Update-Knopf in Einstellungen');
      });

      await check('Nach "Aktualisieren": neue Version aktiv, alter Cache gelöscht, Datenbereich unberührt', async () => {
        await page.evaluate(() => localStorage.setItem('darts-test-marker', 'bleibt'));
        await page.getByRole('button', { name: 'Aktualisieren', exact: true }).click();
        await page.waitForFunction(() => document.querySelector('.page')?.innerText.includes('9.9.9'), null, { timeout: 8000 });
        await go('start');
        assert((await page.locator('.page').innerText()).includes('NEUE VERSION'), 'neuer Text fehlt');
        const caches_ = await page.evaluate(() => caches.keys());
        eq(caches_, ['darts-shell-9.9.9'], 'Caches');
        eq(await page.evaluate(() => localStorage.getItem('darts-test-marker')), 'bleibt', 'lokale Daten');
      });

      // ---------- Update während eines Spiels ----------
      let dialogs = 0; // Rückfragen des Browsers
      page.on('dialog', (d) => {
        dialogs++;
        d.accept();
      });
      /** Spielt das Match im Spielzustand zu Ende. Das Ergebnis wird danach über die Oberfläche geschlossen. */
      const playToEnd = async () => {
        const { matchStore } = await import('./js/state/match.js');
        const codes = 'T20 T20 T20 T20 T20 T20 T20 T19 D12'.split(' ');
        matchStore.undo();
        while (matchStore.getView().phase !== 'matchFinished') {
          if (matchStore.getView().phase === 'legFinished') matchStore.startNextLeg();
          for (let i = 0; matchStore.getView().phase === 'playing'; ) matchStore.throwDart(matchStore.getView().activePlayerId === 'player-1' ? codes[i++] : 'MISS');
        }
      };
      const finishMatch = () => page.evaluate(playToEnd);
      const startWithDart = async () => {
        await go('spielen', '.action-bar');
        await pressStart(page);
        await page.waitForSelector('.game .key--num');
        await page.locator('.key--num').nth(19).click(); // S20
      };
      const findUpdate = async () => {
        await go('einstellungen');
        await page.getByRole('button', { name: 'Nach Update suchen' }).click({ timeout: 3000 }).catch(() => {});
        await page.getByRole('button', { name: 'Jetzt aktualisieren' }).waitFor({ timeout: 8000 }).catch(async (e) => {
          throw new Error(`Update nicht angeboten; Anzeige: ${JSON.stringify(await page.locator('.page [aria-live]').allInnerTexts())} | ${problems.slice(-1).join()} | ${String(e.message).split('\n')[0]}`);
        });
      };

      await check('Update während eines Spiels: im Spiel kein Hinweis, alle Seiten vorgeladen, Einstellungen fragen nach, Abbrechen behält das Spiel', async () => {
        await startWithDart();
        await page.evaluate(() => (window.sameDocument = true));
        await deliver('9.9.10', 'ZWEITE VERSION');
        await findUpdate();
        eq(await page.locator('.toast').count(), 1, 'Hinweis außerhalb des Spiels: Es ist pausiert und gespeichert');
        const pages = () => new Set(performance.getEntriesByType('resource').map((r) => r.name.match(/ui\/pages\/(\w+)\.js/)?.[1]).filter(Boolean)).size === 9;
        await page.waitForFunction(pages);
        await page.getByRole('button', { name: 'Jetzt aktualisieren' }).click();
        eq(await page.locator('.start-ask__title').innerText(), 'Aktualisieren?', 'Abfrage');
        await page.getByRole('button', { name: 'Abbrechen' }).click();
        eq(await page.evaluate(() => caches.keys()).then((names) => names.length), 2, 'Die neue Version wartet noch');
        await go('spiel', '.game .key--num');
        eq([await page.locator('.pcard__rest').allInnerTexts(), await page.locator('.toast').count()], [['481', '501'], 0], 'Spiel, kein Hinweis');
      });

      await check('Zweiter Tab aktualisiert: Das Spiel bleibt, alle Seiten zeigen weiter die alte Version, erst nach "Fertig" kommt die neue', async () => {
        const second = await ctx.newPage();
        watch(second, 'D, zweiter Tab');
        await second.goto(`${url}#/einstellungen`);
        await second.waitForSelector('.toast');
        await second.waitForFunction(() => document.querySelector('h1')?.innerText === 'Schon geöffnet'); // nur ein Fenster darf speichern
        await second.locator('.toast').getByRole('button', { name: 'Aktualisieren' }).click();
        await second.waitForFunction(() => globalThis.DARTS_APP?.version === '9.9.10', null, { timeout: 8000 });
        await second.waitForFunction(async () => (await caches.keys()).join() === 'darts-shell-9.9.10');
        await page.waitForTimeout(500);
        eq([await page.evaluate(() => window.sameDocument === true), await page.locator('.pcard__rest').allInnerTexts()], [true, ['481', '501']], 'erster Tab');
        // Ein gespeichertes Spiel hielte die neue Version nach dem Verlassen nicht mehr auf, ein noch offenes Ergebnis schon
        await finishMatch();
        for (const route of ['start', 'training', 'statistik', 'einstellungen', 'design', 'erscheinungsbild', 'schnellwahl', 'spielen']) {
          await go(route);
          const text = await page.locator('.page').innerText();
          assert(!/ZWEITE VERSION|9\.9\.10|schiefgelaufen/.test(text), `${route}: Teile der neuen Version oder Fehler`);
          if (route === 'start') assert(text.includes('NEUE VERSION'), 'Startseite der laufenden Version');
          if (route === 'einstellungen') assert(text.includes('9.9.9'), 'laufende Version');
        }
        await go('spiel', '.result');
        eq([await page.locator('.result__title').innerText(), await page.locator('.toast').count(), await page.evaluate(() => window.sameDocument === true)], ['Du gewinnst das Match', 1, true], 'Matchende: Ergebnis bleibt stehen, Hinweis erscheint');
        await second.close(); // sonst übernimmt es beim Neuladen des ersten
        await page.getByRole('button', { name: 'Fertig' }).click();
        await page.waitForFunction(() => window.sameDocument === undefined && document.querySelector('h1')?.innerText === 'Neues Spiel', null, { timeout: 8000 });
        await go('start');
        assert((await page.locator('.page').innerText()).includes('ZWEITE VERSION'), 'neue Version nach Fertig');
        eq([await page.locator('.toast').count(), dialogs], [0, 0], 'Hinweise und Rückfragen');
      });

      await check('Bestätigtes Update in den Einstellungen: keine zweite Rückfrage des Browsers, das Spiel geht in der neuen Version weiter', async () => {
        await startWithDart();
        await deliver('9.9.11', 'DRITTE VERSION');
        await findUpdate();
        await page.getByRole('button', { name: 'Jetzt aktualisieren' }).click();
        await page.waitForTimeout(600); // Sperre gegen Doppeltipp
        await page.locator('.start-ask').getByRole('button', { name: 'Aktualisieren' }).click();
        await page.waitForFunction(() => document.querySelector('.page')?.innerText.includes('9.9.11'), null, { timeout: 8000 });
        await go('start');
        eq([await page.locator('.open-game__player').allInnerTexts().then((all) => all.map((x) => x.replace(/\s+/g, ' '))), dialogs], [['Du Legs 0 Rest 481', 'Gast Legs 0 Rest 501'], 0], 'offenes Spiel und Rückfragen');
        await page.getByRole('link', { name: 'Fortsetzen' }).click();
        await page.waitForSelector('.game .key--num');
        eq([await page.locator('.pcard__rest').allInnerTexts(), await page.locator('.turn__slot strong').allInnerTexts()], [['481', '501'], ['S20', '–', '–']], 'Spiel');
      });

      await check('Zweiter Tab aktualisiert während eines Spiels: im Spiel bleibt alles, nach "Verlassen" kommt die neue Version, das Spiel geht dort ohne Rückfrage weiter', async () => {
        await page.evaluate(() => (window.sameDocument = true));
        await deliver('9.9.115', 'VIERTE VERSION');
        const second = await ctx.newPage();
        watch(second, 'D, zweiter Tab');
        await second.goto(`${url}#/start`);
        await second.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => void r.update()));
        await second.locator('.toast').getByRole('button', { name: 'Aktualisieren' }).click({ timeout: 8000 });
        await second.waitForFunction(() => globalThis.DARTS_APP?.version === '9.9.115', null, { timeout: 8000 });
        await page.locator('.key--num').nth(4).click(); // S5
        await page.waitForTimeout(500);
        eq([await page.evaluate(() => window.sameDocument === true), await page.locator('.pcard__rest').allInnerTexts()], [true, ['476', '501']], 'im Spiel');
        await second.close(); // sonst übernimmt es beim Neuladen des ersten
        await page.getByRole('link', { name: 'Verlassen' }).click();
        await page.waitForFunction(() => window.sameDocument === undefined && globalThis.DARTS_APP?.version === '9.9.115' && document.querySelector('.open-game'), null, { timeout: 8000 });
        await go('start');
        await page.getByRole('link', { name: 'Fortsetzen' }).click();
        await page.waitForSelector('.game .key--num');
        eq([await page.locator('.pcard__rest').allInnerTexts(), await page.locator('.turn__slot strong').allInnerTexts(), dialogs], [['476', '501'], ['S20', 'S5', '–'], 0], 'Spiel');
      });

      await check('Eingefrorener Tab mit Spiel, zweiter Tab aktualisiert: danach keine Seite aus der neuen Version, nach "Fertig" kommt sie', async () => {
        // Der Ordner ist durch die Prüfungen davor schon weiter: zurück auf die echte Version, das neue Profil kennt noch keine andere
        for (const file of ['version.js', 'js/texts/de.js']) cpSync(join(ROOT, file), join(tmp, file));
        const own = await openOwnBrowser('D, eigener Browser');
        try {
          // 1. Zwei Tabs mit der aktuellen Version, beide vom Service Worker bedient
          const openTab = async (route) => {
            const tab = await own.open(`${url}#/${route}`);
            await tab.until(() => navigator.serviceWorker.getRegistration().then((r) => r?.active?.state === 'activated'));
            const loaded = () => !window.oldDocument && document.readyState === 'complete' && document.querySelector('[data-page-title]');
            await tab.until(loaded); // erst fertig laden, sonst bricht das Neuladen Anfragen ab
            await tab.run(() => ((window.oldDocument = true), void setTimeout(() => location.reload())));
            await tab.until(loaded);
            await tab.until(() => navigator.serviceWorker.controller);
            return tab;
          };
          const game = await openTab('start'); // zuerst: Nur das erste Fenster darf spielen
          const other = await openTab('einstellungen');
          const versions = [];
          for (const tab of [game, other]) versions.push(await tab.run(async () => [globalThis.DARTS_APP.version, (await caches.keys()).join()]));
          eq(versions, Array(2).fill([APP_VERSION, `darts-shell-${APP_VERSION}`]), 'Version beider Tabs vor dem Update');

          // 2. Spiel mit einem Dart im ersten Tab
          const show = async (route, selector = '[data-page-title]') => {
            await game.run((hash) => void (location.hash = hash), `#/${route}`);
            await game.until(([r, s]) => document.body.dataset.route === r && document.querySelector(s), [route, selector]);
          };
          await show('spielen', '.action-bar');
          await game.run(() => [...document.querySelectorAll('a')].find((el) => el.innerText.includes('Spiel starten')).click());
          await game.until(() => document.querySelectorAll('.game .key--num').length === 20);
          await game.run(() => document.querySelectorAll('.key--num')[19].click()); // S20
          await game.until(() => document.querySelector('.pcard__rest').innerText === '481');
          await game.run(() => {
            window.sameDocument = true;
            window.ticks = 0;
            window.states = [];
            setInterval(() => window.ticks++, 50);
            for (const type of ['freeze', 'resume']) document.addEventListener(type, () => window.states.push(type));
          });
          await game.until(() => window.ticks > 3); // der Zähler läuft wirklich
          const match = () => game.run(async () => JSON.stringify((await import('./js/state/match.js')).matchStore.getView()));
          const matchBefore = await match();

          // 3. und 4. Einfrieren und nachweisen: verborgen, Ereignis "freeze" gemeldet, Zähler steht
          await game.send('Page.setWebLifecycleState', { state: 'frozen' });
          const probe = () => game.run(() => [document.visibilityState, window.states.join(), window.ticks]);
          await new Promise((r) => setTimeout(r, 300));
          const frozen = await probe();
          await new Promise((r) => setTimeout(r, 1000));
          eq([frozen.slice(0, 2), await probe()], [['hidden', 'freeze'], frozen], 'Voraussetzung: Tab ist eingefroren (Sichtbarkeit, Ereignisse, Takte)');

          // 5. Erst jetzt die neue Version ausliefern und im zweiten Tab übernehmen
          // Jede Seite der neuen Version meldet sich, sobald sie geladen wird
          const pageFiles = readdirSync(join(tmp, 'js/ui/pages'));
          eq(pageFiles.length, 9, 'Seiten der App');
          const marked = pageFiles.map((name) => `js/ui/pages/${name}`).map((file) => [file, `${readFileSync(join(tmp, file), 'utf8')}\n(globalThis.newPages ??= []).push('${file.split('/').at(-1)}');\n`]);
          await other.send('Page.bringToFront');
          await deliver('9.9.12', 'VIERTE VERSION', (fn) => other.run(fn), Object.fromEntries(marked));
          await other.run(() => navigator.serviceWorker.getRegistration().then((r) => void r.update())); // die Einstellungen zeigt das zweite Fenster nicht
          await other.until(() => document.querySelector('.toast button'));
          await other.run(() => document.querySelector('.toast button').click());
          await other.until(() => globalThis.DARTS_APP?.version === '9.9.12');
          await other.until(() => caches.keys().then((names) => names.join() === 'darts-shell-9.9.12'));
          eq(await probe(), frozen, 'Tab blieb bis nach dem Update eingefroren');

          // 6. und 7. Rückkehr zum Tab: alles aus der alten Version, das Spiel unverändert
          await game.send('Page.setWebLifecycleState', { state: 'active' });
          await game.send('Page.bringToFront');
          await game.until((n) => window.states.join() === 'freeze,resume' && window.ticks > n, frozen[2]);
          await new Promise((r) => setTimeout(r, 500));
          eq(await game.run(() => [...document.querySelectorAll('.pcard__rest')].map((el) => el.innerText)), ['481', '501'], 'Spiel');
          eq(await match(), matchBefore, 'Spielstand vor und nach dem Einfrieren');
          // Ein gespeichertes Spiel hielte die neue Version nach dem Verlassen nicht mehr auf, ein noch offenes Ergebnis schon
          await game.run(playToEnd);
          for (const route of ['start', 'training', 'statistik', 'einstellungen', 'design', 'erscheinungsbild', 'schnellwahl', 'spielen']) {
            await show(route);
            assert(!/VIERTE VERSION|9\.9\.12|schiefgelaufen/.test(await game.run(() => document.querySelector('.page').innerText)), `${route}: Teile der neuen Version oder Fehler`);
          }
          eq(await game.run(() => [window.sameDocument === true, globalThis.newPages ?? []]), [true, []], 'gleiches Dokument, Seiten aus der neuen Version');

          // 8. Ergebnis, "Fertig": Jetzt kommt die neue Version
          await show('spiel', '.result');
          await other.send('Page.close').catch(() => {}); // sonst übernimmt es beim Neuladen des ersten
          await game.run(() => [...document.querySelectorAll('button, a')].find((el) => el.innerText.trim() === 'Fertig').click());
          await game.until(() => window.sameDocument === undefined && document.querySelector('h1')?.innerText === 'Neues Spiel');
          await show('start');
          assert((await game.run(() => document.querySelector('.page').innerText)).includes('VIERTE VERSION'), 'neue Version nach Fertig');
          eq(await game.run(() => globalThis.DARTS_APP.version), '9.9.12', 'Version nach Fertig');
          eq(own.dialogs(), 0, 'Rückfragen');
        } finally {
          await own.close();
        }
      });
    } finally {
      await ctx.close();
      updServer.kill();
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  // ============================================================ D2. Gescheiterte Update-Suche
  console.log(`\nD2. Update-Suche scheitert und erholt sich${isChromium ? '' : ' – nur in Chromium, übersprungen'}`);
  if (isChromium) {
    const tmp = mkdtempSync(join(tmpdir(), 'darts-search-'));
    cpSync(ROOT, tmp, { recursive: true, filter: (src) => !/[\\/](node_modules|\.git)([\\/]|$)/.test(src) });
    // Eigener kleiner Server: Er kann ausfallen (down) oder eine Datei verspätet liefern (slow)
    const site = { down: false, slow: 0, searches: 0 };
    const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
    const searchServer = createServer((request, response) => {
      const path = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
      if (path === '/service-worker.js') site.searches++;
      if (site.down) return request.socket.destroy();
      setTimeout(() => {
        const file = join(tmp, path);
        if (!existsSync(file)) return response.writeHead(404).end();
        response.writeHead(200, { 'Content-Type': types[path.split('.').pop()] ?? 'text/plain', 'Cache-Control': 'no-store' }).end(readFileSync(file));
      }, path.endsWith('/de.js') ? site.slow : 0);
    });
    await new Promise((r) => searchServer.listen(8767, r));
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    // Kein watch(): Ausfall und fehlende Datei sind hier gewollt. Fehler im Code der App zählen trotzdem.
    page.on('pageerror', (e) => problems.push(`D2 pageerror: ${e.message}`));
    const NONE = 'Du hast die neueste Version.';
    const FOUND = 'Neue Version bereit.';
    const FAILED = 'Aktualisierung konnte gerade nicht geprüft werden. Bitte später noch einmal versuchen.';
    /** Erst daneben schreiben, dann umbenennen: Niemand liest eine halbe Datei. */
    const put = (file, text) => {
      writeFileSync(join(tmp, `${file}.neu`), text);
      renameSync(join(tmp, `${file}.neu`), join(tmp, file));
    };
    const versionFile = (version) => readFileSync(join(ROOT, 'version.js'), 'utf8').replace(/version: '[^']+'/, `version: '${version}'`);
    /** Tippt „Nach Update suchen“ und liefert alle Meldungen bis zum Ergebnis. */
    const search = async () => {
      await page.evaluate(() => {
        const el = document.querySelector('.page [role="status"]');
        window.seen = [];
        window.observer?.disconnect();
        window.observer = new MutationObserver(() => window.seen.at(-1) !== el.textContent && window.seen.push(el.textContent));
        window.observer.observe(el, { childList: true, characterData: true, subtree: true });
      });
      await page.getByRole('button', { name: 'Nach Update suchen' }).click();
      await page.waitForFunction(() => window.seen.length > 1, null, { timeout: 15000 });
      return page.evaluate(() => window.seen);
    };
    /** Laufende Version und Zahl der Dateien in ihrem Cache */
    const running = () => page.evaluate(async () => [globalThis.DARTS_APP.version, (await (await caches.open(`darts-shell-${globalThis.DARTS_APP.version}`)).keys()).length, document.querySelectorAll('.toast').length]);
    try {
      await page.goto('http://localhost:8767/');
      await page.waitForSelector('[data-page-title]');
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      const before = site.searches;
      await page.reload();
      await page.waitForSelector('[data-page-title]');
      await page.evaluate(() => void (location.hash = '#/einstellungen'));
      await page.waitForFunction(() => document.body.dataset.route === 'einstellungen');
      // Chromium sucht nach dem Laden einmal von selbst. Erst danach beginnt die Prüfung.
      for (const end = Date.now() + 15000; site.searches === before && Date.now() < end; ) await new Promise((r) => setTimeout(r, 50));
      await page.waitForTimeout(500);
      const start = await running();

      await check('Server nicht erreichbar oder version.js leer: Hinweis statt "neueste Version", danach geht die Suche wieder', async () => {
        site.down = true;
        eq(await search(), ['Suche …', FAILED], 'Server nicht erreichbar');
        site.down = false;
        eq(await search(), ['Suche …', NONE], 'Server wieder da');
        put('version.js', '');
        eq(await search(), ['Suche …', FAILED], 'version.js leer');
        put('version.js', versionFile(APP_VERSION));
        eq(await search(), ['Suche …', NONE], 'version.js wieder in Ordnung');
        eq(await running(), start, 'laufende Version und ihr Cache');
      });

      await check('Neue Version mit fehlender Datei: Hinweis, die alte läuft vollständig weiter', async () => {
        rmSync(join(tmp, 'js/ui/pages/design.js'));
        put('version.js', versionFile('9.9.20'));
        eq(await search(), ['Suche …', FAILED], 'Meldungen');
        eq(await running(), start, 'laufende Version und ihr Cache');
        eq(await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => [!!r.installing, !!r.waiting])), [false, false], 'keine halbe Version wartet');
      });

      await check('Datei wieder da, die neue Version lädt vier Sekunden: "Suche …" bis zum Schluss, dann wird sie angeboten', async () => {
        cpSync(join(ROOT, 'js/ui/pages/design.js'), join(tmp, 'js/ui/pages/design.js'));
        site.slow = 4000;
        eq(await search(), ['Suche …', FOUND], 'Meldungen');
        site.slow = 0;
        eq(await running(), [start[0], start[1], 1], 'alte Version läuft weiter, Hinweis steht da');
      });

      await check('Die bereitliegende Version bleibt trotz Ausfall angeboten, auch nach dem Neuladen, und lässt sich ohne Server übernehmen', async () => {
        site.down = true;
        eq(await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 'gefunden', () => 'gescheitert')), 'gescheitert', 'Suche des Browsers');
        eq(await page.evaluate(async () => {
          const { checkForUpdate, getPwaState } = await import('./js/pwa/register.js');
          await checkForUpdate();
          return [getPwaState().updateAvailable, getPwaState().lastCheckResult, document.querySelector('.page [role="status"]').textContent];
        }), [true, 'found', FOUND], 'nach der gescheiterten Suche');
        await page.reload();
        await page.waitForSelector('.toast');
        await page.getByRole('button', { name: 'Jetzt aktualisieren' }).waitFor({ timeout: 8000 });
        await page.locator('.toast').getByRole('button', { name: 'Aktualisieren' }).click();
        await page.waitForFunction(() => document.querySelector('.page')?.innerText.includes('9.9.20'), null, { timeout: 8000 });
        await page.waitForFunction(async () => (await caches.keys()).join() === 'darts-shell-9.9.20');
        eq(await running(), ['9.9.20', start[1], 0], 'neue Version vollständig');
      });
    } finally {
      await ctx.close();
      searchServer.closeAllConnections();
      searchServer.close();
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  // ============================================================ E. Barrierefreiheit / Bewegung
  console.log('\nE. Bewegung und Zoom');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    watch(page, 'E');
    await page.goto(`${BASE}#/start`);
    await page.waitForSelector('.page');
    await check('"Bewegung reduzieren" schaltet Animationen praktisch ab', async () => {
      const d = await page.evaluate(() => getComputedStyle(document.querySelector('.page')).animationDuration);
      assert(parseFloat(d) <= 0.001, `Dauer ${d}`);
    });
    await check('Grundschrift 17 px wie bei iOS (mindestens 16 px, kein Auto-Zoom auf dem iPhone)', async () => {
      eq(await page.evaluate(() => getComputedStyle(document.body).fontSize), '17px', 'Basisschrift');
    });
    await ctx.close();
  }

  // ============================================================ G. Spielbildschirm
  console.log('\nG. Spielbildschirm: Layout ohne Scrollen auf allen Geräten');
  const GAME_VPS = [
    { name: 'iPhone 390x844', w: 390, h: 844, mobile: true, minKey: 44 },
    { name: 'iPhone SE alt 320x568', w: 320, h: 568, mobile: true, minKey: 36 },
    { name: 'iPhone SE 375x667', w: 375, h: 667, mobile: true, minKey: 44 },
    { name: 'iPhone 15 in Safari 393x659', w: 393, h: 659, mobile: true, minKey: 44 },
    { name: 'iPhone SE in Safari 375x547', w: 375, h: 547, mobile: true, minKey: 36 },
    { name: 'iPhone mini 360x780', w: 360, h: 780, mobile: true, minKey: 44 },
    { name: 'iPhone Pro Max 430x932', w: 430, h: 932, mobile: true, minKey: 44 },
    { name: 'iPhone quer 844x390', w: 844, h: 390, mobile: true, minKey: 34 },
    { name: 'iPad hoch 820x1180', w: 820, h: 1180, mobile: true, minKey: 44 },
    { name: 'iPad quer 1180x820', w: 1180, h: 820, mobile: true, minKey: 44 },
    { name: 'PC 1440x900', w: 1440, h: 900, mobile: false, minKey: 44 },
    { name: 'iPad quer 1024x768', w: 1024, h: 768, mobile: true, minKey: 44 },
    { name: 'iPad Pro quer 1366x1024', w: 1366, h: 1024, mobile: true, minKey: 44 },
    { name: 'PC 1920x1080', w: 1920, h: 1080, mobile: false, minKey: 44 },
    { name: 'PC Fenster 800x600', w: 800, h: 600, mobile: false, minKey: 44 },
  ];
  for (const vp of GAME_VPS) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.mobile ? 2 : 1, isMobile: vp.mobile, hasTouch: vp.mobile });
    const page = await ctx.newPage();
    watch(page, `G ${vp.name}`);
    await openGame(page);
    await page.waitForSelector('.game .key--num');
    await page.waitForTimeout(150);
    await check(`${vp.name}: Vollbild ohne Navigation, kein Scrollen, alle Tasten sichtbar und ≥ ${vp.minKey} px`, async () => {
      eq(await page.locator('#nav').isVisible(), false, 'Navigation sichtbar');
      const m = await page.evaluate(() => {
        const main = document.getElementById('main');
        const keys = [...document.querySelectorAll('.game .key')].map((k) => k.getBoundingClientRect());
        return {
          scroll: main.scrollHeight - main.clientHeight,
          main: [main.getBoundingClientRect().left, main.getBoundingClientRect().right],
          docOver: document.documentElement.scrollWidth - innerWidth,
          maxBottom: Math.max(...keys.map((r) => r.bottom)),
          minH: Math.min(...keys.map((r) => r.height)),
          minW: Math.min(...keys.map((r) => r.width)),
          count: keys.length,
          innerH: innerHeight,
        };
      });
      assert(m.scroll <= 1, `Spielbildschirm scrollt (${m.scroll}px zu hoch)`);
      assert(m.docOver <= 0, 'seitliches Überlaufen');
      eq(m.main, [0, vp.w], 'leerer Streifen neben dem Spiel');
      assert(m.maxBottom <= m.innerH + 0.5, `Tasten ragen unten heraus (${Math.round(m.maxBottom)} > ${m.innerH})`);
      assert(m.minH >= vp.minKey - 0.5, `kleinste Taste nur ${m.minH.toFixed(1)} px hoch`);
      assert(m.minW >= 44, `schmalste Taste nur ${m.minW.toFixed(1)} px breit`);
      eq(m.count, 31, 'Anzahl Tasten (5 Schnellwahl + 3 Trefferart + 20 Zahlen + Bull + Bullseye + Rückgängig)');
    });
    await check(`${vp.name}: Restpunktzahl groß (≥ 38 px) und Spielerkarten ohne Überlauf nach drei Darts`, async () => {
      for (const id of ['T20', 'T19', 'S20']) {
        if (id === 'T20' || id === 'T19') await page.locator('.key--mult[data-mult="3"]').click();
        await page.locator(`.key--num[data-num="${id.slice(1)}"]`).click();
      }
      const size = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.pcard__rest')).fontSize));
      assert(size >= (vp.h < 611 && vp.h > vp.w ? 33 : 38), `Restpunktzahl nur ${size}px`);
      const over = await page.evaluate(() => [...document.querySelectorAll('.pcard, .pcard__last-row')].some((e) => e.scrollWidth > e.clientWidth + 1));
      eq(over, false, 'Überlauf in Spielerkarte');
      const gap = await page.evaluate(() => {
        const top = (s) => document.querySelector(s).getBoundingClientRect().top;
        const bottom = (s) => Math.max(...[...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect().bottom));
        return top('.checkout') - bottom('.pcard');
      });
      assert(gap >= -0.5, `Checkout-Leiste überlappt die Spielerkarten um ${-gap} px`);
      await page.locator('.key--undo').click();
      const status = await page.evaluate(() => {
        const el = document.querySelector('.game__status');
        const range = document.createRange();
        range.selectNodeContents(el);
        const [text, field, pad] = [range, el, document.querySelector('.pad')].map((x) => x.getBoundingClientRect());
        return { text: el.textContent, inside: text.top >= field.top - 0.5 && text.bottom <= field.bottom + 0.5, free: pad.left > 10 || text.bottom <= pad.top + 0.5 };
      });
      eq(status, { text: 'Du: Aufnahme wieder offen.', inside: true, free: true }, 'Hinweis nach Rückgängig');
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `spiel__${vp.name.replace(/[^a-z0-9]+/gi, '_')}.png`) });
    });
    await ctx.close();
  }

  console.log('\nG2. Spielbildschirm: Eingabe, letzte Aufnahme, Rückgängig, Checkout (iPhone 390x844)');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    watch(page, 'G2');
    const labels = () => page.locator('.key--num').allInnerTexts();
    const range = (p) => Array.from({ length: 20 }, (_, i) => `${p}${i + 1}`);
    const mult = (m) => page.locator(`.key--mult[data-mult="${m}"]`);
    const checkedMult = () => page.locator('.key--mult[aria-checked="true"]').innerText();
    const num = (n) => page.locator(`.key--num[data-num="${n}"]`);
    const slots = () => page.locator('.turn__slot strong').allInnerTexts();
    const rests = () => page.locator('.pcard__rest').allInnerTexts();
    const lastOf = async (i) => ({
      darts: await page.locator(`.pcard[data-player="${i}"] .dchip`).allInnerTexts(),
      sum: await page.locator(`.pcard[data-player="${i}"] [data-last-sum]`).innerText(),
    });
    const tap = async (...codes) => {
      for (const c of codes) {
        if (c === 'MISS') await page.locator('.key--miss').click();
        else if (c === 'BULL') await page.locator('[data-key="bull"]').click();
        else if (c === 'BULLSEYE') await page.locator('[data-key="bullseye"]').click();
        else {
          if (c[0] !== 'S') await mult({ D: 2, T: 3 }[c[0]]).click();
          await num(c.slice(1)).click();
        }
      }
    };
    const undo = () => page.locator('.key--undo').click();

    await openGame(page);
    await page.waitForSelector('.key--num');

    await check('Spielstart lädt alle neun Seiten vor (Schutz vor gemischten Versionen, siehe js/app.js)', async () => {
      await page.waitForFunction(() => new Set(performance.getEntriesByType('resource').map((r) => r.name.match(/ui\/pages\/(\w+)\.js/)?.[1]).filter(Boolean)).size === 9, null, { timeout: 8000 });
    });
    await check('Start: Single ist ausgewählt, Zahlentasten zeigen S1–S20', async () => {
      eq(await checkedMult(), 'Single', 'Trefferart');
      eq(await labels(), range('S'), 'Beschriftung');
    });
    await check('Triple wählen: alle 20 Tasten wechseln sofort auf T1–T20', async () => {
      await mult(3).click();
      eq(await checkedMult(), 'Triple', 'Trefferart');
      eq(await labels(), range('T'), 'Beschriftung');
    });
    await check('T20 eingeben: Dart gespeichert, Auswahl springt auf Single, Tasten zeigen wieder S1–S20', async () => {
      await num(20).click();
      eq((await slots())[0], 'T20', 'Dart 1');
      eq(await checkedMult(), 'Single', 'Trefferart');
      eq(await labels(), range('S'), 'Beschriftung');
    });
    await check('Double wählen: D1–D20; nach D16 zurück auf Single und S1–S20', async () => {
      await mult(2).click();
      eq(await labels(), range('D'), 'Beschriftung');
      await num(16).click();
      eq((await slots())[1], 'D16', 'Dart 2');
      eq(await checkedMult(), 'Single', 'Trefferart');
      eq(await labels(), range('S'), 'Beschriftung');
    });
    await check('Double zweimal antippen schaltet zurück auf Single', async () => {
      await mult(2).click();
      await mult(2).click();
      eq(await checkedMult(), 'Single', 'Trefferart');
      eq(await labels(), range('S'), 'Beschriftung');
    });
    await check('Schnellwahl T20, S20, T19, D20 und Miss; Bull (25) und Bullseye (50) eindeutig beschriftet', async () => {
      eq(await page.locator('.pad__row').first().locator('.key').allInnerTexts(), ['T20', 'S20', 'T19', 'D20', 'Miss'], 'Schnellwahl');
      eq((await page.locator('[data-key="bull"]').innerText()).replace(/\s+/g, ' '), 'Bull 25', 'Bull');
      eq((await page.locator('[data-key="bullseye"]').innerText()).replace(/\s+/g, ' '), 'Bullseye 50', 'Bullseye');
    });
    await check('Schnellwahl-Taste erfasst genau einen Dart und lässt Single aktiv', async () => {
      await mult(3).click();
      await page.locator('.pad__row').first().locator('.key').nth(1).click(); // S20
      eq(await slots(), ['–', '–', '–'], 'Aufnahme abgeschlossen, neue Aufnahme leer');
      eq(await checkedMult(), 'Single', 'Trefferart nach Schnellwahl');
    });
    await check('Aufleuchten: Maus und Touch, grau schon beim Drücken, dieselbe Taste dreimal schnell, ein Dart je Tipp', async () => {
      const GREY = 'rgb(201, 206, 213)';
      const key = num(7);
      const box = await key.boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const color = () => key.evaluate((e) => getComputedStyle(e).backgroundColor);
      const before = await rests();
      const plain = await color();
      // Jeder Start der Animation wird im Browser mitgeschrieben, damit die Prüfung nicht von der Geschwindigkeit des Tests abhängt
      await page.evaluate(() => {
        globalThis.hits = [];
        const { animate } = Element.prototype;
        Element.prototype.animate = function (frames, options) {
          if (options.id === 'hit') globalThis.hits.push(this.dataset.num);
          return animate.call(this, frames, options);
        };
      });
      const hits = () => page.evaluate(() => globalThis.hits.join());
      const started = (n) => page.waitForFunction((want) => globalThis.hits.length === want, n, { timeout: 3000 });
      const dark = () => page.waitForFunction(() => !document.getAnimations().some((a) => a.id === 'hit'), null, { timeout: 3000 });

      await page.mouse.move(x, y);
      await page.mouse.down();
      eq([await color(), await hits(), (await slots())[0]], [GREY, '', '–'], 'Maus gedrückt: grau, noch kein Dart');
      await page.mouse.up();
      await started(1);
      await dark();
      eq([await color(), (await slots())[0]], [plain, 'S7'], 'Maus losgelassen');
      await page.mouse.move(1, 1);
      await undo();

      for (let i = 1; i <= 3; i++) {
        await page.touchscreen.tap(x, y);
        await started(i + 1);
      }
      await dark();
      eq([await hits(), await color()], ['7,7,7,7', plain], 'dreimal Touch auf dieselbe Taste');
      eq((await rests()).join() !== before.join(), true, 'Darts gezählt');
      for (let i = 0; i < 3; i++) await undo();
      eq([await rests(), await slots()], [before, ['–', '–', '–']], 'drei Darts, nicht mehr und nicht weniger');
    });
    await check('Letzte Aufnahme bleibt sichtbar, während der Gegner wirft (T20, D16, S20 = 112)', async () => {
      eq(await lastOf(0), { darts: ['T20', 'D16', 'S20'], sum: '112' }, 'Du');
      eq(await rests(), ['389', '501'], 'Rest');
      await tap('S5', 'S5');
      eq(await lastOf(0), { darts: ['T20', 'D16', 'S20'], sum: '112' }, 'Du, während Gast wirft');
      await tap('MISS');
      eq(await lastOf(1), { darts: ['S5', 'S5', 'Miss'], sum: '10' }, 'Gast');
      eq(await lastOf(0), { darts: ['T20', 'D16', 'S20'], sum: '112' }, 'Du');
    });
    await check('Rückgängig über Spielerwechsel: öffnet die Aufnahme von Gast, dann die von Du', async () => {
      await undo();
      eq(await slots(), ['S5', 'S5', '–'], 'Gast wieder offen');
      assert((await page.locator('.game__status').innerText()).includes('Gast'), 'Meldung nennt Gast');
      await undo();
      await undo();
      eq(await slots(), ['–', '–', '–'], 'Gast leer');
      await undo();
      eq(await slots(), ['T20', 'D16', '–'], 'Du wieder offen');
      eq(await rests(), ['409', '501'], 'Rest während offener Aufnahme (501 − T20 − D16)');
      assert((await page.locator('.pcard[data-player="0"]').getAttribute('class')).includes('pcard--active'), 'Du ist wieder aktiv');
      await undo();
      await undo();
      await undo();
      eq(await rests(), ['501', '501'], 'alles zurück');
      assert((await page.locator('.game__status').innerText()).includes('Noch nichts'), 'Meldung bei leerem Verlauf');
    });
    await check('Checkout-Hilfe erscheint orange ab Rest 170 (nicht bei 501)', async () => {
      eq(await page.locator('.checkout--on').count(), 0, 'bei 501');
      await tap('T20', 'T20', 'T20', 'MISS', 'MISS', 'MISS', 'T20', 'T20', 'T20', 'MISS', 'MISS', 'MISS');
      eq(await rests(), ['141', '501'], 'Rest');
      eq(await page.locator('.checkout__step').allInnerTexts(), ['T17', 'T18', 'D18'], 'Weg');
      const bg = await page.locator('.checkout').evaluate((e) => getComputedStyle(e).backgroundColor);
      eq(bg, 'rgb(253, 238, 221)', 'orange Hinterlegung');
      const fg = await page.locator('.checkout__step').first().evaluate((e) => getComputedStyle(e).color);
      eq(fg, 'rgb(154, 74, 0)', 'orange Schrift');
    });
    await check('Setup statt Checkout: 141 mit zwei Darts über T17 T18, 81 mit einem Dart über T15, dann D18', async () => {
      const line = async () => (await page.locator('.checkout').innerText()).replace(/\s+/g, ' ').toLowerCase();
      await tap('MISS');
      eq(await line(), 'setup t17 t18 → 36, dann d18', 'zwei Darts');
      await tap('T20');
      eq(await line(), 'setup t15 → 36, dann d18', 'ein Dart');
      await undo();
      await undo();
      eq(await line(), 'checkout t17 t18 d18', 'drei Darts');
    });
    await check('Bust: Aufnahme durchgestrichen mit "Bust", Rest unverändert, Gegner ist dran', async () => {
      await tap('T20', 'T20', 'T20');
      eq(await lastOf(0), { darts: ['T20', 'T20', 'T20'], sum: 'Bust' }, 'letzte Aufnahme');
      eq(await rests(), ['141', '501'], 'Rest');
      eq(await page.locator('.pcard[data-player="0"] .dchip').first().evaluate((e) => getComputedStyle(e).textDecorationLine), 'line-through', 'durchgestrichen');
      assert((await page.locator('.game__status').innerText()).startsWith('Bust'), 'Meldung');
      await tap('MISS', 'MISS', 'MISS');
    });
    await check('Checkout 141 (T20, T19, D12): Rest 0 statt negativer Zahl, "Leg gewonnen", nur geworfene Darts', async () => {
      await tap('T20', 'T19', 'D12');
      eq(await rests(), ['0', '501'], 'Rest');
      assert(!(await page.locator('.game').innerText()).includes('-141'), 'negative Zahl sichtbar');
      eq(await page.locator('.game__status').innerText(), 'Leg gewonnen mit D12!', 'Meldung');
      eq(await lastOf(0), { darts: ['T20', 'T19', 'D12'], sum: '141' }, 'letzte Aufnahme');
      eq(await page.locator('.checkout--on').count(), 0, 'keine Checkout-Hilfe mehr');
      eq(await page.locator('.key--num[disabled]').count(), 20, 'Eingabe gesperrt');
    });
    await check('Checkout mit zwei Darts zeigt nur zwei Darts (Rest 60 → S20, D20)', async () => {
      await undo(); // Checkout-Aufnahme wieder offen: T20, T19
      eq(await rests(), ['24', '501'], 'Rest bei offener Aufnahme');
      await undo();
      await undo(); // Aufnahme leer, Rest 141, Du am Zug
      await tap('T20', 'S1', 'S20'); // 81 → Rest 60, Gast
      await tap('MISS', 'MISS', 'MISS');
      eq(await rests(), ['60', '501'], 'Rest');
      await tap('S20', 'D20');
      eq(await rests(), ['0', '501'], 'Rest');
      eq(await lastOf(0), { darts: ['S20', 'D20'], sum: '60' }, 'nur zwei Darts');
    });
    const PANEL = 600; // Sperre gegen Doppeltipp nach Menü und Abfrage abwarten
    const press = (name) => page.getByRole('button', { name, exact: true }).click();
    const help = () => page.getByRole('switch', { name: 'Checkout-Hilfe' });
    await check('Menü: vier Punkte an Stelle des Tastenfelds, Schließen ändert nichts', async () => {
      const before = await page.locator('.game').innerText();
      await press('Menü');
      eq((await page.locator('.pad__menu .list__label').allInnerTexts()), ['Checkout-Hilfe', 'Aufnahmen korrigieren', 'Neues Spiel starten', 'Spiel abbrechen'], 'Punkte');
      eq(await page.locator('.pad__menu .list__hint').allInnerTexts(), ['ändern, entfernen, ergänzen'], 'Hinweis');
      eq(await page.locator('.pad__menu .list__row').nth(1).isDisabled(), false, 'Korrektur offen');
      eq(await page.locator('.key--num').first().isVisible(), false, 'Tasten verdeckt');
      await page.waitForTimeout(PANEL);
      await page.keyboard.press('Escape');
      eq([await page.locator('.pad__menu').count(), await page.locator('.game').innerText()], [0, before], 'nach dem Schließen');
      await page.waitForTimeout(PANEL);
    });
    await check('"Neues Spiel starten" fragt nach: "Weiterspielen" ändert nichts, "Neu starten" beginnt neu', async () => {
      await press('Menü');
      await press('Neues Spiel starten');
      eq(await rests(), ['0', '501'], 'Rest während der Abfrage');
      await page.getByRole('button', { name: 'Weiterspielen' }).click();
      eq([await rests(), await page.locator('.pad__ask').count()], [['0', '501'], 0], 'nach "Weiterspielen"');
      await page.waitForTimeout(PANEL);
      await press('Menü');
      await press('Neues Spiel starten');
      await page.waitForTimeout(PANEL);
      await press('Neu starten');
      eq(await rests(), ['501', '501'], 'Rest');
      eq(await page.locator('.game__title').innerText(), '501 · Best of 3', 'Einstellungen');
      eq(await page.locator('.dchip').count(), 0, 'keine letzte Aufnahme');
      await page.waitForTimeout(PANEL);
    });
    await check('"Neues Spiel starten" vor dem ersten Dart: ohne Abfrage; mit einem Dart fragt es wieder', async () => {
      await press('Menü');
      await press('Neues Spiel starten');
      eq([await page.locator('.pad__ask, .pad__menu').count(), await rests()], [0, ['501', '501']], 'ohne Dart');
      await page.waitForTimeout(PANEL);
      await tap('S20');
      await press('Menü');
      await press('Neues Spiel starten');
      eq(await page.locator('.pad__ask-title').innerText(), 'Spiel neu starten?', 'mit Dart');
      await press('Weiterspielen');
      await page.waitForTimeout(PANEL);
      eq(await rests(), ['481', '501'], 'nach "Weiterspielen"');
      await undo();
    });
    await check('Checkout-Hilfe aus und an: wirkt sofort, Platz bleibt frei, gilt auch in den Einstellungen', async () => {
      await tap('T20', 'T20', 'T20', 'MISS', 'MISS', 'MISS', 'T20', 'T20', 'T20', 'MISS', 'MISS', 'MISS'); // Rest 141
      const place = async () => [await page.locator('.checkout').boundingBox(), await page.locator('.turn').boundingBox(), await page.locator('.pad').boundingBox()];
      const before = await place();
      await press('Menü');
      eq(await help().getAttribute('aria-checked'), 'true', 'Vorgabe');
      await help().click();
      eq([await page.locator('.checkout--on').count(), await page.locator('.checkout').innerText()], [0, ''], 'aus');
      eq(await place(), before, 'Platz');
      await page.evaluate(() => (location.hash = '#/einstellungen'));
      await page.waitForSelector('[data-hint="quickpicks"]');
      eq(await help().getAttribute('aria-checked'), 'false', 'Einstellungen');
      await help().click();
      await page.evaluate(() => (location.hash = '#/spiel'));
      await page.waitForSelector('.game .key--num');
      eq(await page.locator('.checkout__step').allInnerTexts(), ['T17', 'T18', 'D18'], 'wieder an');
    });
    // Rest 141 : 501 nach T20 T20 T20 / MISS x3 / T20 T20 T20 / MISS x3
    await check('Korrektur: Treffer ändern über "Letzte Aufnahme", Vorschau, Übernehmen; Abbrechen ändert nichts', async () => {
      const last = () => page.locator('.pcard[data-player="0"] .pcard__last').click();
      const step = () => page.waitForTimeout(PANEL);
      for (const [name, want] of [['Abbrechen', '141'], ['Übernehmen', '200']]) {
        await last();
        await step();
        await page.locator('.fix [data-dart]').nth(2).click();
        await page.locator('.fix .key--num').first().click(); // S1 statt T20
        eq((await page.locator('.fix__row').allInnerTexts()).length, 1, 'eine Aufnahme');
        await step();
        await press(name);
        eq([await page.locator('.fix').count(), (await rests())[0]], [0, want], name);
        await step();
      }
    });
    await check('Korrektur: vergessener Dart, folgende Darts rücken nach', async () => {
      const step = () => page.waitForTimeout(PANEL);
      await press('Menü');
      await page.locator('.pad__menu .list__row').nth(1).click();
      await step();
      eq(await page.locator('.fix [data-turn]').count(), 4, 'Liste');
      await page.locator('.fix [data-turn]').nth(3).click();
      await step();
      await page.locator('.fix [data-place="1"]').click();
      await page.locator('.fix .key--num').nth(4).click(); // S5
      eq((await page.locator('.fix__facts li').allInnerTexts())[0], 'Folgende Darts rücken nach.', 'Hinweis');
      await step();
      await press('Übernehmen');
      eq(await rests(), ['256', '440'], 'Rest'); // S5 T20 T20 / T20 MISS MISS / MISS T20 T20 / S1 MISS MISS / MISS
      await step();
    });
    await check('"Verlassen" führt zurück zu "Spielen", die Tab-Leiste ist wieder da', async () => {
      await page.getByRole('link', { name: 'Verlassen' }).click();
      await page.waitForFunction(() => location.hash === '#/spielen' && document.querySelector('h1')?.innerText === 'Neues Spiel');
      eq(await page.locator('#nav').isVisible(), true, 'Navigation');
    });
    await check('"Spiel starten" bei offenem Spiel: ohne Abfrage, das alte steht auf "Start" und geht genau dort weiter; "Spiel abbrechen" beendet es', async () => {
      await pressStart(page);
      await page.waitForSelector('.game .key--num');
      eq(await rests(), ['501', '501'], 'neues Spiel');
      await tap('S20');
      await page.getByRole('link', { name: 'Verlassen' }).click();
      await page.evaluate(() => (location.hash = '#/start'));
      await page.locator('[data-game]').click();
      await page.waitForSelector('.game .key--num');
      eq(await rests(), ['256', '440'], 'das alte Spiel');
      await press('Menü');
      await press('Spiel abbrechen');
      eq(await page.locator('.pad__ask-title').innerText(), 'Spiel abbrechen?', 'Abfrage');
      await page.waitForTimeout(PANEL);
      await press('Weiterspielen');
      eq([await rests(), await page.locator('.pad__ask').count()], [['256', '440'], 0], 'nach "Weiterspielen"');
      await page.waitForTimeout(PANEL);
      await press('Menü');
      await press('Spiel abbrechen');
      await page.waitForTimeout(PANEL);
      await press('Spiel abbrechen');
      await page.waitForFunction(() => location.hash === '#/start' && document.querySelector('.card--open-game'));
      eq([await page.locator('.open-game__player strong').allInnerTexts(), await page.locator('[data-game]').count()], [['481', '501'], 0], 'das andere rückt nach, sonst keines');
      await page.evaluate(() => (location.hash = '#/spielen'));
      await page.waitForSelector('.action-bar');
      await pressStart(page);
      await page.waitForSelector('.game .key--num');
    });
    await check('Ganzes Match, Best of 3: Leg-Ende, "Nächstes Leg", Rückgängig, Matchende, "Nochmal", "Fertig"', async () => {
      const SWITCH = 600; // Sperre gegen Doppeltipp abwarten
      const title = () => page.locator('.result__title').innerText();
      const score = () => page.locator('.result__score').innerText();
      const winLeg = async (winner) => {
        const codes = 'T20 T20 T20 T20 T20 T20 T20 T19 D12'.split(' ');
        while (codes.length) await tap((await page.locator('.pcard--active').getAttribute('data-player')) === winner ? codes.shift() : 'MISS');
      };
      await winLeg('0');
      eq([await title(), await score(), await page.locator('.result__sub').innerText()], ['Du gewinnst Leg 1', '1 : 0', 'Gast beginnt das nächste Leg.'], 'Leg 1');
      const meta = () => page.locator('.pcard__meta').allInnerTexts();
      eq(await meta(), ['Leg-Ø 167,00 · 9 Darts', 'Leg-Ø 0,00 · 6 Darts'], 'Karten nach Leg 1');
      await page.waitForTimeout(SWITCH);
      eq(await title(), 'Du gewinnst Leg 1', 'kein Start von selbst');
      await press('Nächstes Leg');
      eq([await page.locator('.pcard--active').getAttribute('data-player'), await page.locator('.result').count()], ['1', 0], 'Gast beginnt Leg 2');
      eq(await meta(), ['Leg-Ø – · 0 Darts', 'Leg-Ø – · 0 Darts'], 'Karten zu Beginn von Leg 2');
      await undo();
      eq([await rests(), await page.locator('.game__status').innerText()], [['24', '501'], 'Leg 1 läuft wieder.'], 'Rückgängig');
      await tap('D12'); // sofort nach Rückgängig, ohne Wartezeit
      await page.waitForTimeout(SWITCH);
      await press('Nächstes Leg');
      await page.waitForTimeout(SWITCH);
      await winLeg('1');
      await page.waitForTimeout(SWITCH);
      await press('Nächstes Leg');
      await page.waitForTimeout(SWITCH);
      await winLeg('1');
      eq([await title(), await score()], ['Gast gewinnt das Match', '1 : 2'], 'Matchende');
      const table = await page.evaluate(() => [...document.querySelectorAll('.result__table tr')].map((r) => [...r.children].map((c) => c.textContent)));
      eq([table.map((r) => r[0]), table[2], table[3]], [['Match', 'Match-Average', 'Gesamtdarts', 'Gespielte Legs'], ['Gesamtdarts', '24', '24'], ['Gespielte Legs', '3']], 'Match-Zusammenfassung');
      eq(await page.getByRole('button', { name: 'Nächstes Leg' }).count(), 0, 'kein weiteres Leg');
      await page.waitForTimeout(SWITCH);
      await press('Nochmal');
      eq([await rests(), await page.locator('.game__status').innerText()], [['501', '501'], 'Du beginnst.'], 'Nochmal');
      await page.waitForTimeout(SWITCH);
      await winLeg('0');
      await page.waitForTimeout(SWITCH);
      await press('Nächstes Leg');
      await page.waitForTimeout(SWITCH);
      await winLeg('0');
      eq([await title(), await score()], ['Du gewinnst das Match', '2 : 0'], 'zweites Match');
      await page.waitForTimeout(SWITCH);
      await press('Fertig');
      await page.waitForFunction(() => location.hash === '#/spielen' && document.querySelector('h1')?.innerText === 'Neues Spiel');
      await page.getByRole('link', { name: /Spiel starten/ }).click();
      await page.waitForSelector('.game .key--num');
      eq(await rests(), ['501', '501'], 'neues Spiel nach "Fertig"');
    });
    await check('Checkout-Hilfe ist nach dem Neuladen wieder an', async () => {
      await page.evaluate(() => (location.hash = '#/einstellungen'));
      await help().click();
      eq(await help().getAttribute('aria-checked'), 'false', 'ausgeschaltet');
      await page.reload();
      await page.waitForSelector('[data-hint="quickpicks"]');
      eq(await help().getAttribute('aria-checked'), 'true', 'nach dem Neuladen');
    });
    await ctx.close();
  }

  // ============================================================ H. Schnellwahl und Spiel einrichten
  console.log('\nH. Schnellwahl-Einstellung und Spiel einrichten (iPhone 390x844)');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    watch(page, 'H');
    await page.goto(`${BASE}#/einstellungen`);
    await page.waitForSelector('[data-page-title]');
    await check('Einstellungen zeigen die Schnellwahl-Tasten; Antippen öffnet die Unterseite', async () => {
      eq(await page.locator('[data-hint="quickpicks"]').innerText(), 'T20 · S20 · T19 · D20 · Miss', 'Zusammenfassung');
      await page.getByRole('link', { name: /Schnellwahl-Tasten/ }).click();
      await page.waitForSelector('.qp-preview');
      eq(await page.locator('h1').innerText(), 'Schnellwahl', 'h1');
      eq(await page.locator('.nav__link[aria-current="page"]').allInnerTexts(), ['Einstellungen'], 'aktiver Tab');
    });
    await check('Miss ist fest (kein Knopf), Tasten 1–4 wählbar, Zahlen passen sich der Trefferart an', async () => {
      eq(await page.locator('.qp-preview button').count(), 4, 'wählbare Tasten');
      eq(await page.locator('.qp-preview .qp-fixed').innerText().then((x) => x.split('\n')[0]), 'Miss', 'feste Taste');
      await page.getByRole('radio', { name: 'Triple' }).click();
      eq((await page.locator('.qp-picker .key--num').allInnerTexts())[17], 'T18', 'Beschriftung');
    });
    await check('Taste 1 auf T18, Taste 2 auf Bullseye; schon belegter Treffer tauscht den Platz', async () => {
      await page.locator('.qp-picker .key--num').nth(17).click(); // T18 → Taste 1, weiter zu Taste 2
      await page.getByRole('button', { name: 'Bullseye 50' }).click(); // Taste 2
      eq(await page.locator('.qp-preview button').allInnerTexts(), ['T18', '50', 'T19', 'D20'], 'Tasten');
      await page.locator('.qp-preview button').nth(3).click(); // Taste 4 wählen
      await page.getByRole('radio', { name: 'Triple' }).click();
      await page.locator('.qp-picker .key--num').nth(18).click(); // T19 ist schon Taste 3 → Tausch
      eq(await page.locator('.qp-preview button').allInnerTexts(), ['T18', '50', 'D20', 'T19'], 'nach Tausch');
    });
    await check('Neue Schnellwahl erscheint im Spielbildschirm und erfasst den richtigen Dart', async () => {
      await openGame(page); // gleiche Sitzung (Hash-Wechsel, kein Neuladen)
      await page.waitForSelector('.game .key--quick');
      eq(await page.locator('.pad__row').first().locator('.key').allInnerTexts(), ['T18', '50', 'D20', 'T19', 'Miss'], 'Schnellwahl im Spiel');
      await page.locator('.key--quick').nth(1).click();
      eq((await page.locator('.turn__slot strong').allInnerTexts())[0], 'Bullseye', 'erfasster Dart');
    });
    await check('Standard wiederherstellen', async () => {
      await page.evaluate(() => (location.hash = '#/schnellwahl'));
      await page.waitForSelector('.qp-preview .key--quick');
      await page.getByRole('button', { name: 'Standard wiederherstellen' }).click();
      eq(await page.locator('.qp-preview button').allInnerTexts(), ['T20', 'S20', 'T19', 'D20'], 'Tasten');
    });
    await check('Spiel einrichten: 301 + Solo → Spielbildschirm mit einem Spieler und Rest 301', async () => {
      await page.evaluate(() => (location.hash = '#/spielen'));
      await page.waitForSelector('.action-bar');
      await page.getByRole('radio', { name: '301' }).click();
      await page.getByRole('radio', { name: 'Solo' }).click();
      eq(await page.getByText('Erster Anwurf').isVisible(), false, 'Anwurf bei Solo ausgeblendet');
      const startBtn = page.getByRole('link', { name: /Spiel starten/ });
      eq(await startBtn.innerText(), 'Spiel starten · 301 · 3 Legs', 'Beschriftung');
      eq(await page.getByRole('radio', { name: 'Best of' }).count(), 0, 'Best of bei Solo');
      const box = await startBtn.boundingBox();
      assert(box.y + box.height <= 844 - 50 + 1, 'Start-Button wird von der Tab-Leiste verdeckt');
      await pressStart(page); // das Spiel aus der vorigen Prüfung ist noch offen
      await page.waitForSelector('.game .pcard');
      eq(await page.locator('.pcard').count(), 1, 'Spieler');
      eq(await page.locator('.pcard__rest').innerText(), '301', 'Rest');
      eq(await page.locator('.game__title').innerText(), '301 · 3 Legs', 'Titel');
    });
    await check('Spiel einrichten: 2 Spieler, Gast beginnt → Gast ist aktiv', async () => {
      await page.evaluate(() => (location.hash = '#/spielen'));
      await page.waitForSelector('.action-bar');
      await page.getByRole('radio', { name: '2 Spieler' }).click();
      await page.getByRole('radio', { name: 'Gast' }).evaluate((e) => e.scrollIntoView({ block: 'center' })); // steht mit der Karte des offenen Spiels tiefer
      await page.getByRole('radio', { name: 'Gast' }).click();
      await pressStart(page);
      await page.waitForSelector('.game .pcard');
      assert((await page.locator('.pcard[data-player="1"]').getAttribute('class')).includes('pcard--active'), 'Gast nicht aktiv');
    });
    await check('Große Titel: beim Scrollen erscheint oben die kleine Titelleiste', async () => {
      await page.evaluate(() => (location.hash = '#/einstellungen'));
      await page.waitForSelector('.topbar');
      eq(await page.locator('.topbar').evaluate((e) => getComputedStyle(e).opacity), '0', 'vor dem Scrollen');
      await page.evaluate(() => {
        const m = document.getElementById('main');
        m.scrollTop = 200;
        m.dispatchEvent(new Event('scroll'));
      });
      // Auf das Ende des Einblendens warten: Ohne Bildschirm zeichnet Chrome das erste Bild manchmal erst nach mehr als 250 ms
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.topbar')).opacity === '1', null, { timeout: 5000 });
    });
    await ctx.close();
  }

  // ============================================================ I. Erscheinungsbild
  console.log('\nI. Erscheinungsbild (iPhone 390x844)');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    watch(page, 'I');
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    const activeBg = () => page.locator('.pcard--active').evaluate((e) => getComputedStyle(e).backgroundColor);
    await page.goto(`${BASE}#/einstellungen`);
    await page.waitForSelector('[data-page-title]');
    await check('Standard ist Green; Einstellungen › Erscheinungsbild zeigt vier Designs mit Vorschau', async () => {
      eq(await theme(), 'green', 'Design');
      await page.getByRole('link', { name: /Erscheinungsbild/ }).click();
      await page.waitForSelector('.theme-option');
      eq(await page.locator('.theme-option__name').allInnerTexts(), ['Green', 'Dark', 'Blue', 'Red'], 'Designs');
      eq(await page.locator('.theme-mini').count(), 4, 'Vorschauen');
    });
    await check('Antippen wechselt sofort und bleibt nach dem Neuladen erhalten', async () => {
      for (const [id, bg] of [['dark', 'rgb(33, 33, 33)'], ['blue', 'rgb(242, 243, 245)'], ['red', 'rgb(242, 243, 245)']]) {
        await page.locator(`[data-theme-id="${id}"]`).click();
        eq(await theme(), id, 'Design');
        eq(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), bg, 'Hintergrund');
        await page.reload();
        await page.waitForSelector('.theme-option');
        eq(await theme(), id, 'nach Neuladen');
        eq(await page.locator('.theme-option[aria-checked="true"]').getAttribute('data-theme-id'), id, 'Auswahl');
      }
    });
    await check('Aktiver Spieler: Fläche passt zum Design und wechselt mit dem Spieler', async () => {
      const seen = new Set();
      for (const id of ['green', 'dark', 'blue', 'red']) {
        await page.evaluate(() => (location.hash = '#/erscheinungsbild'));
        await page.locator(`[data-theme-id="${id}"]`).click();
        await openGame(page);
        await page.waitForSelector('.pcard--active[data-player="0"]');
        const bg = await activeBg();
        seen.add(bg);
        for (let i = 0; i < 3; i++) await page.locator('.key--miss').click();
        eq(await page.locator('.pcard--active').getAttribute('data-player'), '1', 'aktiver Spieler');
        eq(await activeBg(), bg, 'Fläche beim Gast');
      }
      eq(seen.size, 4, 'unterschiedliche Flächen');
    });
    await check('Standard wiederherstellen; ungültiger gespeicherter Wert führt zu Green', async () => {
      await page.evaluate(() => (location.hash = '#/erscheinungsbild'));
      await page.getByRole('button', { name: /wiederherstellen/ }).click();
      eq(await theme(), 'green', 'Design');
      await page.evaluate(() => localStorage.setItem('darts.settings.theme', 'kaputt'));
      await page.reload();
      await page.waitForSelector('[data-page-title]');
      eq(await theme(), 'green', 'nach ungültigem Wert');
    });
    await ctx.close();
  }

  // ============================================================ J. Rückfrage beim Neuladen
  console.log(`\nJ. Rückfrage des Browsers beim Neuladen und Speicherfehler (iPhone 390x844)${isChromium ? '' : ' – nur in Chromium, übersprungen'}`);
  if (isChromium) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    watch(page, 'J');
    const dialogs = [];
    let answer = 'accept';
    page.on('dialog', (d) => {
      dialogs.push(d.type());
      d[answer]();
    });
    /** Lädt wie der Neuladen-Knopf neu und meldet, ob die Seite wirklich neu geladen wurde. */
    const reload = async () => {
      await page.evaluate(() => {
        window.sameDocument = true;
        setTimeout(() => location.reload(), 50);
      });
      await page.waitForTimeout(1000);
      await page.waitForSelector('[data-page-title], .game');
      return (await page.evaluate(() => window.sameDocument === true)) ? 'geblieben' : 'neu geladen';
    };
    const rests = () => page.locator('.pcard__rest').allInnerTexts();
    const saved = () => page.waitForFunction(async () => !(await import('./js/state/storage.js')).storage.getState().unsaved);
    await check('Vor dem ersten Dart und nach Rückgängig des einzigen Darts lädt die Seite ohne Rückfrage neu, danach gibt es kein Spiel', async () => {
      await openGame(page);
      await saved();
      eq([await reload(), dialogs], ['neu geladen', []], 'ohne Dart');
      await openGame(page);
      await page.locator('.key--num').nth(19).click();
      await page.locator('.key--undo').click();
      await saved();
      eq([await reload(), dialogs], ['neu geladen', []], 'nach Rückgängig');
      eq([await page.locator('h1').innerText(), await page.locator('.open-game').count()], ['Darts', 0], 'danach');
    });
    await check('Ist alles gespeichert, lädt die Seite auch mitten im Spiel ohne Rückfrage neu, das Spiel ist auf "Start"', async () => {
      await openGame(page);
      await page.locator('.key--num').nth(19).click();
      await saved();
      eq([await reload(), dialogs], ['neu geladen', []], 'gespeichert');
      eq([await page.locator('h1').innerText(), await page.locator('.open-game').count()], ['Darts', 1], 'danach');
    });
    await check('Scheitert das Speichern, fragt der Browser: Bleiben behält das Spiel, nach dem Neuladen ist es aus der Notfallkopie wieder da', async () => {
      await openGame(page);
      await page.evaluate(() => {
        console.warn = () => {}; // die App meldet den Fehler dort
        IDBDatabase.prototype.transaction = () => {
          throw new DOMException('Verbindung verloren (Test)', 'InvalidStateError');
        };
      });
      await page.locator('.key--num').nth(19).click();
      await page.waitForFunction(() => document.querySelector('.game__warn')?.innerText === 'Nur Notfallkopie');
      answer = 'dismiss';
      eq([await reload(), dialogs, await rests()], ['geblieben', ['beforeunload'], ['481', '501']], 'Bleiben');
      await page.locator('.key--num').nth(19).click();
      eq(await rests(), ['461', '501'], 'Spiel läuft weiter');
      await page.getByRole('link', { name: 'Verlassen' }).click();
      await page.waitForSelector('.open-game');
      eq([await reload(), dialogs.length], ['geblieben', 2], 'auf der Seite Spielen');
      answer = 'accept';
      eq([await reload(), dialogs.length], ['neu geladen', 3], 'Neuladen');
      eq([await page.locator('h1').innerText(), await page.locator('.open-game__player strong').allInnerTexts()], ['Neues Spiel', ['461', '501']], 'danach');
      await saved();
      eq([await page.locator('#notice').isVisible(), await page.evaluate(() => localStorage.getItem('darts.notfallkopie'))], [false, null], 'wieder in der Datenbank');
    });
    await ctx.close();
  }

  // ============================================================ K. Speichern und Fortsetzen
  console.log('\nK. Speichern und Fortsetzen (iPhone 390x844): echtes Neuladen, zwei echte Tabs, Browser ohne Vorwarnung beendet');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    watch(page, 'K');
    page.on('dialog', (d) => d.accept()); // fragt der Browser wegen eines noch laufenden Schreibvorgangs
    const segments = (p) => p.evaluate(async () => (await import('./js/state/match.js')).matchStore.getMatch()?.darts.map((d) => d.segmentKey).join(' ') ?? null);
    const saved = (p) => p.waitForFunction(async () => !(await import('./js/state/storage.js')).storage.getState().unsaved);
    const resume = async (p) => {
      await p.getByRole('link', { name: 'Fortsetzen' }).click();
      await p.waitForSelector('.game .key--num');
    };
    await check('Nach jedem Dart sofort neu geladen, ohne auf das Speichern zu warten: kein Dart fehlt, keiner ist doppelt', async () => {
      await openGame(page);
      const want = [];
      for (let i = 0; i < 12; i++) {
        const n = (i * 7) % 20;
        await page.locator('.key--num').nth(n).click();
        want.push(`S${n + 1}`);
        await page.reload();
        await page.waitForSelector('.card--open-game');
        eq([await page.locator('h1').innerText(), await segments(page)], ['Darts', want.join(' ')], `Dart ${i + 1}`);
        await resume(page);
      }
    });
    await check('Drei offene Spiele: nach dem Neuladen stehen alle auf "Start", jedes lässt sich öffnen und ist vollständig; abgebrochene kommen nicht wieder', async () => {
      const open = async () => [await segments(page), await page.locator('[data-game]').count()];
      const [first] = await open();
      for (const n of [3, 4]) {
        await openGame(page);
        await page.locator('.key--num').nth(n).click();
      }
      await page.reload(); // ohne auf das Speichern zu warten
      await page.waitForSelector('.card--open-game');
      eq(await open(), ['S5', 2], 'nach dem Neuladen');
      await page.locator('[data-game]').nth(1).click();
      await page.waitForSelector('.game .key--num');
      eq(await segments(page), first, 'das älteste Spiel');
      for (const left of [1, 0]) {
        await page.goto(`${BASE}#/start`);
        await page.locator('[data-game]').first().click();
        await page.waitForSelector('.game .key--num');
        await page.getByRole('button', { name: 'Menü' }).click();
        await page.getByRole('button', { name: 'Spiel abbrechen' }).click();
        await page.waitForTimeout(600); // Sperre gegen Doppeltipp
        await page.locator('.pad__ask').getByRole('button', { name: 'Spiel abbrechen' }).click();
        await page.waitForFunction(() => location.hash === '#/start');
        await page.reload();
        await page.waitForSelector('.card--open-game');
        eq(await open(), [first, left], 'nach dem Abbrechen und Neuladen');
      }
      await resume(page);
    });
    await check('Nach „Spiel abbrechen“ rückt das zuletzt gespielte nach; „Zurück“ im Browser öffnet keines', async () => {
      const own = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      try {
        const tab = await own.newPage();
        watch(tab, 'K, „Zurück“');
        for (const n of [0, 1, 2]) {
          await openGame(tab);
          await tab.locator('.key--num').nth(n).click();
          await tab.getByRole('link', { name: 'Verlassen' }).click();
          await tab.waitForFunction(() => location.hash === '#/spielen');
          await tab.locator('.nav__link[data-route="start"]').click();
          await tab.waitForSelector('.card--open-game');
        }
        await saved(tab);
        eq([await segments(tab), await tab.locator('[data-game]').count()], ['S3', 2], 'drei offene Spiele');
        await resume(tab);
        await tab.getByRole('button', { name: 'Menü' }).click();
        await tab.getByRole('button', { name: 'Spiel abbrechen' }).click();
        await tab.waitForTimeout(600); // Sperre gegen Doppeltipp
        await tab.locator('.pad__ask').getByRole('button', { name: 'Spiel abbrechen' }).click();
        await tab.waitForFunction(() => location.hash === '#/start' && document.querySelector('.card--open-game'));
        eq([await segments(tab), await tab.locator('[data-game]').count()], ['S2', 1], 'nachgerückt');
        await tab.goBack();
        await tab.waitForTimeout(100);
        eq(await tab.evaluate(async () => {
          const { matchStore } = await import('./js/state/match.js');
          return [location.hash, document.body.dataset.route, matchStore.getView().paused];
        }), ['#/start', 'start', true], 'Zurück');
      } finally {
        await own.close();
      }
    });
    let second;
    await check('Zweiter Tab: nur ein Hinweis, kein Zugriff auf das Spiel; wird der erste geschlossen, zeigt er dessen neuesten Stand', async () => {
      second = await ctx.newPage();
      watch(second, 'K, zweiter Tab');
      await second.goto(BASE);
      await second.waitForFunction(() => document.querySelector('h1')?.innerText === 'Schon geöffnet');
      eq([await segments(second), await second.locator('#nav').isVisible(), await second.locator('.btn').count()], [null, false, 0], 'zweiter Tab');
      await page.locator('.key--miss').click();
      await saved(page);
      const want = await segments(page);
      eq([await segments(second), want.endsWith(' MISS')], [null, true], 'erster Tab spielt weiter');
      await page.close();
      await second.waitForSelector('.card--open-game');
      eq([await segments(second), await second.locator('#nav').isVisible()], [want, true], 'übernommen');
      await resume(second);
      await second.locator('.key--miss').click();
      await saved(second);
    });
    if (isChromium) {
      await check('Offline: Neu laden, fortsetzen, weiterspielen und speichern ohne Netz', async () => {
        const offline = await ctx.newPage();
        await second.close();
        watch(offline, 'K, offline');
        offline.on('dialog', (d) => d.accept());
        await offline.goto(BASE);
        await offline.evaluate(() => navigator.serviceWorker.ready);
        await offline.waitForSelector('.card--open-game');
        await ctx.setOffline(true);
        for (let i = 0; i < 2; i++) {
          const before = await segments(offline);
          await offline.reload();
          await offline.waitForSelector('.card--open-game');
          eq(await segments(offline), before, 'nach dem Neuladen');
          await resume(offline);
          await offline.locator('.key--num').nth(i).click();
          await saved(offline);
          eq(await segments(offline), `${before} S${i + 1}`, 'Dart ohne Netz');
        }
        await ctx.setOffline(false);
      });
    }
    await ctx.close();

    if (isChromium) {
      await check('Browser achtmal ohne Vorwarnung beendet, mitten in schnellen Eingaben: Das Spiel ist jedes Mal gültig, kein bestätigter Dart fehlt', async () => {
        const profile = mkdtempSync(join(tmpdir(), 'darts-chromium-'));
        let confirmed = '';
        let typed = '';
        let own;
        try {
          for (let round = 0; round <= 8; round++) {
            own = await openOwnBrowser('K, eigener Browser', profile);
            const tab = await own.open(`${BASE}#/start`);
            await tab.until(() => document.querySelector('.section') && document.body.dataset.route === 'start');
            const found = await tab.run(async () => {
              const { matchStore } = await import('./js/state/match.js');
              const { validateMatch } = await import('./js/data/validate.js');
              const match = matchStore.getMatch();
              // Nach der Spielreihenfolge: Darts derselben Millisekunde kommen aus der Datenbank in beliebiger Folge in die Liste
              return match && [[...match.darts].sort((a, b) => a.seq - b.seq).map((d) => d.segmentKey).join(' '), validateMatch(match).length];
            });
            if (round > 0) {
              assert(found, `Runde ${round}: Spiel fehlt`);
              eq([found[1], found[0].startsWith(confirmed), typed.startsWith(found[0])], [0, true, true], `Runde ${round}: gültig, alles Bestätigte da, nichts Fremdes`);
              typed = found[0];
            }
            if (round === 8) {
              await own.close();
              break;
            }
            // 10 Darts dicht hintereinander, dann sofort beenden. Bestätigt ist, was die Speicherung bis dahin gemeldet hat.
            const state = await tab.run(async (n) => {
              const { matchStore } = await import('./js/state/match.js');
              const { storage } = await import('./js/state/storage.js');
              const list = () => [...matchStore.getMatch().darts].sort((a, b) => a.seq - b.seq).map((d) => d.segmentKey).join(' ');
              if (!matchStore.getMatch()) matchStore.start({ players: 2, startScore: 501, format: { type: 'fixedLegs', legs: 10 } });
              let safe = '';
              storage.subscribe(({ unsaved }) => unsaved || (safe = list()));
              for (let i = 0; i < 10; i++) {
                matchStore.throwDart(i % 3 ? 'MISS' : 'S1');
                await new Promise((r) => setTimeout(r, (i * n) % 7));
              }
              return [safe, list()];
            }, round + 1);
            await own.kill();
            if (state[0]) confirmed = state[0];
            typed = state[1];
          }
          assert(confirmed.split(' ').length > 40, `zu wenig bestätigt: ${confirmed}`);
        } finally {
          await own?.kill(); // nur nach einem Fehler läuft er noch
          rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        }
      });
    }
  }

  // ============================================================ Sammelprüfung
  console.log('\nF. Konsole und Netzwerk über alle Tests');
  await check('Keine Konsolenfehler, keine Seitenfehler, keine fehlgeschlagenen Anfragen', async () => {
    const real = problems.filter((p) => !/ERR_INTERNET_DISCONNECTED|nicht-im-cache|status of 503/.test(p)); // gewollt: Offline-Test
    assert(real.length === 0, `${real.length} Meldungen, z. B.: ${real.slice(0, 3).join(' | ')}`);
  });
} finally {
  await browser.close();
  server.kill();
  printDiagnosis();
}

console.log(`\n${passed} Prüfungen bestanden, ${failures.length} fehlgeschlagen.`);
if (failures.length) {
  console.log('Fehlgeschlagen:\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
