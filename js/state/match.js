/*
 * Laufendes Spiel (Phase 3). Hält den Spielstand im Arbeitsspeicher und reicht jede Aktion an den Kern weiter.
 * Hier steht keine Spielregel: Rest, Bust, Spielerwechsel, Legs und Ergebnis bestimmt allein js/core/x01.js.
 *
 * Aktionen liefern das Ereignis des Kerns. Bei { type: 'rejected', reason } bleibt der Spielstand unverändert.
 * Gespeichert wird in js/state/storage.js. Dorthin geht jeder neue Stand, bevor die Anzeige davon erfährt.
 *
 * Korrekturen sammelt js/state/correction.js in einem Entwurf. Erst applyCorrection() ändert das Spiel, ganz oder gar nicht.
 */

import { defaultEnv } from '../core/model.js';
import { closeMatch, createMatch, startNextLeg, throwDart, undo } from '../core/x01.js';
import { createCorrection } from './correction.js';
import { buildMatchView } from './match-view.js';

/**
 * Feste Kennung des Hauptspielers, auf allen seinen Geräten dieselbe (E21). Sie steht nicht für alle Nutzer der App:
 * Bestände zweier Personen dürfen darüber nie zusammengeführt werden. Gäste bekommen je Match eine neue, eindeutige Kennung.
 */
export const MAIN_PLAYER_ID = 'player-1';
export const MAX_PLAYERS = 2;

/** Läuft: Es gibt ein Spiel und das Match ist noch nicht beendet. view kommt aus getView(). */
export const isRunning = (view) => view !== null && view.phase !== 'matchFinished';

/** Eigener Spielzustand. env (Uhr und IDs) lässt sich für Tests festlegen, die App benutzt matchStore. */
export function createMatchStore(baseEnv = defaultEnv) {
  const env = { ...baseEnv };
  let match = null;
  let keep = () => {}; // Übergabe an die Speicherung
  const listeners = new Set();
  const getView = () => (match ? buildMatchView(match) : null);

  /** Einzige Stelle, die den Spielstand ersetzt. */
  function setMatch(next) {
    match = next;
    const view = getView();
    for (const fn of listeners) fn(view);
  }

  /** Neuer Stand aus einer Aktion: erst zur Speicherung, dann in die Anzeige. */
  function change(next) {
    keep(next, true);
    setMatch(next);
  }

  /** Schließt ein beendetes Match und übergibt den geschlossenen Stand der Speicherung. */
  function close() {
    const { state, event } = closeMatch(match, env);
    if (event.type === 'closed') keep(state, false);
    return event;
  }

  /** Führt eine Aktion des Kerns aus und übernimmt den neuen Spielstand nur, wenn sie angenommen wurde. */
  function run(action) {
    if (!match) return { type: 'rejected', reason: 'noMatch' };
    const { state, event } = action(match);
    if (event.type !== 'rejected') change(state);
    return event;
  }

  /**
   * Neues Spiel, ersetzt das bisherige; ein beendetes ist damit geschlossen. Ungültige Einstellungen lösen im Kern einen Fehler aus; das bisherige Spiel bleibt.
   * @param {{players: number, startScore?: number, format: {type: string, legs: number}, first?: number}} options
   *   first: Index des Spielers mit dem ersten Anwurf
   */
  function start({ players, startScore, format, first = 0 }) {
    const playerIds = Array.from({ length: Math.min(players, MAX_PLAYERS) }, (_, i) => (i === 0 ? MAIN_PLAYER_ID : env.id()));
    // Unbekannter Index: als Text weitergeben, damit der Kern ablehnt und nicht still Spieler 1 beginnt
    const next = createMatch({ playerIds, startScore, format, firstPlayerId: playerIds[first] ?? String(first) }, env);
    if (match) close();
    change(next);
    return { type: 'started' };
  }

  return {
    start,
    /** Neues Spiel mit den Einstellungen des bisherigen. Es beginnt derselbe Spieler wie zuvor. */
    restart() {
      if (!match) return { type: 'rejected', reason: 'noMatch' };
      const { players, settings } = match.session;
      return start({ players: players.length, startScore: settings.startScore, format: { ...settings.format }, first: players.findIndex((p) => p.playerId === settings.firstPlayerId) });
    },
    /** Erfasst nur den geworfenen Dart, nie ein Ziel. */
    throwDart: (code) => run((state) => throwDart(state, code, {}, env)),
    undo: () => run((state) => undo(state, env)),
    startNextLeg: () => run((state) => startNextLeg(state, env)),
    /** Neuer Entwurf für Korrekturen oder null ohne Spiel. Er ändert das Spiel nicht. */
    startCorrection: () => (match ? createCorrection(match, env) : null),
    /** Übernimmt den Entwurf. Bei einem Widerspruch oder wenn das Spiel inzwischen weiterging, bleibt alles unverändert. */
    applyCorrection(correction) {
      const state = match && correction.result(match);
      if (!state) return { type: 'rejected', reason: 'notApplicable' };
      change(state);
      return { type: 'corrected' };
    },
    /** "Fertig": Ein beendetes Match wird geschlossen und entfernt, ein laufendes bleibt erhalten. */
    leave() {
      if (!match) return { type: 'rejected', reason: 'noMatch' };
      const event = close();
      if (event.type === 'closed') setMatch(null);
      return event;
    },
    /** Für js/state/storage.js: fn(match, open) bekommt jeden neuen Stand. open ist false, wenn das Spiel damit geschlossen ist. */
    connect: (fn) => (keep = fn),
    /** Für js/state/storage.js: übernimmt ein geladenes Spiel oder null, ohne es wieder der Speicherung zu übergeben. */
    restore: setMatch,
    /** Kennung dieses Geräts für alle neuen Datensätze. */
    setDeviceId: (id) => (env.deviceId = id),
    /** Anzeigewerte oder null, wenn kein Spiel vorhanden ist. */
    getView,
    /** Ruft fn(getView()) nach jeder angenommenen Änderung auf. Liefert die Abmeldung. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Spielstand des Kerns (nur lesen) oder null. */
    getMatch: () => match,
  };
}

/** Das eine laufende Spiel der App. */
export const matchStore = createMatchStore();
