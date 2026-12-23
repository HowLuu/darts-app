/* Oberfläche: Seiten, Spiel einrichten, Schnellwahl. */
import { eq, ok, suite, test } from '../core/harness.js';
import { gameOf, startGame, storeOf, withApp } from './app.js';

const PAGES = [
  ['start', 'Darts'],
  ['spielen', 'Neues Spiel'],
  ['training', 'Training'],
  ['statistik', 'Statistik'],
  ['einstellungen', 'Einstellungen'],
];

// ---------- Seite "Neues Spiel" ----------
const isShown = (el) => el.getClientRects().length > 0;
/** Sichtbare Abschnitte in ihrer Reihenfolge (textContent, weil die Titel in Großbuchstaben erscheinen). */
const headings = (app) => app.all('.section h2').filter(isShown).map((el) => el.textContent);
/** Sichtbare Umschalter: { Beschriftung: [Tasten] }, die gewählte Taste mit *. */
const controls = (app) =>
  Object.fromEntries(
    app
      .all('.segmented')
      .filter(isShown)
      .map((el) => [el.getAttribute('aria-label'), [...el.children].map((b) => b.textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : ''))]),
  );
const plain = (label) => label.replace('*', '');
function press(app, control, option) {
  const el = app.all('.segmented').find((s) => isShown(s) && s.getAttribute('aria-label') === control);
  const key = [...(el?.children ?? [])].find((b) => b.textContent === option);
  ok(key, `Keine Taste „${option}“ in „${control}“`);
  key.click();
}
const startLabel = (app) => app.text('.action-bar .btn');

