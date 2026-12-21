/* Einstellungen › Erscheinungsbild: vier Designs mit kleiner Vorschau, Antippen wechselt sofort. */

import { DEFAULT_THEME, getTheme, resetTheme, setTheme, subscribeTheme, THEME_IDS } from '../../state/theme.js';
import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { backLink, button, pageHeader, section, sectionFoot } from '../components.js';

export const title = T.erscheinungsbild.title;

/** Mini-Spielbildschirm in den echten Farben des Designs (data-theme, siehe css/variables.css). */
function miniPreview(id) {
  const key = (mod) => h('span', { class: `theme-mini__key${mod ? ` theme-mini__key--${mod}` : ''}` });
  return h(
    'span',
    { class: 'theme-mini', 'data-theme': id, 'aria-hidden': 'true' },
    h(
      'span',
      { class: 'theme-mini__players' },
      h('span', { class: 'theme-mini__player theme-mini__player--active' }, '170'),
      h('span', { class: 'theme-mini__player' }, '301'),
    ),
    h('span', { class: 'theme-mini__checkout' }),
    h('span', { class: 'theme-mini__keys' }, key('on'), key('soft'), key()),
  );
}

export function render(ctx) {
  const t = T.erscheinungsbild;

  const options = THEME_IDS.map((id) =>
    h(
      'button',
      { class: 'theme-option', type: 'button', role: 'radio', 'data-theme-id': id, onClick: () => setTheme(id) },
      miniPreview(id),
      h(
        'span',
        { class: 'theme-option__meta' },
        h('span', null, h('span', { class: 'theme-option__name' }, t.names[id]), h('span', { class: 'theme-option__hint' }, t.hints[id])),
        h('span', { class: 'theme-option__check' }, icon('check', { size: 16 })),
      ),
    ),
  );
  const resetBtn = button({ label: t.reset, variant: 'ghost', block: true, onClick: () => resetTheme() });

  function refresh() {
    options.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeId === getTheme())));
    resetBtn.disabled = getTheme() === DEFAULT_THEME;
  }
  ctx.onCleanup(subscribeTheme(refresh));
  refresh();

  return h(
    'div',
    { class: 'page page--push' },
    backLink(t.back, '#/einstellungen'),
    pageHeader(t.title, t.intro),
    section(t.choose, h('div', { class: 'themes', role: 'radiogroup', 'aria-label': t.choose }, ...options), sectionFoot(t.note)),
    h('div', { style: 'margin-top: var(--s-3)' }, resetBtn),
  );
}
