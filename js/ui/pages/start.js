import { isRunning, matchStore } from '../../state/match.js';
import { storage } from '../../state/storage.js';
import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { button, card, emptyState, pageHeader, section } from '../components.js';
import { openGameCard } from '../game/open-game.js';

export const title = T.start.title;

/** Das offene Spiel, auch nach einem Neustart der App. Es öffnet sich nie von selbst (E9). */
function openGame(t) {
  const view = matchStore.getView();
  if (view) return openGameCard(view, { actionLabel: isRunning(view) ? t.resume : t.showResult });
  if (storage.getState().damaged) return emptyState({ iconName: 'info', title: t.damagedTitle, text: t.damagedText });
  return emptyState({ iconName: 'target', title: t.pausedEmpty, text: t.pausedText });
}

export function render() {
  const t = T.start;
  return h(
    'div',
    { class: 'page page--wide' },
    pageHeader(T.app.name),
    card(
      {
        actions: [button({ label: t.newGame, variant: 'primary', size: 'lg', block: true, href: '#/spielen' })],
      },
      h(
        'div',
        { class: 'hero__head' },
        h('span', { class: 'hero__icon' }, icon('target', { size: 28 })),
        h('span', null, h('h2', { class: 'card__title' }, t.heroTitle), h('p', { class: 'card__text' }, t.heroText)),
      ),
    ),
    h(
      'div',
      { class: 'grid-2' },
      section(t.pausedTitle, openGame(t)),
      section(t.recentTitle, emptyState({ iconName: 'chart', title: t.recentEmpty, text: t.recentText, phaseLabel: T.phase.speicherung })),
    ),
  );
}
