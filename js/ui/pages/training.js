import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { emptyState, pageHeader } from '../components.js';

export const title = T.training.title;

export function render() {
  const t = T.training;
  return h(
    'div',
    { class: 'page' },
    pageHeader(t.title),
    emptyState({ iconName: 'stopwatch', title: t.emptyTitle, text: t.emptyText, phaseLabel: T.phase.spaeter }),
  );
}
