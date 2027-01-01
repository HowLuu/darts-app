/* Texte zu einem Spiel, die mehrere Dateien brauchen: Spielernamen, wer am Zug ist, Sieger, Average, Spielformat. */

import { FORMAT } from '../state/match-setup.js';
import { fill, T } from '../texts/de.js';

/** Anzeigename des Spielers nach seiner Position (Profile folgen in Phase 4). */
export const playerName = (index) => T.game.names[index] ?? '';

/** "Du bist dran." oder "Gast ist dran." */
export const turnText = (index) => (index === 0 ? T.game.nextYou : fill(T.game.next, { name: playerName(index) }));

/** "Du beginnst." oder "Gast beginnt." */
export const starterText = (index) => (index === 0 ? T.game.helloYou : fill(T.game.hello, { name: playerName(index) }));

/** "Du gewinnst Leg 2" oder "Gast gewinnt Leg 2" */
export const legWonText = (index, n) => fill(index === 0 ? T.game.legWonYou : T.game.legWon, { name: playerName(index), n });

/** "Du gewinnst das Match" oder "Gast gewinnt das Match" */
export const matchWonText = (index) => fill(index === 0 ? T.game.matchWonYou : T.game.matchWon, { name: playerName(index) });

/** "Du beginnst das nächste Leg." oder "Gast beginnt das nächste Leg." */
export const nextStarterText = (index) => fill(index === 0 ? T.game.nextStarterYou : T.game.nextStarter, { name: playerName(index) });

/** Average mit zwei Nachkommastellen, ohne Darts "–" */
export const averageText = (value) => (value === null ? '–' : value.toFixed(2).replace('.', ','));

/** Zeitpunkt in der Zeitzone des Geräts: "31.12., 14:05" */
export function timeText(iso) {
  const at = new Date(iso);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(at.getDate())}.${two(at.getMonth() + 1)}., ${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** "Best of 3", "1 Leg" oder "3 Legs" */
export function formatText({ type, legs }) {
  if (type === FORMAT.bestOf) return `${T.spielen.bestOf} ${legs}`;
  return fill(legs === 1 ? T.spielen.oneLeg : T.spielen.manyLegs, { n: legs });
}
