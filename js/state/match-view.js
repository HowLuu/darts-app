/*
 * Anzeigewerte des laufenden Spiels (Phase 3). Reine Funktion: liest den Spielstand und verändert ihn nie.
 * Alle Werte kommen aus dem Kern (replay, liveTotals, suggestRoute); hier werden sie nur zusammengestellt.
 */

import { CHECKOUT_ENTRIES, suggestRoute } from '../core/checkout.js';
import { liveTotals } from '../core/stats.js';
import { replay, startNextLeg } from '../core/x01.js';

/** Höchster Rest in der Checkout-Tabelle des Kerns. */
const HIGHEST_CHECKOUT = Math.max(...CHECKOUT_ENTRIES.map((e) => e.rest));

const segments = (turn) => turn.darts.map((d) => d.segmentKey);

/** Letzte abgeschlossene Aufnahme des Spielers im aktuellen Leg. Zu Beginn eines neuen Legs gibt es keine. */
const closedTurn = (view, playerId) => view.leg.turns.filter((t) => t.playerId === playerId && t !== view.currentTurn).at(-1);

function lastTurn(view, playerId) {
  const turn = closedTurn(view, playerId);
  return turn ? { darts: segments(turn), points: turn.points, bust: turn.status === 'bust', checkout: turn.status === 'checkout' } : null;
}

/** Wer das nächste Leg beginnt. Der Kern startet es dafür auf einer Arbeitskopie, die danach verworfen wird. */
function nextStarterId(match, view) {
  if (view.phase !== 'legFinished') return null;
  const trialEnv = { now: () => match.session.updatedAt, id: () => 'trial' };
  return replay(startNextLeg(match, trialEnv).state).activePlayerId;
}

/** Checkout-Weg für den Spieler am Zug: noch zu treffende Felder, [] ohne Finish. */
function checkoutRoute(view) {
  if (view.activePlayerId === null) return [];
  const turn = view.currentTurn;
  return turn ? suggestRoute(turn.restBefore, segments(turn)) : suggestRoute(view.rests[view.activePlayerId]);
}

/**
 * phase: playing, legFinished (wartet auf "Nächstes Leg") oder matchFinished.
 * checkoutInRange: Checkout-Hilfe anzeigen. Ist checkout dabei leer, geht es mit den restlichen Darts nicht.
 * turnId und players[].lastTurnId: Kennung der Aufnahme für die Korrektur oder null.
 * players[].average und .darts gelten für das Match, players[].leg für das aktuelle Leg (ungerundet, null ohne Darts).
 */
export function buildMatchView(match) {
  const view = replay(match);
  const { players, settings } = match.session;
  return {
    phase: view.phase,
    startScore: settings.startScore,
    format: { ...settings.format },
    legNumber: view.leg.number,
    activePlayerId: view.activePlayerId,
    legWinnerId: view.leg.winnerId,
    nextStarterId: nextStarterId(match, view),
    result: view.result,
    hasDarts: view.legs.some((l) => l.turns.length > 0),
    turn: { darts: view.currentTurn ? segments(view.currentTurn) : [], points: view.currentTurn?.points ?? 0 },
    turnId: view.currentTurn?.id ?? null,
    checkout: checkoutRoute(view),
    checkoutInRange: view.activePlayerId !== null && view.rests[view.activePlayerId] <= HIGHEST_CHECKOUT,
    players: players.map(({ playerId }) => {
      const { darts, average } = liveTotals(match, playerId);
      const leg = liveTotals(match, playerId, view.leg.id);
      return {
        id: playerId,
        rest: view.rests[playerId],
        legsWon: view.legsWon[playerId],
        darts,
        average,
        leg: { darts: leg.darts, average: leg.average },
        lastTurn: lastTurn(view, playerId),
        lastTurnId: closedTurn(view, playerId)?.id ?? null,
      };
    }),
  };
}
