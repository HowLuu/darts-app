/*
 * Auswahl für ein neues Spiel (Phase 3) und Übergabe an den Spielzustand (match.js).
 * Welche Startwerte und Formate erlaubt sind, bestimmt allein der Kern (js/core/model.js).
 * Die Auswahl gilt, solange die App geöffnet ist (dauerhaft in einem späteren Schritt von Phase 4).
 *
 * Schnellstart: startQuick() startet QUICK_START ohne Auswahl. Zurzeit gibt es dafür keine Taste.
 * Wieder aktivieren: siehe README.md, Abschnitt „Schnellstart“.
 */

import { BEST_OF_LEGS, FORMAT, isValidFormat, MAX_FIXED_LEGS, START_SCORES } from '../core/model.js';
import { matchStore, MAX_PLAYERS } from './match.js';

export { FORMAT, START_SCORES };

/** Auswahl beim ersten Anwurf: wird erst beim Start ausgelost. */
export const RANDOM = 'random';
export const PLAYER_COUNTS = Object.freeze(Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1));

/** Einstellungen des Schnellstarts: 501, zwei Spieler, Best of 3, Spieler 1 beginnt. */
export const QUICK_START = Object.freeze({ startScore: 501, players: 2, format: Object.freeze({ type: FORMAT.bestOf, legs: 3 }), first: 0 });

const ALL_FORMATS = [
  { type: FORMAT.bestOf, legs: BEST_OF_LEGS },
  { type: FORMAT.fixedLegs, legs: Array.from({ length: MAX_FIXED_LEGS }, (_, i) => i + 1) },
];

/** Vom Kern erlaubte Formate für diese Spielerzahl: [{ type, legs: [...] }]. */
export function formatChoices(players) {
  return ALL_FORMATS.map(({ type, legs }) => ({ type, legs: legs.filter((n) => isValidFormat({ type, legs: n }, players)) })).filter((f) => f.legs.length > 0);
}

/** Eigene Auswahl. store und random lassen sich für Tests festlegen, die App benutzt matchSetup. */
export function createMatchSetup({ store = matchStore, random = () => Math.random() } = {}) {
  let { startScore, players, first } = QUICK_START;
  let { type } = QUICK_START.format;
  const legs = { [FORMAT.bestOf]: 3, [FORMAT.fixedLegs]: 3 }; // je Format getrennt gemerkt

  /** Gewähltes Format. Ist es für diese Spielerzahl nicht erlaubt, gilt das erste erlaubte; die Auswahl bleibt gemerkt. */
  function currentFormat() {
    const choices = formatChoices(players);
    return choices.find((f) => f.type === type) ?? choices[0];
  }
  const start = (options) => {
    store.start(options);
    return options;
  };

  return {
    /** Aktuelle Auswahl. formats: erlaubte Formate, legChoices: erlaubte Zahlen des gewählten Formats. */
    get() {
      const format = currentFormat();
      return { startScore, players, first, format: { type: format.type, legs: legs[format.type] }, formats: formatChoices(players).map((f) => f.type), legChoices: format.legs };
    },

    // Alle Setzer liefern false und ändern nichts, wenn der Wert nicht erlaubt ist.
    setStartScore(value) {
      if (!START_SCORES.includes(value)) return false;
      startScore = value;
      return true;
    },
    setPlayers(value) {
      if (!PLAYER_COUNTS.includes(value)) return false;
      players = value;
      return true;
    },
    setFormatType(value) {
      if (!formatChoices(players).some((f) => f.type === value)) return false;
      type = value;
      return true;
    },
    setLegs(value) {
      const format = currentFormat();
      if (!format.legs.includes(value)) return false;
      legs[format.type] = value;
      return true;
    },
    /** Index des Spielers mit dem ersten Anwurf oder RANDOM. Bei Solo ohne Wirkung. */
    setFirst(value) {
      if (value !== RANDOM && !(Number.isInteger(value) && value >= 0 && value < MAX_PLAYERS)) return false;
      first = value;
      return true;
    },

    /** Startet das gewählte Spiel und liefert die übergebenen Einstellungen. "Zufall" wird hier genau einmal ausgelost. */
    start() {
      const { format } = this.get();
      let starter = first;
      if (players === 1) starter = 0;
      else if (first === RANDOM) starter = Math.floor(random() * players);
      return start({ startScore, players, format, first: starter });
    },
    /** Startet das Schnellstart-Spiel, ohne die Auswahl zu ändern. */
    startQuick: () => start(QUICK_START),
  };
}

/** Die Auswahl der App. */
export const matchSetup = createMatchSetup();
