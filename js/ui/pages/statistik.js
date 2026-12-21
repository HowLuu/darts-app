import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { checklist, emptyState, pageHeader, section } from '../components.js';

export const title = T.statistik.title;

export function render() {
  const t = T.statistik;
  return h(
    'div',
    { class: 'page' },
    pageHeader(t.title),
    emptyState({ iconName: 'chart', title: t.emptyTitle, text: t.emptyText, phaseLabel: T.phase.statistik }),
    section(t.willShowTitle, checklist(t.willShow)),
  );
}
