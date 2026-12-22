/*
 * Trefferfelder: Kürzel, Punktwerte und Double ja/nein (Konzept 4.1 und 6.4).
 * Kürzel: S1–S20, D1–D20, T1–T20, BULL (25), BULLSEYE (50), MISS.
 * Teil des Kerns: keine Oberfläche, keine Speicherung.
 */

export const MISS = 'MISS';
export const BULL = 'BULL';
export const BULLSEYE = 'BULLSEYE';

const RING_BY_PREFIX = { S: 'single', D: 'double', T: 'triple' };
const FACTOR = { S: 1, D: 2, T: 3 };

/** Zerlegt ein Kürzel. Gibt null zurück, wenn es ungültig ist. */
export function parseSegment(code) {
  if (code === MISS) return { code, ring: 'miss', number: 0, points: 0, isDouble: false };
  if (code === BULL) return { code, ring: 'bull', number: 25, points: 25, isDouble: false };
  if (code === BULLSEYE) return { code, ring: 'bullseye', number: 25, points: 50, isDouble: true };
  const m = /^([SDT])([1-9]|1[0-9]|20)$/.exec(String(code));
  if (!m) return null;
  const number = Number(m[2]);
  return { code, ring: RING_BY_PREFIX[m[1]], number, points: FACTOR[m[1]] * number, isDouble: m[1] === 'D' };
}

export function isValidSegment(code) {
  return parseSegment(code) !== null;
}

export function points(code) {
  return parseSegment(code)?.points ?? 0;
}

/** Kürzel für Zahl und Trefferart: segmentCode(20, 3) → "T20". */
export function segmentCode(number, multiplier) {
  return `${['S', 'D', 'T'][multiplier - 1]}${number}`;
}

/** Alle 63 möglichen Treffer: 60 Felder, Bull, Bullseye und Miss. */
export const ALL_SEGMENTS = Object.freeze([
  ...[1, 2, 3].flatMap((m) => Array.from({ length: 20 }, (_, i) => segmentCode(i + 1, m))),
  BULL,
  BULLSEYE,
  MISS,
]);
