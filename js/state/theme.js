/*
 * Erscheinungsbild: vier Designs, Standard ist "green".
 *
 * Gespeichert wird genau ein Wert (Schlüssel "theme") im localStorage, siehe js/theme-boot.js.
 * Phase 4: Die Einstellung wird als Datensatz { key: 'theme', value: 'green' } in die Tabelle settings
 * (IndexedDB) übernommen – dann wird nur dieses Modul angepasst. Der localStorage-Wert sollte als Kopie
 * bleiben, weil IndexedDB erst nach dem ersten Zeichnen antwortet (sonst blitzt das Standarddesign auf).
 */

const store = globalThis.DARTS_THEME; // von js/theme-boot.js gesetzt

export const THEME_IDS = store.IDS;
export const DEFAULT_THEME = store.DEFAULT_ID;

let current = store.load();
const listeners = new Set();

export function getTheme() {
  return current;
}

/**
 * Wechselt das Design sofort und speichert die Auswahl.
 * @returns {boolean} false bei unbekanntem Design
 */
export function setTheme(id) {
  if (!THEME_IDS.includes(id)) return false;
  current = id;
  store.apply(id);
  store.save(id);
  for (const fn of listeners) fn(id);
  return true;
}

export function resetTheme() {
  return setTheme(DEFAULT_THEME);
}

export function subscribeTheme(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
