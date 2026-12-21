/*
 * Logik-Tests für Phase 1b (nur Node, keine Zusatzprogramme):  node tests/run-logic.mjs
 * Geprüft werden Treffer-Kürzel, Schnellwahl-Speicher und die VORLÄUFIGE Rechenlogik der Spielbildschirm-Vorschau.
 * (Die endgültige Spiellogik mit eigenen Tests entsteht in Phase 2.)
 */
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => import(pathToFileURL(join(ROOT, p)));

const S = await load('js/ui/segments.js');
const Q = await load('js/state/quickpicks.js');
const X = await load('js/preview/x01-preview.js');
const { parseGameParams } = await load('js/ui/pages/spiel.js');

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
/** Spielt eine Folge von Darts; gibt Spiel und letztes Ereignis zurück. */
function play(game, ...codes) {
  let event;
  for (const c of codes) ({ game, event } = X.throwDart(game, c));
  return { game, event };
}
const withScores = (scores, opts) => ({ ...X.createGame(opts), scores });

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

console.log('\nVorschau-Rechenlogik: Aufnahmen, Bust, Checkout');
check('Drei Darts: Rest sinkt, Spielerwechsel, Aufnahme gespeichert', () => {
  const { game, event } = play(X.createGame(), 'T20', 'T20', 'T20');
  eq(event.type, 'turn');
  eq(game.scores, [321, 501]);
  eq(game.active, 1);
  eq(X.lastTurn(game, 0).darts, ['T20', 'T20', 'T20']);
  eq(X.lastTurn(game, 0).total, 180);
});
check('Laufende Aufnahme: Rest des aktiven Spielers zieht die bisherigen Darts ab', () => {
  const { game } = play(X.createGame(), 'T20', 'S5');
  eq(X.displayRest(game, 0), 436);
  eq(X.currentTotal(game), 65);
  eq(X.displayRest(game, 1), 501);
});
check('Checkout 13 → S1, D6: Leg gewonnen, Anzeige 0 (nicht −13)', () => {
  const { game, event } = play(withScores([13, 501]), 'S1', 'D6');
  eq(event.type, 'win');
  eq(X.displayRest(game, 0), 0);
  eq(X.lastTurn(game, 0).darts, ['S1', 'D6'], 'nur geworfene Darts');
  eq(X.lastTurn(game, 0).total, 13);
});
check('Checkout 75 → Bull (25), Bullseye (50): Leg gewonnen, Anzeige 0 (nicht −75)', () => {
  const { game, event } = play(withScores([75, 501]), 'BULL', 'BULLSEYE');
  eq(event.type, 'win');
  eq(X.displayRest(game, 0), 0);
});
check('Checkout mit dem ersten Dart (D20 bei 40): nur ein Dart in der letzten Aufnahme', () => {
  const { game } = play(withScores([40, 501]), 'D20');
  eq(X.lastTurn(game, 0).darts, ['D20']);
  eq(game.darts[0], 1);
});
check('Nach dem Checkout werden weitere Darts ignoriert', () => {
  const { game } = play(withScores([40, 501]), 'D20');
  eq(X.throwDart(game, 'T20').event.type, 'ignored');
});
check('Bust bei Überwerfen: 0 Punkte, nur geworfene Darts zählen, Gegner ist dran', () => {
  const { game, event } = play(withScores([50, 501]), 'T20');
  eq(event.type, 'bust');
  eq(game.scores, [50, 501]);
  eq(game.darts[0], 1);
  eq(game.points[0], 0);
  eq(game.active, 1);
  eq(X.lastTurn(game, 0).bust, true);
});
check('Bust bei Rest 1', () => eq(play(withScores([21, 501]), 'S20').event.type, 'bust'));
check('Bust bei Rest 0 ohne Double (S16, S16 bei 32; Bull bei 25)', () => {
  eq(play(withScores([32, 501]), 'S16', 'S16').event.type, 'bust');
  eq(play(withScores([25, 501]), 'BULL').event.type, 'bust');
});
check('Average = Punkte ÷ Darts × 3 (Bust-Darts zählen mit 0 Punkten)', () => {
  let { game } = play(X.createGame(), 'T20', 'T20', 'T20'); // Du: 180 mit 3 Darts
  ({ game } = play(game, 'S1', 'S1', 'S1')); // Gast
  ({ game } = play({ ...game, scores: [10, game.scores[1]] }, 'T20')); // Du: Bust mit 1 Dart
  eq(game.darts[0], 4);
  eq(X.average(game, 0), 135);
  eq(X.average(X.createGame(), 0), null);
});
check('Solo-Spiel: derselbe Spieler bleibt dran', () => {
  const { game } = play(X.createGame({ names: ['Du'] }), 'S20', 'S20', 'S20');
  eq(game.active, 0);
  eq(game.scores, [441]);
});
check('Erster Anwurf durch Spieler 2', () => eq(X.createGame({ first: 1 }).active, 1));
check('Ungültiger Dart wird ignoriert', () => eq(X.throwDart(X.createGame(), 'S25').event.type, 'ignored'));
check('Zustand wird nie verändert (reine Funktionen)', () => {
  const g = X.createGame();
  const copy = JSON.stringify(g);
  play(g, 'T20', 'T20', 'T20');
  X.undo(g);
  eq(JSON.stringify(g), copy);
});

