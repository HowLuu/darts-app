/* Oberfläche: Spielbildschirm und Seiten in festen Größen (ohne Safe Areas). */
import { fill, T } from '../../js/texts/de.js';
import { eq, ok, suite, test } from '../core/harness.js';
import { askAbort, askRestart, fakeUpdates, fixOf, gameOf, pressResult, startGame, storageOf, storeOf, waitFor, winLeg, withApp } from './app.js';

// [Name, Breite, Höhe, kleinste Tastenhöhe]
const GAME_SIZES = [
  ['iPhone SE alt 320 x 568', 320, 568, 36],
  ['iPhone 390 x 844', 390, 844, 44],
  ['iPhone Pro Max 430 x 932', 430, 932, 44],
  ['iPhone mini 360 x 780', 360, 780, 44],
  ['iPhone SE 375 x 667', 375, 667, 44],
  ['iPhone in Safari 393 x 659', 393, 659, 44],
  ['iPhone SE in Safari 375 x 547', 375, 547, 36],
  ['iPhone quer 844 x 390', 844, 390, 34],
  ['iPad hoch 820 x 1180', 820, 1180, 44],
  ['iPad quer 1180 x 820', 1180, 820, 44],
  ['PC 1440 x 900', 1440, 900, 44],
  ['iPad quer 1024 x 768', 1024, 768, 44],
  ['iPad Pro quer 1366 x 1024', 1366, 1024, 44],
  ['PC 1920 x 1080', 1920, 1080, 44],
  ['PC, kleines Fenster 800 x 600', 800, 600, 44],
];
/** Zweispaltiges Querformat für iPad und PC, dazu Zwischengrößen und die untere Grenze. [Breite, Höhe] */
const WIDE_SIZES = [[1180, 820], [1024, 768], [1133, 744], [1366, 1024], [1180, 720], [1024, 660], [1440, 900], [1920, 1080], [1280, 640], [2560, 1080], [800, 600], [700, 521]];
const STATES = {
  'neues Spiel': '',
  'nach drei Darts': 'T20 T19 S20',
  'mit Checkout-Hilfe': 'T20 T20 T20 MISS MISS MISS T20 T20 T20 MISS MISS MISS',
  'Setup mit zwei Darts': 'T20 T20 T20 MISS MISS MISS T20 T20 T20 MISS MISS MISS MISS',
  'nach Bust': 'T20 T20 T20 MISS MISS MISS T20 T20 T20 MISS MISS MISS T20 T20 T20',
  'nach Checkout': 'T20 T20 T20 MISS MISS MISS T20 T20 T20 MISS MISS MISS T20 T19 D12',
};

function checkGame(app, minKey, state) {
  const box = (el) => el.getBoundingClientRect();
  const main = app.one('#main');
  const { innerWidth, innerHeight } = app.win;
  ok(main.scrollHeight - main.clientHeight <= 1, `${state}: scrollt um ${main.scrollHeight - main.clientHeight} px`);
  ok(app.doc.documentElement.scrollWidth <= innerWidth, `${state}: läuft seitlich über`);
  eq([box(main).left, box(main).right], [0, innerWidth], `${state}: leerer Streifen am Rand`);

  const keys = app.all('.game .key').map(box);
  eq(keys.length, 31, `${state}: Tasten`);
  ok(Math.max(...keys.map((k) => k.bottom)) <= innerHeight + 0.5, `${state}: Tasten ragen unten heraus`);
  const smallest = Math.min(...keys.map((k) => k.height));
  ok(smallest >= minKey - 0.5, `${state}: kleinste Taste ${smallest.toFixed(1)} px hoch`);
  ok(Math.min(...keys.map((k) => k.width)) >= 44, `${state}: Taste schmaler als 44 px`);

  for (const el of app.all('.pcard, .pcard__meta, .pcard__last-row, .checkout, .turn__slot')) {
    ok(el.scrollWidth <= el.clientWidth + 1, `${state}: Inhalt läuft über in .${el.classList[0]}`);
  }
  if (innerWidth <= 340) {
    for (const el of app.all('.game .key')) ok(el.scrollWidth <= el.clientWidth + 1, `${state}: Taste „${el.textContent}“ läuft über`);
    for (const el of app.all('.turn__slot, .turn__sum')) ok(el.scrollHeight <= el.clientHeight + 1, `${state}: „${el.textContent}“ unten abgeschnitten`);
  }
  // Kopfzeile: Verlassen, Titel und Menü stehen nebeneinander, jeder Text ganz sichtbar
  const parts = app.all('.game__bar > *');
  parts.forEach((el, i) => {
    ok(el.scrollWidth <= el.clientWidth + 1, `${state}: „${el.textContent}“ abgeschnitten`);
    if (i > 0) ok(box(parts[i - 1]).right <= box(el).left + 0.5, `${state}: „${parts[i - 1].textContent}“ überlappt „${el.textContent}“`);
  });
  ok(box(parts[0]).left >= 0 && box(parts.at(-1)).right <= innerWidth + 0.5, `${state}: Kopfzeile ragt heraus`);
  ok(box(parts[1]).height <= 30, `${state}: Titel mehrzeilig`);
  // Von oben nach unten darf sich nichts überlappen
  const column = ['.game__bar', '.game__players', '.checkout', '.turn', '.game__status'].map((s) => [s, box(app.one(s))]);
  if (box(app.one('.pad')).left < 10) column.push(['.pad', box(app.one('.pad'))]);
  for (let i = 1; i < column.length; i++) {
    const overlap = column[i - 1][1].bottom - column[i][1].top;
    ok(overlap <= 0.5, `${state}: ${column[i - 1][0]} überlappt ${column[i][0]} um ${overlap.toFixed(1)} px`);
  }
}

/** Sicherheitsabfrage: liegt ganz im Tastenfeld, Texte und Tasten vollständig und groß genug. */
function checkAsk(app, state) {
  const box = (el) => el.getBoundingClientRect();
  const pad = box(app.one('.pad'));
  const items = app.all('.pad__ask-title, .pad__ask p, .pad__ask .btn');
  eq(items.length, 4, `${state}: Titel, Text, zwei Tasten`);
  for (const el of items) {
    const r = box(el);
    ok(r.top >= pad.top - 0.5 && r.bottom <= pad.bottom + 0.5 && r.left >= 0 && r.right <= app.win.innerWidth, `${state}: „${el.textContent}“ ragt heraus`);
    ok(el.scrollWidth <= el.clientWidth + 1, `${state}: „${el.textContent}“ abgeschnitten`);
    if (el.matches('.btn')) ok(r.height >= 44, `${state}: Taste nur ${r.height.toFixed(1)} px hoch`);
  }
}

