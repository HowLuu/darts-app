/*
 * Kleine Testhilfe für den Kern (js/core). Läuft im Browser (tests/index.html) und in Node (tests/run-core.mjs).
 */
import { throwDart, startNextLeg, createMatch, replay } from '../../js/core/x01.js';
import { suggestRoute } from '../../js/core/checkout.js';

// ---------- Tests sammeln und ausführen ----------

const tests = [];
let currentSuite = '';

export function suite(name, define) {
  currentSuite = name;
  define();
}
export function test(name, fn) {
  tests.push({ suite: currentSuite, name, fn });
}
/** Führt alle Tests aus. onResult erhält { suite, name, ok, message }. */
export async function runAll(onResult) {
  const results = [];
  for (const { suite: s, name, fn } of tests) {
    const result = { suite: s, name, ok: true, message: '' };
    try {
      await fn();
    } catch (err) {
      result.ok = false;
      result.message = err?.message ?? String(err);
    }
    results.push(result);
    onResult?.(result);
  }
  return results;
}

/** Liest eine Projektdatei als Text. Wird vom jeweiligen Starter gesetzt. */
let reader = null;
export const setReader = (fn) => (reader = fn);
export const readText = (path) => reader(path);

// ---------- Vergleiche ----------

export function ok(condition, message = 'Bedingung nicht erfüllt') {
  if (!condition) throw new Error(message);
}
export function eq(got, want, what = 'Wert') {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g !== w) throw new Error(`${what}: erwartet ${w?.slice(0, 400)}, erhalten ${g?.slice(0, 400)}`);
}
export function near(got, want, what = 'Wert') {
  if (typeof got !== 'number' || Math.abs(got - want) > 1e-9) throw new Error(`${what}: erwartet ${want}, erhalten ${got}`);
}
export function throws(fn, what = 'Aufruf') {
  try {
    fn();
  } catch {
    return;
  }
  throw new Error(`${what}: Fehler erwartet`);
}

// ---------- Hilfen ----------

/** Friert alles ein. Jeder Versuch, ein Spiel zu verändern, löst danach einen Fehler aus. */
export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** Wiederholbare Umgebung: jede Zeitabfrage ist eine Sekunde später, IDs sind fortlaufend. */
export function makeEnv() {
  let time = Date.UTC(2026, 0, 1);
  let n = 0;
  return { now: () => new Date((time += 1000)).toISOString(), id: () => `id-${++n}`, deviceId: 'test' };
}

export const A = 'spieler-a';
export const B = 'spieler-b';
export const fixed = (legs) => ({ type: 'fixedLegs', legs });
export const bestOf = (legs) => ({ type: 'bestOf', legs });

export function newMatch(env, options = {}) {
  return deepFreeze(createMatch({ playerIds: [A, B], startScore: 501, format: fixed(1), ...options }, env));
}
export const newSolo = (env, options = {}) => newMatch(env, { playerIds: [A], startScore: 301, ...options });

/** Wirft Darts (Text mit Leerzeichen oder Liste). Jeder muss angenommen werden. */
export function play(state, codes, env) {
  let event = null;
  for (const code of typeof codes === 'string' ? codes.split(' ') : codes) {
    ({ state, event } = throwDart(state, code, {}, env));
    if (event.type === 'rejected') throw new Error(`${code} abgelehnt: ${event.reason}`);
    deepFreeze(state);
  }
  return { state, event };
}

export function nextLeg(state, env) {
  const r = startNextLeg(state, env);
  if (r.event.type !== 'legStarted') throw new Error(`Nächstes Leg abgelehnt: ${r.event.reason}`);
  return deepFreeze(r.state);
}

const PERFECT = { 501: 'T20 T20 T20 T20 T20 T20 T20 T19 D12', 301: 'T20 T20 T20 T20 T7 D20' };

/** Spielt das laufende Leg so, dass winner gewinnt. Der andere wirft nur Single 1. */
export function playLeg(state, winner, env) {
  const codes = PERFECT[state.session.settings.startScore].split(' ');
  let event;
  do {
    const code = replay(state).activePlayerId === winner ? codes.shift() : 'S1';
    ({ state, event } = play(state, [code], env));
  } while (event.type !== 'leg' && event.type !== 'match');
  return { state, event };
}

/** Spielt Legs mit den angegebenen Siegern; dazwischen wird das nächste Leg gestartet. */
export function playLegs(state, winners, env) {
  let event;
  winners.forEach((winner, i) => {
    if (i > 0) state = nextLeg(state, env);
    ({ state, event } = playLeg(state, winner, env));
  });
  return { state, event };
}

/** Darts in vollen Aufnahmen, die im Solo-Spiel von from auf den Rest to führen (ohne Bust). */
export function dartsTo(from, to) {
  let left = from - to;
  const codes = [];
  while (left >= 60) {
    codes.push('T20');
    left -= 60;
  }
  while (left > 0) {
    const n = Math.min(20, left);
    codes.push(`S${n}`);
    left -= n;
  }
  while (codes.length % 3) codes.push('MISS');
  return codes;
}

/** Laufendes Solo-Spiel, in dem der Spieler zu Beginn einer Aufnahme genau diesen Rest hat. */
export function soloAt(rest, env, options = {}) {
  const state = newSolo(env, options);
  const codes = dartsTo(state.session.settings.startScore, rest);
  return codes.length ? play(state, codes, env).state : state;
}

/** Alles, was ein Spieler sieht, ohne IDs, Zeiten und Protokoll. */
export function essence(state) {
  const v = replay(state);
  return {
    status: state.session.status,
    result: state.session.result,
    phase: v.phase,
    active: v.activePlayerId,
    legsWon: v.legsWon,
    legs: v.legs.map((l) => ({
      starter: l.starterId,
      winner: l.winnerId,
      rests: l.rests,
      turns: l.turns.map((t) => [t.playerId, t.status, t.points, t.restBefore, t.restAfter, t.darts.map((d) => d.segmentKey).join(' ')]),
    })),
    issues: v.issues,
  };
}

export const liveDarts = (state) => state.darts.filter((d) => !d.deletedAt).sort((a, b) => a.seq - b.seq);

// ---------- Zufallsspiele ----------

/** Wiederholbare Zufallszahlen von 0 bis 1 (mulberry32). */
export function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Nächster Dart eines Zufallsspielers: oft hohe Felder, im Finishbereich meist der vorgeschlagene Weg. */
export function randomDart(view, rnd, segments) {
  const turn = view.currentTurn;
  const restBefore = turn ? turn.restBefore : view.rests[view.activePlayerId];
  const route = suggestRoute(restBefore, turn ? turn.darts.map((d) => d.segmentKey) : []);
  if (route.length && rnd() < 0.7) return route[0];
  if (rnd() < 0.5) return ['T20', 'S20', 'T19'][Math.floor(rnd() * 3)];
  return segments[Math.floor(rnd() * segments.length)];
}
