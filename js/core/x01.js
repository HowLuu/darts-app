/*
 * X01-Spiellogik: Straight In, Double Out (Konzept 4.1 und 4.2).
 *
 * Alle Funktionen sind rein: Sie verändern das übergebene Spiel nie, sondern geben ein neues zurück.
 * Jede Aktion ändert nur Darts (oder startet ein Leg); alles andere berechnet rebuild() aus den Darts neu.
 *
 * Aktionen liefern { state, event }. Abgelehnte Aktionen liefern das unveränderte Spiel und
 * event = { type: 'rejected', reason }.
 */

import { createDart, createLeg, createRevision, createSession, createTurn, dartValue, defaultEnv, FORMAT, isValidTarget, patch, STATUS } from './model.js';
import { parseSegment } from './segments.js';

export const DARTS_PER_TURN = 3;

// ---------- Regeln ----------

/** Wertet einen Dart bei gegebenem Rest: 'continue', 'checkout' oder 'bust'. */
export function judgeDart(rest, code) {
  const seg = parseSegment(code);
  if (!seg) throw new Error(`Ungültiger Treffer: ${code}`);
  const after = rest - seg.points;
  if (after === 0 && seg.isDouble) return 'checkout';
  return after >= 2 ? 'continue' : 'bust';
}

/**
 * Wertet eine Aufnahme.
 * status: open (weitere Darts möglich), complete, bust oder checkout.
 * surplus: Darts, die nach dem Ende der Aufnahme noch eingetragen sind (nur nach Korrekturen möglich).
 */
export function evaluateTurn(restBefore, codes) {
  let rest = restBefore;
  for (let i = 0; i < codes.length; i++) {
    const verdict = judgeDart(rest, codes[i]);
    const surplus = codes.length - i - 1;
    if (verdict === 'bust') return { status: 'bust', points: 0, restBefore, restAfter: restBefore, surplus };
    rest -= parseSegment(codes[i]).points;
    if (verdict === 'checkout') return { status: 'checkout', points: restBefore, restBefore, restAfter: 0, surplus };
    if (i === DARTS_PER_TURN - 1) return { status: 'complete', points: restBefore - rest, restBefore, restAfter: rest, surplus };
  }
  return { status: 'open', points: restBefore - rest, restBefore, restAfter: rest, surplus: 0 };
}

/** Ergebnis, sobald das Match zu Ende ist, sonst null. type: win, draw oder solo. */
export function matchResult(format, legsWon) {
  const entries = Object.entries(legsWon);
  const played = entries.reduce((sum, [, n]) => sum + n, 0);
  const top = Math.max(...entries.map(([, n]) => n));
  const ended = format.type === FORMAT.bestOf ? top >= (format.legs + 1) / 2 : played >= format.legs;
  if (!ended) return null;
  if (entries.length === 1) return { type: 'solo', winnerId: null, legsWon: { ...legsWon } };
  const leaders = entries.filter(([, n]) => n === top);
  if (leaders.length > 1) return { type: 'draw', winnerId: null, legsWon: { ...legsWon } };
  return { type: 'win', winnerId: leaders[0][0], legsWon: { ...legsWon } };
}

// ---------- Neuberechnung aus den Darts ----------

const alive = (record) => !record.deletedAt;

/** Gültige Legs, Aufnahmen und Darts in Spielreihenfolge. */
function orderedParts(state) {
  const dartsByTurn = new Map();
  for (const d of state.darts.filter(alive)) {
    if (!dartsByTurn.has(d.turnId)) dartsByTurn.set(d.turnId, []);
    dartsByTurn.get(d.turnId).push(d);
  }
  for (const list of dartsByTurn.values()) list.sort((a, b) => a.indexInTurn - b.indexInTurn);
  const turnsByLeg = new Map();
  for (const t of state.turns.filter(alive)) {
    if (!turnsByLeg.has(t.legId)) turnsByLeg.set(t.legId, []);
    turnsByLeg.get(t.legId).push({ turn: t, darts: dartsByTurn.get(t.id) ?? [] });
  }
  for (const list of turnsByLeg.values()) list.sort((a, b) => a.turn.number - b.turn.number);
  return state.legs
    .filter(alive)
    .sort((a, b) => a.number - b.number)
    .map((leg) => ({ leg, turns: turnsByLeg.get(leg.id) ?? [] }));
}