/** Menü: liegt ganz im Tastenfeld, vier Zeilen (am Matchende drei) und "Schließen" vollständig, groß genug und ohne Überlappung. */
function checkMenu(app, state) {
  const box = (el) => el.getBoundingClientRect();
  const pad = box(app.one('.pad'));
  const items = app.all('.pad__menu button').filter((el) => el.getClientRects().length);
  eq(items.length, isOver(app) ? 4 : 5, `${state}: Punkte und Schließen`);
  items.forEach((el, i) => {
    const r = box(el);
    ok(r.top >= pad.top - 0.5 && r.bottom <= pad.bottom + 0.5 && r.left >= pad.left && r.right <= pad.right + 0.5, `${state}: „${el.textContent}“ ragt heraus`);
    ok(r.height >= 44 && r.height < 72, `${state}: „${el.textContent}“ ${r.height.toFixed(1)} px hoch`);
    ok(el.scrollWidth <= el.clientWidth + 1, `${state}: „${el.textContent}“ abgeschnitten`);
    if (i > 0) ok(box(items[i - 1]).bottom <= r.top + 0.5, `${state}: „${el.textContent}“ überlappt`);
    const parts = [...el.children].map(box);
    parts.forEach((p, k) => k > 0 && ok(parts[k - 1].right <= p.left + 0.5, `${state}: Text überlappt in „${el.textContent}“`));
  });
  // Deutlich sichtbarer Schalter in beiden Stellungen
  const color = () => app.win.getComputedStyle(app.one('.pad__menu .switch')).backgroundColor;
  const column = () => ['.game__bar', '.game__players', '.checkout', '.turn', '.game__status', '.pad', '.key--undo'].map((s) => { const r = box(app.one(s)); return [r.top, r.left, r.width, r.height].map((n) => n.toFixed(1)).join(); });
  const [on, placeOn] = [color(), column()];
  app.press('Checkout-Hilfe');
  eq(column(), placeOn, `${state}: Ausschalten verschiebt etwas`);
  ok(color() !== on, `${state}: Schalterstellung nicht zu sehen`);
  app.press('Checkout-Hilfe');
}

const isOver = (app) => app.all('.pad .btn').some((b) => b.textContent === 'Nochmal');

/** Öffnet nacheinander Menü und Sicherheitsabfragen und prüft alle. */
function checkPanels(app, minKey, state) {
  app.press('Menü');
  checkGame(app, minKey, `${state}, Menü`);
  checkMenu(app, state);
  app.press('Schließen');
  app.pass();
  for (const ask of isOver(app) ? [askRestart] : [askRestart, askAbort]) {
    ask(app);
    checkGame(app, minKey, `${state}, ${ask.name}`);
    checkAsk(app, `${state}, ${ask.name}`);
    app.click('.pad__ask .btn'); // „Weiterspielen“, am Matchende „Abbrechen“
    app.pass();
  }
}

/** Ergebnis am Leg- und Matchende: liegt ganz zwischen Oberkante des Tastenfelds und den Tasten, alles lesbar und groß genug. */
function checkResult(app, state, buttons) {
  const box = (el) => el.getBoundingClientRect();
  const pad = box(app.one('.pad'));
  const shown = app.all('.pad .btn');
  eq(shown.map((b) => b.textContent), buttons, `${state}: Tasten`);
  const keys = [...shown, ...app.all('.pad .key--undo')]; // im Hochformat steht es neben der Aufnahme
  const top = Math.min(...keys.map((b) => box(b).top));
  const parts = app.all('.result > *');
  parts.forEach((el, i) => {
    const r = box(el);
    ok(r.top >= pad.top - 0.5 && r.bottom <= top + 0.5, `${state}: .${el.className} ragt heraus (${(pad.top - r.top).toFixed(1)} / ${(r.bottom - top).toFixed(1)} px)`);
    ok(r.left >= pad.left && r.right <= pad.right + 0.5 && el.scrollWidth <= el.clientWidth + 1, `${state}: .${el.className} zu breit`);
    if (i > 0) ok(box(parts[i - 1]).bottom <= r.top + 0.5, `${state}: .${el.className} überlappt`);
  });
  for (const el of app.all('.result__title, .result__score')) ok(box(el).height < parseFloat(app.win.getComputedStyle(el).fontSize) * 1.8, `${state}: .${el.className} mehrzeilig`);
  keys.forEach((b, i) => {
    const r = box(b);
    ok(b.scrollWidth <= b.clientWidth + 1, `${state}: „${b.textContent}“ abgeschnitten`);
    if (b.matches('.btn')) ok(r.height >= 44 && r.width >= 44, `${state}: „${b.textContent}“ nur ${r.width.toFixed(0)} x ${r.height.toFixed(0)} px`);
    ok(r.bottom <= Math.min(pad.bottom, app.win.innerHeight) + 0.5, `${state}: „${b.textContent}“ ragt unten heraus`);
    if (i > 0) ok(box(keys[i - 1]).right <= r.left + 0.5 || box(keys[i - 1]).bottom <= r.top + 0.5, `${state}: „${b.textContent}“ überlappt`); // Querformat: „Rückgängig“ in eigener Reihe
  });
}

/** Korrektur: Kopfzeile, Inhalt und Tasten ganz sichtbar und groß genug; scrollen darf nur der Inhalt von Liste und Vorschau. */
function checkFix(app, minKey, state) {
  const box = (el) => el.getBoundingClientRect();
  const { innerWidth, innerHeight } = app.win;
  const [main, body, view] = [app.one('#main'), app.one('.fix__body'), app.one('.fix').dataset.view];
  ok(main.scrollHeight - main.clientHeight <= 1 && app.doc.documentElement.scrollWidth <= innerWidth, `${state}: Seite scrollt`);
  ok(body.scrollWidth <= body.clientWidth, `${state}: Inhalt läuft seitlich über`);
  if (view === 'turn') ok(body.scrollHeight <= body.clientHeight + 1, `${state}: Aufnahme passt nicht, ${body.scrollHeight - body.clientHeight} px zu hoch`);
  else ok(body.clientHeight >= 150, `${state}: Inhalt nur ${body.clientHeight} px hoch`);
  const parts = app.all('.fix .game__bar > *');
  parts.forEach((el, i) => i > 0 && ok(box(parts[i - 1]).right <= box(el).left + 0.5, `${state}: Kopfzeile überlappt`));
  for (const el of app.all('.fix button, .fix .game__title, .fix__name, .fix__label, .fix__hint, .fix__sum, .fix li')) {
    const r = box(el);
    if (!r.width || app.win.getComputedStyle(el).visibility === 'hidden') continue;
    // „Bullseye“ steht mit sehr breiter Schrift auch im Spiel je Seite 1 px über, sichtbar und nicht abgeschnitten
    const slack = el.matches('.key') && innerWidth > 340 ? 2 : 1;
    ok(el.scrollWidth <= el.clientWidth + slack || app.win.getComputedStyle(el).display === 'inline', `${state}: „${el.textContent}“ abgeschnitten`);
    ok(r.left >= 0 && r.right <= innerWidth + 0.5, `${state}: „${el.textContent}“ ragt seitlich heraus`);
    if (!body.contains(el)) ok(r.top >= 0 && r.bottom <= innerHeight + 0.5, `${state}: „${el.textContent}“ ragt heraus`);
    if (el.matches('button')) ok(r.height >= (el.matches('.key') ? minKey : 44) - 0.5 && r.width >= 44, `${state}: „${el.textContent}“ nur ${r.width.toFixed(0)} x ${r.height.toFixed(0)} px`);
  }
}

