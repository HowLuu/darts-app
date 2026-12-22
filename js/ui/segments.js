/*
 * Anzeige der Treffer-Kürzel (Bezeichnungen und Auswahl für die Schnellwahl).
 * Die Kürzel selbst und ihre Punktwerte stehen im Kern (js/core/segments.js) und werden hier weitergereicht.
 * Reine Funktionen ohne DOM, damit sie in Node getestet werden können.
 */

import { BULL, BULLSEYE, MISS, segmentCode } from '../core/segments.js';

export { BULL, BULLSEYE, MISS, isValidSegment, parseSegment, points, segmentCode } from '../core/segments.js';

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
