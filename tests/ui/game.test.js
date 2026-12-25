/* Oberfläche: Bedienung des Spielbildschirms und Übereinstimmung mit dem Kern. */
import { suggestRoute } from '../../js/core/checkout.js';
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { liveAverage } from '../../js/core/stats.js';
import { replay } from '../../js/core/x01.js';
import { segmentLabel, segmentShort } from '../../js/ui/segments.js';
import { eq, ok, random, randomDart, suite, test } from '../core/harness.js';
import { gameOf, pressResult, startGame, storeOf, winLeg, withApp } from './app.js';

const inGame = (options, fn) => () =>
  withApp({ hash: '#/spielen' }, async (app) => {
    const store = await startGame(app, options);
    await fn(gameOf(app), app, store);
  });
/** Alles, was sich mit dem Spielstand ändert, ohne Statuszeile. */
const snapshot = (app) => ['.game__title', '.game__players', '.checkout', '.turn'].map((s) => app.one(s).outerHTML).join('\n');
const comma = (value) => (value === null ? '–' : value.toFixed(2).replace('.', ','));
const labels = (prefix) => Array.from({ length: 20 }, (_, i) => `${prefix}${i + 1}`);
const NOTHING = ['–', '–', '–'];
/** Wie snapshot, dazu das Ergebnis am Leg- und Matchende. */
const fullSnapshot = (app) => `${snapshot(app)}\n${app.all('.result').map((el) => el.outerHTML).join()}`;
const fixedLegs = (legs) => ({ type: 'fixedLegs', legs });
const bestOf = (legs) => ({ type: 'bestOf', legs });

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
    'Checkout-Hilfe: erst ab Rest 170, 141 mit T17 T18 D18 (geprüfte Tabelle)',
    inGame({}, (game) => {
      eq(game.checkoutShown(), false, 'bei 501');
      game.tap('T20 T20 T20 MISS MISS MISS T20 T20 T20 MISS MISS MISS');
      eq([game.rests(), game.checkoutShown(), game.route()], [['141', '501'], true, ['T17', 'T18', 'D18']], 'bei 141');
    }),
  );

  test(
    'Checkout-Hilfe mit drei, zwei und einem Dart, nach anderem Treffer neu, ohne möglichen Weg mit Hinweis',
    inGame({ start: 301, players: 1 }, (game, app) => {
      const shown = () => [game.rests()[0], game.checkoutShown(), game.route()];
      game.tap('T20 T20 S11'); // Rest 170
      eq(shown(), ['170', true, ['T20', 'T20', 'Bullseye']], 'drei Darts');
      game.tap('T20');
      eq(shown(), ['110', true, ['T20', 'Bullseye']], 'zwei Darts');
      game.tap('T20');
      eq(shown(), ['50', true, ['Bullseye']], 'ein Dart');
      game.undo();
      game.tap('S20'); // Rest 90, ein Dart
      eq([shown(), app.text('.checkout__none').length > 0], [['90', true, []], true], 'kein Weg');
      game.tap('S20'); // Rest 70, neue Aufnahme
      eq(shown(), ['70', true, suggestRoute(70, []).map(segmentLabel)], 'neue Aufnahme');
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

  test(
    'Alle 62 Felder und Miss über die Tasten: richtiger Dart im Spielzustand, ohne Ziel, Rest und Aufnahme stimmen',
    inGame({}, (game, app, store) => {
      eq(ALL_SEGMENTS.length, 63, 'Felder');
      for (const code of ALL_SEGMENTS) {
        game.tap(code);
        const dart = store.getMatch().darts.filter((d) => !d.deletedAt).at(-1);
        eq([dart.segmentKey, dart.target, game.slots()[0]], [code, null, segmentLabel(code)], code);
        eq([game.rests()[0], game.sum()], [String(501 - dart.points), String(dart.points)], `${code}: Rest und Summe`);
        game.undo();
        eq(game.rests(), ['501', '501'], `${code}: Rückgängig`);
      }
    }),
  );

  test(
    'Bust bei Rest 1 und bei Rest 0 ohne Double, danach Rückgängig',
    inGame({ start: 301, players: 1 }, (game) => {
      game.tap('T20 T20 T20 T20 S20 S9'); // Rest 32
      for (const [codes, darts, before] of [['S16 S16', ['S16', 'S16'], '16'], ['S16 S15', ['S16', 'S15'], '16'], ['T20', ['T20'], '32']]) {
        game.tap(codes);
        eq([game.rests(), game.last(0), game.slots()], [['32'], { darts, sum: 'Bust' }, NOTHING], codes);
        game.undo();
        eq(game.rests(), [before], `${codes}: Rückgängig`);
        if (darts.length > 1) game.undo();
      }
      game.tap('S16 D8');
      eq([game.rests(), game.status(), game.locked()], [['0'], 'Leg gewonnen mit D8!', true], 'Checkout mit zwei Darts');
    }),
  );

  test(
    'Average mit zwei Nachkommastellen und Dartzahl zählen abgeschlossene Aufnahmen, ohne Darts steht „–“',
    inGame({}, (game) => {
      eq(game.meta(0), 'Ø – · 0 Darts', 'Start');
      game.tap('T20 S20 S20 MISS MISS MISS S1 S1 S5');
      eq([game.meta(0), game.meta(1)], ['Ø 53,50 · 6 Darts', 'Ø 0,00 · 3 Darts'], 'nach drei Aufnahmen');
      game.undo(1);
      eq(game.meta(0), 'Ø 100,00 · 3 Darts', 'nach Rückgängig');
    }),
  );

  test(
    'Meldungen: „Du bist dran.“, „Gast ist dran.“, auch nach Bust',
    inGame({ start: 301 }, (game) => {
      eq(game.status(), 'Du beginnst.');
      game.tap('T20 T20 T20');
      eq(game.status(), 'Gast ist dran.');
      game.tap('MISS MISS MISS');
      eq(game.status(), 'Du bist dran.');
      game.tap('T20 T20'); // Rest 121, 61, 1
      eq(game.status(), 'Bust! Die Aufnahme zählt 0 Punkte. Gast ist dran.');
    }),
  );

  test(
    'Leg-Ende: Eingabe gesperrt und ausgeblendet, das nächste Leg startet nie von selbst, Rückgängig geht',
    inGame({ start: 301, players: 1, format: { type: 'fixedLegs', legs: 3 } }, async (game, app, store) => {
      game.tap('T20 T20 T20 T20 T7');
      const before = snapshot(app);
      game.tap('D20');
      const match = store.getMatch();
      eq([app.text('.game__title'), game.status(), game.locked()], ['301 · 3 Legs', 'Leg gewonnen mit D20!', true]);
      ok(app.text('.pcard__head').endsWith('1'), 'gewonnenes Leg');
      for (const key of app.all('.game .key:not(.key--undo)')) key.click();
      ok(store.getMatch() === match, 'gesperrte Taste hat etwas geändert');
      app.pass(3600000); // eine Stunde für die App, dazu wirklich etwas warten
      await new Promise((resolve) => setTimeout(resolve, 700));
      eq([store.getMatch() === match, match.legs.length, game.result().title], [true, 1, 'Leg 1 beendet'], 'nach dem Warten');
      eq(app.all('.game .key:not(.key--undo)').filter((k) => app.win.getComputedStyle(k).visibility !== 'hidden').length, 0, 'sichtbare Eingabetasten');
      game.undo();
      eq([snapshot(app), game.locked(), game.result()], [before, false, null], 'nach Rückgängig');
    }),
  );
});

suite('Oberfläche: Leg- und Matchende', () => {
  test(
    'Ergebnis nach dem Leg: Sieger, Stand, nächster Werfer, Average und Darts dieses Legs; die Karten behalten das Match',
    inGame({ start: 301, format: bestOf(5) }, (game, app, store) => {
      winLeg(app, store, 0); // Du: 6 Darts, Gast: 3 Darts
      eq(game.result(), {
        title: 'Du gewinnst Leg 1', score: '1 : 0', sub: 'Gast beginnt das nächste Leg.',
        table: [['Leg 1', 'Du', 'Gast'], ['Average', '150,50', '0,00'], ['Darts', '6', '3']],
        buttons: ['Rückgängig', 'Nächstes Leg'],
      });
      eq([game.status(), game.active()], ['Leg gewonnen mit D20!', [0]], 'Meldung und Hervorhebung');
      pressResult(app, 'Nächstes Leg');
      eq([game.result(), game.status(), game.rests(), game.last(0), game.locked()], [null, 'Leg 2: Gast beginnt.', ['301', '301'], { darts: [], sum: '' }, false], 'Leg 2');
      game.tap('T20 T20 T20'); // Gast: Rest 121
      game.tap('S1 S1 S1'); // Du
      game.tap('T20 T7 D20');
      eq(game.result(), {
        title: 'Gast gewinnt Leg 2', score: '1 : 1', sub: 'Du beginnst das nächste Leg.',
        table: [['Leg 2', 'Du', 'Gast'], ['Average', '3,00', '150,50'], ['Darts', '3', '6']],
        buttons: ['Rückgängig', 'Nächstes Leg'],
      });
      eq([game.meta(0), game.meta(1)], ['Ø 101,33 · 9 Darts', 'Ø 100,33 · 9 Darts'], 'Karten: ganzes Match');
    }),
  );

  test(
    'Matchsieger ist hervorgehoben, auch wenn der andere das letzte Leg gewinnt; bei Unentschieden niemand',
    inGame({ start: 301, format: fixedLegs(3) }, async (game, app, store) => {
      for (const [legs, winners, title, active] of [[3, [0, 0, 1], 'Du gewinnst das Match', [0]], [3, [1, 1, 0], 'Gast gewinnt das Match', [1]], [2, [0, 1], 'Unentschieden', []]]) {
        await app.go('#/spielen');
        await startGame(app, { start: 301, format: fixedLegs(legs) });
        winners.forEach((winner, i) => {
          if (i > 0) pressResult(app, 'Nächstes Leg');
          winLeg(app, store, winner);
        });
        eq([game.result().title, game.active(), game.locked()], [title, active, true], winners.join());
      }
    }),
  );

  test(
    'Doppeltipp: Checkout startet kein nächstes Leg, „Nächstes Leg“ und „Nochmal“ erfassen keinen Dart',
    inGame({ start: 301, format: fixedLegs(2) }, (game, app, store) => {
      const checkout = () => {
        while (store.getView().phase === 'playing') game.tap(game.active()[0] === 0 ? { 301: 'T20', 241: 'T20', 181: 'T20', 121: 'T20', 61: 'S11', 50: 'BULLSEYE' }[game.rests()[0]] : 'MISS');
      };
      checkout();
      app.press('Nächstes Leg'); // liegt dort, wo Bullseye war
      eq([store.getMatch().legs.length, store.getView().phase], [1, 'legFinished'], 'direkt nach dem Checkout');
      app.pass();
      app.press('Nächstes Leg');
      game.tap('BULLSEYE');
      eq([store.getView().legNumber, game.slots()], [2, NOTHING], 'direkt nach „Nächstes Leg“');
      app.pass();
      game.tap('S5');
      eq(game.slots()[0], 'S5', 'danach');
      game.undo();
      checkout();
      app.press('Nochmal');
      app.press('Fertig');
      eq([store.getView().phase, app.win.location.hash], ['matchFinished', '#/spiel'], 'direkt nach dem Matchende');
      app.pass();
      app.press('Nochmal');
      game.tap('BULL');
      eq([store.getMatch().darts.length, game.slots()], [0, NOTHING], 'direkt nach „Nochmal“');
    }),
  );

  test(
    'Rückgängig hebt die Sperre auf: Sofort danach getippte Darts zählen, der Schutz vor Doppeltipps bleibt',
    inGame({ start: 301, format: bestOf(3) }, (game, app, store) => {
      // Ohne app.pass() direkt nach Rückgängig: Alles läuft innerhalb der halben Sekunde ab
      game.tap('T20 T20 T20 MISS MISS MISS T20 T7 D20');
      game.undo(3);
      eq(game.rests(), ['121', '301'], 'Checkout-Aufnahme zurückgenommen');
      game.tap('T20 S1 S20');
      eq([game.rests(), game.active()], [['40', '301'], [1]], 'nach Leg-Ende: neue Aufnahme');
      game.tap('MISS MISS MISS D20');
      eq(game.result().title, 'Du gewinnst Leg 1', 'neuer Checkout');
      app.press('Nächstes Leg');
      eq(store.getView().phase, 'legFinished', 'Doppeltipp nach dem neuen Checkout');
      app.pass();
      app.press('Nächstes Leg');
      game.tap('S5');
      eq([store.getView().legNumber, game.slots()], [2, NOTHING], 'Doppeltipp auf „Nächstes Leg“');
      game.undo();
      game.tap('D20');
      eq([store.getView().legNumber, game.result()?.title], [1, 'Du gewinnst Leg 1'], 'nach „Nächstes Leg“');
      app.pass();
      pressResult(app, 'Nächstes Leg');
      game.tap('MISS MISS MISS T20 T20 T20 MISS MISS MISS T20 T7 D20');
      eq(store.getView().phase, 'matchFinished', 'Matchende');
      game.undo();
      game.tap('S20');
      eq([game.result(), game.rests()], [null, ['20', '301']], 'nach Matchende');
      game.undo();
      game.tap('D20');
      app.pass();
      app.press('Nochmal');
      game.undo(); // nichts zurückzunehmen: Der Schutz nach „Nochmal“ bleibt
      game.tap('T20');
      eq([store.getMatch().darts.length, game.status()], [0, 'Noch nichts zum Rückgängigmachen.'], 'Doppeltipp auf „Nochmal“');
    }),
  );

  test(
    'Rückgängig nach Leg-Ende, nach „Nächstes Leg“ und nach Matchende: genau der frühere Stand, danach neu entscheidbar',
    inGame({ start: 301, format: bestOf(3) }, (game, app, store) => {
      game.tap('T20 T20 T20 MISS MISS MISS T20 T7');
      const open = fullSnapshot(app);
      const finish = (code = 'D20') => {
        game.tap(code);
        app.pass();
      };
      finish();
      const finished = fullSnapshot(app);
      game.undo();
      eq([fullSnapshot(app), game.status()], [open, 'Leg 1 läuft wieder, letzter Dart entfernt.'], 'nach Leg-Ende');
      finish();
      eq(fullSnapshot(app), finished, 'wieder beendet');
      pressResult(app, 'Nächstes Leg');
      game.undo();
      eq([fullSnapshot(app), game.status(), store.getView().legNumber], [open, 'Leg 1 läuft wieder, letzter Dart entfernt.', 1], 'nach „Nächstes Leg“');
      finish('S20'); // statt des Doubles: Leg geht weiter
      eq([game.result(), game.active(), game.rests()], [null, [1], ['20', '301']], 'anders weiter');
      game.undo();
      finish();
      pressResult(app, 'Nächstes Leg');
      game.tap('S1');
      game.undo();
      eq([store.getView().legNumber, game.status(), game.active()], [2, 'Letzter Dart entfernt.', [1]], 'Leg 2 bleibt gestartet');
      winLeg(app, store, 0);
      const [end, match] = [fullSnapshot(app), store.getMatch()];
      eq(game.result().title, 'Du gewinnst das Match');
      for (const key of app.all('.game .key:not(.key--undo)')) key.click();
      ok(store.getMatch() === match, 'Eingabe nach dem Matchende');
      game.undo();
      eq([game.result(), game.locked(), game.status(), game.legsWon()], [null, false, 'Leg 2 läuft wieder, letzter Dart entfernt.', [1, 0]], 'nach Matchende');
      finish();
      eq(fullSnapshot(app), end, 'wieder beendet');
      game.undo();
      finish('MISS');
      game.tap('T20 T20 T20');
      eq([game.result(), store.getView().phase], [null, 'playing'], 'Match geht weiter');
    }),
  );

  test(
    '„Nochmal“ startet ohne Abfrage mit denselben Einstellungen und demselben ersten Spieler, auch mehrmals',
    inGame({ start: 301, first: 1, format: fixedLegs(2) }, (game, app, store) => {
      const fresh = fullSnapshot(app);
      for (let i = 1; i <= 2; i++) {
        winLeg(app, store, 0);
        pressResult(app, 'Nächstes Leg');
        winLeg(app, store, 1);
        const old = store.getMatch();
        pressResult(app, 'Nochmal');
        eq([fullSnapshot(app), game.status(), app.all('.pad__ask').length], [fresh, 'Gast beginnt.', 0], `${i}. Mal`);
        ok(store.getMatch() !== old && store.getMatch().darts.length === 0, 'neues Spiel');
      }
      game.undo();
      eq([fullSnapshot(app), game.status()], [fresh, 'Noch nichts zum Rückgängigmachen.'], 'Rückgängig im neuen Match');
    }),
  );

  test(
    '„Fertig“ schließt das Match und öffnet „Neues Spiel“, danach ist kein Rückgängig mehr möglich',
    inGame({ start: 301 }, async (game, app, store) => {
      winLeg(app, store, 1);
      await app.navigate('spielen', () => app.press('Fertig'));
      eq([app.text('h1'), store.getMatch(), store.undo()], ['Neues Spiel', null, { type: 'rejected', reason: 'noMatch' }]);
      await app.go('#/start');
      await app.navigate('spielen', () => (app.win.location.hash = '#/spiel'));
      eq(app.text('h1'), 'Neues Spiel', 'Spielbildschirm ohne Match');
    }),
  );

  test(
    '„Beenden“ lässt Leg- und Matchende bestehen: Die Rückkehr zeigt dasselbe Ergebnis, Rückgängig geht weiter',
    inGame({ start: 301, format: fixedLegs(2) }, async (game, app, store) => {
      for (const last of [false, true]) {
        winLeg(app, store, last ? 1 : 0);
        const [match, screen] = [store.getMatch(), fullSnapshot(app)];
        await app.navigate('spielen', () => app.press('Beenden'));
        await app.go('#/spiel');
        ok(store.getMatch() === match, 'Match geändert');
        eq(fullSnapshot(app), screen, last ? 'Matchende' : 'Leg-Ende');
        if (!last) pressResult(app, 'Nächstes Leg');
      }
      game.undo();
      eq([game.result(), game.status()], [null, 'Leg 2 läuft wieder, letzter Dart entfernt.'], 'Rückgängig nach der Rückkehr');
    }),
  );

  test(
    '„Neu“ über dem Ergebnis: Abbrechen zeigt es unverändert, „Neu starten“ beginnt neu',
    inGame({ start: 301, format: bestOf(3) }, (game, app, store) => {
      winLeg(app, store, 0);
      const screen = fullSnapshot(app);
      app.press('Neu');
      eq([app.win.getComputedStyle(app.one('.result')).visibility, app.visible('.pad__ask')], ['hidden', true], 'Abfrage');
      eq(app.win.getComputedStyle(app.all('.btn').find((b) => b.textContent === 'Nächstes Leg')).visibility, 'hidden', 'Taste hinter der Abfrage');
      app.press('Abbrechen');
      eq(fullSnapshot(app), screen, 'nach Abbrechen');
      eq(game.result().buttons, ['Rückgängig', 'Nächstes Leg'], 'Tasten');
      app.press('Neu');
      app.press('Neu starten');
      eq([game.result(), store.getMatch().darts.length, game.legsWon()], [null, 0, [0, 0]], 'neu');
    }),
  );

  test('24 Zufallsmatches mit mehreren Legs über die Tasten: Anzeige und Ergebnis stimmen nach jedem Tipp mit dem Kern überein', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const seen = { legs: 0, win: 0, draw: 0, solo: 0, undoLeg: 0 };
      const FORMATS = [bestOf(3), fixedLegs(2), fixedLegs(3), bestOf(5), fixedLegs(4), fixedLegs(2)];
      for (let seed = 1; seed <= 24; seed++) {
        const rnd = random(9000 + seed);
        const players = seed % 6 === 0 ? 1 : 2;
        const first = players === 2 ? seed % 2 : 0;
        const store = await startGame(app, { start: 301, players, first, format: FORMATS[seed % 6 === 0 ? 5 : seed % 5] });
        const game = gameOf(app);
        const history = [];
        const check = (at) => {
          const core = replay(store.getMatch());
          const ids = store.getView().players.map((p) => p.id);
          const { result } = core;
          const marked = result && result.type !== 'solo' ? result.winnerId : (core.activePlayerId ?? core.leg.winnerId);
          eq([game.rests(), game.legsWon(), game.active(), game.locked()], [ids.map((id) => String(core.rests[id])), ids.map((id) => core.legsWon[id]), ids.flatMap((id, i) => (id === marked ? [i] : [])), core.phase !== 'playing'], at);
          const shown = game.result();
          eq(shown === null, core.phase === 'playing', `${at}: Ergebnis sichtbar`);
          if (!shown) return core;
          const { darts } = store.getMatch();
          const inLeg = ids.map((id) => core.leg.turns.filter((t) => t.playerId === id));
          const count = inLeg.map((turns) => turns.reduce((n, t) => n + t.darts.length, 0));
          const average = inLeg.map((turns, i) => comma(count[i] ? (turns.reduce((n, t) => n + (t.status === 'bust' ? 0 : t.points), 0) / count[i]) * 3 : null));
          ok(darts.length >= count.reduce((a, b) => a + b), 'Darts');
          eq(shown.table.slice(-2), [['Average', ...average], ['Darts', ...count.map(String)]], `${at}: Werte des Legs`);
          if (result) ok(shown.title.includes({ win: 'das Match', draw: 'Unentschieden', solo: 'Alle Legs gespielt' }[result.type]), `${at}: ${shown.title}`);
          return core;
        };
        let core = check(`Match ${seed}, Beginn`);
        for (let step = 1; step < 4000; step++) {
          const at = `Match ${seed}, Eingabe ${step}`;
          if (history.length && rnd() < (core.phase === 'playing' ? 0.02 : 0.3)) {
            if (core.phase !== 'playing') seen.undoLeg++;
            game.undo();
            core = check(at);
            eq(fullSnapshot(app), history.pop(), `${at}: Rückgängig`);
          } else if (core.phase === 'matchFinished') break;
          else if (core.phase === 'legFinished') {
            const announced = store.getView().players.findIndex((p) => p.id === store.getView().nextStarterId);
            if (players === 2) ok(game.result().sub.startsWith(['Du beginnst', 'Gast beginnt'][announced]), `${at}: Ankündigung`);
            pressResult(app, 'Nächstes Leg');
            core = check(at);
            eq([game.active(), announced], [[announced], players === 1 ? 0 : (first + core.leg.number - 1) % 2], `${at}: Anwurf`);
            seen.legs++;
          } else {
            history.push(fullSnapshot(app));
            game.tap(randomDart(core, rnd, ALL_SEGMENTS));
            core = check(at);
            if (core.phase !== 'playing') app.pass();
          }
        }
        eq(core.phase, 'matchFinished', `Match ${seed} beendet`);
        seen[core.result.type]++;
        while (history.length) {
          game.undo();
          eq(fullSnapshot(app), history.pop(), `Match ${seed}: zurück bis zum Anfang, noch ${history.length}`);
        }
        await app.go('#/spielen');
      }
      ok(seen.legs > 30 && seen.win > 8 && seen.draw > 1 && seen.solo === 4 && seen.undoLeg > 10, `zu wenige Fälle: ${JSON.stringify(seen)}`);
    }));
});

