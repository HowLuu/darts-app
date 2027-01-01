/*
 * Anzeigewerte des laufenden Spiels (Phase 3). Reine Funktion: liest den Spielstand und verändert ihn nie.
 * Alle Werte kommen aus dem Kern (replay, liveTotals, suggestRoute, suggestSetup); hier werden sie nur zusammengestellt.
 */

import { HIGHEST_CHECKOUT, suggestRoute, suggestSetup } from '../core/checkout.js';
import { STATUS } from '../core/model.js';
import { liveTotals } from '../core/stats.js';
import { DARTS_PER_TURN, replay, startNextLeg } from '../core/x01.js';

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

/** Setup für den Spieler am Zug, wenn die restlichen Darts der Aufnahme für keinen Checkout reichen, sonst null. */
function setupRoute(view) {
  if (view.activePlayerId === null) return null;
  return suggestSetup(view.rests[view.activePlayerId], DARTS_PER_TURN - (view.currentTurn?.darts.length ?? 0));
}

/**
 * phase: playing, legFinished (wartet auf "Nächstes Leg") oder matchFinished. paused: verlassen, nimmt keine Darts an.
 * checkoutInRange: Checkout-Hilfe anzeigen. checkout ist der Weg zum Checkout. Ist er leer, nennt setup die Felder für
 * eine gute nächste Aufnahme. Fehlt auch das, gibt es keinen Vorschlag.
 * turnId und players[].lastTurnId: Kennung der Aufnahme für die Korrektur oder null.
 * players[].average und .darts gelten für das Match (Ergebnis am Matchende), players[].leg für das aktuelle Leg
 * (Spielerkarte, Ergebnis am Leg-Ende). Ungerundet, null ohne Darts. legNumber ist am Matchende die Zahl der gespielten Legs.
 */
export function buildMatchView(match) {
  const view = replay(match);
  const { players, settings } = match.session;
  return {
    phase: view.phase,
    paused: match.session.status === STATUS.paused,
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
    setup: setupRoute(view),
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
