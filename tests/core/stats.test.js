/* Statistikdefinitionen (Konzept 8.5, 8.7 und 8.8). */
import { createDart } from '../../js/core/model.js';
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { average, checksums, isDoubleChance, liveAverage, liveTotals, matchStats, SCORE_CATEGORIES, scoreCategory, throwStats } from '../../js/core/stats.js';
import { startNextLeg, undo } from '../../js/core/x01.js';
import { A, B, bestOf, deepFreeze, eq, fixed, makeEnv, near, newMatch, newSolo, ok, play, playLegs, soloAt, suite, test } from './harness.js';

const round = (n, digits) => n.toFixed(digits).replace('.', ',');

suite('Rechenbeispiele aus dem Konzept (8.8)', () => {
  test('Average mit Bust: 245 Punkte, 11 Darts = 66,82', () => {
    const env = makeEnv();
    // Rest nach 60, 100, 85 bei 301: 56. Danach Bust nach zwei Darts.
    const { state, event } = play(newSolo(env), 'S20 S20 S20 T20 S20 S20 T20 S20 S5 S20 T20', env);
    eq(event.type, 'bust', 'Vorbereitung');
    near(liveAverage(state, A), (245 / 11) * 3);
    eq(round(liveAverage(state, A), 2), '66,82');
  });
  test('Average mit Checkout: 501 mit 11 Darts = 136,64', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env, { startScore: 501 }), 'T20 T20 S20 T20 T20 S20 T20 T20 S20 T19 D12', env);
    const s = matchStats([state], A);
    eq([s.points, s.darts, round(s.average, 2)], [501, 11, '136,64']);
  });
  test('First 9 Average: 60, 45, 100 = 68,33', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S20 S20 S20 S20 S20 S5 T20 S20 S20 T20 D18', env);
    const s = matchStats([state], A);
    eq([s.first9Points, s.first9Darts, round(s.first9Average, 2)], [205, 9, '68,33']);
  });
  test('Checkout-Quote: 4 Doppelchancen, 2 Checkouts = 50,0 %', () => {
    const env = makeEnv();
    const legA = play(soloAt(40, env), 'D20', env).state;
    const legB = play(soloAt(32, env), 'S16 S8 D4', env).state;
    const extra = matchStats([legA], A).doubleChances + matchStats([legB], A).doubleChances;
    const s = matchStats([legA, legB], A);
    eq([s.doubleChances, extra, s.checkouts, round(s.checkoutRate * 100, 1)], [4, 4, 2, '50,0']);
  });
});

suite('Definitionen', () => {
  test('Doppelchance für jeden Rest 0–501: nur gerade 2–40 und 50', () => {
    const got = [];
    for (let r = 0; r <= 501; r++) if (isDoubleChance(r)) got.push(r);
    eq(got, [...Array.from({ length: 20 }, (_, i) => 2 * (i + 1)), 50]);
  });
  test('Aufnahme-Kategorien: alle Grenzen und jede Punktzahl 0–180 in höchstens einer Kategorie', () => {
    const want = { 39: null, 40: '40–59', 59: '40–59', 60: '60–79', 79: '60–79', 80: '80–99', 99: '80–99', 100: '100–119', 119: '100–119', 120: '120–139', 139: '120–139', 140: '140–159', 159: '140–159', 160: '160–179', 179: '160–179', 180: '180' };
    for (const [pts, key] of Object.entries(want)) eq(scoreCategory(Number(pts)), key, pts);
    for (let p = 0; p <= 180; p++) eq(SCORE_CATEGORIES.filter((c) => p >= c.min && p <= c.max).length, p < 40 ? 0 : 1, String(p));
  });
  test('Bust zählt mit Darts und 0 Punkten, laufende Aufnahme zählt im Average noch nicht', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'T20 T20 T20 T20', env);
    near(liveAverage(state, A), 180);
    eq(liveAverage(newSolo(env), A), null);
    eq(average(0, 0), null);
  });
  test('Punkte, Darts und Average je Match und je Leg, laufende Aufnahme zählt noch nicht', () => {
    const env = makeEnv();
    const { state: one } = playLegs(newMatch(env, { startScore: 301, format: fixed(2) }), [A], env);
    eq([liveTotals(one, A).points, liveTotals(one, A).darts, liveTotals(one, B).points, liveTotals(one, B).darts], [301, 6, 3, 3], 'erstes Leg');
    // Leg 2 beginnt B mit 60, dann A mit 180, danach ein Dart einer offenen Aufnahme von B
    const two = play(startNextLeg(one, env).state, 'S20 S20 S20 T20 T20 T20 T20', env).state;
    const second = two.legs[1].id;
    eq([liveTotals(two, A).points, liveTotals(two, A).darts], [481, 9], 'Match');
    near(liveTotals(two, A).average, (481 / 9) * 3);
    eq(liveTotals(two, A, second), { points: 180, darts: 3, average: 180 }, 'Leg A');
    eq(liveTotals(two, B, second), { points: 60, darts: 3, average: 60 }, 'Leg B');
    eq(liveTotals(two, A, two.legs[0].id).points, 301, 'früheres Leg');
    eq(liveTotals(newSolo(env), A), { points: 0, darts: 0, average: null }, 'ohne Darts');
  });
  test('Doppelchancen auch in einer Bust-Aufnahme', () => {
    const env = makeEnv();
    const bust = play(soloAt(40, env), 'S20 S15 S10', env).state; // Chancen bei 40 und 20, nicht bei 5
    const done = play(bust, 'D20', env).state;
    eq([matchStats([done], A).doubleChances, matchStats([done], A).checkouts], [3, 1]);
  });
  test('Höchste Aufnahme, bestes Finish, Kategorien und Aufnahmen unter 40', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'T20 T20 T20 S1 S1 S1 S20 S18 S20 T20 MISS MISS', env);
    const s = matchStats([state], A);
    eq(s.games, 0, 'laufendes Spiel zählt nicht');
    // 301 − 180 − 3 − 58 = 60, danach Bust (T20 lässt 0 ohne Double)
    eq(state.turns.map((t) => [t.points, t.bust]).slice(3), [[0, true], [0, false]], 'Aufnahmen');
    const end = play(state, 'MISS S20 D20', env).state;
    const e = matchStats([end], A);
    eq([e.highestScore, e.bestCheckout, e.under40, e.categories['180'], e.categories['40–59'], e.categories['60–79']], [180, 60, 3, 1, 1, 1]);
  });
});

