/* Oberfläche: Bedienung des Spielbildschirms und Übereinstimmung mit dem Kern. */
import { suggestRoute, suggestSetup } from '../../js/core/checkout.js';
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { liveAverage } from '../../js/core/stats.js';
import { replay } from '../../js/core/x01.js';
import { segmentLabel, segmentShort } from '../../js/ui/segments.js';
import { eq, ok, random, randomDart, suite, test } from '../core/harness.js';
import { askAbort, askRestart, fixOf, gameOf, pressResult, sameGame, saved, startGame, storageOf, storeOf, waitFor, winLeg, withApp } from './app.js';

const inGame = (options, fn) => () =>
  withApp({ hash: '#/spielen' }, async (app) => {
    const store = await startGame(app, options);
    await fn(gameOf(app), app, store);
  });
/** Alles, was sich mit dem Spielstand ändert, ohne Statuszeile. */
const snapshot = (app) => app.all('.game__title, .game__players, .checkout, .turn__slot, .turn__sum').map((el) => el.outerHTML).join('\n');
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
    'Checkout-Hilfe mit drei, zwei und einem Dart, nach anderem Treffer neu, ohne möglichen Weg mit Setup',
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
      eq([shown(), game.setup()], [['90', true, []], 'Setup T18 → 36, dann D18'], 'kein Weg, aber Setup');
      game.tap('S20'); // Rest 70, neue Aufnahme
      eq([shown(), game.setup()], [['70', true, suggestRoute(70, []).map(segmentLabel)], ''], 'neue Aufnahme');
    }),
  );

  test(
    'Checkout-Hilfe unterscheidet Checkout, Setup und keinen Vorschlag; 94 mit einem Dart zeigt T18, dann D20',
    inGame({ start: 301, players: 1 }, (game, app) => {
      const label = () => app.one('.checkout').getAttribute('aria-label');
      game.tap('T20 T20 S12'); // Rest 169
      eq([app.text('.checkout__none'), game.route(), game.setup(), label()], ['mit drei Darts nicht möglich', [], '', 'Checkout'], '169 mit drei Darts');
      game.tap('S15'); // Rest 154
      eq([game.route(), game.setup(), label()], [[], 'Setup T20 T18 → 40, dann D20', 'Setup'], '154 mit zwei Darts');
      game.tap('T20'); // Rest 94
      eq([game.route(), game.setup()], [[], 'Setup T18 → 40, dann D20'], '94 mit einem Dart');
      game.tap('T18'); // Rest 40
      eq([game.route(), game.setup(), label()], [['D20'], '', 'Checkout'], '40 mit drei Darts');
      game.undo(2);
      eq(game.setup(), 'Setup T20 T18 → 40, dann D20', 'nach Rückgängig');
      game.tap('S5'); // Rest 149, ein Dart
      eq(game.setup(), 'Setup T20 → 89', 'ohne Double danach');
    }),
  );

  test(
    'Bevorzugte Wege: 119 über T19 T10 D16, 74 über T14 D16',
    inGame({ start: 301, players: 1 }, (game) => {
      game.tap('T20 T20 D16 S18 S12 MISS MISS MISS MISS'); // 149, 119
      eq([game.rests(), game.route()], [['119'], ['T19', 'T10', 'D16']], '119');
      game.tap('S20 S20 S5'); // Rest 74
      eq([game.rests(), game.route()], [['74'], ['T14', 'D16']], '74 mit drei Darts');
      game.tap('MISS');
      eq(game.route(), ['T14', 'D16'], '74 mit zwei Darts');
      game.tap('MISS');
      eq([game.route(), game.setup()], [[], 'Setup T14 → 32, dann D16'], '74 mit einem Dart');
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
    '„Verlassen“ führt zur Seite Spielen, die Tab-Leiste ist wieder da',
    inGame({}, async (game, app) => {
      await app.navigate('spielen', () => app.press('Verlassen'));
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
    'Miss als zweiter und dritter Dart: Karte, Aufnahme und Spielerwechsel stimmen, „Zurück“ stellt die Anzeige genau wieder her',
    inGame({}, (game, app) => {
      const seen = [snapshot(app)];
      const add = (code) => {
        game.tap(code);
        seen.push(snapshot(app));
      };
      add('S20');
      add('MISS');
      eq([game.slots(), game.sum(), game.rests(), game.active()], [['S20', 'Miss', '–'], '20', ['481', '501'], [0]], 'zweiter Dart');
      add('MISS');
      eq([game.slots(), game.last(0), game.rests(), game.active(), game.meta(0)], [NOTHING, { darts: ['S20', 'Miss', 'Miss'], sum: '20' }, ['481', '501'], [1], 'Leg-Ø 20,00 · 3 Darts'], 'dritter Dart');
      add('MISS');
      add('MISS');
      add('MISS');
      eq([game.last(1), game.active()], [{ darts: ['Miss', 'Miss', 'Miss'], sum: '0' }, [0]], 'dreimal Miss');
      while (seen.length > 1) {
        seen.pop();
        game.undo();
        eq(snapshot(app), seen.at(-1), `noch ${seen.length - 1} Darts`);
      }
    }),
  );

  test(
    '„Zurück“ ist bei offenem Menü und offener Abfrage gesperrt, danach geht es wieder',
    inGame({}, (game, app, store) => {
      game.tap('T20 S5');
      const darts = () => store.getView().turn.darts.length;
      const blocked = (at) => {
        app.pass();
        eq(app.one('.key--undo').disabled, true, `${at}: gesperrt`);
        game.undo();
        app.one('.key--undo').dispatchEvent(new app.win.MouseEvent('click', { bubbles: true }));
        eq(darts(), 2, `${at}: kein Dart entfernt`);
      };
      const free = (at, left) => {
        app.pass();
        eq(app.one('.key--undo').disabled, false, `${at}: frei`);
        game.undo();
        eq(darts(), left, `${at}: ein Dart entfernt`);
      };
      app.press('Menü');
      blocked('Menü');
      app.press('Schließen');
      free('nach dem Menü', 1);
      game.tap('S1');
      askRestart(app);
      blocked('Abfrage');
      app.press('Weiterspielen');
      free('nach der Abfrage', 1);
      game.tap('S1');
      askRestart(app);
      app.press('Neu starten');
      eq([darts(), app.one('.key--undo').disabled], [0, false], 'nach dem Neustart');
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
      eq(game.meta(0), 'Leg-Ø – · 0 Darts', 'Start');
      game.tap('T20 S20 S20 MISS MISS MISS S1 S1 S5');
      eq([game.meta(0), game.meta(1)], ['Leg-Ø 53,50 · 6 Darts', 'Leg-Ø 0,00 · 3 Darts'], 'nach drei Aufnahmen');
      game.undo(1);
      eq(game.meta(0), 'Leg-Ø 100,00 · 3 Darts', 'nach Rückgängig');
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
      eq(game.status(), 'Bust! 0 Punkte. Gast ist dran.');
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

suite('Oberfläche: Aufleuchten der Treffertasten', () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const running = (key) => key.getAnimations().filter((a) => a.id === 'hit');
  const lit = (app) => app.all('.key').filter((key) => running(key).length);

  test(
    'Jeder angenommene Dart lässt genau seine Taste 150 ms grau aufleuchten, danach sieht alles aus wie vorher',
    inGame({}, async (game, app) => {
      const keys = app.all('.pad .key:not(.key--mult):not(.key--undo)');
      eq(keys.length, 27, 'Treffertasten');
      const look = (key) => {
        const { backgroundColor, color, opacity } = app.win.getComputedStyle(key);
        return [backgroundColor, color, opacity];
      };
      for (const key of keys) {
        const before = look(key);
        key.click();
        ok(lit(app).length === 1 && lit(app)[0] === key, `${key.textContent}: genau diese Taste leuchtet`);
        const [animation, more] = running(key);
        eq([more, animation.effect.getTiming().duration, animation.effect.getTiming().iterations], [undefined, 150, 1], `${key.textContent}: Dauer`);
        animation.pause();
        animation.currentTime = 0;
        eq([look(key), before[0] !== 'rgb(201, 206, 213)'], [['rgb(201, 206, 213)', 'rgb(24, 33, 43)', '1'], true], `${key.textContent}: Farbe`);
        animation.play();
        await waitFor(() => lit(app).length === 0, `${key.textContent} leuchtet zu lange`, 1000);
        eq([look(key), running(key).length], [before, 0], `${key.textContent}: danach`);
        game.undo();
      }
    }),
  );

  test(
    'Schnelle Eingaben: dieselbe Taste startet jedes Mal neu und voll, verschiedene Tasten stören sich nicht, jeder Dart zählt',
    inGame({}, async (game, app, store) => {
      const key = app.one('.key--num[data-num="1"]');
      const seen = [];
      let last;
      for (let i = 0; i < 5; i++) {
        last = performance.now();
        key.click();
        const now = running(key);
        eq([now.length, seen.includes(now[0])], [1, false], `Tipp ${i + 1}: neue Animation`);
        ok(!(now[0].currentTime > 1), `Tipp ${i + 1}: beginnt nicht von vorn (${now[0].currentTime} ms)`);
        seen.push(now[0]);
        if (i < 4) await wait(60);
      }
      await waitFor(() => lit(app).length === 0, 'leuchtet zu lange', 1000);
      ok(performance.now() - last >= 140, 'Ein früherer Tipp beendet das letzte Aufleuchten');
      for (const n of [2, 3, 4]) app.click(`.key--num[data-num="${n}"]`);
      eq(['2', '3', '4'].map((n) => running(app.one(`.key--num[data-num="${n}"]`)).length), [1, 1, 1], 'drei Tasten zugleich');
      eq(store.getView().players.map((p) => p.rest), [501 - 3 - 3 - 4, 501 - 1 - 1 - 2], 'gezählte Darts');
      await waitFor(() => lit(app).length === 0, 'leuchtet zu lange', 1000);
    }),
  );

  test(
    'Ohne angenommenen Dart leuchtet nichts: Sperre, Ablehnung durch den Kern, Single/Double/Triple, Rückgängig',
    inGame({}, (game, app, store) => {
      const none = (what) => eq([lit(app).length, game.slots()], [0, NOTHING], what);
      app.press('Menü');
      app.pass();
      app.press('Menü'); // schließt, danach gilt die kurze Sperre
      game.tap('S20 BULL MISS');
      app.all('.key--quick')[0].click();
      none('Sperre nach dem Menü');
      app.pass();
      const { throwDart } = store;
      store.throwDart = () => ({ type: 'rejected', reason: 'invalidSegment' });
      game.tap('S20 BULL MISS');
      none('vom Kern abgelehnt');
      store.throwDart = throwDart;
      game.mult(3);
      game.mult(3);
      game.undo();
      none('Trefferart und Rückgängig');
      game.tap('S20');
      eq(lit(app).map((k) => k.dataset.num), ['20'], 'danach wieder');
    }),
  );

  test(
    'Leg- und Matchende: Das Ergebnis hat Vorrang, die letzte Taste leuchtet nicht',
    inGame({ start: 301, players: 1, format: fixedLegs(2) }, async (game, app) => {
      for (const title of ['Leg 1 beendet', 'Match beendet']) {
        game.tap('T20 T20 T20 T20 T7');
        await waitFor(() => lit(app).length === 0, 'leuchtet zu lange', 1000);
        game.tap('D20');
        eq([lit(app).length, game.result() !== null, game.locked()], [0, true, true], title);
        app.pass();
        if (title === 'Leg 1 beendet') pressResult(app, 'Nächstes Leg');
      }
    }),
  );

  test(
    'Korrektur: Treffer führt sofort zur Vorschau, ohne Aufleuchten im Spiel danach',
    inGame({}, (game, app) => {
      game.tap('S20 S20 S20');
      app.pass();
      const fix = fixOf(app);
      fix.open();
      fix.openTurn(0);
      const keys = app.all('.fix .pad .key:not(.key--mult):not(.key--undo)');
      eq(keys.length, 27, 'gleiche Tasten wie im Spiel');
      fix.pickDart(0);
      keys[5].click();
      eq([fix.view(), keys.filter((key) => running(key).length).length], ['preview', 0], 'Vorschau');
    }),
  );
});

suite('Oberfläche: Leg- und Matchende', () => {
  test(
    'Ergebnis nach dem Leg: Sieger, Stand, nächster Werfer, Average und Darts dieses Legs; die Karten zeigen dasselbe Leg',
    inGame({ start: 301, format: bestOf(5) }, (game, app, store) => {
      winLeg(app, store, 0); // Du: 6 Darts, Gast: 3 Darts
      eq(game.result(), {
        title: 'Du gewinnst Leg 1', score: '1 : 0', sub: 'Gast beginnt das nächste Leg.',
        table: [['Leg 1', 'Du', 'Gast'], ['Average', '150,50', '0,00'], ['Darts', '6', '3']],
        buttons: ['Zurück', 'Nächstes Leg'],
      });
      eq([game.status(), game.active()], ['Leg gewonnen mit D20!', [0]], 'Meldung und Hervorhebung');
      eq([game.meta(0), game.meta(1)], ['Leg-Ø 150,50 · 6 Darts', 'Leg-Ø 0,00 · 3 Darts'], 'Karten nach Leg 1');
      pressResult(app, 'Nächstes Leg');
      eq([game.meta(0), game.meta(1)], ['Leg-Ø – · 0 Darts', 'Leg-Ø – · 0 Darts'], 'Karten zu Beginn von Leg 2');
      eq([game.result(), game.status(), game.rests(), game.last(0), game.locked()], [null, 'Leg 2: Gast beginnt.', ['301', '301'], { darts: [], sum: '' }, false], 'Leg 2');
      game.tap('T20 T20 T20'); // Gast: Rest 121
      game.tap('S1 S1 S1'); // Du
      game.tap('T20 T7 D20');
      eq(game.result(), {
        title: 'Gast gewinnt Leg 2', score: '1 : 1', sub: 'Du beginnst das nächste Leg.',
        table: [['Leg 2', 'Du', 'Gast'], ['Average', '3,00', '150,50'], ['Darts', '3', '6']],
        buttons: ['Zurück', 'Nächstes Leg'],
      });
      eq([game.meta(0), game.meta(1)], ['Leg-Ø 3,00 · 3 Darts', 'Leg-Ø 150,50 · 6 Darts'], 'Karten: nur Leg 2');
    }),
  );

  test(
    'Match-Zusammenfassung: Ergebnis, Match-Average, Gesamtdarts und gespielte Legs; Beispiel mit 52 und 48 Darts, Karte bleibt beim Leg',
    inGame({ start: 501, format: fixedLegs(2) }, (game, app) => {
      const miss = (n) => Array(n).fill('MISS');
      const score = 'T20 T20 T20 T20 T20 T20 T20 T19'.split(' ');
      const play = (codes) => {
        while (codes.length) game.tap(game.active()[0] === 0 ? codes.shift() : 'MISS');
        app.pass();
      };
      play([...miss(42), ...score, 'MISS', 'D12']); // 52 Darts
      eq([game.meta(0), game.result().table], ['Leg-Ø 28,90 · 52 Darts', [['Leg 1', 'Du', 'Gast'], ['Average', '28,90', '0,00'], ['Darts', '52', '51']]], 'Leg 1');
      pressResult(app, 'Nächstes Leg');
      play([...miss(39), ...score, 'D12']); // 48 Darts
      eq(game.result(), {
        title: 'Du gewinnst das Match', score: '2 : 0', sub: 'Du gewinnst Leg 2',
        table: [['Match', 'Du', 'Gast'], ['Match-Average', '30,06', '0,00'], ['Gesamtdarts', '100', '99'], ['Gespielte Legs', '2']],
        buttons: ['Zurück', 'Nochmal', 'Fertig'],
      });
      eq([game.meta(0), game.meta(1)], ['Leg-Ø 31,31 · 48 Darts', 'Leg-Ø 0,00 · 48 Darts'], 'Karten: letztes Leg');
      game.undo();
      eq([game.result(), game.meta(0)], [null, 'Leg-Ø 24,00 · 45 Darts'], 'nach Rückgängig');
      game.tap('D12');
      eq(game.result().table[1], ['Match-Average', '30,06', '0,00'], 'erneut beendet');
    }),
  );

  test(
    'Match-Zusammenfassung Solo: ohne Sieg und Niederlage, mit Match-Average, Gesamtdarts und gespielten Legs',
    inGame({ start: 301, players: 1, format: fixedLegs(2) }, (game, app, store) => {
      winLeg(app, store, 0);
      eq([game.result().title, game.result().table], ['Leg 1 beendet', [['Average', '150,50'], ['Darts', '6']]], 'Leg 1');
      pressResult(app, 'Nächstes Leg');
      game.tap('MISS MISS MISS');
      winLeg(app, store, 0);
      eq(game.result(), {
        title: 'Alle Legs gespielt', score: '2 / 2 Legs', sub: 'Leg 2 beendet',
        table: [['Match-Average', '120,40'], ['Gesamtdarts', '15'], ['Gespielte Legs', '2']],
        buttons: ['Zurück', 'Nochmal', 'Fertig'],
      });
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
      eq([fullSnapshot(app), game.status()], [open, 'Leg 1 läuft wieder.'], 'nach Leg-Ende');
      finish();
      eq(fullSnapshot(app), finished, 'wieder beendet');
      pressResult(app, 'Nächstes Leg');
      game.undo();
      eq([fullSnapshot(app), game.status(), store.getView().legNumber], [open, 'Leg 1 läuft wieder.', 1], 'nach „Nächstes Leg“');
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
      eq([game.result(), game.locked(), game.status(), game.legsWon()], [null, false, 'Leg 2 läuft wieder.', [1, 0]], 'nach Matchende');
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
    '„Verlassen“ lässt Leg- und Matchende bestehen: Die Rückkehr zeigt dasselbe Ergebnis, Rückgängig geht weiter',
    inGame({ start: 301, format: fixedLegs(2) }, async (game, app, store) => {
      for (const last of [false, true]) {
        winLeg(app, store, last ? 1 : 0);
        const [match, screen] = [store.getMatch(), fullSnapshot(app)];
        await app.navigate('spielen', () => app.press('Verlassen'));
        await app.go('#/spiel');
        ok(sameGame(store, match), 'Match geändert');
        eq(fullSnapshot(app), screen, last ? 'Matchende' : 'Leg-Ende');
        if (!last) pressResult(app, 'Nächstes Leg');
      }
      game.undo();
      eq([game.result(), game.status()], [null, 'Leg 2 läuft wieder.'], 'Rückgängig nach der Rückkehr');
    }),
  );

  test(
    'Neustart über dem Ergebnis: „Weiterspielen“ zeigt es unverändert, „Neu starten“ beginnt neu',
    inGame({ start: 301, format: bestOf(3) }, (game, app, store) => {
      winLeg(app, store, 0);
      const screen = fullSnapshot(app);
      askRestart(app);
      eq([app.win.getComputedStyle(app.one('.result')).visibility, app.visible('.pad__ask')], ['hidden', true], 'Abfrage');
      eq(app.win.getComputedStyle(app.all('.btn').find((b) => b.textContent === 'Nächstes Leg')).visibility, 'hidden', 'Taste hinter der Abfrage');
      app.press('Weiterspielen');
      eq(fullSnapshot(app), screen, 'nach „Weiterspielen“');
      eq(game.result().buttons, ['Zurück', 'Nächstes Leg'], 'Tasten');
      app.pass();
      askRestart(app);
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
          // Am Leg-Ende zählt nur das Leg, am Matchende zählen alle Legs. Hier unabhängig vom Kern nachgezählt
          const inLeg = ids.map((id) => (result ? core.legs : [core.leg]).flatMap((l) => l.turns).filter((t) => t.playerId === id));
          const count = inLeg.map((turns) => turns.reduce((n, t) => n + t.darts.length, 0));
          const average = inLeg.map((turns, i) => comma(count[i] ? (turns.reduce((n, t) => n + (t.status === 'bust' ? 0 : t.points), 0) / count[i]) * 3 : null));
          if (result) eq(count.reduce((a, b) => a + b), darts.filter((d) => !d.deletedAt).length, `${at}: jeder Dart genau einmal`);
          eq(
            shown.table.slice(ids.length - 1),
            result
              ? [['Match-Average', ...average], ['Gesamtdarts', ...count.map(String)], ['Gespielte Legs', String(core.legs.filter((l) => l.winnerId !== null).length)]]
              : [['Average', ...average], ['Darts', ...count.map(String)]],
            `${at}: Werte`,
          );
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

suite('Oberfläche: Neustart, „Verlassen“ und Rückkehr', () => {
  test(
    '„Neues Spiel starten“ fragt nach. „Weiterspielen“ lässt Spiel und Anzeige vollständig unverändert',
    inGame({ start: 301 }, (game, app, store) => {
      game.tap('T20 S5');
      const [match, screen, status] = [store.getMatch(), snapshot(app), game.status()];
      const copy = JSON.stringify(match);
      askRestart(app);
      eq([app.text('.pad__ask-title'), app.text('.pad__ask p'), app.visible('.pad__ask')], ['Spiel neu starten?', 'Das aktuelle Spiel wird abgebrochen und zählt weder als Sieg noch als Niederlage. Die Einstellungen bleiben gleich.', true], 'Abfrage');
      eq(app.all('.game .pad .key').filter((k) => app.win.getComputedStyle(k).visibility !== 'hidden').length, 0, 'Tasten hinter der Abfrage');
      ok(store.getMatch() === match, 'Spiel schon vor der Bestätigung geändert');
      app.press('Weiterspielen');
      ok(store.getMatch() === match && JSON.stringify(match) === copy, 'Spiel geändert');
      eq([snapshot(app), game.status(), app.all('.pad__ask').length], [screen, status, 0], 'Anzeige');
      app.pass();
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
        askRestart(app);
        app.press('Neu starten');
        ok(store.getMatch() !== old, 'kein neues Spiel');
        eq([snapshot(app), game.status(), game.locked(), store.getMatch().darts.length], [fresh, 'Gast beginnt.', false, 0], codes);
        eq(app.all('.pad__ask').length, 0, 'Abfrage geschlossen');
        app.pass();
      }
      eq(app.text('.game__title'), '301 · Best of 5', 'Titel');
    }),
  );

  test(
    '„Verlassen“ löscht nichts und startet nichts; die Rückkehr zeigt genau denselben Stand',
    inGame({}, async (game, app, store) => {
      game.tap('T20 T20 T20 S5');
      const [match, screen] = [store.getMatch(), snapshot(app)];
      await app.navigate('spielen', () => app.press('Verlassen'));
      ok(sameGame(store, match) && store.getView().paused, 'nach Verlassen');
      await app.go('#/statistik');
      await app.go('#/spiel');
      ok(sameGame(store, match) && !store.getView().paused, 'nach der Rückkehr');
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

suite('Oberfläche: Menü', () => {
  const rowsOf = (hasDarts, over) => ['Checkout-Hilfe', `Aufnahmen korrigieren ${hasDarts ? 'ändern, entfernen, ergänzen' : 'noch keine Darts'}`, 'Neues Spiel starten', ...(over ? [] : ['Spiel abbrechen'])];
  const shownKeys = (app) => app.all('.pad__row button').filter((k) => app.win.getComputedStyle(k).visibility !== 'hidden').length;
  const escape = (app) => app.doc.dispatchEvent(new app.win.KeyboardEvent('keydown', { key: 'Escape' }));

  test('Genau vier Punkte, am Matchende ohne „Spiel abbrechen“; Öffnen und Schließen auf allen Wegen ändert nichts, in jeder Lage des Spiels', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const LEG_301 = 'T20 T20 T20 MISS MISS MISS T20 T7 D20';
      const CASES = {
        'vor dem ersten Dart': [{}, ''],
        'in der Aufnahme': [{}, 'T20 S5'],
        'mit Checkout-Hilfe': [{ start: 301 }, 'T20 T20 T20 MISS MISS MISS'],
        'nach Bust': [{ start: 301 }, 'T20 T20 T20 MISS MISS MISS T20 T20'],
        'Leg-Ende': [{ start: 301, format: fixedLegs(2) }, LEG_301],
        Matchende: [{ start: 301 }, LEG_301],
        Solo: [{ start: 301, players: 1 }, 'T20'],
        'Matchende Solo': [{ start: 301, players: 1 }, 'T20 T20 T20 T20 T7 D20'],
      };
      for (const [name, [options, codes]] of Object.entries(CASES)) {
        const store = await startGame(app, options);
        const game = gameOf(app);
        if (codes) game.tap(codes);
        app.pass();
        const match = store.getMatch();
        const copy = JSON.stringify(match);
        const all = () => [fullSnapshot(app), game.status(), shownKeys(app), app.text('.pad')];
        const before = all();
        const ways = { Schließen: () => app.press('Schließen'), Menü: () => app.press('Menü'), Escape: () => escape(app) };
        for (const [way, close] of Object.entries(ways)) {
          const at = `${name}, ${way}`;
          app.press('Menü');
          eq([app.texts('.pad__menu li:not([hidden]) .list__row'), app.visible('.pad__menu'), shownKeys(app)], [rowsOf(codes !== '', name.startsWith('Matchende')), true, 0], at);
          eq(app.visible('.pad__menu li[hidden]'), false, `${at}: ausgeblendeter Punkt sichtbar`);
          eq([app.one('[aria-expanded]').getAttribute('aria-expanded'), app.doc.activeElement.textContent], ['true', 'Checkout-Hilfe'], `${at}: Bedienhilfen offen`);
          eq([fullSnapshot(app), game.status()], before.slice(0, 2), `${at}: Anzeige bei offenem Menü`);
          app.pass();
          close();
          eq([app.all('.pad__menu').length, app.one('[aria-expanded]').getAttribute('aria-expanded'), app.doc.activeElement.textContent], [0, 'false', 'Menü'], `${at}: geschlossen`);
          eq(all(), before, `${at}: Anzeige danach`);
          ok(store.getMatch() === match && JSON.stringify(match) === copy, `${at}: Spiel geändert`);
          app.pass();
        }
        await app.go('#/spielen');
      }
    }));

  test(
    '„Aufnahmen korrigieren“ ist vor dem ersten Dart gesperrt und wirkungslos; Verlassen schließt das Menü',
    inGame({}, async (game, app, store) => {
      const match = store.getMatch();
      app.press('Menü');
      const row = app.all('.pad__menu .list__row')[1];
      eq(row.disabled, true, 'gesperrt');
      row.click();
      ok(store.getMatch() === match && app.visible('.pad__menu'), 'hat etwas bewirkt');
      await app.navigate('spielen', () => app.press('Verlassen'));
      await app.go('#/spiel');
      eq([app.all('.pad__menu').length, shownKeys(app)], [0, 30], 'nach der Rückkehr');
      ok(sameGame(store, match), 'Spiel geändert');
    }),
  );

  test('Neues Spiel vor dem ersten Dart: ohne Abfrage, gleiche Einstellungen, gleicher erster Spieler, ohne Auslosung', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      let draws = 0;
      const { random: original } = app.win.Math;
      app.win.Math.random = () => (draws++, original());
      for (const options of [{}, { start: 301, first: 1, format: bestOf(5) }, { start: 301, players: 1, format: fixedLegs(4) }]) {
        const store = await startGame(app, options);
        const game = gameOf(app);
        const screen = fullSnapshot(app);
        const { settings, players } = store.getMatch().session;
        // Ohne Dart, dann mit zurückgenommenem Dart und zurückgenommener Aufnahme: Das Spiel steht wieder am Anfang
        for (const [codes, undos] of [['', 0], ['T20', 1], ['T20 S5 S1 S7', 4]]) {
          if (codes) game.tap(codes);
          game.undo(undos);
          const old = store.getMatch();
          draws = 0;
          app.press('Menü');
          app.press('Neues Spiel starten');
          const now = store.getMatch();
          eq([app.all('.pad__ask, .pad__menu').length, now !== old, now.darts.length, draws], [0, true, 0, 0], `${codes}: neues Spiel ohne Abfrage`);
          // Der Gast hat danach eine neue Kennung, alles andere ist gleich
          const plain = (s, list) => JSON.stringify([s, list]).replaceAll(list[1]?.playerId ?? 'kein Gast', 'gast');
          eq(plain(now.session.settings, now.session.players), plain(settings, players), `${codes}: Einstellungen`);
          eq(fullSnapshot(app), screen, `${codes}: Anzeige`);
          app.pass();
        }
        await app.go('#/spielen');
      }
      app.win.Math.random = original;
    }));

  test(
    'Neues Spiel ab dem ersten Dart: immer mit Abfrage, auch bei Miss, zu Beginn von Leg 2 und am Leg- und Matchende',
    inGame({ start: 301, first: 1, format: fixedLegs(2) }, (game, app, store) => {
      const fresh = fullSnapshot(app);
      const settingsOf = ({ session: { settings: s, players } }) => JSON.stringify({ ...s, firstPlayerId: players.findIndex((p) => p.playerId === s.firstPlayerId) });
      const settings = settingsOf(store.getMatch());
      const asks = (at) => {
        const [match, screen, status] = [store.getMatch(), fullSnapshot(app), game.status()];
        const over = store.getView().phase === 'matchFinished';
        for (const cancel of [() => app.press(over ? 'Abbrechen' : 'Weiterspielen'), () => app.press('Menü'), () => escape(app)]) {
          askRestart(app);
          eq([app.text('.pad__ask-title'), app.all('.pad__menu').length, shownKeys(app)], ['Spiel neu starten?', 0, 0], at);
          eq(app.text('.pad__ask p').startsWith(over ? 'Das beendete Match bleibt gespeichert.' : 'Das aktuelle Spiel wird abgebrochen'), true, `${at}: Text`);
          cancel();
          app.pass();
          eq([app.all('.pad__ask, .pad__menu').length, fullSnapshot(app), game.status()], [0, screen, status], `${at}: nach Abbrechen`);
          ok(store.getMatch() === match && settingsOf(match) === settings, `${at}: Spiel geändert`);
        }
      };
      game.tap('MISS');
      asks('ein Miss');
      game.tap('S1 S1 S5');
      game.undo();
      asks('nach Rückgängig mit übrigen Darts');
      winLeg(app, store, 0);
      asks('Leg-Ende');
      pressResult(app, 'Nächstes Leg');
      eq(game.slots(), NOTHING, 'Leg 2 ohne Dart');
      asks('Leg 2 ohne Dart');
      winLeg(app, store, 1);
      asks('Matchende');
      askRestart(app);
      app.press('Neu starten');
      eq([fullSnapshot(app), game.status(), settingsOf(store.getMatch())], [fresh, 'Gast beginnt.', settings], 'Neu starten');
    }),
  );

  test(
    'Doppeltipp: nach Menü und Abfrage zählt eine halbe Sekunde keine Taste, danach der nächste Dart',
    inGame({ start: 301 }, (game, app, store) => {
      const untouched = (at) => {
        const match = store.getMatch();
        const screen = fullSnapshot(app);
        game.tap('S20');
        game.tap('BULL');
        game.mult(3);
        game.undo();
        eq([store.getMatch() === match, fullSnapshot(app), game.selectedMult()], [true, screen, 'Single'], `${at}: sofort`);
        app.pass(450);
        game.tap('S20');
        ok(store.getMatch() === match, `${at}: nach 450 ms`);
        app.pass(100);
      };
      game.tap('T20');
      app.press('Menü');
      app.press('Menü'); // zweiter Tipp auf dieselbe Taste
      ok(app.visible('.pad__menu'), 'Doppeltipp auf „Menü“ schließt es wieder');
      app.press('Schließen');
      untouched('Schließen');
      askRestart(app);
      app.press('Weiterspielen');
      untouched('Weiterspielen');
      app.press('Menü');
      app.press('Neues Spiel starten');
      const match = store.getMatch();
      app.press('Neu starten'); // zweiter Tipp trifft die Abfrage
      ok(store.getMatch() === match && app.visible('.pad__ask'), 'Doppeltipp auf „Neues Spiel starten“ hat neu gestartet');
      app.pass();
      app.press('Neu starten');
      untouched('Neu starten');
      app.press('Menü');
      app.press('Neues Spiel starten'); // ohne Dart, startet direkt
      untouched('Neustart ohne Abfrage');
      game.tap('S20');
      eq(game.slots(), ['S20', '–', '–'], 'danach');
    }),
  );
});

suite('Oberfläche: „Spiel abbrechen“', () => {
  const two = { start: 301, format: fixedLegs(2) };
  const TEXT = 'Es lässt sich danach nicht fortsetzen und zählt weder als Sieg noch als Niederlage. Deine Darts bleiben gespeichert.';
  const CASES = {
    'mitten in der Aufnahme': (game) => game.tap('T20 S5'),
    'nach Bust': (game) => game.tap('T20 T20 T20 MISS MISS MISS T20 T20 T20'),
    'am Leg-Ende': (game, app, store) => winLeg(app, store, 0),
    'im zweiten Leg ohne Dart': (game, app, store) => {
      winLeg(app, store, 0);
      pressResult(app, 'Nächstes Leg');
    },
    'nach einer Korrektur': (game, app) => {
      const fix = fixOf(app);
      game.tap('T20 T20 T20 S1');
      fix.open();
      fix.openTurn(1);
      fix.pickDart(0);
      fix.tap('S1');
      fix.apply();
    },
  };
  const escape = (app) => app.doc.dispatchEvent(new app.win.KeyboardEvent('keydown', { key: 'Escape' }));

  test('In jeder Lage: fragt nach, „Weiterspielen“, Menü und Escape ändern nichts; bestätigt ist das Match beendet, aus der Liste weg und kommt auch über „Zurück“ nicht wieder', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const storage = await storageOf(app);
      for (const [name, play] of Object.entries(CASES)) {
        const store = await startGame(app, two);
        const game = gameOf(app);
        play(game, app, store);
        const [match, screen, status] = [store.getMatch(), fullSnapshot(app), game.status()];
        for (const cancel of [() => app.press('Weiterspielen'), () => app.press('Menü'), () => escape(app)]) {
          askAbort(app);
          eq([app.text('.pad__ask-title'), app.text('.pad__ask p'), app.texts('.pad__ask .btn'), app.doc.activeElement.innerText], ['Spiel abbrechen?', TEXT, ['Weiterspielen', 'Spiel abbrechen'], 'Weiterspielen'], name);
          cancel();
          app.pass();
          eq([store.getMatch() === match, fullSnapshot(app), game.status(), app.all('.pad__ask').length], [true, screen, status, 0], `${name}: nichts geändert`);
        }
        const given = [];
        const { abort } = store;
        store.abort = () => (given.push(store.getMatch()), abort());
        askAbort(app);
        await app.navigate('start', () => app.press('Spiel abbrechen'));
        store.abort = abort;
        await saved(app);
        eq([given.length, store.getMatch(), storage.getOpenGames(), app.all('.open-game').length], [1, null, [], 0], `${name}: beendet`);
        ok(app.text('.page').includes('Kein offenes Spiel'), `${name}: „Start“`);
        await app.navigate('spielen', () => (app.win.location.hash = '#/spiel'));
        eq([app.text('h1'), store.getMatch()], ['Neues Spiel', null], `${name}: keine Rückkehr`);
      }
    }));

  test(
    'Doppeltipp auf den Menüpunkt bricht nicht ab; die Taste zweimal getippt bricht genau ein Spiel ab',
    inGame(two, async (game, app, store) => {
      const storage = await storageOf(app);
      game.tap('T19');
      const first = store.getMatch().session.id;
      await app.go('#/spielen');
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      game.tap('T20');
      await saved(app);
      app.press('Menü');
      app.press('Spiel abbrechen');
      const match = store.getMatch();
      app.press('Spiel abbrechen');
      eq([store.getMatch() === match, app.visible('.pad__ask')], [true, true], 'Doppeltipp auf den Menüpunkt');
      app.pass();
      await app.navigate('start', () => {
        const button = app.all('.pad__ask .btn')[1];
        button.click();
        button.click();
      });
      await waitFor(() => store.getMatch(), 'das andere Spiel rückt nach');
      eq([store.getMatch().session.id, storage.getOpenGames().length], [first, 0], 'das andere bleibt');
    }),
  );

  test(
    'Ohne Dart (B6): fragt auch nach und sagt, dass nichts gespeichert wird; danach „Start“ ohne Spiel',
    inGame(two, async (game, app, store) => {
      for (const codes of ['', 'T20']) {
        if (codes) {
          await startGame(app, two);
          game.tap(codes);
          game.undo();
        }
        askAbort(app);
        eq(app.text('.pad__ask p'), 'Es wurde noch kein Dart geworfen, das Spiel wird nicht gespeichert.', 'Text');
        await app.navigate('start', () => app.press('Spiel abbrechen'));
        await saved(app);
        eq([store.getMatch(), app.all('.open-game').length], [null, 0]);
      }
    }),
  );

  test(
    '„Neu starten“ bricht das laufende Spiel ab: Es steht danach nicht mehr in der Liste',
    inGame(two, async (game, app, store) => {
      game.tap('T20 S5');
      const old = store.getMatch().session.id;
      askRestart(app);
      app.press('Neu starten');
      app.pass();
      game.tap('S1');
      await saved(app);
      const games = (await storageOf(app)).getOpenGames().map((g) => g.id);
      eq([games.length, store.getMatch().session.id !== old], [0, true]);
    }),
  );
});

suite('Oberfläche: Schalter der Checkout-Hilfe', () => {
  const toggle = (app) => {
    app.press('Menü');
    app.press('Checkout-Hilfe');
    app.press('Schließen');
    app.pass();
  };
  const isOn = (app) => app.one('[role="switch"]').getAttribute('aria-checked');

  test(
    'Aus und an wirkt sofort bei drei, zwei und einem Dart und ohne möglichen Weg; der Kern rechnet weiter',
    inGame({ start: 301, players: 1 }, (game, app, store) => {
      const check = (at, rest, route) => {
        const [match, before] = [store.getMatch(), snapshot(app)];
        eq([game.rests()[0], game.checkoutShown(), game.route()], [rest, true, route], `${at}: an`);
        app.press('Menü');
        eq(isOn(app), 'true', 'Schalter an');
        app.press('Checkout-Hilfe');
        const off = [isOn(app), game.checkoutShown(), app.one('.checkout').childNodes.length, app.win.getComputedStyle(app.one('.checkout')).backgroundColor];
        eq(off, ['false', false, 0, 'rgba(0, 0, 0, 0)'], `${at}: aus`);
        ok(app.visible('.pad__menu'), 'Menü bleibt offen');
        const view = store.getView();
        eq([view.checkoutInRange, view.checkout.map(segmentLabel)], [true, route], `${at}: Weg im Spielzustand`);
        app.press('Checkout-Hilfe');
        eq([isOn(app), snapshot(app), store.getMatch() === match], ['true', before, true], `${at}: wieder an`);
        app.press('Schließen');
        app.pass();
      };
      game.tap('T20 T20 S11');
      check('drei Darts', '170', ['T20', 'T20', 'Bullseye']);
      game.tap('T20');
      check('zwei Darts', '110', ['T20', 'Bullseye']);
      game.tap('T20');
      check('ein Dart', '50', ['Bullseye']);
      game.undo();
      game.tap('S20');
      check('kein Weg', '90', []);
      toggle(app);
      game.tap('S20'); // Rest 70, neue Aufnahme bei ausgeschalteter Hilfe
      eq([game.rests()[0], game.checkoutShown(), app.text('.checkout')], ['70', false, ''], 'bleibt aus');
      toggle(app);
      eq(game.route(), suggestRoute(70, []).map(segmentLabel), 'wieder an: aktueller Weg');
    }),
  );

  test('Bleibt aus über Leg, „Nochmal“, Neustart, neues Spiel und Seitenwechsel; Menü und Einstellungen stimmen überein; nach dem Neuladen an', async () => {
    const storage = (app) => [app.win.localStorage.length, app.win.sessionStorage.length, app.doc.cookie];
    await withApp({ hash: '#/spielen' }, async (app) => {
      const before = storage(app);
      const inSettings = async () => {
        await app.go('#/einstellungen');
        return isOn(app);
      };
      const inMenu = () => {
        app.press('Menü');
        const value = isOn(app);
        app.press('Schließen');
        app.pass();
        return value;
      };
      const off = (at) => {
        const game = gameOf(app);
        game.tap('T20 T20 T20 T20 T20 T20'); // beide Rest 121
        eq([game.rests(), game.checkoutShown(), inMenu()], [['121', '121'], false, 'false'], at);
        game.undo(6);
      };
      eq(await inSettings(), 'true', 'Einstellungen zu Beginn');
      const options = { start: 301, format: fixedLegs(2) };
      let store = await startGame(app, options);
      toggle(app);
      off('Leg 1');
      winLeg(app, store, 0);
      pressResult(app, 'Nächstes Leg');
      off('Leg 2');
      winLeg(app, store, 1); // Rückgängig in off() hat Leg 2 offen gelassen
      eq(store.getView().phase, 'matchFinished', 'Matchende');
      pressResult(app, 'Nochmal');
      off('Nochmal');
      gameOf(app).tap('S1');
      askRestart(app);
      app.press('Neu starten');
      app.pass();
      off('Neustart');
      eq(await inSettings(), 'false', 'Einstellungen');
      store = await startGame(app, options);
      off('neues Spiel');
      await app.go('#/einstellungen');
      app.click('[role="switch"]');
      eq(isOn(app), 'true', 'in den Einstellungen eingeschaltet');
      await app.go('#/spiel');
      eq(inMenu(), 'true', 'Menü danach');
      await app.go('#/einstellungen');
      app.click('[role="switch"]');
      eq([isOn(app), storage(app)], ['false', before], 'aus, nichts dauerhaft gespeichert');
    });
    await withApp({ hash: '#/einstellungen' }, (app) => eq(isOn(app), 'true', 'nach dem Neuladen'));
  });

  test('30 Zufallsspiele mit ständig umgeschalteter Hilfe: Spielstand gleich dem Kern, der Weg erscheint genau bei eingeschalteter Hilfe', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      let [hidden, shown] = [0, 0];
      for (let seed = 1; seed <= 30; seed++) {
        const rnd = random(7000 + seed);
        const store = await startGame(app, { start: 301, players: seed % 3 ? 2 : 1 });
        const game = gameOf(app);
        app.press('Menü');
        let on = isOn(app) === 'true';
        app.press('Schließen');
        app.pass();
        for (let step = 0; step < 300 && store.getView().phase === 'playing'; step++) {
          if (rnd() < 0.2) {
            toggle(app);
            on = !on;
          }
          const core = replay(store.getMatch());
          const turn = core.currentTurn;
          const route = suggestRoute(turn?.restBefore ?? core.rests[core.activePlayerId], turn?.darts.map((d) => d.segmentKey) ?? []);
          eq(store.getView().checkout, route, 'Weg im Spielzustand');
          eq(game.route(), on ? route.map(segmentLabel) : [], `Spiel ${seed}, Schritt ${step}`);
          const setup = suggestSetup(core.rests[core.activePlayerId], 3 - (turn?.darts.length ?? 0));
          eq(store.getView().setup, setup, 'Setup im Spielzustand');
          eq(game.setup() !== '', on && setup !== null, `Spiel ${seed}, Schritt ${step}: Setup`);
          eq(game.rests(), store.getMatch().session.players.map((p) => String(core.rests[p.playerId])), 'Rest');
          if (route.length) on ? shown++ : hidden++;
          game.tap(randomDart(core, rnd, ALL_SEGMENTS));
        }
        await app.go('#/spielen');
      }
      ok(hidden > 30 && shown > 30, `zu wenige Fälle: ${hidden}, ${shown}`);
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
        players: [player('a', { rest: -5, legsWon: 42, darts: 555, average: 99, leg: { darts: 7, average: 12.345 }, lastTurn: { darts: ['S1'], points: 888, bust: false, checkout: false } }), player('b', { rest: 1, lastTurn: { darts: ['D20'], points: 40, bust: true, checkout: false } })],
      };
      store.getView = () => view;
      await app.go('#/spiel');
      const game = gameOf(app);
      eq([app.text('.game__title'), game.rests(), game.active()], ['777 · Best of 99', ['-5', '1'], [1]], 'Titel, Rest, am Zug');
      eq([game.slots(), game.sum(), game.route()], [['T20', 'S1', '–'], '999', ['S1', 'S2', 'S3']], 'Aufnahme und Weg');
      eq([game.last(0), game.last(1)], [{ darts: ['S1'], sum: '888' }, { darts: ['D20'], sum: 'Bust' }], 'letzte Aufnahme');
      Object.assign(view, { checkout: [], setup: { route: ['S9'], rest: 777, finish: 'S4' } });
      await app.go('#/spielen');
      await app.go('#/spiel');
      eq([game.route(), game.setup()], [[], 'Setup S9 → 777, dann S4'], 'Setup');
      eq([game.meta(0), game.locked()], [`Leg-Ø ${comma(12.345)} · 7 Darts`, false], 'Average, Tasten');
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
      const player = (id, legsWon, leg, match) => ({ id, rest: 5, legsWon, ...match, leg, lastTurn: last });
      const view = {
        phase: 'legFinished', startScore: 301, format: { type: 'bestOf', legs: 3 }, legNumber: 77, activePlayerId: null, legWinnerId: 'b', nextStarterId: 'b', result: null, hasDarts: true,
        turn: { darts: [], points: 0 }, checkout: [], checkoutInRange: false,
        players: [player('a', 42, { darts: 1, average: 200 }, { darts: 7, average: 1 }), player('b', 3, { darts: 99, average: null }, { darts: 8, average: 2 })],
      };
      store.getView = () => view;
      const show = async (values) => {
        Object.assign(view, values);
        if (app.doc.body.dataset.route === 'spiel') await app.go('#/spielen');
        await app.go('#/spiel');
        const { title, score, sub, table, buttons } = gameOf(app).result();
        return [title, score, sub, table.slice(1).map((r) => r.slice(1).join()).join(' '), buttons.length, gameOf(app).active()];
      };
      const values = '200,00,– 1,99';
      const match = '1,00,2,00 7,8 77';
      // Mehrheit längst erreicht, trotzdem Leg-Ende; derselbe Werfer beginnt wieder
      eq(await show({}), ['Gast gewinnt Leg 77', '42 : 3', 'Gast beginnt das nächste Leg.', values, 2, [1]], 'Leg-Ende');
      // Sieger mit weniger Legs, Unentschieden bei ungleichem Stand, Ergebnis ohne Sieger bei zwei Spielern
      eq(await show({ phase: 'matchFinished', nextStarterId: null, result: { type: 'win', winnerId: 'b', legsWon: {} } }), ['Gast gewinnt das Match', '42 : 3', 'Gast gewinnt Leg 77', match, 3, [1]], 'Sieg');
      eq(await show({ result: { type: 'draw', winnerId: null, legsWon: {} } }), ['Unentschieden', '42 : 3', 'Gast gewinnt Leg 77', match, 3, []], 'Unentschieden');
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
            eq(game.meta(i), `Leg-Ø ${comma(liveAverage(match, id))} · ${closed.reduce((n, t) => n + t.darts.length, 0)} Darts`, `${at}: Average und Darts`);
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
