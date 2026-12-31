/* Neues Spiel einrichten: Auswahl, erlaubte Kombinationen, Übergabe an den Spielzustand, technischer Schnellstart. */
import { createMatchStore, matchStore } from '../../js/state/match.js';
import { createMatchSetup, FORMAT, formatChoices, PLAYER_COUNTS, QUICK_START, RANDOM, START_SCORES } from '../../js/state/match-setup.js';
import { bestOf, eq, fixed, makeEnv, ok, suite, test, throws } from '../core/harness.js';

const idsOf = (store) => store.getMatch().session.players.map((p) => p.playerId);
const never = () => {
  throw new Error('Es wurde ausgelost');
};
function newSetup(random = never) {
  const store = createMatchStore(makeEnv());
  return { store, setup: createMatchSetup({ store, random }) };
}
const firsts = (players) => (players === 1 ? [0] : [0, 1]);

suite('Neues Spiel: Auswahl', () => {
  test('Vorauswahl: 501, zwei Spieler, Best of 3, Spieler 1 beginnt; Leg-Anzahl steht auf 3', () => {
    const { setup } = newSetup();
    const { startScore, players, first, format, formats, legChoices } = setup.get();
    eq([startScore, players, first, format, formats, legChoices], [501, 2, 0, bestOf(3), ['bestOf', 'fixedLegs'], [1, 3, 5, 7]]);
    setup.setFormatType(FORMAT.fixedLegs);
    eq([setup.get().format, setup.get().legChoices], [fixed(3), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]]);
  });
  test('Angeboten wird nur, was erlaubt ist: 301/501, Solo ohne Best of', () => {
    eq([START_SCORES, PLAYER_COUNTS], [[301, 501], [1, 2]]);
    eq(formatChoices(1), [{ type: 'fixedLegs', legs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }]);
    eq(formatChoices(2).map((f) => [f.type, f.legs.length]), [['bestOf', 4], ['fixedLegs', 10]]);
  });
  test('Solo und zurück: beide Formatauswahlen und der erste Anwurf bleiben erhalten', () => {
    const { setup } = newSetup();
    setup.setLegs(7);
    setup.setFirst(1);
    setup.setPlayers(1);
    eq([setup.get().format, setup.get().formats], [fixed(3), ['fixedLegs']], 'Solo');
    setup.setLegs(8);
    setup.setPlayers(2);
    eq([setup.get().format, setup.get().first], [bestOf(7), 1], 'zurück bei zwei Spielern');
    setup.setFormatType(FORMAT.fixedLegs);
    eq(setup.get().format, fixed(8));
    setup.setFormatType(FORMAT.bestOf);
    eq(setup.get().format, bestOf(7));
    setup.setFormatType(FORMAT.fixedLegs);
    setup.setPlayers(1);
    setup.setPlayers(2);
    eq(setup.get().format, fixed(8), 'Leg-Anzahl bleibt bei zwei Spielern gewählt');
  });
  test('Nicht erlaubte Werte werden abgelehnt und ändern nichts', () => {
    const { setup } = newSetup();
    const reject = (calls, what) => {
      const before = JSON.stringify(setup.get());
      eq(calls.map((call) => call()), calls.map(() => false), what);
      eq(JSON.stringify(setup.get()), before, what);
    };
    reject([() => setup.setStartScore(701), () => setup.setStartScore('501'), () => setup.setPlayers(0), () => setup.setPlayers(3), () => setup.setFirst(2), () => setup.setFirst('x')], 'Grundwerte');
    reject([2, 4, 6, 8, 0, 9].map((n) => () => setup.setLegs(n)), 'Best of');
    reject([() => setup.setFormatType('feste')], 'Format');
    setup.setPlayers(1);
    reject([() => setup.setFormatType(FORMAT.bestOf), () => setup.setLegs(0), () => setup.setLegs(11), () => setup.setLegs(2.5)], 'Solo');
  });
});

