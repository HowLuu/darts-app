/* Oberfläche: Spielbildschirm und Seiten in festen Größen (ohne Safe Areas). */
import { fill, T } from '../../js/texts/de.js';
import { eq, ok, suite, test } from '../core/harness.js';
import { askRestart, fakeUpdates, fixOf, gameOf, pressResult, startGame, storeOf, winLeg, withApp } from './app.js';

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
];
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

/** Menü: liegt ganz im Tastenfeld, drei Zeilen und "Schließen" vollständig, groß genug und ohne Überlappung. */
function checkMenu(app, state) {
  const box = (el) => el.getBoundingClientRect();
  const pad = box(app.one('.pad'));
  const items = app.all('.pad__menu button');
  eq(items.length, 4, `${state}: drei Punkte und Schließen`);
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

/** Öffnet nacheinander Menü und Sicherheitsabfrage und prüft beide. */
function checkPanels(app, minKey, state) {
  app.press('Menü');
  checkGame(app, minKey, `${state}, Menü`);
  checkMenu(app, state);
  app.press('Schließen');
  app.pass();
  askRestart(app);
  checkGame(app, minKey, `${state}, Sicherheitsabfrage`);
  checkAsk(app, state);
  app.press('Abbrechen');
  app.pass();
}

/** Ergebnis am Leg- und Matchende: liegt ganz zwischen Oberkante des Tastenfelds und den Tasten, alles lesbar und groß genug. */
function checkResult(app, state, buttons) {
  const box = (el) => el.getBoundingClientRect();
  const pad = box(app.one('.pad'));
  const shown = app.all('.pad .btn');
  eq(shown.map((b) => b.textContent), buttons, `${state}: Tasten`);
  const keys = [...shown, app.one('.key--undo')];
  const top = Math.min(...keys.map((b) => box(b).top));
  const parts = app.all('.result > *');
  parts.forEach((el, i) => {
    const r = box(el);
    ok(r.top >= pad.top - 0.5 && r.bottom <= top + 0.5, `${state}: .${el.className} ragt heraus (${(pad.top - r.top).toFixed(1)} / ${(r.bottom - top).toFixed(1)} px)`);
    ok(r.left >= pad.left && r.right <= pad.right + 0.5 && el.scrollWidth <= el.clientWidth + 1, `${state}: .${el.className} zu breit`);
    if (i > 0) ok(box(parts[i - 1]).bottom <= r.top + 0.5, `${state}: .${el.className} überlappt`);
  });
  for (const el of app.all('.result__title, .result__score')) ok(box(el).height < 60, `${state}: .${el.className} mehrzeilig`);
  keys.forEach((b, i) => {
    const r = box(b);
    ok(b.scrollWidth <= b.clientWidth + 1, `${state}: „${b.textContent}“ abgeschnitten`);
    if (b.matches('.btn')) ok(r.height >= 44 && r.width >= 44, `${state}: „${b.textContent}“ nur ${r.width.toFixed(0)} x ${r.height.toFixed(0)} px`);
    ok(r.bottom <= Math.min(pad.bottom, app.win.innerHeight) + 0.5, `${state}: „${b.textContent}“ ragt unten heraus`);
    if (i > 0) ok(box(keys[i - 1]).right <= r.left + 0.5, `${state}: „${b.textContent}“ überlappt`);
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
  longest(view, { type: 'fixedLegs', legs: 10 });
  Object.assign(view, { phase: 'matchFinished', legNumber: 10, activePlayerId: null, legWinnerId: solo ? 'player-1' : 'player-2', nextStarterId: null, turn: { darts: [], points: 0 }, checkout: [], checkoutInRange: false }, values);
  view.players.forEach((p) => (p.leg = { darts: 234, average: 150.5 }));
  if (solo) view.players.length = 1;
  return view;
}

/** Längste mögliche Anzeigen, unabhängig davon, wie man sie erspielt. */
function longest(view, format) {
  view.format = format;
  view.turn = { darts: ['BULLSEYE', 'BULLSEYE'], points: 100 };
  view.checkout = ['BULLSEYE'];
  view.checkoutInRange = true;
  view.hasDarts = true;
  for (const p of view.players) Object.assign(p, { legsWon: 10, darts: 1234, average: 100.5, leg: { darts: 234, average: 100.5 }, lastTurn: { darts: ['T20', 'T20', 'T20'], points: 180, bust: false, checkout: false } });
  return view;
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
        const keys = () => app.all('.game .key').map((k) => { const r = k.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => n.toFixed(1)).join(); });
        const place = keys();
        const check = (text) => {
          eq(game.status(), text);
          checkStatus(app, name);
          eq(keys(), place, `${name}: „${text}“ verschiebt Tasten`);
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
        const keys = (root) => app.all(`${root} .key`).map((k) => { const r = k.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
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

  test('Leg-Ende verschiebt nichts: Rückgängig und Tastenfeld bleiben in allen Größen genau stehen', async () => {
    for (const [name, width, height] of GAME_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        const store = await startGame(app, { start: 301, format: { type: 'fixedLegs', legs: 2 } });
        const place = () => ['.pad', '.key--undo'].flatMap((s) => { const r = app.one(s).getBoundingClientRect(); return [r.top, r.left, r.width, r.height].map(Math.round); });
        const before = place();
        winLeg(app, store, 0);
        eq(place(), before, `${name}: Leg-Ende`);
        pressResult(app, 'Nächstes Leg');
        winLeg(app, store, 1);
        eq(place(), before, `${name}: Matchende`);
      });
    }
  });

  test('Abfrage bei „Spiel starten“: vollständig sichtbar und bedienbar, in allen Größen und Erscheinungsbildern', async () => {
    for (const [name, width, height] of GAME_SIZES) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        await startGame(app);
        await app.go('#/spielen');
        const main = app.one('#main');
        for (const theme of ['green', 'dark', 'blue', 'red']) {
          app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
          const at = `${name}, ${theme}`;
          app.press(/^Spiel starten/);
          const nav = app.one('#nav').getBoundingClientRect();
          const bottom = nav.top > 0 ? nav.top : height;
          const items = app.all('.start-ask__title, .start-ask p, .start-ask .btn');
          eq(items.length, 4, `${at}: Titel, Text, zwei Tasten`);
          for (const top of [0, main.scrollHeight]) {
            main.scrollTop = top;
            for (const el of items) {
              const r = el.getBoundingClientRect();
              ok(r.top >= 0 && r.bottom <= bottom + 0.5 && r.left >= 0 && r.right <= width, `${at}: „${el.textContent}“ ragt heraus`);
              ok(el.scrollWidth <= el.clientWidth + 1, `${at}: „${el.textContent}“ abgeschnitten`);
              if (el.matches('.btn')) ok(r.height >= 44, `${at}: Taste nur ${r.height.toFixed(1)} px hoch`);
            }
          }
          const lastControl = app.all('.segmented').filter((el) => el.getClientRects().length).at(-1).getBoundingClientRect();
          ok(lastControl.bottom <= items[0].getBoundingClientRect().top, `${at}: letzte Auswahl verdeckt`);
          ok(app.doc.documentElement.scrollWidth <= width, `${at}: seitlicher Überlauf`);
          app.press('Abbrechen');
        }
      });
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
          eq(items.length, 7, `${at}: Titel, Format, zwei Spieler, Meldung, Hinweis, Taste`);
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
