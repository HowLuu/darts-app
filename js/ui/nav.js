/* Hauptnavigation: Tab-Leiste (iPhone, iPad hochkant) bzw. Seitenleiste (iPad quer, PC). Ein Element, nur die Darstellung wechselt (css/layout.css). */

import { NAV_ITEMS, PARENT_ROUTE } from '../config.js';
import { T } from '../texts/de.js';
import { h } from './dom.js';
import { icon } from './icons.js';

/** Baut die Navigation in das vorhandene <nav>-Element. */
export function renderNav(navEl) {
  navEl.setAttribute('aria-label', T.nav.label);

  const brand = h(
    'div',
    { class: 'nav__brand' },
    h('img', { class: 'nav__brand-icon', src: 'assets/icons/icon-192.png', alt: '', width: '36', height: '36' }),
    h('span', null, T.app.name),
  );

  const items = NAV_ITEMS.map((item) =>
    h(
      'li',
      { class: 'nav__item' },
      h(
        'a',
        { class: 'nav__link', href: `#/${item.id}`, 'data-route': item.id },
        h('span', { class: 'nav__icon-wrap' }, icon(item.icon, { size: 24 })),
        h('span', { class: 'nav__label' }, T.nav[item.id]),
      ),
    ),
  );

  navEl.replaceChildren(brand, h('ul', { class: 'nav__list' }, ...items));
}

/** Markiert den aktiven Punkt (aria-current), für unbekannte oder Unterseiten ohne Eintrag keinen. */
export function setActiveNav(navEl, routeId) {
  const activeId = PARENT_ROUTE[routeId] ?? routeId; // Unterseiten markieren ihren Hauptbereich
  for (const link of navEl.querySelectorAll('.nav__link')) {
    if (link.dataset.route === activeId) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
