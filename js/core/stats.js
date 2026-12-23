/*
 * Statistikfunktionen nach den verbindlichen Definitionen (Konzept 8.5, 8.7 und 8.8).
 *
 * Alle Werte entstehen aus den einzelnen Darts und sind ungerundet. Quoten sind Anteile von 0 bis 1.
 * Ohne Daten ist ein Wert null. Gerundet wird erst in der Anzeige.
 * matches/sessions: Liste von { session, legs, turns, darts }.
 */

import { STATUS } from './model.js';
import { ALL_SEGMENTS } from './segments.js';
import { replay } from './x01.js';

export const DEFINITIONS_VERSION = 1;

export const SCORE_CATEGORIES = Object.freeze(
  [[40, 59], [60, 79], [80, 99], [100, 119], [120, 139], [140, 159], [160, 179], [180, 180]].map(([min, max]) =>
    Object.freeze({ key: min === max ? String(min) : `${min}–${max}`, min, max }),
  ),
);

const ratio = (part, whole) => (whole > 0 ? part / whole : null);

/** 3-Dart-Average = Punkte ÷ geworfene Darts × 3. */
export function average(points, darts) {
  return darts > 0 ? (points / darts) * 3 : null;
}

/** Kategorie einer Aufnahme oder null (unter 40). */
export function scoreCategory(points) {
  return SCORE_CATEGORIES.find((c) => points >= c.min && points <= c.max)?.key ?? null;
}

/** Doppelchance: Der Rest lässt sich mit genau einem Dart beenden (2, 4, …, 40 oder 50). */
export function isDoubleChance(rest) {
  return rest === 50 || (rest >= 2 && rest <= 40 && rest % 2 === 0);
}

const isClosedTurn = (turn) => turn.status === 'complete' || turn.status === 'bust' || turn.status === 'checkout';

/** Punkte, Darts und Average im laufenden Spiel: nur abgeschlossene Aufnahmen. Mit legId nur für dieses Leg. */
export function liveTotals(match, playerId, legId = null) {
  const legs = replay(match).legs.filter((l) => legId === null || l.id === legId);
  const turns = legs.flatMap((l) => l.turns).filter((t) => t.playerId === playerId && isClosedTurn(t));
  const points = turns.reduce((sum, t) => sum + t.points, 0);
  const darts = turns.reduce((sum, t) => sum + t.darts.length, 0);
  return { points, darts, average: average(points, darts) };
}

/** Average im laufenden Spiel. */
export function liveAverage(match, playerId) {
  return liveTotals(match, playerId).average;
}

function countDoubleChances(turn) {
  let rest = turn.restBefore;
  let chances = 0;
  for (const dart of turn.darts) {
    if (isDoubleChance(rest)) chances++;
    rest -= dart.points;
  }
  return chances;
}

/** Zählt ein Spiel in den regulären Match-Kennzahlen? Nur beendet und nicht im Papierkorb. */
const isRegular = ({ session }) => session.kind === 'match' && session.status === STATUS.finished && !session.deletedAt;

/** Reguläre Match-Kennzahlen eines Spielers. */
export function matchStats(matches, playerId) {
  const s = {
    definitionsVersion: DEFINITIONS_VERSION,
    games: 0, wins: 0, losses: 0, draws: 0, soloGames: 0,
    legsPlayed: 0, legsWon: 0,
    points: 0, darts: 0,
    first9Points: 0, first9Darts: 0,
    doubleChances: 0, checkouts: 0,
    categories: Object.fromEntries(SCORE_CATEGORIES.map((c) => [c.key, 0])),
    under40: 0,
    highestScore: null,
    bestCheckout: null,
  };
  for (const match of matches) {
    if (!isRegular(match) || !match.session.players.some((p) => p.playerId === playerId)) continue;
    const view = replay(match);
    s.games++;
    if (view.result.type === 'solo') s.soloGames++;
    else if (view.result.type === 'draw') s.draws++;
    else if (view.result.winnerId === playerId) s.wins++;
    else s.losses++;

    for (const leg of view.legs) {
      s.legsPlayed++;
      if (leg.winnerId === playerId) s.legsWon++;
      leg.turns.filter((t) => t.playerId === playerId).forEach((turn, i) => {
        s.points += turn.points;
        s.darts += turn.darts.length;
        if (i < 3) {
          s.first9Points += turn.points;
          s.first9Darts += turn.darts.length;
        }
        s.doubleChances += countDoubleChances(turn);
        const category = scoreCategory(turn.points);
        if (category) s.categories[category]++;
        else s.under40++;
        if (turn.status !== 'bust') s.highestScore = Math.max(s.highestScore ?? 0, turn.points);
        if (turn.status === 'checkout') {
          s.checkouts++;
          s.bestCheckout = Math.max(s.bestCheckout ?? 0, turn.restBefore);
        }
      });
    }
  }
  s.average = average(s.points, s.darts);
  s.first9Average = average(s.first9Points, s.first9Darts);
  s.checkoutRate = ratio(s.checkouts, s.doubleChances);
  return s;
}

/** Alle zählenden Darts eines Spielers: nicht entfernt, nicht im Papierkorb, nicht vom Computergegner. */
function countedDarts(sessions, playerId) {
  return sessions
    .filter(({ session }) => !session.deletedAt)
    .flatMap(({ session, darts }) => darts.filter((d) => !d.deletedAt && d.playerId === playerId && d.source === 'human').map((dart) => ({ dart, session })));
}

/** Gesamtwurfstatistik über alle Spiele und Trainings, auch laufende, pausierte und abgebrochene. */
export function throwStats(sessions, playerId) {
  const counted = countedDarts(sessions, playerId);
  const segments = Object.fromEntries(ALL_SEGMENTS.map((code) => [code, 0]));
  const rings = { single: 0, double: 0, triple: 0, bull: 0, bullseye: 0, miss: 0 };
  for (const { dart } of counted) {
    if (dart.segmentKey in segments) segments[dart.segmentKey]++;
    if (dart.ring in rings) rings[dart.ring]++;
  }
  const total = counted.length;
  return { total, segments, rings, shares: Object.fromEntries(Object.entries(rings).map(([ring, n]) => [ring, ratio(n, total)])) };
}

/**
 * Kontrollsummen der Gesamtstatistik. ok ist nur wahr, wenn alle Prüfungen stimmen.
 * unique: Jeder Dart ist genau einmal gespeichert.
 */
export function checksums(sessions, playerId) {
  const counted = countedDarts(sessions, playerId);
  const { total, segments } = throwStats(sessions, playerId);
  const kind = (name) => counted.filter(({ session }) => session.kind === name).length;
  const perSession = new Map(sessions.filter(({ session }) => !session.deletedAt).map(({ session }) => [session.id, 0]));
  for (const { dart } of counted) if (perSession.has(dart.sessionId)) perSession.set(dart.sessionId, perSession.get(dart.sessionId) + 1);
  const sum = (values) => [...values].reduce((a, b) => a + b, 0);
  const checks = {
    segments: sum(Object.values(segments)) === total,
    kinds: kind('match') + kind('training') === total,
    sessions: sum(perSession.values()) === total,
    unique: new Set(counted.map(({ dart }) => dart.id)).size === total,
  };
  return { ok: Object.values(checks).every(Boolean), total, matchDarts: kind('match'), trainingDarts: kind('training'), checks };
}
