/*
 * Logik-Tests seit Phase 1b (nur Node, keine Zusatzprogramme):  node tests/run-logic.mjs
 * Geprüft werden Treffer-Kürzel, Schnellwahl-Speicher und 24 feste Fälle zu Rest, Bust, Checkout, Average, Rückgängig und
 * Checkout-Wegen. Sie prüften früher die Vorschau-Rechnung und laufen seit 0.5.0 über Spielzustand und Kern der App.
 * Ausführlich prüft tests/run-core.mjs die Spiellogik.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => import(pathToFileURL(join(ROOT, p)));

const S = await load('js/ui/segments.js');
const Q = await load('js/state/quickpicks.js');
const { createMatchStore } = await load('js/state/match.js');
const X = await load('js/core/x01.js');
const C = await load('js/core/checkout.js');
const H = await load('tests/core/harness.js');

let passed = 0;
const failed = [];
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  OK    ${name}`);
  } catch (e) {
    failed.push(name);
    console.log(`  FEHLER ${name}\n         ${e.message}`);
  }
}
const eq = (got, want, what = 'Wert') => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: erwartet ${JSON.stringify(want)}, erhalten ${JSON.stringify(got)}`);
};
const near = H.near;
/** Neues Spiel mit einem Leg. */
function game(options = {}) {
  const store = createMatchStore(H.makeEnv());
  store.start({ players: 2, startScore: 501, format: H.fixed(1), ...options });
  return store;
}
/** Wirft eine Folge von Darts, jeder muss angenommen werden. Liefert das letzte Ereignis. */
function play(store, ...codes) {
  let event;
  for (const code of codes) {
    event = store.throwDart(code);
    if (event.type === 'rejected') throw new Error(`${code} abgelehnt: ${event.reason}`);
  }
  return event;
}
/** Spiel (301), in dem Spieler 1 am Zug ist und genau diesen Rest hat. Der Gast hat nur Miss geworfen. */
function at(rest) {
  const store = game({ startScore: 301 });
  const codes = H.dartsTo(301, rest);
  while (codes.length) play(store, ...codes.splice(0, 3), 'MISS', 'MISS', 'MISS');
  eq([rests(store), active(store)], [[rest, 301], 0], 'Ausgangslage');
  return store;
}
const one = (store) => store.getView().players[0];
const rests = (store) => store.getView().players.map((p) => p.rest);
const playerId = (store, i) => store.getMatch().session.players[i].playerId;
const active = (store) => store.getView().players.findIndex((p) => p.id === store.getView().activePlayerId);

console.log('\nTreffer-Kürzel');
check('Punkte: S20=20, D20=40, T20=60, T19=57, Bull=25, Bullseye=50, Miss=0', () => {
  eq(['S20', 'D20', 'T20', 'T19', 'BULL', 'BULLSEYE', 'MISS'].map(S.points), [20, 40, 60, 57, 25, 50, 0]);
});
check('Doppel-Felder: D1–D20 und Bullseye zählen als Double, Bull (25) nicht', () => {
  eq(['D1', 'D20', 'BULLSEYE', 'BULL', 'S20', 'T20'].map((c) => S.parseSegment(c).isDouble), [true, true, true, false, false, false]);
});
check('Ungültige Kürzel werden abgelehnt (S0, S21, D25, T25, X1, leer)', () => {
  eq(['S0', 'S21', 'D25', 'T25', 'X1', '', null].map(S.isValidSegment), [false, false, false, false, false, false, false]);
});
check('Dynamische Tastenbeschriftung: segmentCode(n, 1/2/3) ergibt S1–S20, D1–D20, T1–T20', () => {
  for (const [m, p] of [[1, 'S'], [2, 'D'], [3, 'T']]) {
    eq(Array.from({ length: 20 }, (_, i) => S.segmentCode(i + 1, m)), Array.from({ length: 20 }, (_, i) => `${p}${i + 1}`), `Trefferart ${p}`);
  }
});
check('Bezeichnungen: Bull/Bullseye/Miss eindeutig, Chips kurz (25/50)', () => {
  eq(['BULL', 'BULLSEYE', 'MISS', 'T20'].map(S.segmentLabel), ['Bull', 'Bullseye', 'Miss', 'T20']);
  eq(['BULL', 'BULLSEYE', 'MISS', 'D16'].map(S.segmentShort), ['25', '50', 'Miss', 'D16']);
});
check('Schnellwahl-Auswahl: 62 Treffer (60 Felder + Bull + Bullseye), ohne Miss', () => {
  eq(S.QUICK_PICK_OPTIONS.length, 62);
  eq(S.QUICK_PICK_OPTIONS.includes('MISS'), false);
});