suite('Oberfläche: „Neu“, „Beenden“ und Rückkehr', () => {
  test(
    '„Neu“ fragt nach. Abbrechen lässt Spiel und Anzeige vollständig unverändert',
    inGame({ start: 301 }, (game, app, store) => {
      game.tap('T20 S5');
      const [match, screen, status] = [store.getMatch(), snapshot(app), game.status()];
      const copy = JSON.stringify(match);
      app.press('Neu');
      eq([app.text('.pad__ask-title'), app.visible('.pad__ask')], ['Spiel neu starten?', true], 'Abfrage');
      eq(app.all('.game .key').filter((k) => app.win.getComputedStyle(k).visibility !== 'hidden').length, 0, 'Tasten hinter der Abfrage');
      ok(store.getMatch() === match, 'Spiel schon vor der Bestätigung geändert');
      app.press('Abbrechen');
      ok(store.getMatch() === match && JSON.stringify(match) === copy, 'Spiel geändert');
      eq([snapshot(app), game.status(), app.all('.pad__ask').length], [screen, status, 0], 'Anzeige');
      game.tap('S1');
      eq(game.last(0).darts, ['T20', '5', '1'].map((c, i) => (i ? `S${c}` : c)), 'Spiel läuft weiter');
    }),
  );

  test(
    '„Neu starten“ beginnt mit denselben Einstellungen neu, auch nach einem gewonnenen Leg',
    inGame({ start: 301, first: 1, format: { type: 'bestOf', legs: 5 } }, (game, app, store) => {
      const fresh = snapshot(app);
      for (const codes of ['T20 S5', 'T20 T20 T20 MISS MISS MISS T20 S1 S20 MISS MISS MISS D20']) {
        game.tap(codes);
        const old = store.getMatch();
        app.press('Neu');
        app.press('Neu starten');
        ok(store.getMatch() !== old, 'kein neues Spiel');
        eq([snapshot(app), game.status(), game.locked(), store.getMatch().darts.length], [fresh, 'Gast beginnt.', false, 0], codes);
        eq(app.all('.pad__ask').length, 0, 'Abfrage geschlossen');
      }
      eq(app.text('.game__title'), '301 · Best of 5', 'Titel');
    }),
  );

  test(
    '„Beenden“ löscht nichts und startet nichts; die Rückkehr zeigt genau denselben Stand',
    inGame({}, async (game, app, store) => {
      game.tap('T20 T20 T20 S5');
      const [match, screen] = [store.getMatch(), snapshot(app)];
      await app.navigate('spielen', () => app.press('Beenden'));
      ok(store.getMatch() === match, 'nach Beenden');
      await app.go('#/statistik');
      await app.go('#/spiel');
      ok(store.getMatch() === match, 'nach der Rückkehr');
      eq([snapshot(app), game.status()], [screen, 'Gast ist dran.'], 'Anzeige');
      game.undo(2);
      eq([game.active(), game.slots()], [[0], ['T20', 'T20', '–']], 'Rückgängig nach der Rückkehr');
    }),
  );

  test('Ohne Spiel öffnen #/spiel und alte Adressen „Neues Spiel“ und starten nichts', () =>
    withApp({ hash: '#/start' }, async (app) => {
      const store = await storeOf(app);
      for (const hash of ['#/spiel', '#/spiel/501/2/0', '#/spiel/301/1/0']) {
        await app.navigate('spielen', () => (app.win.location.hash = hash));
        eq([app.win.location.hash, app.text('h1'), store.getMatch()], ['#/spielen', 'Neues Spiel', null], hash);
        await app.go('#/start');
      }
    }));
});

