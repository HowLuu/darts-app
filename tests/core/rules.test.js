/* Trefferfelder und Regeln für Dart und Aufnahme (Konzept 4.1). */
import { ALL_SEGMENTS, isValidSegment, parseSegment, points, segmentCode } from '../../js/core/segments.js';
import { evaluateTurn, judgeDart, replay, throwDart } from '../../js/core/x01.js';
import { eq, makeEnv, newSolo, ok, play, soloAt, suite, test, throws } from './harness.js';

/** Punkte und Double unabhängig vom Kern bestimmt. */
const EXPECTED = new Map([['MISS', [0, false]], ['BULL', [25, false]], ['BULLSEYE', [50, true]]]);
for (let n = 1; n <= 20; n++) {
  EXPECTED.set(`S${n}`, [n, false]);
  EXPECTED.set(`D${n}`, [2 * n, true]);
  EXPECTED.set(`T${n}`, [3 * n, false]);
}
/** Regel in Worten: genau 0 mit Double = Checkout; unter 0, genau 1 oder 0 ohne Double = Bust. */
function expectedVerdict(rest, code) {
  const [pts, isDouble] = EXPECTED.get(code);
  if (pts > rest || rest - pts === 1) return 'bust';
  if (pts === rest) return isDouble ? 'checkout' : 'bust';
  return 'continue';
}

suite('Trefferfelder', () => {
  test('Genau 63 Treffer, alle verschieden, Punkte und Double stimmen', () => {
    eq(ALL_SEGMENTS.length, 63);
    eq([...ALL_SEGMENTS].sort(), [...EXPECTED.keys()].sort());
    for (const [code, [pts, dbl]] of EXPECTED) eq([points(code), parseSegment(code).isDouble], [pts, dbl], code);
  });
  test('Ungültige Kürzel werden abgelehnt', () => {
    for (const c of ['S0', 'S21', 'D21', 'T21', 'D25', 'T25', 'S25', 'X1', 't20', 'T020', ' T20', 'T20 ', 'Bull', '', null, undefined, 20]) ok(!isValidSegment(c), `${c} wurde angenommen`);
  });
  test('segmentCode bildet alle 60 Felder', () => {
    for (let n = 1; n <= 20; n++) eq([1, 2, 3].map((m) => segmentCode(n, m)), [`S${n}`, `D${n}`, `T${n}`]);
  });
});

suite('Regeln für einen Dart und eine Aufnahme', () => {
  test('Jeder Rest 2–180 mit jedem der 63 Treffer: 11.277 Fälle', () => {
    let n = 0;
    for (let rest = 2; rest <= 180; rest++) {
      for (const code of ALL_SEGMENTS) {
        const want = expectedVerdict(rest, code);
        eq(judgeDart(rest, code), want, `Rest ${rest}, ${code}`);
        const t = evaluateTurn(rest, [code]);
        const pts = EXPECTED.get(code)[0];
        const expected = { bust: ['bust', 0, rest], checkout: ['checkout', rest, 0], continue: ['open', pts, rest - pts] }[want];
        eq([t.status, t.points, t.restAfter], expected, `Aufnahme bei Rest ${rest}, ${code}`);
        n++;
      }
    }
    eq(n, 11277);
  });
  test('Rest 50, 25, 2 und 170', () => {
    eq(['BULLSEYE', 'BULL', 'T16', 'T17', 'D20'].map((c) => judgeDart(50, c)), ['checkout', 'continue', 'continue', 'bust', 'continue']);
    eq(['BULL', 'S5', 'D12', 'BULLSEYE'].map((c) => judgeDart(25, c)), ['bust', 'continue', 'bust', 'bust']);
    eq(['D1', 'S1', 'S2', 'MISS'].map((c) => judgeDart(2, c)), ['checkout', 'bust', 'bust', 'continue']);
    eq(evaluateTurn(170, ['T20', 'T20', 'BULLSEYE']).status, 'checkout');
    eq(evaluateTurn(170, ['T20', 'T20', 'BULL']).restAfter, 25);
  });
  test('Bust mit dem ersten, zweiten und dritten Dart: 0 Punkte, alter Rest, Aufnahme zu Ende', () => {
    for (const codes of [['S20'], ['MISS', 'S20'], ['MISS', 'MISS', 'S20'], ['S5', 'S5', 'S9']]) {
      const env = makeEnv();
      const { state, event } = play(soloAt(20, env), codes, env);
      eq(event.type, 'bust', codes.join());
      const turn = replay(state).leg.turns.at(-1);
      eq([turn.points, turn.restBefore, turn.restAfter, turn.darts.length], [0, 20, 20, codes.length]);
      const next = replay(play(state, 'S1', env).state);
      eq([next.leg.turns.length, next.rests[turn.playerId]], [replay(state).leg.turns.length + 1, 19]);
    }
  });
  test('Bust behält Punktwert und Treffer der einzelnen Darts', () => {
    const env = makeEnv();
    const { state } = play(soloAt(40, env), 'S10 T20', env);
    eq(state.darts.slice(-2).map((d) => [d.segmentKey, d.points]), [['S10', 10], ['T20', 60]]);
    eq([state.turns.at(-1).bust, state.turns.at(-1).points], [true, 0]);
  });
  test('Checkout mit dem ersten, zweiten und dritten Dart; danach kein weiterer Dart', () => {
    for (const codes of [['D10'], ['S10', 'D5'], ['S5', 'S5', 'D5']]) {
      const env = makeEnv();
      const { state, event } = play(soloAt(20, env), codes, env);
      eq(event.type, 'match');
      eq([replay(state).rests, replay(state).leg.turns.at(-1).points], [{ 'spieler-a': 0 }, 20]);
      const more = throwDart(state, 'S1', {}, env);
      eq(more.event, { type: 'rejected', reason: 'matchFinished' });
      ok(more.state === state, 'Spiel darf sich nicht ändern');
    }
  });
  test('Die dritte normale Zahl beendet die Aufnahme ohne Bestätigung', () => {
    const env = makeEnv();
    let s = newSolo(env);
    const types = [];
    for (const c of ['T20', 'S5', 'MISS', 'S1']) {
      const r = play(s, c, env);
      s = r.state;
      types.push(r.event.type);
    }
    eq(types, ['dart', 'dart', 'turn', 'dart']);
    eq(replay(s).leg.turns.map((t) => t.points), [65, 1]);
  });
  test('Ungültiger Treffer und ungültiges Ziel werden im Spiel abgelehnt', () => {
    const env = makeEnv();
    const s = newSolo(env);
    eq(throwDart(s, 'S25', {}, env).event.reason, 'invalidSegment');
    eq(throwDart(s, 'T20', { target: 'S21' }, env).event.reason, 'invalidTarget');
    eq(throwDart(s, 'T20', { target: 'MISS' }, env).event.reason, 'invalidTarget');
    throws(() => judgeDart(50, 'XX'));
  });
  test('Mehr als drei Darts in einer Aufnahme gelten als überzählig', () => {
    eq(evaluateTurn(501, ['S1', 'S1', 'S1', 'S1']).surplus, 1);
    eq(evaluateTurn(20, ['D10', 'S1', 'S1']).surplus, 2);
  });
});
