/* Oberfläche: Spielbildschirm und Seiten in festen Größen (ohne Safe Areas). */
import { eq, ok, suite, test } from '../core/harness.js';
import { gameOf, startGame, withApp } from './app.js';

// [Name, Breite, Höhe, kleinste Tastenhöhe]
const GAME_SIZES = [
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
  'nach Bust': 'T20 T20 T20 MISS MISS MISS T20 T20 T20 MISS MISS MISS T20 T20 T20',
  'nach Checkout': 'T20 T20 T20 MISS MISS MISS T20 T20 T20 MISS MISS MISS T20 T19 D12',
};

function checkGame(app, minKey, state) {
  const box = (el) => el.getBoundingClientRect();
  const main = app.one('#main');
  const { innerWidth, innerHeight } = app.win;
  ok(main.scrollHeight - main.clientHeight <= 1, `${state}: scrollt um ${main.scrollHeight - main.clientHeight} px`);
  ok(app.doc.documentElement.scrollWidth <= innerWidth, `${state}: läuft seitlich über`);

  const keys = app.all('.game .key').map(box);
  eq(keys.length, 31, `${state}: Tasten`);
  ok(Math.max(...keys.map((k) => k.bottom)) <= innerHeight + 0.5, `${state}: Tasten ragen unten heraus`);
  const smallest = Math.min(...keys.map((k) => k.height));
  ok(smallest >= minKey - 0.5, `${state}: kleinste Taste ${smallest.toFixed(1)} px hoch`);
  ok(Math.min(...keys.map((k) => k.width)) >= 44, `${state}: Taste schmaler als 44 px`);

  for (const el of app.all('.pcard, .pcard__last-row, .checkout, .turn__slot')) {
    ok(el.scrollWidth <= el.clientWidth + 1, `${state}: Inhalt läuft über in .${el.classList[0]}`);
  }
  // Von oben nach unten darf sich nichts überlappen
  const column = ['.game__bar', '.game__players', '.checkout', '.turn', '.game__status'].map((s) => [s, box(app.one(s))]);
  if (box(app.one('.pad')).left < 10) column.push(['.pad', box(app.one('.pad'))]);
  for (let i = 1; i < column.length; i++) {
    const overlap = column[i - 1][1].bottom - column[i][1].top;
    ok(overlap <= 0.5, `${state}: ${column[i - 1][0]} überlappt ${column[i][0]} um ${overlap.toFixed(1)} px`);
  }
}

suite('Oberfläche: Layout', () => {
  for (const [name, width, height, minKey] of GAME_SIZES) {
    test(`Spielbildschirm ${name}: nichts scrollt, überlappt oder ragt heraus`, () =>
      withApp({ width, height, hash: '#/spielen' }, async (app) => {
        for (const [state, codes] of Object.entries(STATES)) {
          await startGame(app);
          if (codes) gameOf(app).tap(codes);
          checkGame(app, minKey, state);
          await app.go('#/spielen');
        }
      }));
  }

  test('Neues Spiel: Starttaste erreichbar, nichts läuft über, in allen Größen, Formaten und Erscheinungsbildern', async () => {
    for (const [name, width, height] of [['iPhone SE alt 320 x 568', 320, 568], ...GAME_SIZES]) {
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
      }
      eq(seen.size, 4, 'verschiedene Flächen');
    }));
});
