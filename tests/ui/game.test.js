/* Oberfläche: Bedienung des Spielbildschirms und Übereinstimmung mit dem Kern. */
import { suggestRoute } from '../../js/core/checkout.js';
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { liveAverage } from '../../js/core/stats.js';
import { replay } from '../../js/core/x01.js';
import { segmentLabel, segmentShort } from '../../js/ui/segments.js';
import { eq, ok, random, randomDart, suite, test } from '../core/harness.js';
import { gameOf, startGame, storeOf, withApp } from './app.js';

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
    'Mehrere Legs: Nach dem ersten Leg ist die Eingabe gesperrt, es startet kein neues Leg, Rückgängig geht',
    inGame({ start: 301, players: 1, format: { type: 'fixedLegs', legs: 3 } }, (game, app, store) => {
      game.tap('T20 T20 T20 T20 T7');
      const before = snapshot(app);
      game.tap('D20');
      const match = store.getMatch();
      eq([app.text('.game__title'), game.status(), game.locked()], ['301 · 3 Legs', 'Leg gewonnen mit D20!', true]);
      ok(app.text('.pcard__head').endsWith('1'), 'gewonnenes Leg');
      for (const key of app.all('.game .key:not(.key--undo)')) key.click();
      ok(store.getMatch() === match, 'gesperrte Taste hat etwas geändert');
      eq(match.legs.length, 1, 'Legs');
      game.undo();
      eq([snapshot(app), game.locked()], [before, false], 'nach Rückgängig');
    }),
  );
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
