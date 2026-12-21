/*
 * Treffer-Kürzel und ihre Anzeige.
 * Kürzel wie im Datenmodell des Konzepts (6.4): S1–S20, D1–D20, T1–T20, BULL (25), BULLSEYE (50), MISS.
 * Reine Funktionen ohne DOM, damit sie in Node getestet werden können.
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

/** Ausführliche Bezeichnung (Tasten, Statusmeldungen). */
export function segmentLabel(code) {
  if (code === MISS) return 'Miss';
  if (code === BULL) return 'Bull';
  if (code === BULLSEYE) return 'Bullseye';
  return code;
}

/** Kurze Bezeichnung (kleine Chips, z. B. letzte Aufnahme). */
export function segmentShort(code) {
  if (code === BULL) return '25';
  if (code === BULLSEYE) return '50';
  return segmentLabel(code);
}

/** Alle wählbaren Treffer für die Schnellwahl (ohne Miss). */
export const QUICK_PICK_OPTIONS = [
  ...[1, 2, 3].flatMap((m) => Array.from({ length: 20 }, (_, i) => segmentCode(i + 1, m))),
  BULL,
  BULLSEYE,
];