console.log('\nSchnellwahl');
check('Standard: T20, S20, T19, D20', () => eq(Q.getQuickPicks(), ['T20', 'S20', 'T19', 'D20']));
check('Taste ändern, Änderung wird gemeldet', () => {
  let seen = null;
  const off = Q.subscribeQuickPicks((k) => (seen = k));
  eq(Q.setQuickPick(1, 'T18'), true);
  off();
  eq(Q.getQuickPicks(), ['T20', 'T18', 'T19', 'D20']);
  eq(seen, ['T20', 'T18', 'T19', 'D20'], 'Meldung');
});
check('Schon belegter Treffer tauscht den Platz (keine Doppelbelegung)', () => {
  Q.setQuickPick(0, 'D20');
  eq(Q.getQuickPicks(), ['D20', 'T18', 'T19', 'T20']);
});
check('Bull und Bullseye sind wählbar', () => {
  Q.setQuickPick(2, 'BULL');
  Q.setQuickPick(3, 'BULLSEYE');
  eq(Q.getQuickPicks(), ['D20', 'T18', 'BULL', 'BULLSEYE']);
});
check('Miss, ungültige Treffer und Taste 5 werden abgelehnt', () => {
  eq([Q.setQuickPick(0, 'MISS'), Q.setQuickPick(0, 'S21'), Q.setQuickPick(4, 'T20'), Q.setQuickPick(-1, 'T20')], [false, false, false, false]);
  eq(Q.getQuickPicks(), ['D20', 'T18', 'BULL', 'BULLSEYE']);
});
check('Standard wiederherstellen', () => {
  Q.resetQuickPicks();
  eq(Q.getQuickPicks(), ['T20', 'S20', 'T19', 'D20']);
});
check('Rückgabe ist eine Kopie (kein Ändern von außen)', () => {
  const k = Q.getQuickPicks();
  k[0] = 'S1';
  eq(Q.getQuickPicks()[0], 'T20');
});