/** Alle Meldungen des Spielbildschirms mit den längsten Werten. */
const MESSAGES = [
  T.game.helloYou, fill(T.game.hello, { name: 'Gast' }), T.game.nextYou, fill(T.game.next, { name: 'Gast' }),
  `${T.game.bustMsg} ${fill(T.game.next, { name: 'Gast' })}`, fill(T.game.winMsg, { dart: 'Bullseye' }),
  T.game.undoDart, fill(T.game.undoReopen, { name: 'Gast' }), fill(T.game.undoLeg, { n: 10 }), T.game.undoNone,
  'Korrektur übernommen. Gast ist dran.',
];

/** Die Meldung ist ganz zu sehen: Der Text liegt in seinem Feld und das Feld über den Tasten. */
function checkStatus(app, state) {
  const el = app.one('.game__status');
  const range = app.doc.createRange();
  range.selectNodeContents(el);
  const [text, field, turn, pad] = [range, el, app.one('.turn'), app.one('.pad')].map((x) => x.getBoundingClientRect());
  const at = `${state}: „${el.textContent}“`;
  ok(text.height > 0 && text.top >= field.top - 0.5 && text.bottom <= field.bottom + 0.5, `${at} ragt aus dem Feld (${text.height.toFixed(1)} in ${field.height.toFixed(1)} px)`);
  ok(text.left >= field.left - 0.5 && text.right <= field.right + 0.5, `${at} zu breit`);
  ok(text.top >= turn.bottom - 0.5 && text.bottom <= app.win.innerHeight, `${at} verdeckt`);
  if (pad.left < 10) ok(text.bottom <= pad.top + 0.5, `${at} um ${(text.bottom - pad.top).toFixed(1)} px von den Tasten verdeckt`);
}

/** Leg- und Matchende mit den längsten Werten: [Anzeigewerte, Tasten] */
const END = ['Nochmal', 'Fertig'];
const RESULTS = {
  'Leg-Ende': [{ phase: 'legFinished', nextStarterId: 'player-2' }, ['Nächstes Leg']],
  'Leg-Ende Solo': [{ phase: 'legFinished', nextStarterId: 'player-1', solo: true }, ['Nächstes Leg']],
  Matchsieg: [{ result: { type: 'win', winnerId: 'player-2' } }, END],
  Unentschieden: [{ result: { type: 'draw', winnerId: null } }, END],
  'Matchende Solo': [{ result: { type: 'solo', winnerId: null }, solo: true }, END],
};
function finished(view, { solo, ...values }) {
  if (!view) return null; // die Speicherung fragt auch nach, bevor das Spiel startet
  longest(view, { type: 'fixedLegs', legs: 10 });
  Object.assign(view, { phase: 'matchFinished', legNumber: 10, activePlayerId: null, legWinnerId: solo ? 'player-1' : 'player-2', nextStarterId: null, turn: { darts: [], points: 0 }, checkout: [], checkoutInRange: false }, values);
  view.players.forEach((p, i) => Object.assign(p, { id: `player-${i + 1}`, leg: { darts: 234, average: 150.5 } }));
  if (solo) view.players.length = 1;
  return view;
}

/** Längste mögliche Anzeigen, unabhängig davon, wie man sie erspielt. */
function longest(view, format) {
  if (!view) return null;
  view.format = format;
  view.turn = { darts: ['BULLSEYE', 'BULLSEYE'], points: 100 };
  view.checkout = ['BULLSEYE'];
  view.checkoutInRange = true;
  view.hasDarts = true;
  for (const p of view.players) Object.assign(p, { legsWon: 10, darts: 1234, average: 100.5, leg: { darts: 234, average: 100.5 }, lastTurn: { darts: ['T20', 'T20', 'T20'], points: 180, bust: false, checkout: false } });
  return view;
}

/** Merkt sich, wo „Rückgängig“ steht. Neben der Aufnahme darf es mit der Höhe der Karten wandern, aber nur so weit, dass die frühere Mitte noch gut in der Tippfläche liegt. */
function holdUndo(app) {
  const at = () => { const r = app.one('.key--undo').getBoundingClientRect(); return [r.left, r.width, r.height, r.top]; };
  const before = at();
  return (state) => {
    const now = at();
    const slack = app.one('.key--undo').closest('.turn') ? now[2] / 2 - 10 : 0.5; // ein Tipp auf die frühere Mitte trifft weiter sicher
    now.forEach((n, i) => ok(Math.abs(n - before[i]) <= (i === 3 ? slack : 0.5), `${state}: Rückgängig verschoben, ${before.map(Math.round)} zu ${now.map(Math.round)}`));
  };
}

