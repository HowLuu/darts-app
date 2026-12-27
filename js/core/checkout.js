/*
 * Checkout-Hilfe: Abfrage und Prüfung der Checkout-Tabelle (Konzept 4.5), dazu der Setup-Vorschlag ohne Checkout.
 */

import { PREFERRED_ROUTES, SETUP_FIELDS, SPECIAL_ROUTES, STANDARD_ROUTES } from './checkout-table.js';
import { parseSegment, points } from './segments.js';
import { DARTS_PER_TURN } from './x01.js';

/** Alle Einträge als { rest, darts, route, rank, label }; darts = verbleibende Darts. */
export const CHECKOUT_ENTRIES = Object.freeze(
  [3, 2, 1].flatMap((darts) => {
    // Bei gleichem Rest gilt der spätere Eintrag: Standard, bevorzugt, eigener Weg für genau diese Darts
    const fits = ([, way]) => way.split(' ').length <= darts;
    const rests = new Map([...[...STANDARD_ROUTES, ...PREFERRED_ROUTES].filter(fits), ...(SPECIAL_ROUTES[darts] ?? [])]);
    return [...rests].map(([rest, way]) => Object.freeze({ rest, darts, route: Object.freeze(way.split(' ')), rank: 1, label: 'standard' }));
  }),
);

const BY_KEY = new Map(CHECKOUT_ENTRIES.map((e) => [`${e.darts}/${e.rest}`, e.route]));
const SETUP_BY_REST = new Map(SETUP_FIELDS);

/** Höchster Rest in der Checkout-Tabelle. */
export const HIGHEST_CHECKOUT = Math.max(...CHECKOUT_ENTRIES.map((e) => e.rest));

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

/** Feld für den nächsten Dart, wenn kein Checkout möglich ist: Beginn des Wegs aus der Tabelle, sonst T20. */
const setupField = (rest) => SETUP_BY_REST.get(rest) ?? getRoute(rest, 2)[0] ?? getRoute(rest, DARTS_PER_TURN)[0] ?? 'T20';

/**
 * Setup für die nächste Aufnahme, wenn ein oder zwei Darts für keinen Checkout mehr reichen.
 * @param {number} rest       aktueller Rest
 * @param {number} dartsLeft  verbleibende Darts der Aufnahme
 * @returns {{route: string[], rest: number, finish: string|null}|null} route: zu treffende Felder, rest: danach übrig,
 *   finish: Double, das dann mit einem Dart beendet. null, wenn ein Checkout möglich ist oder es keinen Vorschlag gibt.
 */
export function suggestSetup(rest, dartsLeft) {
  if (dartsLeft < 1 || dartsLeft >= DARTS_PER_TURN || rest < 2 || rest > HIGHEST_CHECKOUT || getRoute(rest, dartsLeft).length) return null;
  const route = [];
  let left = rest;
  while (route.length < dartsLeft) {
    route.push(setupField(left));
    left -= points(route.at(-1));
  }
  const next = getRoute(left);
  return { route, rest: left, finish: next.length === 1 ? next[0] : null };
}