console.log('\nSpielzustand: Aufnahmen, Bust, Checkout');
check('Drei Darts: Rest sinkt, Spielerwechsel, Aufnahme gespeichert', () => {
  const store = game();
  eq(play(store, 'T20', 'T20', 'T20').type, 'turn');
  eq(rests(store), [321, 501]);
  eq(active(store), 1);
  eq(one(store).lastTurn, { darts: ['T20', 'T20', 'T20'], points: 180, bust: false, checkout: false });
});
check('Laufende Aufnahme: Rest des aktiven Spielers zieht die bisherigen Darts ab', () => {
  const store = game();
  play(store, 'T20', 'S5');
  eq(rests(store), [436, 501]);
  eq(store.getView().turn.points, 65);
});
check('Checkout 13 → S1, D6: Leg gewonnen, Anzeige 0 (nicht −13)', () => {
  const store = at(13);
  eq(play(store, 'S1', 'D6').type, 'match');
  eq(store.getView().legWinnerId, playerId(store, 0));
  eq(rests(store)[0], 0);
  eq(one(store).lastTurn, { darts: ['S1', 'D6'], points: 13, bust: false, checkout: true }, 'nur geworfene Darts');
});
check('Checkout 75 → Bull (25), Bullseye (50): Leg gewonnen, Anzeige 0 (nicht −75)', () => {
  const store = at(75);
  eq(play(store, 'BULL', 'BULLSEYE').type, 'match');
  eq(rests(store)[0], 0);
});
check('Checkout mit dem ersten Dart (D20 bei 40): nur ein Dart in der letzten Aufnahme', () => {
  const store = at(40);
  const before = one(store).darts;
  play(store, 'D20');
  eq(one(store).lastTurn.darts, ['D20']);
  eq(one(store).darts - before, 1);
});
check('Nach dem Checkout werden weitere Darts abgelehnt', () => {
  const store = at(40);
  play(store, 'D20');
  const match = store.getMatch();
  eq(store.throwDart('T20').type, 'rejected');
  eq(store.getMatch() === match, true, 'Spielstand unverändert');
});
check('Bust bei Überwerfen: 0 Punkte, nur geworfene Darts zählen, Gegner ist dran', () => {
  const store = at(50);
  const before = one(store).darts;
  eq(play(store, 'T20').type, 'bust');
  eq(rests(store), [50, 301]);
  eq(one(store).darts - before, 1);
  near(one(store).average, ((301 - 50) / (before + 1)) * 3, 'Punkte');
  eq(active(store), 1);
  eq(one(store).lastTurn, { darts: ['T20'], points: 0, bust: true, checkout: false });
});
check('Bust bei Rest 1', () => eq(play(at(21), 'S20').type, 'bust'));
check('Bust bei Rest 0 ohne Double (S16, S16 bei 32; Bull bei 25)', () => {
  eq(play(at(32), 'S16', 'S16').type, 'bust');
  eq(play(at(25), 'BULL').type, 'bust');
});
check('Average = Punkte ÷ Darts × 3 (Bust-Darts zählen mit 0 Punkten)', () => {
  const store = game();
  eq(one(store).average, null, 'ohne Darts');
  for (const turn of [['T20', 'T20', 'T20'], ['T20', 'T20', 'T20'], ['T20', 'T19', 'S16']]) play(store, ...turn, 'S1', 'S1', 'S1');
  eq(rests(store)[0], 8);
  eq(play(store, 'T20').type, 'bust'); // Bust mit einem Dart
  eq(one(store).darts, 10);
  near(one(store).average, 147.9); // 493 Punkte mit 10 Darts
});
check('Solo-Spiel: derselbe Spieler bleibt dran', () => {
  const store = game({ players: 1 });
  play(store, 'S20', 'S20', 'S20');
  eq(active(store), 0);
  eq(rests(store), [441]);
});
check('Erster Anwurf durch Spieler 2', () => eq(active(game({ first: 1 })), 1));
check('Ungültiger Dart wird abgelehnt', () => {
  const store = game();
  eq(store.throwDart('S25').type, 'rejected');
  eq(store.getView().hasDarts, false);
});
check('Zustand wird nie verändert (reine Funktionen des Kerns)', () => {
  const env = H.makeEnv();
  const states = [H.newMatch(env)]; // eingefroren
  const copy = JSON.stringify(states[0]);
  for (const code of ['T20', 'T20', 'T20']) states.push(H.deepFreeze(X.throwDart(states.at(-1), code, {}, env).state));
  const copies = states.map((s) => JSON.stringify(s));
  X.undo(states.at(-1), env);
  eq(JSON.stringify(states[0]), copy);
  eq(states.map((s) => JSON.stringify(s)), copies);
});

