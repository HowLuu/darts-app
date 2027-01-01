/*
 * Menü des Spielbildschirms, liegt an der Stelle des Tastenfelds. Reine Anzeige: Was ein Tipp bewirkt, bestimmt der Aufrufer.
 */

import { T } from '../../texts/de.js';
import { button, list, switchRow } from '../components.js';
import { h } from '../dom.js';

/**
 * @param {{help: boolean, onHelp: (on: boolean) => void, onCorrect: Function, onRestart: Function, onAbort: Function, onClose: Function}} opts
 * @returns {HTMLElement & {setHelp: (on: boolean) => void, setCorrect: (on: boolean) => void, setAbort: (on: boolean) => void}}
 *   setCorrect(false): Es gibt noch keinen Dart zum Korrigieren. setAbort(false): Das Match ist schon zu Ende.
 */
export function menuPanel({ help, onHelp, onCorrect, onRestart, onAbort, onClose }) {
  const t = T.game;
  const helpRow = switchRow({ label: t.menuHelp, value: help, onChange: onHelp });
  const correctHint = h('span', { class: 'list__hint' });
  const correctRow = h(
    'button',
    { class: 'list__row list__row--button', type: 'button', onClick: onCorrect },
    h('span', { class: 'list__main' }, h('span', { class: 'list__label' }, t.menuCorrect), correctHint),
  );
  const plainRow = (label, onClick) => h('button', { class: 'list__row list__row--button', type: 'button', onClick }, h('span', { class: 'list__label' }, label));
  const abortRow = plainRow(t.menuAbort, onAbort);

  const el = h(
    'div',
    { class: 'pad__menu', role: 'group', 'aria-label': t.menu },
    list([{ element: helpRow }, { element: correctRow }, { element: plainRow(t.menuRestart, onRestart) }, { element: abortRow }]),
    button({ label: t.menuClose, variant: 'secondary', block: true, onClick: onClose }),
  );
  el.setHelp = helpRow.setValue;
  el.setCorrect = (on) => {
    correctRow.disabled = !on;
    correctHint.textContent = on ? t.menuCorrectHint : t.menuCorrectNone;
  };
  el.setCorrect(true);
  el.setAbort = (on) => (abortRow.parentNode.hidden = !on);
  return el;
}
