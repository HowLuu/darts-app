/*
 * Korrektur im laufenden Spiel (Phase 3, Schritt 7). Verbindet den Entwurf des Kerns (js/core/correction.js) mit der Oberfläche.
 *
 * Änderungen sammeln sich im Entwurf, das Spiel selbst bleibt dabei unverändert. Erst match.js übernimmt das Ergebnis,
 * vollständig oder gar nicht.
 *
 * Nachrücken: Geht eine Korrektur in ihrer Aufnahme allein nicht auf, wirft eine Arbeitskopie die Wurffolge des zuletzt
 * gespielten Legs mit throwDart neu durch. Bust, Checkout und Spielerwechsel bestimmt dabei allein der Kern. Danach werden
 * die vorhandenen Darts nur neu zugeordnet; ID, Treffer und ursprünglicher Zeitstempel bleiben. Ist das nächste Leg schon
 * gestartet, gibt es kein Nachrücken.
 *
 * Protokoll: je korrigiertem Dart ein Eintrag, dazu einer für jeden Dart, dessen Spieler, Aufnahme oder Position sich
 * dadurch ändert (kind 'moved', E16). causedBy nennt die Einträge der Korrektur, die das ausgelöst haben.
 */

import { addChange, applyDraft, createDraft, previewDraft } from '../core/correction.js';
import { createRevision, dartValue, defaultEnv, patch, STATUS } from '../core/model.js';
import { rebuild, replay, throwDart } from '../core/x01.js';

const alive = (record) => !record.deletedAt;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Gültige Darts einer Aufnahme im Entwurf, in Wurfreihenfolge. */
const dartsOf = (draft, turnId) => draft.darts.filter((d) => alive(d) && d.turnId === turnId).sort((a, b) => a.indexInTurn - b.indexInTurn);

/** Darts mit den Korrekturen des Entwurfs und je korrigiertem Dart ein Protokolleintrag, wie im Kern. */
function materialize(draft, env, now) {
  const original = new Map(draft.base.darts.map((d) => [d.id, d]));
  const revisions = [];
  const log = (dart, kind, before, after) => revisions.push(createRevision({ dart, kind, reason: 'correction', before, after }, env, now));
  const darts = [];
  for (const d of draft.darts) {
    const old = original.get(d.id);
    if (!old) {
      if (!alive(d)) continue; // im selben Entwurf ergänzt und wieder entfernt
      log(d, 'inserted', null, dartValue(d));
      darts.push({ ...d, corrected: true, updatedAt: now });
    } else if (alive(old) && !alive(d)) {
      log(old, 'removed', dartValue(old), null);
      darts.push(patch(old, { deletedAt: now }, now));
    } else if (!same(dartValue(old), dartValue(d))) {
      log(d, 'changed', dartValue(old), dartValue(d));
      darts.push({ ...d, corrected: true, updatedAt: now });
    } else {
      darts.push(patch(old, { indexInTurn: d.indexInTurn }, now));
    }
  }
  return { darts, revisions };
}

/** Wurffolge eines Legs als Liste von ID und Treffer. */
const sequence = (darts) => darts.map((d) => [d.id, d.segmentKey]);

