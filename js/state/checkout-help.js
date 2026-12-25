/*
 * Checkout-Hilfe ein- oder ausgeschaltet. Ein Zustand für Menü, Einstellungen und Spielbildschirm.
 * Er steuert nur die Anzeige: Den Checkout-Weg berechnet der Kern immer, unabhängig vom Schalter.
 *
 * Phase 3: Gilt, solange die App geöffnet ist. Nach jedem Neuladen ist die Hilfe wieder an.
 * Phase 4: Dauerhafte Speicherung – dann wird nur dieses Modul angepasst.
 */

let on = true;
const listeners = new Set();

export const getCheckoutHelp = () => on;

/** @returns {boolean} true, wenn geändert */
export function setCheckoutHelp(value) {
  if (typeof value !== 'boolean' || value === on) return false;
  on = value;
  for (const fn of listeners) fn(on);
  return true;
}

export function subscribeCheckoutHelp(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
