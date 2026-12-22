/*
 * Checkout-Hilfe: Abfrage und Prüfung der Checkout-Tabelle (Konzept 4.5). Anzeige folgt in Phase 3.
 */

import { SPECIAL_ROUTES, STANDARD_ROUTES } from './checkout-table.js';
import { parseSegment, points } from './segments.js';
import { DARTS_PER_TURN } from './x01.js';

/** Alle Einträge als { rest, darts, route, rank, label }; darts = verbleibende Darts. */
export const CHECKOUT_ENTRIES = Object.freeze(
  [3, 2, 1].flatMap((darts) => {
    const special = new Map((SPECIAL_ROUTES[darts] ?? []).map(([rest, way]) => [rest, way]));
    const rests = new Map(STANDARD_ROUTES.filter(([, way]) => way.split(' ').length <= darts));
    for (const [rest, way] of special) rests.set(rest, way);
    return [...rests].map(([rest, way]) => Object.freeze({ rest, darts, route: Object.freeze(way.split(' ')), rank: 1, label: 'standard' }));
  }),
);

const BY_KEY = new Map(CHECKOUT_ENTRIES.map((e) => [`${e.darts}/${e.rest}`, e.route]));

/** Ein Weg ist gültig, wenn er den Rest genau auf 0 bringt, mit einem Double endet und in die Darts passt. */
export function isValidRoute(route, rest, dartsLeft = DARTS_PER_TURN) {
  return (
    route.length >= 1 &&
    route.length <= dartsLeft &&
    route.every((code) => parseSegment(code) !== null) &&
    route.reduce((sum, code) => sum + points(code), 0) === rest &&
    parseSegment(route.at(-1)).isDouble
  );
}

/** Standardweg für einen Rest und 1 bis 3 verbleibende Darts, sonst []. */
export function getRoute(rest, dartsLeft = DARTS_PER_TURN) {
  return [...(BY_KEY.get(`${dartsLeft}/${rest}`) ?? [])];
}

/**
 * Vorschlag innerhalb einer Aufnahme.
 * Trifft der Spieler exakt das vorgeschlagene Feld, bleibt der bisherige Weg stehen. Bei jedem anderen Treffer
 * (auch mit gleicher Punktzahl) wird der Weg aus neuem Rest und verbleibenden Darts neu bestimmt.
 * @param {number} restBefore  Rest zu Beginn der Aufnahme
 * @param {string[]} thrown    bisherige Treffer der Aufnahme
 * @returns {string[]} noch zu treffende Felder, [] wenn kein Finish möglich ist
 */
export function suggestRoute(restBefore, thrown = [], lookup = getRoute) {
  let rest = restBefore;
  let route = lookup(rest, DARTS_PER_TURN);
  thrown.forEach((code, i) => {
    rest -= points(code);
    route = route[0] === code ? route.slice(1) : lookup(rest, DARTS_PER_TURN - i - 1);
  });
  return route;
}
