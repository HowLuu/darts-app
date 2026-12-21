/* Design-Vorschau: zeigt Farben, Schrift und Bausteine, damit das Design-System geprüft werden kann. */

import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { backLink, badge, button, card, emptyState, pageHeader, section, segmented } from '../components.js';

export const title = T.design.title;

const COLOR_VARS = [
  ['Hintergrund', '--c-bg'],
  ['Fläche', '--c-surface'],
  ['Fläche 2', '--c-surface-2'],
  ['Tastenfeld', '--c-surface-3'],
  ['Text', '--c-text'],
  ['Text 2', '--c-text-2'],
  ['Text 3', '--c-text-3'],
  ['Akzent', '--c-accent'],
  ['Akzent kräftig', '--c-accent-strong'],
  ['Akzent hell', '--c-accent-soft'],
  ['Checkout hell', '--c-checkout-bg'],
  ['Checkout Text', '--c-checkout-text'],
  ['Warnung', '--c-warn'],
  ['Fehler', '--c-danger'],
];

function swatch(label, cssVar) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
  return h(
    'div',
    { class: 'swatch' },
    h('div', { class: 'swatch__color', style: `background: var(${cssVar})` }),
    h('div', { class: 'swatch__meta' }, h('strong', null, label), `${cssVar} · ${value}`),
  );
}

export function render() {
  const t = T.design;
  return h(
    'div',
    { class: 'page page--push' },
    backLink(t.back, '#/einstellungen'),
    pageHeader(t.title, t.subtitle),

    section(t.colors, h('div', { class: 'swatches' }, ...COLOR_VARS.map(([label, cssVar]) => swatch(label, cssVar)))),

    section(
      t.typography,
      card(
        null,
        h(
          'div',
          { class: 'type-sample' },
          h('div', { class: 'type-sample__score' }, '501'),
          h('h1', null, 'Überschrift 1 – Average 52,4'),
          h('h2', null, 'Überschrift 2 – First 9 Average'),
          h('h3', null, 'Überschrift 3 – Checkout-Quote'),
          h('p', null, 'Fließtext: T20, S20, D20, Bull und Miss werden getrennt erfasst.'),
          h('p', { class: 'card__text' }, 'Sekundärer Text für Erklärungen und Hinweise.'),
        ),
      ),
    ),

    section(
      t.buttons,
      h(
        'div',
        { class: 'row-wrap' },
        button({ label: 'Primär', variant: 'primary' }),
        button({ label: 'Hell', variant: 'soft' }),
        button({ label: 'Sekundär', variant: 'secondary' }),
        button({ label: 'Dezent', variant: 'ghost' }),
        button({ label: 'Deaktiviert', variant: 'primary', disabled: true }),
      ),
      h('div', { class: 'stack', style: 'margin-top: var(--s-4)' }, button({ label: 'Große Hauptaktion', variant: 'primary', size: 'lg', block: true })),
    ),

    section(
      t.controls,
      segmented({ label: 'Beispiel', options: [[301, '301'], [501, '501']], value: 501 }),
      h(
        'div',
        { class: 'row-wrap', style: 'margin-top: var(--s-3)' },
        badge('Neutral'),
        badge('Akzent', 'accent'),
        badge('Checkout', 'checkout'),
        badge('Hinweis', 'warn'),
        badge('Fehler', 'danger'),
      ),
    ),

    section(
      t.cards,
      h(
        'div',
        { class: 'stack' },
        card({ title: t.sampleCard, text: t.sampleText }),
        emptyState({ iconName: 'target', title: 'Leerzustand', text: 'So erscheinen Bereiche, die noch keine Daten haben.', phaseLabel: T.phase.speicherung }),
      ),
    ),
  );
}
