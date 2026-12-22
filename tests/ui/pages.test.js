/* Oberfläche: Seiten, Spiel einrichten, Schnellwahl. */
import { eq, ok, suite, test } from '../core/harness.js';
import { gameOf, withApp } from './app.js';

const PAGES = [
  ['start', 'Darts'],
  ['spielen', 'Neues Spiel'],
  ['training', 'Training'],
  ['statistik', 'Statistik'],
  ['einstellungen', 'Einstellungen'],
];

suite('Oberfläche: Seiten und Spiel einrichten', () => {
  test('Tab-Leiste führt zu allen fünf Seiten und markiert die aktive', () =>
    withApp({ hash: '#/einstellungen' }, async (app) => {
      for (const [route, heading] of PAGES) {
        await app.navigate(route, () => app.click(`.nav__link[data-route="${route}"]`));
        eq(app.text('h1'), heading, 'Überschrift');
        eq(app.all('.nav__link[aria-current="page"]').map((el) => el.dataset.route), [route], 'aktiver Punkt');
      }
    }));

  test('Schnellstart auf der Startseite öffnet 501 mit zwei Spielern', () =>
    withApp({}, async (app) => {
      await app.navigate('spiel', () => app.press(/^Schnellstart/));
      eq(gameOf(app).rests(), ['501', '501'], 'Rest');
      eq(gameOf(app).active(), [0], 'Du beginnst');
      eq(app.visible('#nav'), false, 'Tab-Leiste');
    }));

  test('301 und Solo: Anwurf entfällt, Spielbildschirm zeigt einen Spieler mit 301', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      app.press('301');
      app.press('Solo');
      ok(!app.texts('.section:not([hidden]) h2').includes('Erster Anwurf'), 'Anwurf noch sichtbar');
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
      await app.go('#/spiel/501/2/0');
      const game = gameOf(app);
      eq(game.quick(), ['50', 'S20', 'T19', 'D20', 'Miss'], 'Schnellwahl');
      app.click('.key--quick');
      eq(game.slots(), ['Bullseye', '–', '–'], 'Dart');
      eq(game.rests(), ['451', '501'], 'Rest');
    }));
});
