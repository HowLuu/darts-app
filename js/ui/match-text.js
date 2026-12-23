/* Texte zu einem Spiel, die mehrere Seiten brauchen: Spielernamen, wer am Zug ist, Spielformat. */

import { FORMAT } from '../state/match-setup.js';
import { fill, T } from '../texts/de.js';

/** Anzeigename des Spielers nach seiner Position (Profile folgen in Phase 4). */
export const playerName = (index) => T.game.names[index] ?? '';

/** "Du bist dran." oder "Gast ist dran." */
export const turnText = (index) => (index === 0 ? T.game.nextYou : fill(T.game.next, { name: playerName(index) }));

/** "Du beginnst." oder "Gast beginnt." */
export const starterText = (index) => (index === 0 ? T.game.helloYou : fill(T.game.hello, { name: playerName(index) }));

/** "Best of 3", "1 Leg" oder "3 Legs" */
export function formatText({ type, legs }) {
  if (type === FORMAT.bestOf) return `${T.spielen.bestOf} ${legs}`;
  return fill(legs === 1 ? T.spielen.oneLeg : T.spielen.manyLegs, { n: legs });
}
