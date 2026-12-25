/*
 * Laufendes Spiel (Phase 3). Hält den Spielstand im Arbeitsspeicher und reicht jede Aktion an den Kern weiter.
 * Hier steht keine Spielregel: Rest, Bust, Spielerwechsel, Legs und Ergebnis bestimmt allein js/core/x01.js.
 *
 * Aktionen liefern das Ereignis des Kerns. Bei { type: 'rejected', reason } bleibt der Spielstand unverändert.
 * Dauerhafte Speicherung folgt in Phase 4.
 *
 * Korrekturen sammelt js/state/correction.js in einem Entwurf. Erst applyCorrection() ändert das Spiel, ganz oder gar nicht.
 */

import { defaultEnv } from '../core/model.js';
import { closeMatch, createMatch, startNextLeg, throwDart, undo } from '../core/x01.js';
import { createCorrection } from './correction.js';
import { buildMatchView } from './match-view.js';

/** Interne Kennungen der Spieler. Die Namen gehören zur Oberfläche, Profile folgen in Phase 4. */
export const PLAYER_IDS = Object.freeze(['player-1', 'player-2']);

/** Eigener Spielzustand. env (Uhr und IDs) lässt sich für Tests festlegen, die App benutzt matchStore. */
export function createMatchStore(env = defaultEnv) {
  let match = null;

  /** Führt eine Aktion des Kerns aus und übernimmt den neuen Spielstand nur, wenn sie angenommen wurde. */
  function run(action) {
    if (!match) return { type: 'rejected', reason: 'noMatch' };
    const { state, event } = action(match);
    if (event.type !== 'rejected') match = state;
    return event;
  }

  /**
   * Neues Spiel, ersetzt das bisherige. Ungültige Einstellungen lösen im Kern einen Fehler aus; das bisherige Spiel bleibt.
   * @param {{players: number, startScore?: number, format: {type: string, legs: number}, first?: number}} options
   *   first: Index des Spielers mit dem ersten Anwurf
   */
  function start({ players, startScore, format, first = 0 }) {
    const playerIds = PLAYER_IDS.slice(0, players);
    // Unbekannter Index: als Text weitergeben, damit der Kern ablehnt und nicht still Spieler 1 beginnt
    match = createMatch({ playerIds, startScore, format, firstPlayerId: playerIds[first] ?? String(first) }, env);
    return { type: 'started' };
  }

  return {
    start,
    /** Neues Spiel mit den Einstellungen des bisherigen. Es beginnt derselbe Spieler wie zuvor. */
    restart() {
      if (!match) return { type: 'rejected', reason: 'noMatch' };
      const { players, settings } = match.session;
      return start({ players: players.length, startScore: settings.startScore, format: { ...settings.format }, first: PLAYER_IDS.indexOf(settings.firstPlayerId) });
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
      match = state;
      return { type: 'corrected' };
    },
    /** Spielbildschirm verlassen: Ein beendetes Match wird geschlossen und entfernt, ein laufendes bleibt erhalten. */
    leave() {
      const event = run((state) => closeMatch(state, env));
      if (event.type === 'closed') match = null;
      return event;
    },
    /** Anzeigewerte oder null, wenn kein Spiel vorhanden ist. */
    getView: () => (match ? buildMatchView(match) : null),
    /** Spielstand des Kerns (nur lesen) oder null. */
    getMatch: () => match,
  };
}

/** Das eine laufende Spiel der App. */
export const matchStore = createMatchStore();