console.log('\nSpielzustand: Rückgängig über mehrere Aufnahmen');
check('Rückgängig entfernt zuerst Darts der laufenden Aufnahme', () => {
  const store = game();
  play(store, 'T20', 'S20');
  const event = store.undo();
  eq([event.type, event.reopened, event.segment], ['undo', false, 'S20']);
  eq(store.getView().turn.darts, ['T20']);
});
check('Leere Aufnahme: öffnet die vorige Aufnahme des Gegners wieder (Spielerwechsel zurück)', () => {
  const store = game();
  play(store, 'T20', 'T20', 'T20'); // Du → 321, Gast dran
  const event = store.undo();
  eq([event.type, event.reopened, event.playerId], ['undo', true, playerId(store, 0)]);
  eq(active(store), 0);
  eq(store.getView().turn, { darts: ['T20', 'T20'], points: 120 });
  eq(rests(store), [381, 501]);
  eq([one(store).darts, one(store).average, one(store).lastTurn], [0, null, null], 'Punkte und Darts zurückgerechnet');
});
check('Mehrere Schritte zurück über drei Aufnahmen und zwei Spielerwechsel', () => {
  const store = game();
  play(store, 'T20', 'T20', 'T20', 'S1', 'S2', 'S3', 'T19', 'T19', 'T19');
  eq(rests(store), [150, 495]);
  for (let i = 0; i < 9; i++) eq(store.undo().type, 'undo');
  eq(rests(store), [501, 501]);
  eq(store.getView().turn.darts, []);
  eq([store.getView().hasDarts, store.getView().players.map((p) => p.lastTurn)], [false, [null, null]]);
  eq(active(store), 0);
  eq(store.undo().type, 'rejected');
});
check('Bust rückgängig: Darts zählen nicht mehr, Rest unverändert, Spieler wieder dran', () => {
  const store = at(50);
  const before = one(store).darts;
  play(store, 'S10', 'T20'); // Bust
  store.undo();
  eq(active(store), 0);
  eq(store.getView().turn.darts, ['S10']);
  eq(one(store).darts, before);
  eq(rests(store)[0], 40);
});
check('Checkout rückgängig: Leg wieder offen, Rest zurück', () => {
  const store = at(13);
  const before = one(store).average;
  play(store, 'S1', 'D6');
  store.undo();
  eq([store.getView().phase, store.getView().legWinnerId, store.getView().result], ['playing', null, null]);
  eq(store.getView().turn.darts, ['S1']);
  eq(rests(store)[0], 12);
  eq(one(store).average, before, 'Punkte');
});
check('Nach Rückgängig und neuem Dart wird korrekt weitergerechnet (Korrektur einer Aufnahme)', () => {
  const store = game();
  play(store, 'T20', 'T20', 'T20');
  store.undo(); // T20 T20 offen
  play(store, 'T19');
  eq(rests(store), [324, 501]);
  eq(one(store).lastTurn.darts, ['T20', 'T20', 'T19']);
});

console.log('\nCheckout-Tabelle des Kerns');
check('Bekannte Wege: 170 = T20 T20 Bullseye, 40 = D20, 50 = Bullseye, 61 endet auf Double', () => {
  eq(C.getRoute(170), ['T20', 'T20', 'BULLSEYE']);
  eq(C.getRoute(40), ['D20']);
  eq(C.getRoute(50, 1), ['BULLSEYE']);
  eq(S.parseSegment(C.getRoute(61).at(-1)).isDouble, true);
});
check('Jeder Rest 2–170: Weg summiert richtig, endet auf Double; keiner bei 159, 162, 163, 165, 166, 168, 169', () => {
  const none = [];
  for (let r = 2; r <= 170; r++) {
    const route = C.getRoute(r, 3);
    if (!route.length) {
      none.push(r);
      continue;
    }
    eq(route.reduce((t, c) => t + S.points(c), 0), r, `Summe bei ${r}`);
    eq(S.parseSegment(route.at(-1)).isDouble, true, `Double am Ende bei ${r}`);
  }
  eq(none, [159, 162, 163, 165, 166, 168, 169]);
});
check('Mit weniger Darts: 100 mit 1 Dart nicht möglich, mit 2 Darts T20 D20', () => {
  eq(C.getRoute(100, 1), []);
  eq(C.getRoute(100, 2), ['T20', 'D20']);
});
check('Außerhalb 2–170 kein Vorschlag (0, 1, 171, 501)', () => eq([0, 1, 171, 501].map((r) => C.getRoute(r).length), [0, 0, 0, 0]));

console.log(`\n${passed} Prüfungen bestanden, ${failed.length} fehlgeschlagen.`);
if (failed.length) {
  console.log('Fehlgeschlagen:\n  - ' + failed.join('\n  - '));
  process.exit(1);
}
