/* Spielablauf: Spielerwechsel, Legs, Best of, Feste Legs, Solo, Abschluss (Konzept 4.1 und 4.2). */
import { ALL_SEGMENTS, parseSegment } from '../../js/core/segments.js';
import { closeMatch, matchResult, rebuild, replay, startNextLeg, throwDart } from '../../js/core/x01.js';
import { A, B, bestOf, deepFreeze, eq, essence, fixed, makeEnv, newMatch, newSolo, nextLeg, ok, play, playLeg, playLegs, random, randomDart, suite, test } from './harness.js';

const combos = (n) => Array.from({ length: 2 ** n }, (_, i) => Array.from({ length: n }, (_, k) => ((i >> k) & 1 ? B : A)));
const finished = (state) => [state.session.status, state.session.result?.type, state.session.result?.winnerId ?? null];

suite('Spielerwechsel und Anwurf', () => {
  test('301 und 501: Aufnahmen wechseln zwischen beiden Spielern', () => {
    for (const startScore of [301, 501]) {
      const env = makeEnv();
      const { state } = play(newMatch(env, { startScore }), 'T20 T20 T20 S1 S1 S1 S5', env);
      const v = replay(state);
      eq([v.rests, v.activePlayerId], [{ [A]: startScore - 185, [B]: startScore - 3 }, A]);
      eq(v.leg.turns.map((t) => t.playerId), [A, B, A]);
    }
  });
  test('Nach einem Bust ist der Gegner dran', () => {
    const env = makeEnv();
    const { state } = play(newMatch(env, { startScore: 301 }), 'T20 T20 T20 S1 S1 S1 T20 T20 T20', env);
    eq([replay(state).activePlayerId, replay(state).rests[A]], [B, 1 + 120]);
  });
  test('Solo: derselbe Spieler bleibt dran', () => {
    const env = makeEnv();
    eq(replay(play(newSolo(env), 'S1 S1 S1', env).state).activePlayerId, A);
  });
  test('Anwurf wechselt nach jedem Leg, unabhängig vom Sieger und vom ersten Anwurf', () => {
    for (const first of [A, B]) for (const winners of [[A, A, A, A], [B, A, A, B], [B, B, B, B]]) {
      const env = makeEnv();
      const { state } = playLegs(newMatch(env, { startScore: 301, format: fixed(4), firstPlayerId: first }), winners, env);
      const other = first === A ? B : A;
      eq(state.legs.map((l) => l.starterId), [first, other, first, other]);
      eq(replay(state).legs.map((l) => l.turns[0].playerId), [first, other, first, other]);
    }
  });
});

suite('Best of', () => {
  test('Best of 1/3/5/7: jede mögliche Reihenfolge der Legsieger endet genau bei der Mehrheit', () => {
    for (const n of [1, 3, 5, 7]) for (const winners of combos(n)) {
      const need = (n + 1) / 2;
      const won = { [A]: 0, [B]: 0 };
      for (const w of winners) {
        won[w]++;
        const r = matchResult(bestOf(n), won);
        if (won[w] < need) eq(r, null);
        else {
          eq([r.type, r.winnerId], ['win', w]);
          break;
        }
      }
    }
  });
  test('Vollständig gespielt: klarstes und knappstes Ergebnis bei 1, 3, 5 und 7', () => {
    for (const n of [1, 3, 5, 7]) {
      const need = (n + 1) / 2;
      const clear = Array(need).fill(A);
      const close = Array.from({ length: n }, (_, i) => (i % 2 ? A : B));
      for (const winners of [clear, close]) {
        const env = makeEnv();
        const { state, event } = playLegs(newMatch(env, { startScore: 301, format: bestOf(n) }), winners, env);
        eq(event.type, 'match');
        eq(finished(state), ['finished', 'win', winners.at(-1)], `Best of ${n}`);
        eq(state.legs.length, winners.length);
        eq(startNextLeg(state, env).event.reason, 'matchFinished');
      }
    }
  });
});

suite('Feste Legs', () => {
  test('3 Legs: alle acht Reihenfolgen, kein vorzeitiges Ende bei 2:0', () => {
    for (const winners of combos(3)) {
      const env = makeEnv();
      let state = newMatch(env, { startScore: 301, format: fixed(3) });
      ({ state } = playLegs(state, winners.slice(0, 2), env));
      eq([state.session.status, replay(state).phase], ['running', 'legFinished'], winners.join());
      ({ state } = playLeg(nextLeg(state, env), winners[2], env));
      const a = winners.filter((w) => w === A).length;
      eq(finished(state), ['finished', 'win', a > 1 ? A : B]);
      eq(state.session.result.legsWon, { [A]: a, [B]: 3 - a });
    }
  });
  test('Jede Anzahl 1–10 wird vollständig gespielt, auch wenn ein Spieler alle Legs gewinnt', () => {
    for (let n = 1; n <= 10; n++) {
      const env = makeEnv();
      const { state } = playLegs(newMatch(env, { startScore: 301, format: fixed(n) }), Array(n).fill(B), env);
      eq(finished(state), ['finished', 'win', B]);
      eq([state.legs.length, state.session.result.legsWon[B]], [n, n]);
    }
  });
  test('Unentschieden bei 2, 4, 6, 8 und 10 Legs, kein Entscheidungsleg', () => {
    for (const n of [2, 4, 6, 8, 10]) {
      const env = makeEnv();
      const { state } = playLegs(newMatch(env, { startScore: 301, format: fixed(n) }), Array.from({ length: n }, (_, i) => (i % 2 ? B : A)), env);
      eq(finished(state), ['finished', 'draw', null]);
      eq(startNextLeg(state, env).event.reason, 'matchFinished');
    }
  });
  test('Solo über mehrere Legs: beendet ohne Sieg, Niederlage oder Unentschieden', () => {
    for (const n of [1, 2, 3, 10]) {
      const env = makeEnv();
      const { state } = playLegs(newSolo(env, { format: fixed(n) }), Array(n).fill(A), env);
      eq(finished(state), ['finished', 'solo', null]);
      eq(state.session.result.legsWon, { [A]: n });
    }
  });
});