console.log('\nVorschau-Rechenlogik: Rückgängig über mehrere Aufnahmen');
check('Rückgängig entfernt zuerst Darts der laufenden Aufnahme', () => {
  let { game } = play(X.createGame(), 'T20', 'S20');
  const r = X.undo(game);
  eq(r.event.type, 'dart');
  eq(r.game.current, ['T20']);
});
check('Leere Aufnahme: öffnet die vorige Aufnahme des Gegners wieder (Spielerwechsel zurück)', () => {
  let { game } = play(X.createGame(), 'T20', 'T20', 'T20'); // Du → 321, Gast dran
  const r = X.undo(game);
  eq(r.event, { type: 'reopen', player: 0 });
  eq(r.game.active, 0);
  eq(r.game.current, ['T20', 'T20']);
  eq(r.game.scores, [501, 501]);
  eq(X.displayRest(r.game, 0), 381);
  eq([r.game.points[0], r.game.darts[0]], [0, 0], 'Punkte und Darts zurückgerechnet');
});
check('Mehrere Schritte zurück über drei Aufnahmen und zwei Spielerwechsel', () => {
  let { game } = play(X.createGame(), 'T20', 'T20', 'T20', 'S1', 'S2', 'S3', 'T19', 'T19', 'T19');
  eq(game.scores, [150, 495]);
  for (let i = 0; i < 9; i++) game = X.undo(game).game;
  eq(game.scores, [501, 501]);
  eq(game.current, []);
  eq(game.history, []);
  eq(game.active, 0);
  eq(X.undo(game).event.type, 'none');
});
check('Bust rückgängig: Darts zählen nicht mehr, Rest unverändert, Spieler wieder dran', () => {
  let { game } = play(withScores([50, 501]), 'S10', 'T20'); // Bust
  const r = X.undo(game);
  eq(r.game.active, 0);
  eq(r.game.current, ['S10']);
  eq(r.game.darts[0], 0);
  eq(X.displayRest(r.game, 0), 40);
});
check('Checkout rückgängig: Leg wieder offen, Rest zurück', () => {
  let { game } = play(withScores([13, 501]), 'S1', 'D6');
  const r = X.undo(game);
  eq(r.game.winner, null);
  eq(r.game.current, ['S1']);
  eq(X.displayRest(r.game, 0), 12);
  eq(r.game.points[0], 0);
});
check('Nach Rückgängig und neuem Dart wird korrekt weitergerechnet (Korrektur einer Aufnahme)', () => {
  let { game } = play(X.createGame(), 'T20', 'T20', 'T20');
  game = X.undo(game).game; // T20 T20 offen
  ({ game } = play(game, 'T19'));
  eq(game.scores, [324, 501]);
  eq(X.lastTurn(game, 0).darts, ['T20', 'T20', 'T19']);
});

console.log('\nCheckout-Vorschlag (vereinfacht, Vorschau)');
check('Bekannte Wege: 170 = T20 T20 Bullseye, 40 = D20, 50 = Bullseye, 61 endet auf Double', () => {
  eq(X.suggestCheckout(170), ['T20', 'T20', 'BULLSEYE']);
  eq(X.suggestCheckout(40), ['D20']);
  eq(X.suggestCheckout(50), ['BULLSEYE']);
  eq(S.parseSegment(X.suggestCheckout(61).at(-1)).isDouble, true);
});
check('Jeder Rest 2–170: Weg summiert richtig, endet auf Double; keiner bei 159, 162, 163, 165, 166, 168, 169', () => {
  const none = [];
  for (let r = 2; r <= 170; r++) {
    const route = X.suggestCheckout(r, 3);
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
  eq(X.suggestCheckout(100, 1), []);
  eq(X.suggestCheckout(100, 2), ['T20', 'D20']);
});
check('Außerhalb 2–170 kein Vorschlag (0, 1, 171, 501)', () => eq([0, 1, 171, 501].map((r) => X.suggestCheckout(r).length), [0, 0, 0, 0]));

console.log('\nSpielbildschirm: Adresse auswerten');
check('#/spiel/301/1/0 → 301, Solo', () => eq(parseGameParams(['301', '1', '0']), { start: 301, players: 1, first: 0 }));
check('#/spiel/501/2/1 → 501, 2 Spieler, Gast beginnt', () => eq(parseGameParams(['501', '2', '1']), { start: 501, players: 2, first: 1 }));
check('Ungültige Angaben → 501, 2 Spieler, Du beginnt', () => eq(parseGameParams(['999', 'x', '7']), { start: 501, players: 2, first: 0 }));
check('Ohne Angaben → Standard', () => eq(parseGameParams([]), { start: 501, players: 2, first: 0 }));

console.log(`\n${passed} Prüfungen bestanden, ${failed.length} fehlgeschlagen.`);
if (failed.length) {
  console.log('Fehlgeschlagen:\n  - ' + failed.join('\n  - '));
  process.exit(1);
}
