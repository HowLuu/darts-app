/*
 * Korrektur einzelner Darts (Konzept 4.3 und 6.5).
 *
 * Änderungen werden als Entwurf gesammelt. Der Entwurf verändert das Spiel nicht. previewDraft() rechnet das
 * ganze Spiel neu und nennt Folgen und Widersprüche; applyDraft() übernimmt alles gemeinsam oder nichts.
 * Bei Widersprüchen wird nie automatisch etwas gelöscht.
 *
 * Änderungen:
 *   { type: 'change', dartId, segment }              Treffer ändern
 *   { type: 'target', dartId, target }               Ziel ändern oder löschen (null)
 *   { type: 'remove', dartId }                       Dart war nicht geworfen
 *   { type: 'insert', turnId, index, segment, target }  vergessenen Dart an Position 1, 2 oder 3 einfügen
 */

import { createDart, createRevision, dartValue, defaultEnv, isValidTarget, patch, segmentFields, STATUS } from './model.js';
import { isValidSegment } from './segments.js';
import { DARTS_PER_TURN, rebuild, replay } from './x01.js';

const alive = (record) => !record.deletedAt;

export function createDraft(state) {
  return { base: state, darts: state.darts };
}

const fail = (draft, reason) => ({ draft, ok: false, reason });
const done = (draft, darts, extra) => ({ draft: { ...draft, darts }, ok: true, ...extra });

const turnDarts = (darts, turnId) => darts.filter((d) => alive(d) && d.turnId === turnId).sort((a, b) => a.indexInTurn - b.indexInTurn);

/** Nummeriert die gültigen Darts einer Aufnahme in der angegebenen Reihenfolge. */
function renumber(darts, order) {
  const index = new Map(order.map((d, i) => [d.id, i + 1]));
  return darts.map((d) => (index.has(d.id) && index.get(d.id) !== d.indexInTurn ? { ...d, indexInTurn: index.get(d.id) } : d));
}

/** Zeitstempel für einen eingefügten Dart: vorheriger Dart der Aufnahme, sonst der nächste, sonst der letzte davor im Spiel. */
function neighbourTime(draft, turn, order, position) {
  const near = order[position - 1] ?? order[position];
  if (near) return near.createdAt;
  const original = draft.base.darts.find((d) => d.turnId === turn.id);
  return original?.createdAt ?? turn.createdAt;
}

/** Fügt dem Entwurf eine Änderung hinzu. Liefert { draft, ok, reason, dartId }. */
export function addChange(draft, change, env = defaultEnv) {
  const { darts } = draft;
  if (change.type === 'insert') {
    const turn = draft.base.turns.find((t) => t.id === change.turnId && alive(t));
    if (!turn) return fail(draft, 'unknownTurn');
    if (!isValidSegment(change.segment)) return fail(draft, 'invalidSegment');
    if (!isValidTarget(change.target ?? null)) return fail(draft, 'invalidTarget');
    const order = turnDarts(darts, turn.id);
    if (!Number.isInteger(change.index) || change.index < 1 || change.index > Math.min(order.length + 1, DARTS_PER_TURN)) return fail(draft, 'invalidIndex');
    const position = change.index - 1;
    const sample = draft.base.darts.find((d) => d.turnId === turn.id);
    const dart = createDart(
      { sessionId: turn.sessionId, turnId: turn.id, legId: turn.legId, playerId: turn.playerId, indexInTurn: change.index, segment: change.segment, target: change.target ?? null, source: sample?.source },
      env,
      neighbourTime(draft, turn, order, position),
    );
    order.splice(position, 0, dart);
    return done(draft, renumber([...darts, dart], order), { dartId: dart.id });
  }

  const dart = darts.find((d) => d.id === change.dartId && alive(d));
  if (!dart) return fail(draft, 'unknownDart');
  const replaceDart = (next) => darts.map((d) => (d.id === dart.id ? next : d));

  if (change.type === 'change') {
    if (!isValidSegment(change.segment)) return fail(draft, 'invalidSegment');
    return done(draft, replaceDart({ ...dart, ...segmentFields(change.segment) }), { dartId: dart.id });
  }
  if (change.type === 'target') {
    if (!isValidTarget(change.target)) return fail(draft, 'invalidTarget');
    return done(draft, replaceDart({ ...dart, target: change.target, targetSource: change.target === null ? null : 'manual' }), { dartId: dart.id });
  }
  if (change.type === 'remove') {
    const removed = replaceDart({ ...dart, deletedAt: 'draft' });
    return done(draft, renumber(removed, turnDarts(removed, dart.turnId)), { dartId: dart.id });
  }
  return fail(draft, 'unknownChange');
}