suite('Legwechsel und Abschluss', () => {
  test('Nach einem Leg wird kein Dart angenommen, bis das nächste Leg gestartet ist', () => {
    const env = makeEnv();
    const { state, event } = playLeg(newMatch(env, { format: fixed(2) }), A, env);
    eq(event.type, 'leg');
    const r = throwDart(state, 'T20', {}, env);
    eq(r.event, { type: 'rejected', reason: 'legFinished' });
    ok(r.state === state);
    const started = nextLeg(state, env);
    eq([replay(started).activePlayerId, replay(started).rests], [B, { [A]: 501, [B]: 501 }]);
    eq(startNextLeg(started, env).event.reason, 'playing');
  });
  test('Beendetes Spiel: Endzeit ist der letzte Dart, Schließen nur einmal und nur nach dem Ende', () => {
    const env = makeEnv();
    const s = newMatch(env);
    eq(closeMatch(s, env).event.reason, 'notFinished');
    const { state } = playLeg(s, A, env);
    eq(state.session.endedAt, state.darts.at(-1).createdAt);
    const closed = closeMatch(state, env).state;
    ok(closed.session.closedAt > state.session.endedAt);
    eq(closeMatch(closed, env).event.reason, 'closed');
  });
  test('Pausiertes und abgebrochenes Spiel nimmt keinen Dart an und bleibt bei Neuberechnung so', () => {
    const env = makeEnv();
    const { state } = play(newMatch(env), 'T20', env);
    for (const status of ['paused', 'aborted']) {
      const s = deepFreeze({ ...state, session: { ...state.session, status, endedAt: 'x' } });
      eq(throwDart(s, 'T20', {}, env).event.reason, 'notRunning');
      eq(rebuild(s, 'y').session.status, status);
    }
    eq(rebuild({ ...state, session: { ...state.session, status: 'aborted', endedAt: 'x' } }, 'y').session.endedAt, 'x');
  });
});

suite('Zufallsspiele gegen eine zweite, einfache Rechnung', () => {
  test('300 ganze Spiele in allen Formaten: Stand nach jedem Dart gleich, Neuberechnung ändert nichts', () => {
    let darts = 0;
    let done = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = random(seed);
      const env = makeEnv();
      const solo = rnd() < 0.25;
      const format = !solo && rnd() < 0.5 ? bestOf([1, 3, 5][Math.floor(rnd() * 3)]) : fixed(1 + Math.floor(rnd() * 4));
      const startScore = rnd() < 0.5 ? 301 : 501;
      const ids = solo ? [A] : [A, B];
      let state = newMatch(env, { playerIds: ids, startScore, format });
      // Zweite Rechnung: einfacher mitlaufender Zähler
      const rest = Object.fromEntries(ids.map((id) => [id, startScore]));
      const legs = Object.fromEntries(ids.map((id) => [id, 0]));
      let who = 0;
      let legNo = 0;
      let inTurn = 0;
      let turnStart = startScore;
      for (let i = 0; i < 600 && state.session.status === 'running'; i++) {
        const code = randomDart(replay(state), rnd, ALL_SEGMENTS);
        const r = throwDart(state, code, {}, env);
        state = r.state;
        darts++;
        const p = ids[who];
        if (inTurn === 0) turnStart = rest[p];
        const seg = parseSegment(code);
        rest[p] -= seg.points;
        inTurn++;
        const out = rest[p] === 0 && seg.isDouble;
        const bust = !out && rest[p] < 2;
        if (bust) rest[p] = turnStart;
        const v = replay(state);
        eq(v.rests, rest, `Spiel ${seed}, Dart ${i + 1}`);
        if (out) {
          legs[p]++;
          legNo++;
          eq(v.legsWon, legs);
          eq(r.event.type, state.session.status === 'finished' ? 'match' : 'leg');
          if (state.session.status === 'running') state = startNextLeg(state, env).state;
          for (const id of ids) rest[id] = startScore;
          who = legNo % ids.length;
          inTurn = 0;
        } else if (bust || inTurn === 3) {
          who = (who + 1) % ids.length;
          inTurn = 0;
        }
        if (state.session.status === 'running') eq(replay(state).activePlayerId, ids[who]);
      }
      eq(replay(state).issues, []);
      const again = rebuild(state, 'später');
      eq(again, state, 'Neuberechnung');
      eq(essence(again), essence(state));
      if (state.session.status === 'finished') done++;
    }
    ok(done >= 250 && darts > 10000, `nur ${done} beendete Spiele mit ${darts} Darts`);
  });
});
