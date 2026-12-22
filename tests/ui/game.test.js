/* Oberfläche: Bedienung des Spielbildschirms. Vergleichswert ist das Verhalten von 0.4.0. */
import { eq, ok, suite, test } from '../core/harness.js';
import { gameOf, startGame, withApp } from './app.js';

const inGame = (options, fn) => () =>
  withApp({ hash: '#/spielen' }, async (app) => {
    await startGame(app, options);
    await fn(gameOf(app), app);
  });
const labels = (prefix) => Array.from({ length: 20 }, (_, i) => `${prefix}${i + 1}`);
const NOTHING = ['–', '–', '–'];

suite('Oberfläche: Spielbildschirm', () => {
  test(
    'Trefferart: Single ist vorausgewählt, Double und Triple gelten für genau einen Dart',
    inGame({}, (game) => {
      eq([game.selectedMult(), game.numbers()], ['Single', labels('S')], 'Start');
      game.mult(3);
      eq([game.selectedMult(), game.numbers()], ['Triple', labels('T')], 'Triple');
      game.tap('S20'); // die Zahl 20 bei gewähltem Triple
      eq(game.slots(), ['T20', '–', '–'], 'Dart');
      eq([game.selectedMult(), game.numbers()], ['Single', labels('S')], 'nach dem Dart');
      game.mult(2);
      eq([game.selectedMult(), game.numbers()], ['Double', labels('D')], 'Double');
      game.mult(2);
      eq(game.selectedMult(), 'Single', 'zweimal Double');
    }),
  );

  test(
    'Schnellwahl, Bull, Bullseye und Miss erfassen je einen Dart',
    inGame({}, (game, app) => {
      eq(game.quick(), ['T20', 'S20', 'T19', 'D20', 'Miss'], 'Schnellwahl');
      app.all('.key--quick')[2].click();
      game.tap('BULL BULLSEYE');
      eq(game.last(0), { darts: ['T19', '25', '50'], sum: '132' }, 'Aufnahme');
      game.tap('MISS');
      eq(game.slots(), ['Miss', '–', '–'], 'Miss');
      eq(game.rests(), ['369', '501'], 'Rest');
    }),
  );

  test(
    'Rest sinkt mit jedem Dart; nach drei Darts wechselt der Spieler, die letzte Aufnahme bleibt sichtbar',
    inGame({}, (game) => {
      game.tap('T20 D16');
      eq([game.rests(), game.slots(), game.sum(), game.active()], [['409', '501'], ['T20', 'D16', '–'], '92', [0]], 'laufend');
      game.tap('S20');
      eq([game.rests(), game.slots(), game.active()], [['389', '501'], NOTHING, [1]], 'nach dem Wechsel');
      game.tap('S5 S5');
      eq(game.last(0), { darts: ['T20', 'D16', 'S20'], sum: '112' }, 'letzte Aufnahme');
      ok(/ 3 Darts$/.test(game.meta(0)), `Dartzahl: ${game.meta(0)}`);
    }),
  );

  test(
    'Solo: derselbe Spieler bleibt am Zug',
    inGame({ start: 301, players: 1 }, (game) => {
      game.tap('S20 S20 S20 T20');
      eq([game.rests(), game.active(), game.slots()], [['181'], [0], ['T20', '–', '–']], 'Anzeige');
    }),
  );

  test(
    'Checkout-Hilfe: erst ab Rest 170, 141 mit T20 T19 D12',
    inGame({}, (game) => {
      eq(game.checkoutShown(), false, 'bei 501');
      game.tap('T20 T20 T20 MISS MISS MISS T20 T20 T20 MISS MISS MISS');
      eq([game.rests(), game.checkoutShown(), game.route()], [['141', '501'], true, ['T20', 'T19', 'D12']], 'bei 141');
    }),
  );

  test(
    'Bust: durchgestrichen, Rest unverändert, Gegner ist am Zug',
    inGame({ start: 301 }, (game, app) => {
      game.tap('T20 T20 T20 MISS MISS MISS'); // Rest 121
      game.tap('T20 S20 T20'); // 61, 41, überworfen
      eq(game.last(0), { darts: ['T20', 'S20', 'T20'], sum: 'Bust' }, 'letzte Aufnahme');
      eq([game.rests(), game.active()], [['121', '301'], [1]], 'Rest und Spieler');
      ok(game.status().startsWith('Bust'), 'Meldung');
      eq(app.win.getComputedStyle(app.one('.pcard[data-player="0"] .dchip')).textDecorationLine, 'line-through', 'durchgestrichen');
    }),
  );

  test(
    'Checkout: Rest 0, nur geworfene Darts, Eingabe gesperrt, Rückgängig öffnet das Leg wieder',
    inGame({ start: 301 }, (game) => {
      game.tap('T20 T20 T20 MISS MISS MISS T20 S1 S20 MISS MISS MISS D20');
      eq([game.rests(), game.last(0), game.locked()], [['0', '301'], { darts: ['D20'], sum: '40' }, true], 'nach dem Checkout');
      ok(game.status().includes('D20'), `Meldung: ${game.status()}`);
      eq(game.checkoutShown(), false, 'Checkout-Hilfe');
      game.undo();
      eq([game.rests(), game.active(), game.locked()], [['40', '301'], [0], false], 'nach Rückgängig');
    }),
  );

  test(
    'Rückgängig über Spielerwechsel hinweg bis zum ersten Dart',
    inGame({}, (game) => {
      game.tap('T20 D16 S20 S5');
      game.undo(2);
      eq([game.slots(), game.active(), game.rests()], [['T20', 'D16', '–'], [0], ['409', '501']], 'wieder bei Du');
      game.undo(3); // einmal mehr als nötig
      eq([game.slots(), game.rests()], [NOTHING, ['501', '501']], 'Anfang');
      ok(game.status().includes('Noch nichts'), 'Meldung bei leerem Verlauf');
    }),
  );

  test(
    '„Beenden“ führt zur Seite Spielen, die Tab-Leiste ist wieder da',
    inGame({}, async (game, app) => {
      await app.navigate('spielen', () => app.press('Beenden'));
      eq([app.text('h1'), app.visible('#nav')], ['Neues Spiel', true], 'Seite');
    }),
  );
});