/**
 * Rechnet das ganze Spiel aus den Darts nach.
 * phase: playing, legFinished (wartet auf "Nächstes Leg") oder matchFinished.
 * issues: Widersprüche, die nur durch Korrekturen entstehen können.
 */
export function replay(state) {
  const { players, settings } = state.session;
  const ids = players.map((p) => p.playerId);
  const firstIndex = ids.indexOf(settings.firstPlayerId);
  const parts = orderedParts(state);
  const legsWon = Object.fromEntries(ids.map((id) => [id, 0]));
  const issues = [];
  const legs = [];
  let result = null;

  parts.forEach(({ leg, turns }, li) => {
    const lastLeg = li === parts.length - 1;
    const starterIndex = (firstIndex + li) % ids.length;
    const rests = Object.fromEntries(players.map((p) => [p.playerId, p.startScore]));
    const where = { legId: leg.id, legNumber: li + 1 };
    let winnerId = null;
    let endedAt = null;
    if (result) issues.push({ type: 'legAfterMatchEnd', ...where });

    const turnViews = turns.map(({ turn, darts }, ti) => {
      const at = { ...where, turnId: turn.id, turnNumber: ti + 1, playerId: turn.playerId };
      const base = { id: turn.id, legId: leg.id, legNumber: li + 1, number: ti + 1, playerId: turn.playerId, darts };
      if (winnerId !== null) {
        issues.push({ type: 'turnAfterLegEnd', ...at });
        return { ...base, status: 'void', points: 0, restBefore: rests[turn.playerId], restAfter: rests[turn.playerId], surplus: 0 };
      }
      if (turn.playerId !== ids[(starterIndex + ti) % ids.length]) issues.push({ type: 'wrongPlayer', ...at });
      const ev = evaluateTurn(rests[turn.playerId], darts.map((d) => d.segmentKey));
      rests[turn.playerId] = ev.restAfter;
      if (ev.surplus > 0) issues.push({ type: 'surplusDarts', ...at, count: ev.surplus });
      if (ev.status === 'open' && !(lastLeg && ti === turns.length - 1)) {
        issues.push({ type: 'incompleteTurn', ...at, missing: DARTS_PER_TURN - darts.length });
      }
      if (ev.status === 'checkout') {
        winnerId = turn.playerId;
        endedAt = darts[darts.length - 1 - ev.surplus].createdAt;
      }
      return { ...base, ...ev };
    });

    if (winnerId === null && !lastLeg) issues.push({ type: 'legNotFinished', ...where });
    if (winnerId !== null && !result) {
      legsWon[winnerId] += 1;
      result = matchResult(settings.format, legsWon);
    }
    legs.push({ id: leg.id, number: li + 1, starterId: ids[starterIndex], winnerId, endedAt, rests, turns: turnViews });
  });

  const leg = legs.at(-1);
  const lastTurn = leg.turns.at(-1) ?? null;
  const phase = result ? 'matchFinished' : leg.winnerId !== null ? 'legFinished' : 'playing';
  const currentTurn = phase === 'playing' && lastTurn?.status === 'open' ? lastTurn : null;
  let activePlayerId = null;
  if (phase === 'playing') {
    if (currentTurn) activePlayerId = currentTurn.playerId;
    else if (lastTurn) activePlayerId = ids[(ids.indexOf(lastTurn.playerId) + 1) % ids.length];
    else activePlayerId = leg.starterId;
  }
  return { phase, legs, leg, rests: leg.rests, legsWon, activePlayerId, currentTurn, result, issues };
}

/**
 * Entfernt leere Aufnahmen am Ende eines Legs und ein leeres letztes Leg, das nicht mehr folgen darf.
 * Betrifft nie einen gültigen Dart.
 */