suite('Siege, Niederlagen, Unentschieden', () => {
  test('Best of und Feste Legs, aus Sicht beider Spieler; Solo ohne Wertung', () => {
    const env = makeEnv();
    const m = (format, winners, options = {}) => playLegs(newMatch(env, { startScore: 301, format, ...options }), winners, env).state;
    const list = [m(bestOf(3), [A, A]), m(bestOf(3), [B, A, B]), m(fixed(3), [A, A, A]), m(fixed(2), [A, B]), m(fixed(2), [A, A], { playerIds: [A] })];
    const a = matchStats(list, A);
    const b = matchStats(list, B);
    eq([a.games, a.wins, a.losses, a.draws, a.soloGames, a.legsWon, a.legsPlayed], [5, 2, 1, 1, 1, 9, 12]);
    eq([b.games, b.wins, b.losses, b.draws, b.soloGames, b.legsWon, b.legsPlayed], [4, 1, 2, 1, 0, 3, 10]);
  });
  test('Laufende, pausierte, abgebrochene und gelöschte Spiele zählen nicht in die Match-Kennzahlen', () => {
    const env = makeEnv();
    const { state } = playLegs(newMatch(env), [A], env);
    for (const change of [{ status: 'running' }, { status: 'paused' }, { status: 'aborted' }, { deletedAt: 'x' }]) eq(matchStats([{ ...state, session: { ...state.session, ...change } }], A).games, 0);
  });
  test('Ohne Daten: 0 oder leer, nie NaN', () => {
    const s = matchStats([], A);
    eq([s.games, s.average, s.first9Average, s.checkoutRate, s.highestScore, s.bestCheckout], [0, null, null, null, null, null]);
    eq(throwStats([], A).shares, { single: null, double: null, triple: null, bull: null, bullseye: null, miss: null });
    eq(checksums([], A).ok, true);
  });
});

suite('Gesamtwurfstatistik und Kontrollsummen', () => {
  /** Training als eigene Session ohne Legs (Aufbau aus Konzept 6.3). */
  function training(env, codes) {
    const session = { id: env.id(), kind: 'training', status: 'finished', deletedAt: null, players: [{ playerId: A }] };
    return deepFreeze({ session, legs: [], turns: [], revisions: [], darts: codes.map((segment, i) => createDart({ sessionId: session.id, turnId: 't', playerId: A, seq: i + 1, indexInTurn: 1, segment, target: 'T20', targetSource: 'training' }, env, env.now())) });
  }
  test('Spiele in jedem Status, Training, Undo, Papierkorb und Computergegner', () => {
    const env = makeEnv();
    const run = play(newSolo(env), 'T20 S20 MISS BULL', env).state; // 4
    const status = (s) => ({ ...run, session: { ...run.session, id: env.id(), status: s }, darts: [] });
    const undone = undo(play(newSolo(env), 'S1 S1', env).state, env).state; // 1
    const trash = { ...run, session: { ...run.session, deletedAt: 'x' } };
    const computer = play(newMatch(env), 'D20', env).state;
    const bot = { ...computer, darts: computer.darts.map((d) => ({ ...d, source: 'computer' })) };
    const list = [run, undone, status('paused'), status('aborted'), training(env, ALL_SEGMENTS), bot];
    const c = checksums(list, A);
    eq([c.ok, c.total, c.matchDarts, c.trainingDarts], [true, 68, 5, 63]);
    const t = throwStats([...list, trash], A);
    eq([t.total, t.segments.T20, t.segments.D20, t.rings], [68, 2, 1, { single: 22, double: 20, triple: 21, bull: 2, bullseye: 1, miss: 2 }]);
    near(Object.values(t.shares).reduce((a, b) => a + b, 0), 1);
  });
  test('Fehler werden erkannt: doppelter Dart, fremde Session, unbekanntes Feld', () => {
    const env = makeEnv();
    const s = play(newSolo(env), 'T20 S20', env).state;
    eq(checksums([{ ...s, darts: [...s.darts, s.darts[0]] }], A).checks.unique, false);
    eq(checksums([{ ...s, darts: [{ ...s.darts[0], sessionId: 'fremd' }] }], A).checks.sessions, false);
    eq(checksums([{ ...s, darts: [{ ...s.darts[0], segmentKey: 'S99' }] }], A).checks.segments, false);
    eq(checksums([{ ...s, session: { ...s.session, kind: 'anders' } }], A).ok, false);
  });
  test('Darts des Gegners zählen nicht mit', () => {
    const env = makeEnv();
    const s = play(newMatch(env), 'S1 S1 S1 S5 S5', env).state;
    eq([throwStats([s], A).total, throwStats([s], B).total], [3, 2]);
    ok(checksums([s], B).ok);
  });
});
