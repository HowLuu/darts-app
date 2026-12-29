/*
 * Aufbau der lokalen Datenbank (Konzept 6.3, Phase 4). Reine Beschreibung, ohne Zugriff auf die Datenbank.
 *
 * TABLES beschreibt immer den neuesten Stand. Wie eine vorhandene Datenbank dorthin kommt, steht in migrations.js.
 * Ändert sich hier etwas, braucht es dort einen neuen Schritt. Die Tests vergleichen beides.
 *
 * Die Datensätze sind genau die des Kerns (js/core/model.js). Maßgeblich bleiben immer die Darts.
 */

/** Fest für immer. Der Speicher gehört zur ganzen Adresse (howluu.github.io), nicht nur zum Ordner der App. */
export const DB_NAME = 'darts-app';

/** Nummer des Aufbaus. Später trägt auch das Backup diese Nummer. */
export const SCHEMA_VERSION = 1;

/** key: Feld mit der eindeutigen Kennung. indexes: Name des Suchindex und die Felder, nach denen er sucht. */
export const TABLES = Object.freeze({
  players: { key: 'id', indexes: {} }, // Profile
  sessions: { key: 'id', indexes: { startedAt: 'startedAt' } }, // Spiele mit Einstellungen, Status und Ergebnis
  legs: { key: 'id', indexes: { sessionId: 'sessionId' } },
  turns: { key: 'id', indexes: { sessionId: 'sessionId' } }, // Aufnahmen
  darts: { key: 'id', indexes: { sessionId: 'sessionId', playerTime: ['playerId', 'createdAt'] } }, // ein Datensatz je Dart
  dartRevisions: { key: 'id', indexes: { sessionId: 'sessionId' } }, // Korrekturprotokoll
  settings: { key: 'key', indexes: {} }, // je Einstellung ein Datensatz { key, value }
  device: { key: 'key', indexes: {} }, // nur für dieses Gerät, kommt nie ins Backup
});
