/*
 * Einzige Quelle für Version und Entwicklungsstand der App.
 * Wird als normales Skript von index.html und per importScripts vom Service Worker gelesen.
 * Bei jeder Auslieferung mit geänderten Dateien: "version" erhöhen, damit der Service Worker
 * den Cache erneuert und installierte Apps (iPhone, iPad) das Update erhalten.
 */
globalThis.DARTS_APP = Object.freeze({
  name: 'Darts',
  version: '0.3.0',
  phase: '1b',
  phaseName: 'Mobile First',
  conceptVersion: '1.0',
  buildDate: '2026-12-22',
});
