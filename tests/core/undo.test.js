/* Rückgängig über Aufnahmen, Legs und das Matchende (Konzept 4.3). */
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { closeMatch, replay, startNextLeg, throwDart, undo } from '../../js/core/x01.js';
import { matchStats, throwStats } from '../../js/core/stats.js';
import { A, B, bestOf, deepFreeze, eq, essence, fixed, liveDarts, makeEnv, newMatch, newSolo, nextLeg, ok, play, playLeg, playLegs, random, randomDart, suite, test } from './harness.js';

/** Spielt Darts und merkt sich den Stand vor jedem Dart; danach wird bis zum Anfang zurückgenommen. */
function forwardAndBack(state, nextCode, env, limit = 400) {
  const before = [];
  while (state.session.status === 'running' && before.length < limit) {
    if (replay(state).phase === 'legFinished') state = deepFreeze(startNextLeg(state, env).state);
    before.push(essence(state));
    state = deepFreeze(throwDart(state, nextCode(state), {}, env).state);
  }
  const total = before.length;
  for (let i = total - 1; i >= 0; i--) {
    const r = undo(state, env);
    eq(r.event.type, 'undo');
    state = deepFreeze(r.state);
    eq(essence(state), before[i], `nach Rücknahme von Dart ${i + 1}`);
  }
  eq(undo(state, env).event, { type: 'rejected', reason: 'nothingToUndo' });
  eq([liveDarts(state).length, state.darts.length, state.revisions.length], [0, total, total]);
  return total;
}

suite('Rückgängig', () => {
  test('Von jeder Stelle bis zum ersten Dart, über Leg- und Matchende, in beiden Formaten und solo', () => {
    const scripts = [
      [{ format: bestOf(3) }, [A, B, A]],
      [{ format: fixed(3) }, [A, A, B]],
      [{ format: fixed(2) }, [A, B]],
      [{ format: fixed(2), playerIds: [A] }, [A, A]],
    ];
    for (const [options, winners] of scripts) {
      const env = makeEnv();
      const script = liveDarts(playLegs(newMatch(env, { startScore: 301, ...options }), winners, env).state).map((d) => d.segmentKey);
      let i = 0;
      eq(forwardAndBack(newMatch(env, { startScore: 301, ...options }), () => script[i++], env), script.length);
    }
  });
  test('60 Zufallsspiele mit Bust, Checkout und Legwechsel: Stand nach jedem Schritt zurück stimmt', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rnd = random(1000 + seed);
      const env = makeEnv();
      const start = newMatch(env, { startScore: 301, format: seed % 2 ? bestOf(3) : fixed(2) });
      forwardAndBack(start, (s) => randomDart(replay(s), rnd, ALL_SEGMENTS), env, 120);
    }
  });
  test('200 Zufallsspiele, mehrfach zurück und anders weiter: gleich wie ohne die entfernten Darts', () => {
    const step = (state, code, env) => throwDart(replay(state).phase === 'legFinished' ? startNextLeg(state, env).state : state, code, {}, env).state;
    let removed = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const rnd = random(4000 + seed);
      const env = makeEnv();
      const fresh = () => newMatch(env, { startScore: 301, format: seed % 2 ? bestOf(3) : fixed(2) });
      let state = fresh();
      const kept = [];
      for (let i = 0; i < 60 && state.session.status === 'running'; i++) {
        const code = randomDart(replay(state), rnd, ALL_SEGMENTS);
        state = step(state, code, env);
        kept.push(code);
        for (let n = rnd() < 0.2 ? 1 + Math.floor(rnd() * 6) : 0; n > 0 && kept.length; n--, removed++) {
          state = undo(state, env).state;
          kept.pop();
        }
      }
      // Ein Dart zum Schluss: Ein gestartetes Leg ohne Dart gibt es dann in keinem der beiden Spiele
      if (state.session.status === 'running') {
        state = step(state, 'MISS', env);
        kept.push('MISS');
      }
      eq(essence(state), essence(kept.reduce((s, code) => step(s, code, env), fresh())), `Spiel ${seed}`);
    }
    ok(removed > 1000, `nur ${removed} Darts zurückgenommen`);
  });
  test('Nach einem Bust: Aufnahme wieder offen, Spieler wieder dran', () => {
    const env = makeEnv();
    const { state } = play(newMatch(env, { startScore: 301 }), 'T20 T20 T20 S1 S1 S1 T20 S1 T20', env);
    eq(replay(state).leg.turns.at(-1).status, 'bust', 'Vorbereitung');
    const r = undo(state, env);
    const v = replay(r.state);
    eq([v.activePlayerId, v.rests[A], v.currentTurn.darts.length, r.event.reopened, r.event.segment], [A, 60, 2, true, 'T20']);
  });
  test('Nach dem Matchende: Spiel läuft wieder, Ergebnis und Endzeit sind leer', () => {
    const env = makeEnv();
    const { state } = playLeg(newMatch(env), A, env);
    const back = undo(state, env).state;
    eq([back.session.status, back.session.result, back.session.endedAt, back.legs[0].winnerId], ['running', null, null, null]);
  });
  test('Nach gestartetem nächsten Leg: Checkout wird zurückgenommen, das leere Leg verschwindet', () => {
    const env = makeEnv();
    const started = nextLeg(playLeg(newMatch(env, { format: fixed(3) }), A, env).state, env);
    const back = undo(started, env).state;
    eq([replay(back).legs.length, replay(back).phase, replay(back).legsWon[A]], [1, 'playing', 0]);
    ok(back.legs[1].deletedAt, 'Leg 2 ist als entfernt markiert');
    const again = nextLeg(play(back, 'D12', env).state, env);
    eq(replay(again).legs.map((l) => l.number), [1, 2]);
  });
  test('Nach dem Schließen gesperrt; pausiert ebenfalls', () => {
    const env = makeEnv();
    const { state } = playLeg(newMatch(env), A, env);
    const closed = closeMatch(state, env).state;
    const r = undo(closed, env);
    eq(r.event.reason, 'closed');
    ok(r.state === closed);
    eq(undo({ ...state, session: { ...state.session, status: 'paused' } }, env).event.reason, 'notRunning');
  });
  test('Entfernter Dart bleibt markiert und protokolliert, zählt aber nirgends', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'T20 T19', env);
    const back = undo(state, env).state;
    const removed = back.darts.find((d) => d.segmentKey === 'T19');
    ok(removed.deletedAt, 'nicht markiert');
    const [rev] = back.revisions;
    eq([back.revisions.length, rev.dartId, rev.kind, rev.reason, rev.before.segmentKey, rev.after], [1, removed.id, 'removed', 'undo', 'T19', null]);
    eq(rev.changedAt, removed.deletedAt);
    eq([replay(back).rests[A], throwStats([back], A).total, matchStats([back], A).darts], [241, 1, 0]);
  });
  test('Gleicher Dart erneut eingegeben: gleicher Stand, neue ID, durchgehende Nummern', () => {
    const env = makeEnv();
    const { state } = play(newMatch(env), 'T20 T20 T20 S5', env);
    const again = play(undo(state, env).state, 'S5', env).state;
    eq(essence(again), essence(state));
    ok(again.darts.at(-1).id !== state.darts.at(-1).id, 'ID wurde wiederverwendet');
    eq(liveDarts(again).map((d) => d.seq), [1, 2, 3, 4]);
    eq(replay(again).activePlayerId, B);
  });
});