suite('Neues Spiel: Übergabe an den Spielzustand', () => {
  test('Alle 120 Kombinationen: genau die 76 gültigen sind wählbar und kommen richtig an, 44 lehnen Auswahl und Kern ab', () => {
    let valid = 0;
    let refused = 0;
    for (const startScore of [301, 501]) {
      for (const players of [1, 2]) {
        for (const type of ['bestOf', 'fixedLegs']) {
          for (let legs = 1; legs <= 10; legs++) {
            for (const first of firsts(players)) {
              const name = `${startScore}, ${players} Spieler, ${type} ${legs}, Anwurf ${first + 1}`;
              const allowed = type === 'fixedLegs' || (players === 2 && [1, 3, 5, 7].includes(legs)); // laut Konzept, unabhängig vom Kern
              const { store, setup } = newSetup();
              const chosen = [setup.setStartScore(startScore), setup.setPlayers(players), setup.setFirst(first), setup.setFormatType(type) && setup.setLegs(legs)];
              eq(chosen, [true, true, true, allowed], name);
              if (allowed) {
                const options = setup.start();
                eq(options, { startScore, players, format: { type, legs }, first }, name);
                const { session } = store.getMatch();
                eq([session.settings.startScore, session.settings.format, session.settings.firstPlayerId, session.players.length], [startScore, { type, legs }, idsOf(store)[first], players], name);
                const view = store.getView();
                eq([view.phase, view.legNumber, view.activePlayerId, view.players.map((p) => p.rest), view.hasDarts], ['playing', 1, idsOf(store)[first], Array(players).fill(startScore), false], name);
                valid++;
              } else {
                throws(() => store.start({ startScore, players, format: { type, legs }, first }), name);
                eq(store.getMatch(), null, name);
                refused++;
              }
            }
          }
        }
      }
    }
    eq([valid, refused], [76, 44], 'gültig und abgelehnt');
  });
  test('Zufall wird beim Start genau einmal ausgelost, vorher und bei Solo gar nicht', () => {
    for (const [number, first] of [[0, 0], [0.49, 0], [0.5, 1], [0.999, 1]]) {
      let draws = 0;
      const { store, setup } = newSetup(() => (draws++, number));
      setup.setFirst(RANDOM);
      setup.get();
      eq(draws, 0, 'vor dem Start');
      const options = setup.start();
      eq([draws, options.first, store.getView().activePlayerId], [1, first, idsOf(store)[first]], `Zahl ${number}`);
      eq(setup.get().first, RANDOM, 'Zufall bleibt gewählt');
      setup.setPlayers(1);
      eq([setup.start().first, draws], [0, 1], 'Solo');
    }
  });
  test('Bei Solo beginnt immer der eine Spieler, auch wenn vorher Gast gewählt war', () => {
    const { store, setup } = newSetup();
    setup.setFirst(1);
    setup.setPlayers(1);
    eq([setup.start().first, store.getView().activePlayerId], [0, 'player-1']);
  });
  test('Ein zweiter Start ersetzt das Spiel, spätere Auswahl ändert ein gestartetes Spiel nicht', () => {
    const { store, setup } = newSetup();
    setup.start();
    const before = store.getMatch();
    setup.setStartScore(301);
    setup.setLegs(7);
    ok(store.getMatch() === before && store.getView().startScore === 501, 'Spiel hat sich verändert');
    setup.start();
    eq([store.getView().startScore, store.getView().format], [301, bestOf(7)]);
    ok(store.getMatch().session.id !== before.session.id, 'kein neues Spiel');
  });
});

suite('Technischer Schnellstart (ohne Taste)', () => {
  test('Startet 501, zwei Spieler, Best of 3 und lässt die Auswahl unverändert', () => {
    eq(QUICK_START, { startScore: 501, players: 2, format: bestOf(3), first: 0 });
    const { store, setup } = newSetup();
    setup.setStartScore(301);
    setup.setPlayers(1);
    setup.setLegs(9);
    const chosen = JSON.stringify(setup.get());
    eq(setup.startQuick(), QUICK_START);
    const view = store.getView();
    eq([view.startScore, view.players.length, view.format, view.activePlayerId], [501, 2, bestOf(3), 'player-1']);
    eq(JSON.stringify(setup.get()), chosen, 'Auswahl');
  });
  test('Auswahl der App startet nichts von selbst', () => eq(matchStore.getMatch(), null));
});
