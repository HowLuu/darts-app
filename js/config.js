/* Zentrale Konfiguration: Version (aus version.js) und Navigationspunkte. */

// version.js wird als normales Skript vor der App geladen und setzt globalThis.DARTS_APP.
export const APP = globalThis.DARTS_APP ?? {
  name: 'Darts',
  version: '0.0.0',
  phase: 0,
  phaseName: 'unbekannt',
  conceptVersion: '1.0',
  buildDate: '',
};

/** Reihenfolge entspricht der Navigation (Konzept, Abschnitt 3). */
export const NAV_ITEMS = [
  { id: 'start', icon: 'home' },
  { id: 'spielen', icon: 'target' },
  { id: 'training', icon: 'stopwatch' },
  { id: 'statistik', icon: 'chart' },
  { id: 'einstellungen', icon: 'sliders' },
];

export const DEFAULT_ROUTE = 'start';

/** Unterseiten ohne eigenen Navigationspunkt: welcher Punkt ist dabei aktiv? */
export const PARENT_ROUTE = {
  design: 'einstellungen',
  erscheinungsbild: 'einstellungen',
  schnellwahl: 'einstellungen',
  spiel: 'spielen',
};
