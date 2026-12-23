/*
 * VORLÄUFIGE Rechenlogik für die Spielbildschirm-Vorschau (Phase 1b).
 *
 * Seit Phase 3, Schritt 4 nicht mehr Teil der App. Unabhängiger Vergleich für tests/state/match.test.js und
 * tests/run-logic.mjs, wird in Schritt 9 gelöscht. Der Rest der Datei ist unverändert.
 *
 * Zweck: Bedienung, Anzeige und Rückgängig auf dem iPhone ausprobieren.
 * Diese Datei speichert nichts und kennt kein Best of. In Phase 2 entsteht die getestete
 * Spiellogik in js/core/; danach wird der Spielbildschirm daran angebunden und diese Datei entfernt.
 *
 * Regeln (wie im Konzept): Straight In, Double Out. Bust bei Rest < 0, Rest 1 oder Rest 0 ohne Double.
 * Bei Bust zählt die Aufnahme 0 Punkte; nur tatsächlich geworfene Darts zählen.
 * Alle Funktionen sind rein: Sie verändern den übergebenen Zustand nie, sondern geben einen neuen zurück.
 */

import { parseSegment, points, BULLSEYE } from '../../js/ui/segments.js';

/**
 * @param {{start?: number, names?: string[], first?: number}} [opts]
 */
export function createGame({ start = 501, names = ['Du', 'Gast'], first = 0 } = {}) {
  const n = names.length;
  return {
    start,
    names: [...names],
    scores: Array(n).fill(start),
    points: Array(n).fill(0), // gewertete Punkte (für den Average)
    darts: Array(n).fill(0), // geworfene Darts (auch Bust-Darts)
    active: first >= 0 && first < n ? first : 0,
    current: [], // Darts der laufenden Aufnahme
    history: [], // abgeschlossene Aufnahmen
    winner: null,
  };
}

const sum = (codes) => codes.reduce((t, c) => t + points(c), 0);
const nextPlayer = (game) => (game.active + 1) % game.names.length;

/**
 * Erfasst einen Dart.
 * @returns {{game: object, event: {type: 'dart'|'turn'|'bust'|'win'|'ignored', turn?: object}}}
 */
export function throwDart(game, code) {
  const seg = parseSegment(code);
  if (!seg || game.winner !== null || game.current.length >= 3) return { game, event: { type: 'ignored' } };

  const a = game.active;
  const current = [...game.current, code];
  const total = sum(current);
  const rest = game.scores[a] - total;
  const turn = { player: a, darts: current, before: game.scores[a], total, bust: false, win: false };

  const scores = [...game.scores];
  const pts = [...game.points];
  const darts = [...game.darts];

  if (rest < 0 || rest === 1 || (rest === 0 && !seg.isDouble)) {
    turn.bust = true;
    darts[a] += current.length;
    return {
      game: { ...game, darts, current: [], history: [...game.history, turn], active: nextPlayer(game) },
      event: { type: 'bust', turn },
    };
  }

  if (rest === 0) {
    turn.win = true;
    scores[a] = 0;
    pts[a] += total;
    darts[a] += current.length;
    return {
      game: { ...game, scores, points: pts, darts, current: [], history: [...game.history, turn], winner: a },
      event: { type: 'win', turn },
    };
  }

  if (current.length === 3) {
    scores[a] = rest;
    pts[a] += total;
    darts[a] += 3;
    return {
      game: { ...game, scores, points: pts, darts, current: [], history: [...game.history, turn], active: nextPlayer(game) },
      event: { type: 'turn', turn },
    };
  }

  return { game: { ...game, current }, event: { type: 'dart' } };
}

/**
 * Rückgängig: entfernt den letzten Dart der laufenden Aufnahme. Ist sie leer, wird die vorige
 * abgeschlossene Aufnahme wieder geöffnet (auch über Spielerwechsel hinweg) und ihr letzter Dart entfernt.
 * @returns {{game: object, event: {type: 'dart'|'reopen'|'none', player?: number}}}
 */
export function undo(game) {
  if (game.current.length > 0) {
    return { game: { ...game, current: game.current.slice(0, -1) }, event: { type: 'dart' } };
  }
  const last = game.history.at(-1);
  if (!last) return { game, event: { type: 'none' } };

  const p = last.player;
  const scores = [...game.scores];
  const pts = [...game.points];
  const darts = [...game.darts];
  scores[p] = last.before;
  darts[p] -= last.darts.length;
  if (!last.bust) pts[p] -= last.total;

  return {
    game: {
      ...game,
      scores,
      points: pts,
      darts,
      active: p,
      winner: null,
      current: last.darts.slice(0, -1),
      history: game.history.slice(0, -1),
    },
    event: { type: 'reopen', player: p },
  };
}

/** Angezeigte Restpunktzahl: beim aktiven Spieler abzüglich der laufenden Aufnahme, nach dem Checkout 0. */
export function displayRest(game, i) {
  if (game.winner !== null || i !== game.active) return game.scores[i];
  return game.scores[i] - sum(game.current);
}

export function currentTotal(game) {
  return sum(game.current);
}

/** Letzte abgeschlossene Aufnahme eines Spielers oder null. */
export function lastTurn(game, i) {
  for (let k = game.history.length - 1; k >= 0; k--) if (game.history[k].player === i) return game.history[k];
  return null;
}

/** 3-Dart-Average = Punkte ÷ geworfene Darts × 3 (Konzept 8.5). null ohne Darts. */
export function average(game, i) {
  return game.darts[i] > 0 ? (game.points[i] / game.darts[i]) * 3 : null;
}

// ---------- Vereinfachter Checkout-Vorschlag (die vollständige Checkout-Tabelle folgt in Phase 2) ----------

const FINISH = ['D20', 'D16', 'D18', 'D12', 'D10', 'D8', 'D19', 'D17', 'D15', 'D14', 'D13', 'D11', 'D9', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', BULLSEYE];
const SETUP = [
  ...Array.from({ length: 20 }, (_, i) => `T${20 - i}`),
  'BULL',
  ...Array.from({ length: 20 }, (_, i) => `S${20 - i}`),
];

/**
 * Ein möglicher Finish-Weg für `rest` mit höchstens `dartsLeft` Darts, sonst [].
 * Bevorzugt wenige Darts, dann hohe Trebles und beliebte Doppel.
 */
export function suggestCheckout(rest, dartsLeft = 3) {
  if (!Number.isInteger(rest) || rest < 2 || rest > 170 || dartsLeft < 1) return [];
  for (const f of FINISH) if (points(f) === rest) return [f];
  if (dartsLeft >= 2) for (const a of SETUP) for (const f of FINISH) if (points(a) + points(f) === rest) return [a, f];
  if (dartsLeft >= 3)
    for (const a of SETUP) for (const b of SETUP) for (const f of FINISH) if (points(a) + points(b) + points(f) === rest) return [a, b, f];
  return [];
}
