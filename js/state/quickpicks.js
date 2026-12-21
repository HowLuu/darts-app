/*
 * Schnellwahl-Tasten: vier frei wählbare Treffer, die fünfte Taste "Miss" ist fest.
 * Eine gemeinsame Einstellung für alle Spieler.
 *
 * Phase 1b: Die Einstellung gilt, solange die App geöffnet ist (im Arbeitsspeicher).
 * Phase 4: Dauerhafte Speicherung in IndexedDB (Tabelle settings) – dann wird nur dieses Modul angepasst.
 */

import { QUICK_PICK_OPTIONS } from '../ui/segments.js';

export const DEFAULT_QUICK_PICKS = Object.freeze(['T20', 'S20', 'T19', 'D20']);
export const QUICK_PICK_COUNT = 4;

let keys = [...DEFAULT_QUICK_PICKS];
const listeners = new Set();

function notify() {
  for (const fn of listeners) fn(getQuickPicks());
}

/** Aktuelle vier Treffer (Kopie). */
export function getQuickPicks() {
  return [...keys];
}

/**
 * Setzt Taste `index` (0–3) auf `code`. Ist der Treffer schon auf einer anderen Taste,
 * tauschen beide Tasten die Plätze, damit kein Treffer doppelt belegt ist.
 * @returns {boolean} true, wenn geändert
 */
export function setQuickPick(index, code) {
  if (!Number.isInteger(index) || index < 0 || index >= QUICK_PICK_COUNT) return false;
  if (!QUICK_PICK_OPTIONS.includes(code)) return false;
  const next = [...keys];
  const other = next.indexOf(code);
  if (other === index) return false;
  if (other >= 0) next[other] = next[index];
  next[index] = code;
  keys = next;
  notify();
  return true;
}

export function resetQuickPicks() {
  keys = [...DEFAULT_QUICK_PICKS];
  notify();
}

export function subscribeQuickPicks(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
