/* Zufallsspiele mit allen Aktionen für die Tests von Speichern, Laden und Prüfen. */
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { abortMatch, closeMatch, pauseMatch, replay, resumeMatch, startNextLeg, throwDart, undo } from '../../js/core/x01.js';
import { createCorrection } from '../../js/state/correction.js';
import { A, B, bestOf, deepFreeze, fixed, liveDarts, makeEnv, newMatch, random, randomDart } from '../core/harness.js';

const PARTS = ['legs', 'turns', 'darts', 'revisions'];

/** Vergleichbare Form: Die Datenbank kennt keine Reihenfolge, der Kern braucht keine. */
export const plain = (match) =>
  match && JSON.stringify([match.session, ...PARTS.map((part) => [...match[part]].sort((a, b) => (a.id < b.id ? -1 : 1)))]);

/** Übernimmt eine Korrektur oder gibt das unveränderte Spiel zurück, wenn sie nicht möglich ist. */
export function fix(state, change, env) {
  const draft = createCorrection(state, env);
  change(draft);
  return deepFreeze(draft.result(state) ?? state);
}
function randomFix(state, rnd, env) {
  const darts = liveDarts(state);
  const dart = darts[Math.floor(rnd() * darts.length)];
  const segment = ALL_SEGMENTS[Math.floor(rnd() * ALL_SEGMENTS.length)];
  const kind = rnd();
  return fix(state, (d) => (kind < 0.4 ? d.change(dart.id, segment) : kind < 0.7 ? d.insert(dart.turnId, dart.indexInTurn, segment) : d.remove(dart.id)), env);
}

/** Eine zufällige Aktion. count: Wie viele kamen vor, damit die Tests ihre Abdeckung prüfen können. */
export function step(state, rnd, env, count = {}) {
  const did = (name, next) => ((count[name] = (count[name] ?? 0) + 1), deepFreeze(next));
  const live = liveDarts(state).length;
  if (state.session.status === 'paused') return did('resume', resumeMatch(state, env).state);
  const dice = rnd();
  if (live && dice < (live < 4 ? 0.4 : 0.12)) return did('undo', undo(state, env).state);
  if (live && dice > 0.92) {
    const next = randomFix(state, rnd, env);
    return next === state ? state : did('fix', next);
  }
  if (state.session.status === 'finished') return did('undo', undo(state, env).state);
  if (dice > 0.89) return did('pause', pauseMatch(state, env).state);
  if (replay(state).phase === 'legFinished') return did('leg', startNextLeg(state, env).state);
  return did('dart', throwDart(state, randomDart(replay(state), rnd, ALL_SEGMENTS), {}, env).state);
}

/** Spielt ein Zufallsspiel und ruft nach jeder Aktion onStep(state) auf. Am Ende: geschlossen, abgebrochen oder offen. */
export async function randomGame(seed, steps, onStep, count) {
  const rnd = random(seed);
  const env = makeEnv();
  const names = seed % 3 ? {} : { playerNames: { [A]: 'Anna 🎯' } };
  let state = newMatch(env, { startScore: 301, playerIds: seed % 5 ? [A, B] : [A], format: seed % 5 && seed % 2 ? bestOf(3) : fixed(2), ...names });
  await onStep(state, env);
  for (let i = 0; i < steps; i++) {
    state = step(state, rnd, env, count);
    await onStep(state, env);
  }
  const end = state.session.status === 'finished' ? closeMatch : seed % 2 ? abortMatch : null;
  if (end) {
    state = deepFreeze(end(state, env).state);
    await onStep(state, env);
  }
  return state;
}