const sameValue = (a, b) => JSON.stringify(dartValue(a)) === JSON.stringify(dartValue(b));

/** Übersetzt den Entwurf in fertige Darts und Protokolleinträge (je Dart höchstens ein Eintrag). */
function materialize(draft, env, now) {
  const original = new Map(draft.base.darts.map((d) => [d.id, d]));
  const revisions = [];
  const editedTurns = new Set();
  const log = (dart, kind, before, after) => {
    editedTurns.add(dart.turnId);
    revisions.push(createRevision({ dart, kind, reason: 'correction', before, after }, env, now));
  };
  const darts = [];
  for (const d of draft.darts) {
    const old = original.get(d.id);
    if (!old) {
      if (!alive(d)) continue; // im selben Entwurf eingefügt und wieder entfernt
      log(d, 'inserted', null, dartValue(d));
      darts.push({ ...d, corrected: true, updatedAt: now });
    } else if (alive(old) && !alive(d)) {
      log(d, 'removed', dartValue(old), null);
      darts.push(patch(old, { deletedAt: now }, now));
    } else if (!sameValue(old, d)) {
      log(d, 'changed', dartValue(old), dartValue(d));
      darts.push({ ...d, corrected: true, updatedAt: now });
    } else {
      darts.push(patch(old, { indexInTurn: d.indexInTurn }, now));
    }
  }
  return { darts, revisions, editedTurns };
}

function build(draft, env) {
  const now = env.now();
  const { base } = draft;
  const { darts, revisions, editedTurns } = materialize(draft, env, now);
  const state = rebuild({ ...base, darts, revisions: [...base.revisions, ...revisions] }, now);
  const before = replay(base);
  const after = replay(state);
  const issues = [...after.issues];
  if (base.session.status === STATUS.finished && after.phase !== 'matchFinished') issues.push({ type: 'matchNotFinished' });
  return { state, before, after, issues, editedTurns, changed: revisions.length > 0 };
}

const turnKey = (t) => [t.status, t.points, t.restBefore, t.restAfter].join('/');

/**
 * Folgen des Entwurfs, ohne etwas zu übernehmen.
 * affectedTurns: Aufnahmen, die sich ändern, obwohl sie selbst nicht korrigiert wurden.
 */
export function previewDraft(draft, env = defaultEnv) {
  const { before, after, issues, editedTurns, changed } = build(draft, env);
  const turnsAfter = new Map(after.legs.flatMap((l) => l.turns).map((t) => [t.id, t]));
  const summary = (t) => (t ? { status: t.status, points: t.points, restBefore: t.restBefore, restAfter: t.restAfter } : null);
  const turnChanges = [];
  for (const t of before.legs.flatMap((l) => l.turns)) {
    const next = turnsAfter.get(t.id);
    if (next && turnKey(next) === turnKey(t)) continue;
    turnChanges.push({ turnId: t.id, legNumber: t.legNumber, turnNumber: t.number, playerId: t.playerId, edited: editedTurns.has(t.id), before: summary(t), after: summary(next) });
  }
  const winnersAfter = new Map(after.legs.map((l) => [l.id, l.winnerId]));
  const legChanges = before.legs
    .filter((l) => (winnersAfter.get(l.id) ?? null) !== l.winnerId)
    .map((l) => ({ legId: l.id, legNumber: l.number, before: l.winnerId, after: winnersAfter.get(l.id) ?? null }));
  return {
    changed,
    canApply: changed && issues.length === 0,
    issues,
    turnChanges,
    affectedTurns: turnChanges.filter((c) => !c.edited).length,
    legChanges,
    legsWon: { before: before.legsWon, after: after.legsWon },
    result: { before: before.result, after: after.result },
  };
}

/** Übernimmt den Entwurf vollständig oder gar nicht. Liefert { state, ok, issues }. */
export function applyDraft(draft, env = defaultEnv) {
  const { state, issues, changed } = build(draft, env);
  if (issues.length > 0) return { state: draft.base, ok: false, issues };
  if (!changed) return { state: draft.base, ok: false, issues: [] };
  return { state, ok: true, issues: [] };
}
