import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { button, card, emptyState, pageHeader, section } from '../components.js';

export const title = T.start.title;

export function render() {
  const t = T.start;
  return h(
    'div',
    { class: 'page page--wide' },
    pageHeader(T.app.name),
    card(
      {
        actions: [
          button({ label: t.newGame, variant: 'primary', size: 'lg', block: true, href: '#/spielen' }),
          button({ label: t.quickGame, variant: 'soft', block: true, href: '#/spiel/501/2/0' }),
        ],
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
      section(t.pausedTitle, emptyState({ iconName: 'target', title: t.pausedEmpty, text: t.pausedText, phaseLabel: T.phase.speicherung })),
      section(t.recentTitle, emptyState({ iconName: 'chart', title: t.recentEmpty, text: t.recentText, phaseLabel: T.phase.speicherung })),
    ),
  );
}
