/* Karte zum offenen Spiel auf "Start" und "Neues Spiel". Reine Anzeige, alle Werte kommen aus getView(). */

import { fill, T } from '../../texts/de.js';
import { button, card } from '../components.js';
import { h } from '../dom.js';
import { formatText, playerName, starterText, turnText } from '../match-text.js';
import { resultPanel } from './result.js';

/** Die Meldung am Leg- und Matchende ist die der Ergebnisanzeige. */
export function openGameCard(view, { title, actionLabel }) {
  const active = view.players.findIndex((p) => p.id === view.activePlayerId);
  const stateText = view.phase !== 'playing' ? resultPanel(view).getAttribute('aria-label') : view.hasDarts ? turnText(active) : starterText(active);
  const el = card(
    {
      title,
      text: `${view.startScore} · ${formatText(view.format)} · ${fill(T.game.legName, { n: view.legNumber })}`,
      actions: button({ label: actionLabel, variant: 'primary', block: true, href: '#/spiel' }),
    },
    h(
      'ul',
      { class: 'open-game' },
      ...view.players.map((p, i) =>
        h(
          'li',
          { class: `open-game__player${i === active ? ' open-game__player--active' : ''}` },
          h('span', null, playerName(i)),
          h('span', null, `${T.game.legsShort} ${p.legsWon}`),
          h('span', null, `${T.spielen.openRest} `, h('strong', null, String(p.rest))),
        ),
      ),
    ),
    h('p', { class: 'open-game__state' }, stateText),
  );
  el.classList.add('card--open-game');
  return el;
}