/** Lässt die Darts des letzten Legs nachrücken. Liefert { state, issues }; bei Widersprüchen ist state null. */
function shiftDarts(draft, env) {
  const { base } = draft;
  const now = env.now();
  const { leg } = replay(base);
  const order = leg.turns.flatMap((t) => dartsOf(draft, t.id));
  const elsewhere = (record) => record.legId !== leg.id;

  let work = rebuild(
    {
      ...base,
      session: { ...base.session, status: STATUS.running, result: null, endedAt: null },
      turns: base.turns.filter(elsewhere),
      darts: draft.darts.filter(elsewhere),
    },
    now,
  );
  const thrown = new Map(); // Dart der Arbeitskopie -> Dart des Entwurfs
  for (const dart of order) {
    const { state, event } = throwDart(work, dart.segmentKey, {}, env);
    if (event.type === 'rejected') return { state: null, issues: [{ type: 'turnAfterLegEnd', legNumber: leg.number }] };
    work = state;
    thrown.set(event.dartId, dart.id);
  }

  // Aufnahmen behalten ihre ID. Nur wenn es danach mehr Aufnahmen gibt, kommen neue dazu.
  const played = order.length ? replay(work).leg.turns : [];
  const place = new Map();
  played.forEach((turn, i) => {
    const turnId = leg.turns[i]?.id ?? turn.id;
    turn.darts.forEach((d, k) => place.set(thrown.get(d.id), { turnId, playerId: turn.playerId, indexInTurn: k + 1 }));
  });
  const added = new Set(played.slice(leg.turns.length).map((t) => t.id));

  const { darts, revisions } = materialize(draft, env, now);
  const state = rebuild(
    {
      ...base,
      turns: [...base.turns, ...work.turns.filter((t) => added.has(t.id))],
      darts: darts.map((d) => (place.has(d.id) ? patch(d, place.get(d.id), now) : d)),
      revisions: [...base.revisions, ...revisions],
    },
    now,
  );

  const after = replay(state);
  const issues = [...after.issues];
  if (base.session.status === STATUS.finished && after.phase !== 'matchFinished') issues.push({ type: 'matchNotFinished' });
  // Kein Dart darf fehlen, doppelt sein oder die Reihenfolge wechseln
  if (!same(sequence(after.leg.turns.flatMap((t) => t.darts)), sequence(order))) issues.push({ type: 'sequence' });
  return issues.length ? { state: null, issues } : { state, issues };
}

/** Nachrücken ist nur erlaubt, wenn sich alle Widersprüche im zuletzt gespielten Leg abspielen. */
function canShift(base, issues) {
  const { number } = replay(base).leg;
  return issues.every((i) => i.type !== 'legAfterMatchEnd' && (i.legNumber === undefined || i.legNumber === number));
}

/** Zuordnung eines Darts. Sie steht im Protokoll, wenn ein Dart durch eine Korrektur an eine andere Stelle rückt. */
const placeOf = (dart) => ({ playerId: dart.playerId, turnId: dart.turnId, indexInTurn: dart.indexInTurn });

/** Ergänzt das Protokoll um die Darts, die vorher schon da waren und jetzt woanders stehen. */
function logMoves(base, state, env) {
  const before = new Map(base.darts.map((d) => [d.id, placeOf(d)]));
  const causes = state.revisions.slice(base.revisions.length);
  const causedBy = causes.map((r) => r.id);
  const entries = state.darts
    .filter((d) => alive(d) && before.has(d.id) && !same(before.get(d.id), placeOf(d)))
    .map((dart) => ({
      ...createRevision({ dart, kind: 'moved', reason: 'correction', before: before.get(dart.id), after: placeOf(dart) }, env, causes[0].changedAt),
      causedBy,
    }));
  return entries.length ? { ...state, revisions: [...state.revisions, ...entries] } : state;
}

/** Rechnet den Entwurf durch: { changed, state, shifted, issues }. state ist nur ohne Widerspruch gesetzt. */
function evaluate(draft, env) {
  const { changed, canApply, issues } = previewDraft(draft, env);
  if (!changed) return { changed, state: null, shifted: false, issues: [] };
  if (canApply) return { changed, state: logMoves(draft.base, applyDraft(draft, env).state, env), shifted: false, issues: [] };
  if (!canShift(draft.base, issues)) return { changed, state: null, shifted: false, issues };
  const moved = shiftDarts(draft, env);
  return { changed, shifted: moved.state !== null, issues: moved.issues, state: moved.state && logMoves(draft.base, moved.state, env) };
}

const codes = (darts) => darts.map((d) => d.segmentKey);