function prune(state, now) {
  let { legs, turns } = state;
  const removedTurns = new Set();
  for (const { turns: list } of orderedParts(state)) {
    for (let i = list.length - 1; i >= 0 && list[i].darts.length === 0; i--) removedTurns.add(list[i].turn.id);
  }
  if (removedTurns.size) turns = turns.map((t) => (removedTurns.has(t.id) ? patch(t, { deletedAt: now }, now) : t));

  for (;;) {
    const view = replay({ ...state, legs, turns });
    const last = view.legs.at(-1);
    const previous = view.legs.at(-2);
    const superfluous = previous && last.turns.length === 0 && (previous.winnerId === null || view.issues.some((i) => i.type === 'legAfterMatchEnd' && i.legId === last.id));
    if (!superfluous) return { ...state, legs, turns };
    legs = legs.map((l) => (l.id === last.id ? patch(l, { deletedAt: now }, now) : l));
  }
}

/** Schreibt alle berechneten Werte neu: Reihenfolge, Aufnahmen, Legs, Status und Ergebnis. IDs bleiben gleich. */
export function rebuild(input, now) {
  const state = prune(input, now);
  const view = replay(state);
  const dartPatch = new Map();
  const turnPatch = new Map();
  const legPatch = new Map();
  let seq = 0;
  let lastDart = null;
  for (const leg of view.legs) {
    legPatch.set(leg.id, { number: leg.number, starterId: leg.starterId, winnerId: leg.winnerId, endedAt: leg.endedAt });
    for (const t of leg.turns) {
      turnPatch.set(t.id, { number: t.number, points: t.points, bust: t.status === 'bust', restBefore: t.restBefore, restAfter: t.restAfter });
      t.darts.forEach((d, i) => {
        dartPatch.set(d.id, { seq: ++seq, indexInTurn: i + 1 });
        lastDart = d;
      });
    }
  }
  const apply = (records, patches) => records.map((r) => (patches.has(r.id) ? patch(r, patches.get(r.id), now) : r));

  let { status } = state.session;
  const ended = view.phase === 'matchFinished';
  if (ended && (status === STATUS.running || status === STATUS.paused)) status = STATUS.finished;
  else if (!ended && status === STATUS.finished) status = STATUS.running;
  const finished = status === STATUS.finished;
  const sessionPatch = { status, result: finished ? view.result : null };
  if (status !== STATUS.aborted) sessionPatch.endedAt = finished ? lastDart.createdAt : null;

  return {
    ...state,
    session: patch(state.session, sessionPatch, now),
    legs: apply(state.legs, legPatch),
    turns: apply(state.turns, turnPatch),
    darts: apply(state.darts, dartPatch),
  };
}

// ---------- Aktionen ----------

const rejected = (state, reason) => ({ state, event: { type: 'rejected', reason } });

/** Neues Spiel. config: { playerIds, startScore, format: { type, legs }, firstPlayerId, playerNames } */
export function createMatch(config, env = defaultEnv) {
  const now = env.now();
  const session = createSession(config, env, now);
  const leg = createLeg({ sessionId: session.id, number: 1, starterId: session.settings.firstPlayerId }, env, now);
  return { session, legs: [leg], turns: [], darts: [], revisions: [] };
}

/**
 * Erfasst einen Dart des Spielers, der am Zug ist.
 * event.type: dart, turn (Aufnahme voll), bust, leg (Leg gewonnen) oder match (Match beendet).
 */
export function throwDart(state, code, { target = null, targetSource, source = 'human' } = {}, env = defaultEnv) {
  if (!parseSegment(code)) return rejected(state, 'invalidSegment');
  if (!isValidTarget(target)) return rejected(state, 'invalidTarget');
  if (state.session.status !== STATUS.running) return rejected(state, state.session.status === STATUS.finished ? 'matchFinished' : 'notRunning');
  const view = replay(state);
  if (view.phase !== 'playing') return rejected(state, view.phase);

  const now = env.now();
  const playerId = view.activePlayerId;
  const sessionId = state.session.id;
  const legId = view.leg.id;
  let { turns } = state;
  let turnId = view.currentTurn?.id;
  if (!turnId) {
    const turn = createTurn({ sessionId, legId, playerId, number: view.leg.turns.length + 1 }, env, now);
    turnId = turn.id;
    turns = [...turns, turn];
  }
  const indexInTurn = (view.currentTurn?.darts.length ?? 0) + 1;
  const dart = createDart({ sessionId, turnId, legId, playerId, indexInTurn, segment: code, target, targetSource, source }, env, now);
  const next = rebuild({ ...state, turns, darts: [...state.darts, dart] }, now);

  const after = replay(next);
  const turn = after.leg.turns.at(-1);
  const type = { open: 'dart', complete: 'turn', bust: 'bust', checkout: after.phase === 'matchFinished' ? 'match' : 'leg' }[turn.status];
  return { state: next, event: { type, playerId, dartId: dart.id, turnId } };
}