suite('Oberfläche: keine eigene Spiellogik', () => {
  test('Der Bildschirm zeigt genau die gelieferten Werte, auch wenn sie nach den Spielregeln unmöglich sind', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const real = store.getView;
      const player = (id, values) => ({ id, rest: 0, legsWon: 0, darts: 0, average: null, leg: { darts: 0, average: null }, lastTurn: null, ...values });
      const view = {
        phase: 'playing', startScore: 777, format: { type: 'bestOf', legs: 99 }, legNumber: 1, activePlayerId: 'b', legWinnerId: null, nextStarterId: null, result: null, hasDarts: true,
        turn: { darts: ['T20', 'S1'], points: 999 },
        checkout: ['S1', 'S2', 'S3'],
        checkoutInRange: true,
        players: [player('a', { rest: -5, legsWon: 42, darts: 7, average: 12.345, lastTurn: { darts: ['S1'], points: 888, bust: false, checkout: false } }), player('b', { rest: 1, lastTurn: { darts: ['D20'], points: 40, bust: true, checkout: false } })],
      };
      store.getView = () => view;
      await app.go('#/spiel');
      const game = gameOf(app);
      eq([app.text('.game__title'), game.rests(), game.active()], ['777 · Best of 99', ['-5', '1'], [1]], 'Titel, Rest, am Zug');
      eq([game.slots(), game.sum(), game.route()], [['T20', 'S1', '–'], '999', ['S1', 'S2', 'S3']], 'Aufnahme und Weg');
      eq([game.last(0), game.last(1)], [{ darts: ['S1'], sum: '888' }, { darts: ['D20'], sum: 'Bust' }], 'letzte Aufnahme');
      eq([game.meta(0), game.locked()], [`Ø ${comma(12.345)} · 7 Darts`, false], 'Average, Tasten');
      // Rest 0 allein ist kein Leg-Gewinn; ihn meldet nur der Kern
      view.players[1].rest = 0;
      const { throwDart } = store;
      store.throwDart = () => ({ type: 'dart' });
      game.tap('D20');
      eq([game.rests(), game.status(), game.locked()], [['-5', '0'], '', false], 'Rest 0 ohne Meldung des Kerns');
      // Umgekehrt: Kern meldet Leg-Gewinn, der Rest spielt keine Rolle
      Object.assign(view, { phase: 'legFinished', activePlayerId: null, legWinnerId: 'a', checkoutInRange: false });
      store.throwDart = () => ({ type: 'leg' });
      game.tap('S5');
      eq([game.status(), game.locked(), game.active(), game.checkoutShown()], ['Leg gewonnen mit S1!', true, [0], false], 'Leg-Gewinn laut Kern');
      Object.assign(store, { getView: real, throwDart });
    }));

  test('Das Ergebnis zeigt genau die gelieferten Werte, auch wenn sie nach den Spielregeln unmöglich sind', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const real = store.getView;
      const last = { darts: ['S1'], points: 1, bust: false, checkout: false };
      const player = (id, legsWon, leg) => ({ id, rest: 5, legsWon, darts: 7, average: 1, leg, lastTurn: last });
      const view = {
        phase: 'legFinished', startScore: 301, format: { type: 'bestOf', legs: 3 }, legNumber: 77, activePlayerId: null, legWinnerId: 'b', nextStarterId: 'b', result: null, hasDarts: true,
        turn: { darts: [], points: 0 }, checkout: [], checkoutInRange: false,
        players: [player('a', 42, { darts: 1, average: 200 }), player('b', 3, { darts: 99, average: null })],
      };
      store.getView = () => view;
      const show = async (values) => {
        Object.assign(view, values);
        if (app.doc.body.dataset.route === 'spiel') await app.go('#/spielen');
        await app.go('#/spiel');
        const { title, score, sub, table, buttons } = gameOf(app).result();
        return [title, score, sub, table.slice(-2).map((r) => r.slice(1).join()).join(' '), buttons.length, gameOf(app).active()];
      };
      const values = '200,00,– 1,99';
      // Mehrheit längst erreicht, trotzdem Leg-Ende; derselbe Werfer beginnt wieder
      eq(await show({}), ['Gast gewinnt Leg 77', '42 : 3', 'Gast beginnt das nächste Leg.', values, 2, [1]], 'Leg-Ende');
      // Sieger mit weniger Legs, Unentschieden bei ungleichem Stand, Ergebnis ohne Sieger bei zwei Spielern
      eq(await show({ phase: 'matchFinished', nextStarterId: null, result: { type: 'win', winnerId: 'b', legsWon: {} } }), ['Gast gewinnt das Match', '42 : 3', 'Gast gewinnt Leg 77', values, 3, [1]], 'Sieg');
      eq(await show({ result: { type: 'draw', winnerId: null, legsWon: {} } }), ['Unentschieden', '42 : 3', 'Gast gewinnt Leg 77', values, 3, []], 'Unentschieden');
      eq((await show({ result: { type: 'solo', winnerId: null, legsWon: {} } }))[0], 'Alle Legs gespielt', 'Solo');
      store.getView = real;
    }));

  test('Vom Kern abgelehnter Dart ändert die Anzeige nicht', inGame({}, (game, app, store) => {
    game.tap('T20');
    const [screen, status, { throwDart }] = [snapshot(app), game.status(), store];
    store.throwDart = () => ({ type: 'rejected', reason: 'invalidSegment' });
    game.tap('S20');
    eq([snapshot(app), game.status()], [screen, status]);
    store.throwDart = throwDart;
  }));

  test('40 Zufallsspiele über die Tasten: Anzeige stimmt nach jedem Tipp mit dem Kern überein, Rückgängig führt genau zurück', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const seen = { darts: 0, busts: 0, checkouts: 0, undos: 0 };
      for (let seed = 1; seed <= 40; seed++) {
        const rnd = random(5000 + seed);
        const players = seed % 4 === 0 ? 1 : 2;
        const store = await startGame(app, { start: seed % 3 ? 301 : 501, players, first: players === 2 ? seed % 2 : 0 });
        const game = gameOf(app);
        const history = [];
        const check = (at) => {
          const match = store.getMatch();
          const core = replay(match);
          const ids = match.session.players.map((p) => p.playerId ?? p.id ?? p);
          const live = core.currentTurn?.darts.map((d) => d.segmentKey) ?? [];
          eq(game.rests(), ids.map((id) => String(core.rests[id])), `${at}: Rest`);
          eq(game.active(), [ids.indexOf(core.activePlayerId ?? core.leg.winnerId)], `${at}: am Zug`);
          eq(game.slots(), [0, 1, 2].map((i) => (live[i] ? segmentLabel(live[i]) : '–')), `${at}: Aufnahme`);
          eq(game.locked(), core.phase !== 'playing', `${at}: Sperre`);
          const from = core.activePlayerId === null ? [] : suggestRoute(core.currentTurn?.restBefore ?? core.rests[core.activePlayerId], live);
          eq(game.route(), from.map(segmentLabel), `${at}: Checkout-Weg`);
          ids.forEach((id, i) => {
            const closed = core.leg.turns.filter((t) => t.playerId === id && t.status !== 'open');
            const last = closed.at(-1);
            eq(game.last(i), last ? { darts: last.darts.map((d) => segmentShort(d.segmentKey)), sum: last.status === 'bust' ? 'Bust' : String(last.points) } : { darts: [], sum: '' }, `${at}: letzte Aufnahme`);
            eq(game.meta(i), `Ø ${comma(liveAverage(match, id))} · ${closed.reduce((n, t) => n + t.darts.length, 0)} Darts`, `${at}: Average und Darts`);
          });
          return core;
        };
        let core = check(`Spiel ${seed}, Beginn`);
        for (let step = 1; step < 400 && core.phase === 'playing'; step++) {
          const at = `Spiel ${seed}, Eingabe ${step}`;
          if (history.length && rnd() < 0.08) {
            game.undo();
            seen.undos++;
            core = check(at);
            eq(snapshot(app), history.pop(), `${at}: Rückgängig`);
            continue;
          }
          history.push(snapshot(app));
          game.tap(randomDart(core, rnd, ALL_SEGMENTS));
          seen.darts++;
          core = check(at);
          if (core.leg.turns.at(-1)?.status === 'bust') seen.busts++;
        }
        if (core.phase !== 'playing') seen.checkouts++;
        while (history.length) {
          game.undo();
          eq(snapshot(app), history.pop(), `Spiel ${seed}: zurück bis zum Anfang, noch ${history.length}`);
        }
        await app.go('#/spielen');
      }
      ok(seen.darts > 400 && seen.busts > 5 && seen.checkouts > 30 && seen.undos > 20, `zu wenige Fälle: ${JSON.stringify(seen)}`);
    }));
});