suite('Oberfläche: Layout', () => {
  test('Checkout-Zeile: jedes Setup und der Hinweis ohne Vorschlag passen in allen Größen in eine Zeile, die Zeile bleibt gleich hoch', async () => {
    for (const [name, width, height] of GAME_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        const store = await startGame(app);
        const real = store.getView;
        let height = null;
        const cases = [{}, ...[['T20', 'T20'], ['T20', 'BULL'], ['T17', 'T18'], ['T20']].flatMap((route) => [{ setup: { route, rest: 36, finish: 'D18' } }, { setup: { route, rest: 110, finish: null } }])];
        for (const values of cases) {
          store.getView = () => ({ ...real(), checkout: [], setup: null, checkoutInRange: true, ...values });
          await app.go('#/spielen');
          await app.go('#/spiel');
          const row = app.one('.checkout');
          const box = row.getBoundingClientRect();
          const at = `${name}: „${app.text('.checkout')}“`;
          ok(row.scrollWidth <= row.clientWidth + 1, `${at} läuft über`);
          for (const el of app.all('.checkout > *')) {
            const range = app.doc.createRange();
            range.selectNodeContents(el);
            ok(range.getClientRects().length === 1, `${at}: „${el.textContent}“ umgebrochen`);
            const r = el.getBoundingClientRect();
            ok(r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5, `${at} ragt heraus`);
          }
          height ??= box.height;
          eq(box.height, height, `${at}: Höhe der Zeile`);
        }
        store.getView = real;
      });
    }
  });

  for (const [name, width, height, minKey] of GAME_SIZES) {
    test(`Spielbildschirm ${name}: nichts scrollt, überlappt oder ragt heraus`, () =>
      withApp({ width, height, hash: '#/spielen' }, async (app) => {
        for (const [state, codes] of Object.entries(STATES)) {
          await startGame(app);
          if (codes) gameOf(app).tap(codes);
          checkGame(app, minKey, state);
          await app.go('#/spielen');
        }
        for (const format of [{ type: 'bestOf', legs: 7 }, { type: 'fixedLegs', legs: 10 }]) {
          const store = await storeOf(app);
          const real = store.getView;
          store.getView = () => longest(real(), format);
          await startGame(app);
          for (const theme of ['green', 'dark', 'blue', 'red']) {
            app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
            const state = `längste Werte, ${format.type}, ${theme}`;
            checkGame(app, minKey, state);
            checkPanels(app, minKey, state);
          }
          store.getView = real;
          await app.go('#/spielen');
        }
      }));
  }

  test('Jede Meldung ist in allen Größen ganz zu sehen und verschiebt keine Taste', async () => {
    for (const [name, width, height] of GAME_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        const store = await startGame(app, { start: 301, format: { type: 'fixedLegs', legs: 2 } });
        const game = gameOf(app);
        const keys = () => app.all('.pad .key').map((k) => { const r = k.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => n.toFixed(1)).join(); });
        const place = keys();
        const undoStays = holdUndo(app);
        const check = (text) => {
          eq(game.status(), text);
          checkStatus(app, name);
          eq(keys(), place, `${name}: „${text}“ verschiebt Tasten`);
          undoStays(`${name}: „${text}“`);
        };
        // Im Spiel ausgelöst
        check('Du beginnst.');
        game.tap('T20 T20 T20');
        game.undo();
        check('Du: Aufnahme wieder offen.');
        game.tap('T20 T20 T20 T20');
        game.undo();
        check('Gast: Aufnahme wieder offen.');
        game.tap('T20 T20 T20'); // beide Rest 121, dann Rest 1
        check('Bust! 0 Punkte. Gast ist dran.');
        game.undo(20);
        winLeg(app, store, 0);
        game.undo();
        check('Leg 1 läuft wieder.');
        // Alle Texte mit den längsten Werten
        for (const text of MESSAGES) {
          app.one('.game__status').textContent = text;
          check(text);
        }
      });
    }
  });

  test('Querformat ab 1024 px: Das Spiel nutzt die ganze Breite, danach ist die Seitenleiste wieder da', async () => {
    for (const [width, height] of [[1024, 768], [1180, 820], [1440, 900], [1920, 1080]]) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        const main = () => { const r = app.one('#main').getBoundingClientRect(); return [r.left, r.right]; };
        const before = main();
        ok(before[0] > 200, `${width}: Seitenleiste vor dem Spiel`);
        await startGame(app);
        checkGame(app, 44, `${width} x ${height}`);
        const [left, right] = [app.one('.pcard').getBoundingClientRect().left, width - app.one('.pad').getBoundingClientRect().right];
        ok(Math.abs(left - right) <= 20, `${width}: Rand links ${left.toFixed(0)} px, rechts ${right.toFixed(0)} px`);
        await app.go('#/spielen');
        eq(main(), before, `${width}: nach dem Spiel`);
      });
    }
  });

  test('Querformat iPad und PC: links der ganze Spielstand, rechts große Tasten über die volle Höhe, Rückgängig abgesetzt darunter, in allen vier Erscheinungsbildern', async () => {
    for (const [width, height] of WIDE_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        const store = await storeOf(app);
        const real = store.getView;
        const box = (s) => (typeof s === 'string' ? app.one(s) : s).getBoundingClientRect();
        for (const setup of [null, { route: ['T20', 'T18'], rest: 40, finish: 'D20' }]) {
          store.getView = () => {
            const view = longest(real(), { type: 'bestOf', legs: 7 });
            return view && Object.assign(view, setup ? { checkout: [], setup } : {});
          };
          await startGame(app);
          for (const theme of ['green', 'dark', 'blue', 'red']) {
            app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
            const at = `${width} x ${height}, ${theme}`;
            checkGame(app, 44, at);
            const pad = box('.pad');
            ok(pad.top <= 16 && height - pad.bottom <= 20 && height - pad.bottom >= 0, `${at}: Eingabe nutzt nicht die ganze Höhe (oben ${pad.top.toFixed(0)}, unten ${(height - pad.bottom).toFixed(0)} px frei)`);
            for (const el of app.all('.pad .key')) {
              const r = box(el);
              ok(r.left >= pad.left && r.right <= pad.right && r.top >= pad.top && r.bottom <= pad.bottom, `${at}: „${el.textContent}“ ragt aus dem Tastenfeld`);
              ok(el.scrollWidth <= el.clientWidth + 1, `${at}: „${el.textContent}“ abgeschnitten`);
            }
            const num = box('.key--num');
            ok(num.height >= height * 0.1 && num.width >= 50, `${at}: Zahlentaste nur ${num.width.toFixed(0)} x ${num.height.toFixed(0)} px`);
            const [undo, bull] = [box('.key--undo'), box('[data-key="bull"]')];
            ok(undo.top - bull.bottom >= 16 && undo.width >= pad.width * 0.9, `${at}: Rückgängig nicht klar getrennt`);
            const colors = ['.key--undo', '.key--num'].map((s) => app.win.getComputedStyle(app.one(s)).backgroundColor);
            ok(colors[0] !== colors[1], `${at}: Rückgängig sieht aus wie ein Trefferfeld`);
            // Links: alles sichtbar, nichts abgeschnitten, keine Lücke zwischen Karten und Checkout-Zeile
            for (const el of app.all('.pcard__name, .pcard__head > :last-child, .pcard__rest, .pcard__stat, .pcard__last-label, .pcard__last-row, .checkout > *, .turn__slot, .turn__sum, .game__status')) {
              const r = box(el);
              ok(r.height > 0 && r.left >= 0 && r.right <= pad.left && r.bottom <= height, `${at}: „${el.textContent}“ nicht ganz links zu sehen`);
              ok(el.scrollWidth <= el.clientWidth + 1 || app.win.getComputedStyle(el).display === 'inline', `${at}: „${el.textContent}“ abgeschnitten`);
            }
            app.all('.pcard').forEach((card) => {
              const parts = ['.pcard__head', '.pcard__rest', '.pcard__meta', '.pcard__last'].map((s) => box(card.querySelector(s)));
              parts.forEach((r, i) => ok(r.bottom <= box(card).bottom + 0.5 && (!i || parts[i - 1].bottom <= r.top + 0.5), `${at}: Werte in der Karte überlappen`));
            });
            ok(parseFloat(app.win.getComputedStyle(app.one('.pcard__rest')).fontSize) >= 60, `${at}: Rest zu klein`);
            ok(box('.checkout').top - box('.pcard').bottom <= 24 && height - box('.game__status').bottom <= 24, `${at}: Leerfläche links`);
            ok(box('.checkout').right - Math.max(...app.all('.checkout > *').map((el) => box(el).right)) >= 0, `${at}: Checkout-Zeile läuft über`);
          }
          store.getView = real;
          await app.go('#/spielen');
        }
      });
    }
  });

  test('Aufleuchten: in allen vier Erscheinungsbildern sichtbar und ohne Verschiebung (iPhone, iPad, PC)', async () => {
    const boxes = (app) => app.all('.game *').map((el) => Object.values(el.getBoundingClientRect().toJSON()).join());
    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [820, 1180], [1180, 820], [1440, 900]]) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        await startGame(app);
        const game = gameOf(app);
        const style = (key) => app.win.getComputedStyle(key);
        const keys = ['.key--quick', '.key--miss', '.key--num', '[data-key="bull"]', '[data-key="bullseye"]'].map(app.one);
        const colors = new Set();
        for (const theme of ['green', 'dark', 'blue', 'red']) {
          app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
          for (const key of keys) {
            const at = `${width} x ${height}, ${theme}, „${key.textContent}“`;
            const plain = style(key).backgroundColor;
            key.click();
            const [animation] = key.getAnimations();
            animation.pause();
            animation.currentTime = 0;
            const hit = style(key).backgroundColor;
            colors.add(`${theme} ${hit}`);
            ok(hit !== plain, `${at}: nicht zu sehen (${plain})`);
            const during = boxes(app);
            animation.finish();
            eq(boxes(app), during, `${at}: Layout verschoben`);
            eq(style(key).backgroundColor, plain, `${at}: danach`);
            game.undo();
          }
        }
        eq([...colors], ['green', 'dark', 'blue', 'red'].map((id) => `${id} ${id === 'dark' ? 'rgb(96, 96, 96)' : 'rgb(201, 206, 213)'}`), 'Farben');
      });
    }
  });

  test('Querformat: Spielerwechsel hebt den aktiven Spieler hervor, die Werte stehen als „Leg-Ø“ und „Darts“ in der Karte', () =>
    withApp({ width: 1180, height: 820, hash: '#/spielen' }, async (app) => {
      await startGame(app);
      const game = gameOf(app);
      const color = (i) => app.win.getComputedStyle(app.one(`.pcard[data-player="${i}"]`)).backgroundColor;
      const [active, other] = [color(0), color(1)];
      ok(active !== other, 'hervorgehoben');
      game.tap('T20 S20 S5');
      eq([game.active(), color(0), color(1)], [[1], other, active], 'nach dem Spielerwechsel');
      const stats = app.all('.pcard[data-player="0"] .pcard__stat').map((row) => {
        const range = app.doc.createRange();
        range.selectNodeContents(row);
        const value = row.querySelector('.pcard__stat-value').getBoundingClientRect();
        return [row.textContent.trim(), value.right > row.getBoundingClientRect().right - 1];
      });
      eq(stats, [['Leg-Ø 85,00', true], ['3 Darts', true]], 'Werte rechts');
      game.undo();
      eq([game.active(), color(0)], [[0], active], 'nach Rückgängig');
    }));

  test('iPad drehen: hochkant und quer wechseln vollständig, der Spielstand bleibt', () =>
    withApp({ width: 820, height: 1180, hash: '#/spielen' }, async (app) => {
      const store = await startGame(app);
      gameOf(app).tap('T20 S20');
      const { frameElement: frame } = app.win;
      const place = () => app.all('.game .key, .pcard, .turn, .checkout, .game__status').map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); });
      const before = place();
      for (const [width, height, parent] of [[1180, 820, '.pad__row--extra'], [820, 1180, '.turn']]) {
        frame.style.width = `${width}px`;
        frame.style.height = `${height}px`;
        await waitFor(() => app.doc.querySelector(`${parent} > .key--undo`), `${width} x ${height}`);
        checkGame(app, 44, `${width} x ${height}`);
        eq(store.getView().turn.darts, ['T20', 'S20'], 'Spielstand');
      }
      eq(place(), before, 'wieder hochkant: alles am selben Platz');
    }));

  for (const [name, width, height, minKey] of GAME_SIZES) {
    test(`Leg- und Matchende ${name}: Ergebnis passt vollständig, in allen vier Erscheinungsbildern`, () =>
      withApp({ width, height, hash: '#/spielen' }, async (app) => {
        const store = await storeOf(app);
        const real = store.getView;
        for (const [state, [values, buttons]] of Object.entries(RESULTS)) {
          store.getView = () => finished(real(), values);
          await startGame(app);
          for (const theme of ['green', 'dark', 'blue', 'red']) {
            app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
            const at = `${state}, ${theme}`;
            checkGame(app, minKey, at);
            checkResult(app, at, buttons);
            checkPanels(app, minKey, at);
          }
          await app.go('#/spielen');
        }
        store.getView = real;
      }));
  }

  for (const [name, width, height, minKey] of GAME_SIZES) {
    test(`Korrektur ${name}: Liste, Aufnahme und Vorschau passen, Tasten stehen wie im Spiel, in allen vier Erscheinungsbildern`, () =>
      withApp({ width, height, hash: '#/spielen' }, async (app) => {
        await startGame(app, { start: 501, format: { type: 'fixedLegs', legs: 10 } });
        gameOf(app).tap('BULLSEYE BULLSEYE BULLSEYE T20 T20 T20 BULLSEYE BULLSEYE BULLSEYE T20 T20 T20 S1');
        const fix = fixOf(app);
        // Miss und die untere Reihe sind im Hochformat des Spiels anders aufgeteilt
        const keys = (root) => app.all(`${root} .key`).filter((k) => k.matches('.key--quick, .key--mult, .key--num')).map((k) => { const r = k.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
        const inGame = keys('.game');
        const samePlace = (now, state) => {
          eq(now.length, inGame.length, `${state}: Anzahl`);
          const off = Math.max(...now.flatMap((k, i) => k.map((n, j) => Math.abs(n - inGame[i][j]))));
          ok(off <= 0.1, `${state}: ${off.toFixed(2)} px verschoben`); // Browser runden auf 1/64 px
        };
        for (const theme of ['green', 'dark', 'blue', 'red']) {
          app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
          fix.open();
          checkFix(app, minKey, `${theme}, Liste`);
          fix.openTurn(4);
          checkFix(app, minKey, `${theme}, Aufnahme`);
          samePlace(keys('.fix'), `${theme}: Tasten wie im Spiel`);
          const plain = app.win.getComputedStyle(app.one('.fix .turn__slot')).backgroundColor;
          fix.pickDart(0);
          ok(app.win.getComputedStyle(app.one('.fix [aria-pressed="true"]')).backgroundColor !== plain, `${theme}: Auswahl nicht zu sehen`);
          checkFix(app, minKey, `${theme}, Dart gewählt`);
          fix.pickPlace(1);
          checkFix(app, minKey, `${theme}, Stelle gewählt`);
          fix.tap('BULLSEYE');
          ok(fix.rows().length >= 4 && !app.one('.fix__actions .btn--primary').disabled, 'Vorschau mit Nachrücken');
          checkFix(app, minKey, `${theme}, Vorschau`);
          app.press('Weiter ändern');
          app.pass();
          eq(app.all('.fix [data-dart]').length, 4, 'vier Darts im Entwurf');
          checkFix(app, minKey, `${theme}, vier Darts`);
          fix.pickDart(3);
          fix.tap('S1');
          app.press('Abbrechen');
          app.pass();
          samePlace(keys('.game'), `${theme}: Spiel danach`);
        }
        // Widerspruch mit langem Text
        gameOf(app).undo(1);
        await app.go('#/spielen');
        const store = await startGame(app, { start: 301 });
        winLeg(app, store, 0);
        fix.open();
        fix.openTurn(0);
        fix.pickDart(0);
        fix.tap('BULLSEYE');
        ok(app.visible('.fix__issue'), 'Widerspruch');
        checkFix(app, minKey, 'Widerspruch');
      }));
  }

  test('Rückgängig: im Hochformat „Zurück“ neben der Aufnahme mit großer Tippfläche und weit weg von den Eingabetasten, im Querformat „Rückgängig“ im Tastenfeld', async () => {
    for (const [name, width, height] of GAME_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        const store = await startGame(app, { start: 301 });
        const game = gameOf(app);
        const box = (el) => el.getBoundingClientRect();
        game.tap('BULLSEYE BULLSEYE');
        const key = app.one('.key--undo');
        eq(app.all('.key--undo').length, 1, `${name}: Tasten`);
        const others = app.all('.game .pad .key').filter((k) => k !== key).map(box);
        const missGap = box(app.one('.key--miss')).left - box(app.all('.key--quick').at(-1)).right;
        if (width > height) {
          eq([key.innerText.trim(), key.previousElementSibling.dataset.key], ['Rückgängig', 'bullseye'], `${name}: Querformat`);
          ok(height > 520 ? missGap >= 11 : Math.round(missGap) === 6, `${name}: Miss ${missGap.toFixed(1)} px neben der Schnellwahl`);
          return;
        }
        const tap = box(key);
        const border = parseFloat(app.win.getComputedStyle(key).borderTopWidth);
        eq([key.innerText.trim(), key.parentElement.className], ['Zurück', 'turn turn--undo'], `${name}: Platz`);
        ok(tap.width >= 60 && tap.height >= 54, `${name}: Tippfläche nur ${tap.width.toFixed(1)} x ${tap.height.toFixed(1)} px`);
        ok(tap.left >= 0 && tap.right <= width && key.scrollWidth <= key.clientWidth && key.scrollHeight <= key.clientHeight, `${name}: „Zurück“ abgeschnitten`);
        // Auch der unsichtbare Rand trifft die Taste und nimmt keiner anderen etwas weg
        const [x, y] = [(tap.left + tap.right) / 2, (tap.top + tap.bottom) / 2];
        for (const [px, py] of [[x, y], [tap.left + 1, y], [tap.right - 1, y], [x, tap.top + 1], [x, tap.bottom - 1]]) {
          ok(app.doc.elementFromPoint(px, py)?.closest('button') === key, `${name}: Tipp bei ${px.toFixed(0)}, ${py.toFixed(0)} trifft nicht`);
        }
        ok(tap.left >= box(app.one('.turn__sum')).right - 0.5, `${name}: überdeckt die Summe`);
        const nearest = Math.min(...others.map((r) => r.top)) - (tap.bottom - border);
        ok(nearest >= 30, `${name}: nur ${nearest.toFixed(1)} px bis zur nächsten Eingabetaste`);
        ok(missGap >= 11.5, `${name}: Miss nur ${missGap.toFixed(1)} px neben der Schnellwahl`);
        key.click();
        eq(store.getView().turn.darts, ['BULLSEYE'], `${name}: ein Dart entfernt`);
      });
    }
  });

  test('Drehen während des Spiels: immer genau eine Rückgängig-Taste am richtigen Platz, der Spielstand bleibt', async () => {
    await withApp({ width: 390, height: 844, hash: '#/spielen' }, async (app) => {
      const store = await startGame(app);
      const game = gameOf(app);
      game.tap('T20 S20');
      const frame = app.win.frameElement;
      const turn = async (width, height) => {
        frame.style.width = `${width}px`;
        frame.style.height = `${height}px`;
        const parent = width > height ? '.pad__row--extra' : '.turn';
        await waitFor(() => app.doc.querySelector(`${parent} > .key--undo`), `${width} x ${height}`);
        checkGame(app, width > height ? 34 : 44, `${width} x ${height}`);
        eq(app.all('.pad__row--extra > .key').map((k) => k.dataset.key ?? k.textContent.trim()), ['bull', 'bullseye', ...(width > height ? ['Rückgängig'] : [])], 'untere Reihe');
      };
      await turn(844, 390);
      game.undo();
      await turn(390, 844);
      eq(store.getView().turn.darts, ['T20'], 'nach dem Drehen');
      app.press('Menü');
      await turn(844, 390);
      eq(app.one('.key--undo').disabled, true, 'gedreht mit offenem Menü');
      app.press('Schließen');
      app.pass();
      await turn(390, 844);
      game.undo();
      eq(store.getView().turn.darts, [], 'danach frei');
      winLeg(app, store, 0);
      await turn(844, 390);
      eq(game.result().buttons.includes('Rückgängig'), true, 'Ende im Querformat');
      await turn(390, 844);
      eq(game.result().buttons, ['Zurück', 'Nochmal', 'Fertig'], 'Ende im Hochformat');
    });
  });

  test('Leg-Ende verschiebt nichts: Das Tastenfeld bleibt in allen Größen genau stehen, Rückgängig innerhalb seiner Tippfläche', async () => {
    for (const [name, width, height] of GAME_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        const store = await startGame(app, { start: 301, format: { type: 'fixedLegs', legs: 2 } });
        const undoStays = holdUndo(app);
        const place = () => ['.pad'].flatMap((s) => { const r = app.one(s).getBoundingClientRect(); return [r.top, r.left, r.width, r.height].map(Math.round); });
        const before = place();
        winLeg(app, store, 0);
        eq(place(), before, `${name}: Leg-Ende`);
        undoStays(`${name}: Leg-Ende`);
        pressResult(app, 'Nächstes Leg');
        winLeg(app, store, 1);
        eq(place(), before, `${name}: Matchende`);
        undoStays(`${name}: Matchende`);
      });
    }
  });

  test('Startseite: „Fortsetzen“ und „Letzte Spiele“ sind immer gleich hoch, ob leer, Solo, zwei Spieler, Leg- oder Matchende; nichts ist abgeschnitten, in allen Größen, Erscheinungsbildern und mit breiter Schrift', async () => {
    const fixed = (legs) => ({ type: 'fixedLegs', legs });
    const all = (store, winner) => {
      const codes = 'T20 T20 T20 T20 T7 D20'.split(' ');
      while (store.getView().phase === 'playing') store.throwDart(store.getView().activePlayerId === store.getView().players[winner].id ? codes.shift() : 'MISS');
    };
    const match = (legs, winnerOf) => (store) => {
      for (let leg = 0; leg < legs; leg++) {
        if (leg) store.startNextLeg();
        all(store, winnerOf(leg));
      }
    };
    const VARIANTS = {
      'Solo ohne Dart': [{ players: 1, startScore: 501, format: fixed(10) }, () => {}],
      'Solo am Leg-Ende': [{ players: 1, startScore: 301, format: fixed(10) }, match(9, () => 0)],
      'Solo am Matchende': [{ players: 1, startScore: 301, format: fixed(1) }, match(1, () => 0)],
      'zwei Spieler': [{ players: 2, startScore: 501, format: { type: 'bestOf', legs: 7 } }, (store) => 'T20 T20 T20 T20'.split(' ').forEach((code) => store.throwDart(code))],
      'zwei Spieler am Leg-Ende': [{ players: 2, startScore: 301, format: fixed(10) }, match(9, () => 1)],
      'zwei Spieler am Matchende': [{ players: 2, startScore: 301, format: { type: 'bestOf', legs: 1 } }, match(1, () => 1)],
      Unentschieden: [{ players: 2, startScore: 301, format: fixed(2) }, match(2, (leg) => leg)],
    };
    for (const [name, width, height] of [...GAME_SIZES, ['iPhone SE quer', 568, 320], ['iPad hoch', 768, 1024]]) {
      for (const font of ['', 'Verdana, "DejaVu Sans", sans-serif']) {
        await withApp({ width, height }, async (app) => {
          if (font) app.doc.documentElement.style.setProperty('--font', font);
          const store = await storeOf(app);
          const storage = await storageOf(app);
          const heights = new Map();
          const check = (variant) => {
            const at = `${name}${font ? ', breite Schrift' : ''}, ${variant}`;
            const cards = app.all('.start-card');
            eq(cards.length, 2, `${at}: zwei Karten`);
            for (const theme of ['green', 'dark', 'blue', 'red']) {
              app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
              heights.set(`${variant}, ${theme}`, cards.map((c) => c.getBoundingClientRect().height));
              for (const el of cards) {
                const box = el.getBoundingClientRect();
                const inner = [...el.querySelectorAll('*')].filter((x) => x.getClientRects().length && !x.closest('svg'));
                for (const x of inner) {
                  const r = x.getBoundingClientRect();
                  ok(r.top >= box.top && r.bottom <= box.bottom + 0.5 && r.left >= box.left && r.right <= box.right + 0.5, `${at}: „${x.textContent}“ ragt heraus`);
                  ok(x.scrollWidth <= x.clientWidth + 1 || app.win.getComputedStyle(x).display === 'inline', `${at}: „${x.textContent}“ abgeschnitten`);
                }
                const blocks = [...el.children].map((x) => x.getBoundingClientRect());
                blocks.forEach((r, i) => i > 0 && ok(blocks[i - 1].bottom <= r.top + 0.5, `${at}: Inhalt überlappt`));
              }
              ok(app.doc.documentElement.scrollWidth <= width, `${at}: seitlicher Überlauf`);
            }
          };
          check('leer');
          for (const [variant, [options, play]] of Object.entries(VARIANTS)) {
            store.start(options);
            play(store);
            store.pause();
            check(variant);
          }
          await waitFor(() => !storage.getState().unsaved, 'gespeichert');
          const rows = app.all('[data-game]');
          eq(rows.length, 3, `${name}: weitere Spiele`);
          rows.forEach((row) => {
            const r = row.getBoundingClientRect();
            ok(r.height >= 44 && row.scrollWidth <= row.clientWidth + 1 && r.right <= width, `${name}: Zeile „${row.textContent}“`);
          });
          const values = [...heights.values()].flat();
          ok(Math.max(...values) - Math.min(...values) < 0.5, `${name}${font ? ', breite Schrift' : ''}: ${JSON.stringify(Object.fromEntries([...heights].filter(([key]) => key.endsWith('green'))))}`);
        });
      }
    }
  });

  test('Karte „Offenes Spiel“ und Abfrage in den Einstellungen: vollständig sichtbar, in allen Größen und Erscheinungsbildern', async () => {
    /** Jedes Element lässt sich ganz in den sichtbaren Bereich rollen, nichts ist abgeschnitten oder überlappt. */
    const check = (app, width, height, items, at) => {
      const nav = app.one('#nav').getBoundingClientRect();
      const bottom = nav.top > 0 ? nav.top : height;
      /** Fläche des Inhalts: Überschriften sind so breit wie die Karte, ihr Text nicht. */
      const textBox = (el) => {
        const range = app.doc.createRange();
        range.selectNodeContents(el);
        return el.matches('.btn') ? el.getBoundingClientRect() : range.getBoundingClientRect();
      };
      items.forEach((el, i) => {
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        ok(r.height > 0 && r.top >= 0 && r.bottom <= bottom + 0.5 && r.left >= 0 && r.right <= width, `${at}: „${el.textContent}“ ragt heraus`);
        ok(el.scrollWidth <= el.clientWidth + 1 || app.win.getComputedStyle(el).display === 'inline', `${at}: „${el.textContent}“ abgeschnitten`);
        if (el.matches('.btn')) ok(r.height >= 44, `${at}: Taste nur ${r.height.toFixed(1)} px hoch`);
        // Tasten dürfen neben dem vorigen Element stehen, aber nie darüber
        const own = textBox(el);
        const over = (o) => !(o.bottom <= own.top + 0.5 || o.top >= own.bottom - 0.5 || o.right <= own.left + 0.5 || o.left >= own.right - 0.5);
        if (i > 0) ok(!items.filter((o) => o !== el).some((o) => over(textBox(o))), `${at}: „${el.textContent}“ überlappt`);
      });
      ok(app.doc.documentElement.scrollWidth <= width, `${at}: seitlicher Überlauf`);
    };
    for (const [name, width, height] of GAME_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        await startGame(app, { format: { type: 'bestOf', legs: 7 } }); // längster Titel
        const updates = await fakeUpdates(app);
        updates.offer();
        await app.go('#/spielen');
        const themes = ['green', 'dark', 'blue', 'red'];
        for (const theme of themes) {
          app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
          const at = `${name}, ${theme}, Karte`;
          const items = app.all('.page .card > .card__title, .page .card > .card__text, .open-game__player, .open-game__state, .page .card .btn');
          eq(items.length, 6, `${at}: Titel, Format, zwei Spieler, Meldung, Taste`);
          check(app, width, height, items, at);
          for (const row of app.all('.open-game__player')) {
            const cells = [...row.children].map((c) => c.getBoundingClientRect());
            cells.forEach((c, i) => i > 0 && ok(cells[i - 1].right <= c.left + 0.5, `${at}: Werte überlappen in „${row.textContent}“`));
            ok(row.getBoundingClientRect().height < 48, `${at}: Zeile umgebrochen`);
          }
          app.one('#main').scrollTop = 0;
          const [button, start] = ['.page .card .btn', '.action-bar .btn'].map((s) => app.one(s).getBoundingClientRect());
          ok(button.top >= 0 && button.bottom <= start.top, `${at}: Taste ohne Rollen verdeckt oder nicht ganz zu sehen`);
        }
        await app.go('#/start');
        for (const theme of themes) {
          app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
          const items = app.all('.card--open-game > .card__text, .open-game__player, .open-game__state, .card--open-game .btn');
          eq(items.length, 5, `${name}, ${theme}, Start: Format, zwei Spieler, Meldung, Taste`);
          check(app, width, height, items, `${name}, ${theme}, Start`);
        }
        await app.go('#/einstellungen');
        app.press('Jetzt aktualisieren');
        for (const theme of themes) {
          app.doc.documentElement.dataset.theme = theme;
          const items = app.all('.start-ask__title, .start-ask p, .start-ask .btn');
          eq(items.length, 4, 'Titel, Text, zwei Tasten');
          check(app, width, height, items, `${name}, ${theme}, Aktualisieren`);
        }
      });
    }
  });

  test('Neues Spiel: Starttaste erreichbar, nichts läuft über, in allen Größen, Formaten und Erscheinungsbildern', async () => {
    for (const [name, width, height] of GAME_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        for (const theme of ['green', 'dark', 'blue', 'red']) {
          app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
          app.press('2 Spieler');
          for (const choice of ['Best of', 'Leg-Anzahl', 'Solo']) {
            app.press(choice);
            const at = `${name}, ${theme}, ${choice}`;
            const main = app.one('#main');
            const nav = app.one('#nav').getBoundingClientRect();
            const bottom = nav.top > 0 ? nav.top : height; // Tab-Leiste unten oder Seitenleiste links
            for (const top of [0, main.scrollHeight]) {
              main.scrollTop = top;
              const btn = app.one('.action-bar .btn').getBoundingClientRect();
              ok(btn.top >= 0 && btn.bottom <= bottom + 0.5, `${at}: Starttaste nicht erreichbar`);
            }
            main.scrollTop = main.scrollHeight;
            const lastControl = app.all('.segmented').filter((el) => el.getClientRects().length).at(-1).getBoundingClientRect();
            ok(lastControl.bottom <= app.one('.action-bar .btn').getBoundingClientRect().top, `${at}: letzte Auswahl verdeckt`);
            ok(main.scrollWidth <= main.clientWidth && app.doc.documentElement.scrollWidth <= width, `${at}: seitlicher Überlauf`);
            for (const el of app.all('.segmented__option, .action-bar .btn').filter((x) => x.getClientRects().length)) {
              const box = el.getBoundingClientRect();
              ok(el.scrollWidth <= el.clientWidth + 1, `${at}: „${el.textContent}“ abgeschnitten`);
              ok(box.height >= 39.5 && box.width >= 44, `${at}: „${el.textContent}“ nur ${box.width.toFixed(0)} x ${box.height.toFixed(0)} px`);
            }
          }
        }
      });
    }
  });

  test('Alle Seiten ohne seitlichen Überlauf bei 320, 390, 820 und 1440 px Breite', async () => {
    for (const [width, height] of [[320, 568], [390, 844], [820, 1180], [1440, 900]]) {
      await withApp({ width, height, hash: '#/start' }, async (app) => {
        for (const route of ['spielen', 'training', 'statistik', 'einstellungen', 'erscheinungsbild', 'schnellwahl', 'design', 'start']) {
          await app.go(`#/${route}`);
          const main = app.one('#main');
          ok(main.scrollWidth <= main.clientWidth && app.doc.documentElement.scrollWidth <= width, `${route} bei ${width} px`);
        }
      });
    }
  });

  test('Aktiver Spieler ist in allen vier Erscheinungsbildern anders hinterlegt als der inaktive', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      await startGame(app);
      const background = (i) => app.win.getComputedStyle(app.one(`.pcard[data-player="${i}"]`)).backgroundColor;
      const seen = new Set();
      for (const theme of ['green', 'dark', 'blue', 'red']) {
        app.doc.documentElement.dataset.theme = theme; // nur im Rahmen, deine Auswahl bleibt unberührt
        ok(background(0) !== background(1), theme);
        seen.add(background(0));
        const [active, other] = [background(0), background(1)];
        gameOf(app).tap('MISS MISS MISS');
        eq([background(0), background(1)], [other, active], `${theme}: nach dem Spielerwechsel`);
        gameOf(app).undo(3);
        eq([background(0), background(1)], [active, other], `${theme}: nach Rückgängig`);
      }
      eq(seen.size, 4, 'verschiedene Flächen');
    }));
});