/** Startet nach einem gewonnenen Leg bewusst das nächste. Der Anwurf wechselt nach jedem Leg. */
export function startNextLeg(state, env = defaultEnv) {
  if (state.session.status !== STATUS.running) return rejected(state, state.session.status === STATUS.finished ? 'matchFinished' : 'notRunning');
  const view = replay(state);
  if (view.phase !== 'legFinished') return rejected(state, view.phase);
  const now = env.now();
  const leg = createLeg({ sessionId: state.session.id, number: view.leg.number + 1, starterId: null }, env, now);
  const next = rebuild({ ...state, legs: [...state.legs, leg] }, now);
  return { state: next, event: { type: 'legStarted', legId: leg.id } };
}

/**
 * Entfernt den zuletzt geworfenen Dart, auch über Aufnahmen, Spieler, Legs und das Matchende hinweg.
 * Der Dart bleibt als entfernt markiert erhalten und wird protokolliert.
 */
export function undo(state, env = defaultEnv) {
  const { session } = state;
  if (session.closedAt) return rejected(state, 'closed');
  if (session.status !== STATUS.running && session.status !== STATUS.finished) return rejected(state, 'notRunning');
  const before = replay(state);
  const lastTurn = before.legs.flatMap((l) => l.turns).at(-1);
  if (!lastTurn) return rejected(state, 'nothingToUndo');

  const now = env.now();
  const dart = lastTurn.darts.at(-1);
  const revision = createRevision({ dart, kind: 'removed', reason: 'undo', before: dartValue(dart), after: null }, env, now);
  const darts = state.darts.map((d) => (d.id === dart.id ? patch(d, { deletedAt: now }, now) : d));
  const next = rebuild({ ...state, darts, revisions: [...state.revisions, revision] }, now);
  return { state: next, event: { type: 'undo', playerId: dart.playerId, dartId: dart.id, segment: dart.segmentKey, reopened: before.currentTurn === null } };
}

/** Ein beendetes Spiel verlassen. Danach ist kein Undo mehr möglich, nur noch die Korrektur. */
export function closeMatch(state, env = defaultEnv) {
  if (state.session.status !== STATUS.finished) return rejected(state, 'notFinished');
  if (state.session.closedAt) return rejected(state, 'closed');
  const now = env.now();
  return { state: { ...state, session: patch(state.session, { closedAt: now }, now) }, event: { type: 'closed' } };
}

// ---------- Pausieren, Fortsetzen, Abbrechen ----------
// Diese Aktionen ändern nur die Session. Legs, Aufnahmen, Darts und Protokoll bleiben dieselben.

const withSession = (state, changes, type, now) => ({ state: { ...state, session: patch(state.session, changes, now) }, event: { type } });

/** Unterbricht ein laufendes Spiel. Bis zum Fortsetzen nimmt es weder Darts noch Rückgängig an. */
export function pauseMatch(state, env = defaultEnv) {
  const { status } = state.session;
  if (status !== STATUS.running) return rejected(state, status === STATUS.finished ? 'matchFinished' : 'notRunning');
  return withSession(state, { status: STATUS.paused }, 'paused', env.now());
}

/** Setzt ein pausiertes Spiel an derselben Stelle fort. */
export function resumeMatch(state, env = defaultEnv) {
  if (state.session.status !== STATUS.paused) return rejected(state, 'notPaused');
  return withSession(state, { status: STATUS.running }, 'resumed', env.now());
}

/** Bricht ein laufendes oder pausiertes Spiel endgültig ab. Alle Darts bleiben erhalten, ein Ergebnis gibt es nicht. */
export function abortMatch(state, env = defaultEnv) {
  const { status } = state.session;
  if (status !== STATUS.running && status !== STATUS.paused) return rejected(state, status === STATUS.finished ? 'matchFinished' : 'notRunning');
  const now = env.now();
  return withSession(state, { status: STATUS.aborted, endedAt: now }, 'aborted', now);
}
