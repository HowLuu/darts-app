/*
 * Das zuletzt gespielte Spiel. Hält den Spielstand im Arbeitsspeicher und reicht jede Aktion an den Kern weiter.
 * Hier steht keine Spielregel: Rest, Bust, Spielerwechsel, Legs und Ergebnis bestimmt allein js/core/x01.js.
 *
 * Aktionen liefern das Ereignis des Kerns. Bei { type: 'rejected', reason } bleibt der Spielstand unverändert.
 * Gespeichert wird in js/state/storage.js. Dorthin geht jeder neue Stand, bevor die Anzeige davon erfährt. Dort stehen auch die
 * anderen offenen Spiele.
 *
 * Es läuft höchstens ein Spiel. Ein neues Spiel und der Wechsel zu einem anderen pausieren das bisherige, beide Stände gehen
 * zusammen zur Speicherung. Endgültig beendet wird ein Match nur durch das letzte Leg, abort() oder restart().
 *
 * Korrekturen sammelt js/state/correction.js in einem Entwurf. Erst applyCorrection() ändert das Spiel, ganz oder gar nicht.
 */

import { defaultEnv } from '../core/model.js';
import { abortMatch, closeMatch, createMatch, pauseMatch, resumeMatch, startNextLeg, throwDart, undo } from '../core/x01.js';
import { createCorrection } from './correction.js';
import { buildMatchView } from './match-view.js';

/**
 * Feste Kennung des Hauptspielers, auf allen seinen Geräten dieselbe (E21). Sie steht nicht für alle Nutzer der App:
 * Bestände zweier Personen dürfen darüber nie zusammengeführt werden. Gäste bekommen je Match eine neue, eindeutige Kennung.
 */
export const MAIN_PLAYER_ID = 'player-1';
export const MAX_PLAYERS = 2;

/** Läuft: Es gibt ein Spiel, das weder pausiert noch beendet ist. view kommt aus getView(). */
export const isRunning = (view) => view !== null && !view.paused && view.phase !== 'matchFinished';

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

  /**
   * Neuer Stand aus einer Aktion: erst zur Speicherung, dann in die Anzeige. next ist null, wenn kein Spiel mehr offen ist.
   * before: letzter Stand des bisherigen Spiels beim Wechsel. Beide gehen in einer Übergabe zur Speicherung.
   */
  function change(next, before = []) {
    keep([...before, next].filter(Boolean), next);
    setMatch(next);
  }

  /** Letzter Stand des bisherigen Spiels, bevor ein anderes kommt: Ein beendetes ist geschlossen, sonst entscheidet action. */
  function retired(action) {
    if (!match) return [];
    const closed = closeMatch(match, env);
    return [closed.event.type === 'closed' ? closed.state : action(match, env).state];
  }

  /** Beendet das Spiel mit action und entfernt es aus der Anzeige. */
  function finish(action) {
    if (!match) return { type: 'rejected', reason: 'noMatch' };
    const { state, event } = action(match, env);
    if (event.type !== 'rejected') change(null, [state]);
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
   * Neues Spiel. Das bisherige ist danach pausiert, ein beendetes geschlossen. Ungültige Einstellungen lösen im Kern einen Fehler
   * aus, dann bleibt das bisherige Spiel unverändert.
   * @param {{players: number, startScore?: number, format: {type: string, legs: number}, first?: number}} options
   *   first: Index des Spielers mit dem ersten Anwurf
   * @param {Function} leaving  Aktion des Kerns für das bisherige Spiel
   */
  function begin({ players, startScore, format, first = 0 }, leaving) {
    const playerIds = Array.from({ length: Math.min(players, MAX_PLAYERS) }, (_, i) => (i === 0 ? MAIN_PLAYER_ID : env.id()));
    // Unbekannter Index: als Text weitergeben, damit der Kern ablehnt und nicht still Spieler 1 beginnt
    const next = createMatch({ playerIds, startScore, format, firstPlayerId: playerIds[first] ?? String(first) }, env);
    change(next, retired(leaving));
    return { type: 'started' };
  }

  return {
    start: (options) => begin(options, pauseMatch),
    /** Neues Spiel mit denselben Einstellungen und demselben ersten Spieler. Das bisherige ist abgebrochen, ein beendetes geschlossen. */
    restart() {
      if (!match) return { type: 'rejected', reason: 'noMatch' };
      const { players, settings } = match.session;
      const first = players.findIndex((p) => p.playerId === settings.firstPlayerId);
      return begin({ players: players.length, startScore: settings.startScore, format: { ...settings.format }, first }, abortMatch);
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
    leave: () => finish(closeMatch),
    /** "Spiel abbrechen": endgültig, ohne Ergebnis. Die Darts bleiben gespeichert. Ein beendetes Match lässt sich nicht abbrechen. */
    abort: () => finish(abortMatch),
    /** "Verlassen": Das laufende Spiel ruht, bis resume() oder switchTo() es fortsetzt. */
    pause: () => run((state) => pauseMatch(state, env)),
    resume: () => run((state) => resumeMatch(state, env)),
    /** Wechselt zu einem anderen geladenen Spiel und setzt es fort. Das bisherige ist danach pausiert, ein beendetes geschlossen. */
    switchTo(other) {
      const same = other.session.id === match?.session.id;
      const next = resumeMatch(same ? match : other, env).state; // läuft oder beendet: unverändert
      change(next, same ? [] : retired(pauseMatch));
      return { type: 'switched' };
    },
    /** Für js/state/storage.js: fn(states, open) bekommt alle Stände einer Aktion auf einmal. open ist das Spiel, das offen bleibt, oder null. */
    connect: (fn) => (keep = fn),
    /**
     * Für js/state/storage.js: übernimmt ein geladenes Spiel oder null, ohne es wieder der Speicherung zu übergeben.
     * asPaused: Es lief nach den Daten noch, wurde aber nicht zuletzt gespielt. Gespeichert wird das erst mit der nächsten Aktion.
     */
    restore: (loaded, asPaused = false) => setMatch(asPaused ? pauseMatch(loaded, env).state : loaded),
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

/** Das zuletzt gespielte Spiel der App. */
export const matchStore = createMatchStore();
