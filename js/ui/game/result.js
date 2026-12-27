/*
 * Ergebnis am Leg- und Matchende. Reine Anzeige: Alle Werte kommen aus getView() (js/state/match-view.js).
 * Nach einem Leg stehen hier die Werte dieses Legs, am Matchende die des ganzen Matches.
 * Wer gewonnen hat, ob es unentschieden steht und wer als Nächster beginnt, entscheidet allein der Kern.
 */

import { fill, T } from '../../texts/de.js';
import { h } from '../dom.js';
import { averageText, legWonText, matchWonText, nextStarterText, playerName } from '../match-text.js';

export function resultPanel(view) {
  const t = T.game;
  const { format, legNumber, players, result } = view;
  const solo = players.length === 1;
  const indexOf = (playerId) => players.findIndex((p) => p.id === playerId);

  const legText = solo ? fill(t.legDone, { n: legNumber }) : legWonText(indexOf(view.legWinnerId), legNumber);
  let title = legText;
  let sub = solo ? '' : nextStarterText(indexOf(view.nextStarterId));
  if (result) {
    title = { win: () => matchWonText(indexOf(result.winnerId)), draw: () => t.matchDraw, solo: () => t.matchSolo }[result.type]();
    sub = legText;
  }
  const score = solo ? fill(t.soloScore, { won: players[0].legsWon, legs: format.legs }) : players.map((p) => p.legsWon).join(' : ');

  const row = (label, value) => h('tr', null, h('th', { scope: 'row' }, label), ...players.map((p, i) => h('td', null, value(p, i))));
  const names = (label) => (solo ? null : row(label, (p, i) => playerName(i)));
  const rows = result
    ? [
        names(t.match),
        row(t.matchAverage, (p) => averageText(p.average)),
        row(t.matchDarts, (p) => String(p.darts)),
        h('tr', null, h('th', { scope: 'row' }, t.legsPlayed), h('td', { colspan: String(players.length) }, String(legNumber))),
      ]
    : [
        names(fill(t.legName, { n: legNumber })),
        row(t.average, (p) => averageText(p.leg.average)),
        row(t.dartsShort, (p) => String(p.leg.darts)),
      ];
  return h(
    'div',
    { class: 'result', role: 'group', 'aria-label': title },
    h('strong', { class: 'result__title' }, title),
    h('div', { class: 'result__score' }, score),
    sub ? h('p', { class: 'result__sub' }, sub) : null,
    h('table', { class: 'result__table' }, ...rows),
  );
}
