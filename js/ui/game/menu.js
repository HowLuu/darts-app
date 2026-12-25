/*
 * Menü des Spielbildschirms, liegt an der Stelle des Tastenfelds. Reine Anzeige: Was ein Tipp bewirkt, bestimmt der Aufrufer.
 */

import { T } from '../../texts/de.js';
import { button, list, switchRow } from '../components.js';
import { h } from '../dom.js';

/**
 * @param {{help: boolean, onHelp: (on: boolean) => void, onCorrect: Function, onRestart: Function, onClose: Function}} opts
 * @returns {HTMLElement & {setHelp: (on: boolean) => void, setCorrect: (on: boolean) => void}}
 *   setCorrect(false): Es gibt noch keinen Dart zum Korrigieren.
 */
export function menuPanel({ help, onHelp, onCorrect, onRestart, onClose }) {
  const t = T.game;
  const helpRow = switchRow({ label: t.menuHelp, value: help, onChange: onHelp });
  const correctHint = h('span', { class: 'list__hint' });
  const correctRow = h(
    'button',
    { class: 'list__row list__row--button', type: 'button', onClick: onCorrect },
    h('span', { class: 'list__main' }, h('span', { class: 'list__label' }, t.menuCorrect), correctHint),
  );
  const restartRow = h('button', { class: 'list__row list__row--button', type: 'button', onClick: onRestart }, h('span', { class: 'list__label' }, t.menuRestart));

  const el = h(
    'div',
    { class: 'pad__menu', role: 'group', 'aria-label': t.menu },
    list([{ element: helpRow }, { element: correctRow }, { element: restartRow }]),
    button({ label: t.menuClose, variant: 'secondary', block: true, onClick: onClose }),
  );
  el.setHelp = helpRow.setValue;
  el.setCorrect = (on) => {
    correctRow.disabled = !on;
    correctHint.textContent = on ? t.menuCorrectHint : t.menuCorrectNone;
  };
  el.setCorrect(true);
  return el;
}