/** Neuer Entwurf für ein Spiel. Das Spiel wird nie verändert. */
export function createCorrection(base, env = defaultEnv) {
  const ids = base.session.players.map((p) => p.playerId);
  const before = replay(base);
  const original = new Map(base.darts.map((d) => [d.id, d]));
  let draft = createDraft(base);
  let cached = null;

  /** Leg, Spieler und dessen wievielte Aufnahme im Leg. */
  const where = (t) => ({ legNumber: t.legNumber, player: ids.indexOf(t.playerId), round: Math.ceil(t.number / ids.length) });
  const edited = (turnId) => !same(sequence(dartsOf(draft, turnId)), sequence(before.legs.flatMap((l) => l.turns).find((t) => t.id === turnId).darts));

  function add(change) {
    const r = addChange(draft, change, env);
    if (r.ok) {
      draft = r.draft;
      cached = null;
    }
    return { ok: r.ok, reason: r.reason };
  }

  const summary = (t) => (t ? { darts: codes(t.darts), points: t.points, rest: t.restAfter, bust: t.status === 'bust', checkout: t.status === 'checkout', open: t.status === 'open' } : null);

  /** Alle Aufnahmen, die danach anders aussehen: vorher und nachher. null: gab es nicht oder fällt weg. */
  function compare(after) {
    const rows = [];
    before.legs.forEach((leg, li) => {
      const next = after.legs[li]?.turns ?? [];
      for (let i = 0; i < Math.max(leg.turns.length, next.length); i++) {
        const [a, b] = [summary(leg.turns[i]), summary(next[i])];
        if (!same(a, b)) rows.push({ ...where(leg.turns[i] ?? next[i]), before: a, after: b });
      }
    });
    return rows;
  }

  /** Bei einem Widerspruch gibt es kein Ergebnis, gezeigt werden nur die Darts des Entwurfs. */
  const draftRows = () =>
    before.legs
      .flatMap((l) => l.turns)
      .filter((t) => edited(t.id))
      .map((t) => ({ ...where(t), before: summary(t), after: { darts: codes(dartsOf(draft, t.id)), points: null, rest: null, bust: false, checkout: false, open: false } }));

  /** Leg, Aufnahme und Anzahl zum Widerspruch, soweit bekannt. */
  function describe(issue) {
    const at = issue.turnId ? where({ ...issue, number: issue.turnNumber }) : { legNumber: issue.legNumber };
    return { type: issue.type, ...at, count: issue.missing ?? issue.count };
  }

  const standing = (view) => ({
    legsWon: ids.map((id) => view.legsWon[id]),
    phase: view.phase,
    legNumber: view.leg.number,
    active: view.activePlayerId === null ? null : ids.indexOf(view.activePlayerId),
    legWinner: view.leg.winnerId === null ? null : ids.indexOf(view.leg.winnerId),
    result: view.result ? { type: view.result.type, winner: view.result.winnerId === null ? null : ids.indexOf(view.result.winnerId) } : null,
  });

  return {
    change: (dartId, segment) => add({ type: 'change', dartId, segment }),
    remove: (dartId) => add({ type: 'remove', dartId }),
    /** Vergessener Dart an Stelle 1, 2 oder 3 der Aufnahme. */
    insert: (turnId, index, segment) => add({ type: 'insert', turnId, index, segment }),

    /** Alle Aufnahmen mit den Darts des Entwurfs, Legs und Aufnahmen jeweils neueste zuerst. */
    getLegs: () =>
      before.legs
        .filter((leg) => leg.turns.length > 0)
        .map((leg) => ({
          legNumber: leg.number,
          turns: leg.turns
            .map((t) => ({
              id: t.id,
              ...where(t),
              edited: edited(t.id),
              darts: dartsOf(draft, t.id).map((d) => ({ id: d.id, code: d.segmentKey, edited: original.get(d.id)?.segmentKey !== d.segmentKey })),
              points: t.points,
              bust: t.status === 'bust',
              // Stellen, an denen ein vergessener Dart möglich ist
              places: [1, 2, 3].slice(0, dartsOf(draft, t.id).length + 1),
            }))
            .reverse(),
        }))
        .reverse(),

    /**
     * Folgen des Entwurfs, ohne etwas zu übernehmen.
     * shifted: folgende Darts rücken nach. rows: geänderte Aufnahmen. after ist bei einem Widerspruch null.
     */
    preview() {
      if (cached) return cached;
      const { changed, state, shifted, issues } = evaluate(draft, env);
      const after = state && replay(state);
      cached = {
        changed,
        canApply: state !== null,
        shifted,
        issues: issues.map(describe),
        rows: after ? compare(after) : draftRows(),
        before: standing(before),
        after: after && standing(after),
        reopenedLeg: after && before.legs.find((l, i) => l.winnerId !== null && after.legs[i]?.winnerId === null)?.number,
      };
      return cached;
    },

    /** Fertiges Spiel für match.js oder null: nichts geändert, Widerspruch oder das Spiel ging inzwischen weiter. */
    result: (current) => (current === base ? evaluate(draft, env).state : null),
  };
}
