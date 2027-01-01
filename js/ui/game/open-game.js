/*
 * Offene Spiele auf "Start" und "Neues Spiel". Reine Anzeige: Die Karte zum zuletzt gespielten bekommt ihre Werte aus getView(),
 * die Zeilen der weiteren aus storage.getOpenGames().
 */

import { fill, T } from '../../texts/de.js';
import { button, card, list } from '../components.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { formatText, playerName, starterText, timeText, turnText } from '../match-text.js';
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

/** Weitere offene Spiele als Zeilen. Ein Tipp ruft onOpen(Kennung) auf. Ein nicht lesbares Spiel ist nur genannt. */
export function openGameRows(games, onOpen) {
  const t = T.start;
  return list(
    games.map(({ id, damaged, playedAt, startScore, format, players }) => {
      const name = format ? `${startScore} · ${formatText(format)}` : null;
      const when = Number.isNaN(Date.parse(playedAt)) ? null : timeText(playedAt);
      const hint = [damaged ? name : players === 1 ? T.spielen.solo : T.spielen.two, when, damaged ? t.damagedKept : null].filter(Boolean).join(' · ');
      const main = h('span', { class: 'list__main' }, h('span', { class: 'list__label' }, damaged ? t.damagedTitle : name), h('span', { class: 'list__hint' }, hint));
      if (damaged) return { element: h('div', { class: 'list__row', 'data-damaged': id }, main) };
      return { element: h('button', { class: 'list__row list__row--button', type: 'button', 'data-game': id, onClick: () => onOpen(id) }, main, h('span', { class: 'list__chevron' }, icon('chevron', { size: 18 }))) };
    }),
  );
}
