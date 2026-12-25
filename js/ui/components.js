/* Wiederverwendbare UI-Bausteine im iOS-Stil. Die Stile stehen in css/components.css. */

import { h } from './dom.js';
import { icon } from './icons.js';

/**
 * Großer Seitentitel (wird beim Seitenwechsel fokussiert) und optionaler Untertitel.
 * Davor eine kleine Titelleiste, die beim Scrollen erscheint (wie bei iOS).
 */
export function pageHeader(title, subtitle) {
  return [
    h('div', { class: 'topbar', 'aria-hidden': 'true' }, h('span', { class: 'topbar__title' }, title)),
    h(
      'header',
      { class: 'page-header' },
      h('h1', { tabindex: '-1', 'data-page-title': '' }, title),
      subtitle ? h('p', { class: 'page-header__sub' }, subtitle) : null,
    ),
  ];
}

/** Zurück-Link für Unterseiten (z. B. „‹ Einstellungen“). */
export function backLink(label, href) {
  return h('a', { class: 'back-link', href }, icon('back', { size: 22 }), label);
}

/** Abschnitt mit kleiner Überschrift und optionaler Fußnote. */
export function section(title, ...content) {
  return h('section', { class: 'section' }, title ? h('h2', { class: 'section__title' }, title) : null, ...content);
}

export function sectionFoot(text) {
  return h('p', { class: 'section__foot' }, text);
}

/** Karte. */
export function card(options, ...children) {
  const { title, text, actions } = options ?? {};
  return h(
    'div',
    { class: 'card' },
    title ? h('h2', { class: 'card__title' }, title) : null,
    text ? h('p', { class: 'card__text' }, text) : null,
    ...children,
    actions ? h('div', { class: 'card__actions' }, actions) : null,
  );
}

export function badge(text, tone) {
  return h('span', { class: ['badge', tone ? `badge--${tone}` : ''].filter(Boolean).join(' ') }, text);
}

/** Leerzustand mit Icon, Titel, Text und optionalem Phasen-Hinweis. */
export function emptyState({ iconName = 'info', title, text, phaseLabel }) {
  return h(
    'div',
    { class: 'empty' },
    h('div', { class: 'empty__icon' }, icon(iconName, { size: 28 })),
    h('p', { class: 'empty__title' }, title),
    text ? h('p', { class: 'empty__text' }, text) : null,
    phaseLabel ? badge(phaseLabel) : null,
  );
}

/** Button oder Link in Button-Optik. variant: primary | soft | secondary | ghost */
export function button({ label, variant = 'secondary', size, href, onClick, disabled, block } = {}) {
  const classes = ['btn', `btn--${variant}`, size ? `btn--${size}` : '', block ? 'btn--block' : '']
    .filter(Boolean)
    .join(' ');
  if (href) return h('a', { class: classes, href }, label);
  return h('button', { class: classes, type: 'button', onClick, disabled }, label);
}

/**
 * Umschalter (iOS "Segmented Control").
 * @param {{label: string, options: Array<[string|number, string]>, value: any, onChange: Function, wrap?: boolean}} opts
 *   wrap: fünf Tasten je Zeile statt aller in einer Zeile
 * @returns {HTMLElement & {setValue: Function}}
 */
export function segmented({ label, options, value, onChange, wrap = false }) {
  const el = h('div', { class: `segmented${wrap ? ' segmented--wrap' : ''}`, role: 'radiogroup', 'aria-label': label });
  const buttons = options.map(([v, text]) =>
    h('button', { class: 'segmented__option', type: 'button', role: 'radio', 'data-value': String(v), onClick: () => select(v, true) }, text),
  );
  el.append(...buttons);

  function select(v, notify) {
    buttons.forEach((b, i) => b.setAttribute('aria-checked', String(options[i][0] === v)));
    if (notify) onChange?.(v);
  }
  select(value, false);
  el.setValue = (v) => select(v, false);
  return el;
}

/**
 * Listenzeile mit Schalter (iOS). Einsetzen mit list([{ element: switchRow(...) }]).
 * @returns {HTMLElement & {setValue: (on: boolean) => void}}
 */
export function switchRow({ label, hint, value, onChange }) {
  const el = h(
    'button',
    { class: 'list__row list__row--button', type: 'button', role: 'switch', 'aria-label': label, onClick: () => onChange(el.getAttribute('aria-checked') !== 'true') },
    h('span', { class: 'list__main' }, h('span', { class: 'list__label' }, label), hint ? h('span', { class: 'list__hint' }, hint) : null),
    h('span', { class: 'switch' }),
  );
  el.setValue = (on) => el.setAttribute('aria-checked', String(on));
  el.setValue(value);
  return el;
}

/** Gruppierte Liste: [{ label, hint, value, valueClass, key, href, onClick, badge }] oder fertige Zeilen [{ element }] */
export function list(rows) {
  const ul = h('ul', { class: 'list' });
  for (const row of rows) {
    if (row.element) {
      ul.append(h('li', null, row.element));
      continue;
    }
    const content = [
      h('span', { class: 'list__main' }, h('span', { class: 'list__label' }, row.label), row.hint ? h('span', { class: 'list__hint', 'data-hint': row.key ?? null }, row.hint) : null),
      row.badge ?? null,
      row.value !== undefined
        ? h('span', { class: ['list__value', row.valueClass ?? ''].join(' ').trim(), 'data-value': row.key ?? null }, row.value)
        : null,
      row.href ? h('span', { class: 'list__chevron' }, icon('chevron', { size: 18 })) : null,
    ];
    let rowEl;
    if (row.href) rowEl = h('a', { class: 'list__row', href: row.href }, ...content);
    else rowEl = h('div', { class: 'list__row' }, ...content);
    ul.append(h('li', null, rowEl));
  }
  return ul;
}

/** Liste mit Haken (z. B. geplante Funktionen). */
export function checklist(items) {
  return h('ul', { class: 'checklist' }, ...items.map((text) => h('li', null, icon('check', { size: 20 }), h('span', null, text))));
}