suite('Oberfläche: Seiten und Spiel einrichten', () => {
  test('Tab-Leiste führt zu allen fünf Seiten und markiert die aktive', () =>
    withApp({ hash: '#/einstellungen' }, async (app) => {
      for (const [route, heading] of PAGES) {
        await app.navigate(route, () => app.click(`.nav__link[data-route="${route}"]`));
        eq(app.text('h1'), heading, 'Überschrift');
        eq(app.all('.nav__link[aria-current="page"]').map((el) => el.dataset.route), [route], 'aktiver Punkt');
      }
    }));

  test('Startseite: „Neues Spiel“ führt zur Einrichtung, von dort startet 501 mit zwei Spielern', () =>
    withApp({}, async (app) => {
      eq(app.texts('.card__actions .btn'), ['Neues Spiel'], 'Tasten der Startseite');
      await app.navigate('spielen', () => app.press('Neues Spiel'));
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      eq(gameOf(app).rests(), ['501', '501'], 'Rest');
      eq(gameOf(app).active(), [0], 'Du beginnst');
      eq(app.visible('#nav'), false, 'Tab-Leiste');
    }));

  test('Neues Spiel: Reihenfolge, Vorauswahl und Wechsel zwischen Best of, Leg-Anzahl und Solo', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      eq(headings(app), ['Startwert', 'Spieler', 'Format', 'Erster Anwurf'], 'Reihenfolge');
      eq([controls(app).Format, controls(app)['Best of'], startLabel(app)], [['Best of*', 'Leg-Anzahl'], ['1', '3*', '5', '7'], 'Spiel starten · 501 · Best of 3']);
      press(app, 'Best of', '5');
      app.press('Leg-Anzahl');
      eq([controls(app)['Leg-Anzahl'], startLabel(app)], [['1', '2', '3*', '4', '5', '6', '7', '8', '9', '10'], 'Spiel starten · 501 · 3 Legs']);
      eq(controls(app)['Best of'], undefined, 'Zahlen von Best of');
      press(app, 'Leg-Anzahl', '1');
      eq(startLabel(app), 'Spiel starten · 501 · 1 Leg');
      app.press('Best of');
      eq(startLabel(app), 'Spiel starten · 501 · Best of 5');
      app.press('Solo');
      eq(headings(app), ['Startwert', 'Spieler', 'Leg-Anzahl'], 'Solo');
      eq([Object.keys(controls(app)), startLabel(app)], [['Startwert', 'Spieler', 'Leg-Anzahl'], 'Spiel starten · 501 · 1 Leg'], 'Solo ohne Best of');
      ok(!app.text('#main').includes('Best of'), 'Best of bei Solo sichtbar');
      press(app, 'Leg-Anzahl', '10');
      app.press('2 Spieler');
      eq([headings(app), startLabel(app)], [['Startwert', 'Spieler', 'Format', 'Erster Anwurf'], 'Spiel starten · 501 · Best of 5'], 'zurück');
      app.press('Leg-Anzahl');
      eq(startLabel(app), 'Spiel starten · 501 · 10 Legs');
      ok(!/Feste Legs/i.test(app.text('#main')), 'alter Begriff');
    }));

  test('Neues Spiel: Auswahl bleibt beim Seitenwechsel erhalten, der Umschalter behält den Fokus', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      app.press('301');
      const option = app.all('.segmented__option').find((el) => el.innerText === 'Leg-Anzahl');
      option.focus();
      option.click();
      ok(app.doc.activeElement === option, 'Fokus verloren');
      press(app, 'Leg-Anzahl', '4');
      await app.go('#/statistik');
      await app.go('#/spielen');
      eq(startLabel(app), 'Spiel starten · 301 · 4 Legs');
    }));

  test('Alle 76 gültigen Kombinationen über die Seite: angeboten, im Spielzustand und auf dem Spielbildschirm richtig', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      let count = 0;
      for (const startScore of ['301', '501']) {
        for (const players of ['Solo', '2 Spieler']) {
          press(app, 'Startwert', startScore);
          press(app, 'Spieler', players);
          const solo = players === 'Solo';
          for (const type of solo ? ['Leg-Anzahl'] : controls(app).Format.map(plain)) {
            if (!solo) press(app, 'Format', type);
            for (const legs of controls(app)[type].map(plain)) {
              for (const first of solo ? [0] : [0, 1]) {
                press(app, 'Startwert', startScore);
                press(app, 'Spieler', players);
                if (!solo) press(app, 'Format', type);
                press(app, type, legs);
                if (!solo) press(app, 'Erster Anwurf', ['Du', 'Gast'][first]);
                await app.navigate('spiel', () => app.press(/^Spiel starten/));
                const name = `${startScore}, ${players}, ${type} ${legs}, Anwurf ${first + 1}`;
                const view = store.getView();
                const format = { type: type === 'Best of' ? 'bestOf' : 'fixedLegs', legs: Number(legs) };
                eq([view.startScore, view.players.length, view.format, view.activePlayerId], [Number(startScore), solo ? 1 : 2, format, `player-${first + 1}`], name);
                const title = `${startScore} · ${type === 'Best of' ? `Best of ${legs}` : `${legs} ${legs === '1' ? 'Leg' : 'Legs'}`}`;
                eq([app.text('.game__title'), gameOf(app).rests(), gameOf(app).active()], [title, Array(solo ? 1 : 2).fill(startScore), [first]], `${name}: Spielbildschirm`);
                eq([app.win.location.hash, gameOf(app).status()], ['#/spiel', first ? 'Gast beginnt.' : 'Du beginnst.'], `${name}: Adresse und Meldung`);
                await app.go('#/spielen');
                count++;
              }
            }
          }
        }
      }
      eq(count, 76, 'Kombinationen');
    }));

  test('Zufall: Spielzustand und Spielbildschirm haben denselben ersten Werfer, einmal ausgelost', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const original = app.win.Math.random;
      app.press('Zufall');
      for (const [number, first] of [[0.2, 0], [0.8, 1], [0.49, 0], [0.5, 1]]) {
        let draws = 0;
        app.win.Math.random = () => (draws++, number);
        await app.navigate('spiel', () => app.press(/^Spiel starten/));
        eq([draws, store.getView().activePlayerId, gameOf(app).active()], [1, `player-${first + 1}`, [first]], `Zahl ${number}`);
        await app.go('#/spielen');
        eq(controls(app)['Erster Anwurf'], ['Du', 'Gast', 'Zufall*'], 'Auswahl');
      }
      app.win.Math.random = original;
    }));

  test('Lehnt der Kern den Start ab, bleibt die Seite stehen', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const start = store.start;
      const consoleError = app.win.console.error;
      let logged = 0;
      app.win.console.error = () => logged++;
      store.start = () => {
        throw new Error('abgelehnt');
      };
      app.press(/^Spiel starten/);
      await new Promise((resolve) => setTimeout(resolve, 50));
      eq([app.win.location.hash, logged, store.getMatch()], ['#/spielen', 1, null]);
      store.start = start;
      app.win.console.error = consoleError;
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
    }));

  test('301 und Solo: Anwurf entfällt, Spielbildschirm zeigt einen Spieler mit 301', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      app.press('301');
      app.press('Solo');
      ok(!headings(app).includes('Erster Anwurf'), 'Anwurf noch sichtbar');
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      eq(gameOf(app).rests(), ['301'], 'Rest');
    }));

  test('Zwei Spieler, Gast beginnt: Gast ist am Zug', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      app.press('Gast');
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      eq(gameOf(app).active(), [1], 'am Zug');
    }));

  test('Geänderte Schnellwahl erscheint im Spiel und erfasst den richtigen Dart', () =>
    withApp({ hash: '#/schnellwahl' }, async (app) => {
      app.press('Bullseye (50)'); // ersetzt Taste 1
      await startGame(app);
      const game = gameOf(app);
      eq(game.quick(), ['50', 'S20', 'T19', 'D20', 'Miss'], 'Schnellwahl');
      app.click('.key--quick');
      eq(game.slots(), ['Bullseye', '–', '–'], 'Dart');
      eq(game.rests(), ['451', '501'], 'Rest');
    }));
});
