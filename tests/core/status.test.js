/* Pausieren, Fortsetzen und Abbrechen, dazu der Name eines Spielers im Match. */
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { abortMatch, closeMatch, pauseMatch, replay, resumeMatch, startNextLeg, throwDart, undo } from '../../js/core/x01.js';
import { A, B, bestOf, deepFreeze, eq, essence, liveDarts, makeEnv, newMatch, newSolo, ok, play, playLeg, playLegs, random, randomDart, suite, test, throws } from './harness.js';

/** Führt die Aktion aus. Außer der Session darf sich nichts ändern, auch nicht als Kopie. */
function act(action, state, env, type) {
  const { state: next, event } = action(state, env);
  eq(event, { type });
  for (const part of ['legs', 'turns', 'darts', 'revisions']) ok(next[part] === state[part], `${part} wurden angefasst`);
  return deepFreeze(next);
}
function refused(action, state, env, reason) {
  const r = action(state, env);
  eq(r.event, { type: 'rejected', reason });
  ok(r.state === state, 'abgelehnt, aber geändert');
}
const dart = (state, env) => throwDart(state, 'T20', {}, env);

suite('Pausieren, Fortsetzen, Abbrechen', () => {
  test('Pause: weder Dart noch Rückgängig; danach geht es genau dort weiter', () => {
    const env = makeEnv();
    const state = play(newMatch(env, { format: bestOf(3) }), 'T20 S5 S1 T19', env).state;
    const paused = act(pauseMatch, state, env, 'paused');
    eq([paused.session.status, paused.session.endedAt, paused.session.result], ['paused', null, null]);
    for (const action of [dart, undo, startNextLeg, pauseMatch]) refused(action, paused, env, 'notRunning');
    refused(closeMatch, paused, env, 'notFinished');
    const resumed = act(resumeMatch, paused, env, 'resumed');
    eq(essence(resumed), essence(state), 'Stand');
    eq({ ...resumed.session, updatedAt: 0 }, { ...state.session, updatedAt: 0 }, 'Session');
    refused(resumeMatch, resumed, env, 'notPaused');
  });
  test('Pause zwischen zwei Legs und vor dem ersten Dart', () => {
    const env = makeEnv();
    const between = playLeg(newMatch(env, { format: bestOf(3) }), A, env).state;
    const paused = act(pauseMatch, between, env, 'paused');
    refused(startNextLeg, paused, env, 'notRunning');
    eq(startNextLeg(act(resumeMatch, paused, env, 'resumed'), env).event.type, 'legStarted');
    act(resumeMatch, act(pauseMatch, newMatch(env), env, 'paused'), env, 'resumed');
  });
  test('Abbruch aus dem Spiel und aus der Pause: endgültig, ohne Ergebnis, alle Darts bleiben', () => {
    const env = makeEnv();
    const state = play(newMatch(env), 'T20 S5', env).state;
    for (const from of [state, act(pauseMatch, state, env, 'paused')]) {
      const aborted = act(abortMatch, from, env, 'aborted');
      eq([aborted.session.status, aborted.session.result, aborted.session.closedAt], ['aborted', null, null]);
      ok(aborted.session.endedAt > state.darts.at(-1).createdAt, 'Zeitpunkt des Abbruchs');
      for (const action of [dart, undo, startNextLeg, pauseMatch, abortMatch]) refused(action, aborted, env, 'notRunning');
      refused(resumeMatch, aborted, env, 'notPaused');
    }
  });
  test('Ein beendetes Match lässt sich weder pausieren noch abbrechen, auch nicht nach dem Schließen', () => {
    const env = makeEnv();
    const done = playLegs(newMatch(env, { format: bestOf(3) }), [A, A], env).state;
    for (const state of [done, closeMatch(done, env).state]) {
      refused(pauseMatch, state, env, 'matchFinished');
      refused(abortMatch, state, env, 'matchFinished');
      refused(resumeMatch, state, env, 'notPaused');
    }
  });
  test('100 Zufallsspiele mit Pausen und Rückgängig: gleicher Verlauf wie dieselben Darts ohne Pause', () => {
    let pauses = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const rnd = random(seed);
      const env = makeEnv();
      const options = { startScore: 301, format: bestOf(3) };
      const next = (s) => (replay(s).phase === 'legFinished' ? startNextLeg(s, env).state : s);
      let state = newMatch(env, options);
      for (let i = 0; i < 60 && state.session.status === 'running'; i++) {
        if (rnd() < 0.3) {
          pauses++;
          state = act(resumeMatch, act(pauseMatch, state, env, 'paused'), env, 'resumed');
        }
        state = rnd() < 0.1 && liveDarts(state).length ? undo(state, env).state : throwDart(next(state), randomDart(replay(next(state)), rnd, ALL_SEGMENTS), {}, env).state;
        deepFreeze(state);
      }
      let again = newMatch(env, options);
      for (const d of liveDarts(state)) again = throwDart(next(again), d.segmentKey, {}, env).state;
      if (replay(state).legs.length > replay(again).legs.length) again = next(again); // Rückgängig lässt ein leeres neues Leg stehen
      eq(essence(state), essence(again), `Spiel ${seed}`);
    }
    ok(pauses > 500, 'zu wenige Pausen');
  });
});

suite('Name eines Spielers im Match', () => {
  test('Mit Namen steht er beim Spieler, ohne bleibt der Datensatz wie bisher', () => {
    const env = makeEnv();
    eq(newMatch(env).session.players, [{ playerId: A, startScore: 501 }, { playerId: B, startScore: 501 }]);
    eq(newMatch(env, { playerNames: { [B]: 'Anna' } }).session.players, [{ playerId: A, startScore: 501 }, { playerId: B, startScore: 501, name: 'Anna' }]);
    eq(newSolo(env, { playerNames: { [A]: 'Äöü 🎯' } }).session.players[0].name, 'Äöü 🎯');
  });
  test('Leerer Name, falscher Typ oder fremder Spieler werden abgelehnt', () => {
    for (const playerNames of [{ [A]: '' }, { [A]: '  ' }, { [A]: 5 }, { [A]: null }, { fremd: 'X' }]) throws(() => newMatch(makeEnv(), { playerNames }), JSON.stringify(playerNames));
  });
});
