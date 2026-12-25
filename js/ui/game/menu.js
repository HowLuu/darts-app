/*
 * Menü des Spielbildschirms, liegt an der Stelle des Tastenfelds. Reine Anzeige: Was ein Tipp bewirkt, bestimmt der Aufrufer.
 */

import { T } from '../../texts/de.js';
import { button, list, switchRow } from '../components.js';
import { h } from '../dom.js';

/**
 * @param {{help: boolean, onHelp: (on: boolean) => void, onRestart: Function, onClose: Function}} opts
 * @returns {HTMLElement & {setHelp: (on: boolean) => void}}
 */
export function menuPanel({ help, onHelp, onRestart, onClose }) {
  const t = T.game;
  const helpRow = switchRow({ label: t.menuHelp, value: help, onChange: onHelp });
  // Die Korrektur selbst folgt in Schritt 7
  const correctRow = h(
    'button',
    { class: 'list__row list__row--button', type: 'button', disabled: true },
    h('span', { class: 'list__main' }, h('span', { class: 'list__label' }, t.menuCorrect), h('span', { class: 'list__hint' }, t.menuCorrectHint)),
  );
  const restartRow = h('button', { class: 'list__row list__row--button', type: 'button', onClick: onRestart }, h('span', { class: 'list__label' }, t.menuRestart));

  const el = h(
    'div',
    { class: 'pad__menu', role: 'group', 'aria-label': t.menu },
    list([{ element: helpRow }, { element: correctRow }, { element: restartRow }]),
    button({ label: t.menuClose, variant: 'secondary', block: true, onClick: onClose }),
  );
  el.setHelp = helpRow.setValue;
  return el;
}
