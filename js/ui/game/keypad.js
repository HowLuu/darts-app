/*
 * Eingabetasten für einen Dart: Schnellwahl, Miss, Trefferart, Zahlen, Bull und Bullseye.
 * Benutzt vom Spielbildschirm und von der Korrektur. Meldet nur die gewählte Taste; was sie bewirkt, bestimmt der Aufrufer.
 */

import { getQuickPicks } from '../../state/quickpicks.js';
import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { BULL, BULLSEYE, MISS, segmentCode, segmentLabel, segmentShort } from '../segments.js';

/** Die Tasten Bull (25) und Bullseye (50), im Spiel und in der Schnellwahl-Einstellung gleich beschriftet. */
export function bullKeys(onHit) {
  const t = T.game;
  return [
    [BULL, 'bull', t.bull, '25'],
    [BULLSEYE, 'bullseye', t.bullseye, '50'],
  ].map(([code, key, label, value]) =>
    h('button', { class: 'key', type: 'button', 'data-key': key, 'aria-label': `${label} ${value}`, onClick: () => onHit(code) }, label, h('small', null, value)),
  );
}

/**
 * @param {{onHit: (code: string) => void, lastKey: HTMLElement, canSelect?: () => boolean}} opts
 *   lastKey: Taste rechts neben Bullseye. canSelect: false sperrt den Wechsel der Trefferart.
 * @returns {{el: HTMLElement, extraRow: HTMLElement, resetMult: Function, setEnabled: (on: boolean) => void, refreshQuickPicks: Function}}
 */
export function createKeypad({ onHit, lastKey, canSelect = () => true }) {
  const t = T.game;
  let mult = 1; // 1 = Single (Standard), 2 = Double, 3 = Triple – gilt nur für den nächsten Dart
  let enabled = true;

  const quickRow = h('div', { class: 'pad__row' });

  const multButtons = [
    [1, t.single],
    [2, t.double],
    [3, t.triple],
  ].map(([m, label]) =>
    h('button', { class: 'key key--mult', type: 'button', role: 'radio', 'data-mult': String(m), onClick: () => canSelect() && setMult(mult === m ? 1 : m) }, label),
  );
  const multRow = h('div', { class: 'pad__row pad__row--mult', role: 'radiogroup', 'aria-label': t.multLabel }, ...multButtons);

  const numButtons = Array.from({ length: 20 }, (_, i) =>
    h('button', { class: 'key key--num', type: 'button', 'data-num': String(i + 1), onClick: () => onHit(segmentCode(i + 1, mult)) }),
  );
  const numRow = h('div', { class: 'pad__row' }, ...numButtons);

  const extraRow = h(
    'div',
    { class: 'pad__row pad__row--extra' },
    ...bullKeys(onHit),
    lastKey,
  );
  const el = h('div', { class: 'pad' }, quickRow, multRow, numRow, extraRow);

  /** Beschriftung S1–S20 / D1–D20 / T1–T20 folgt der Trefferart. */
  function setMult(m) {
    mult = m;
    multButtons.forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.mult) === mult)));
    numButtons.forEach((b, i) => (b.textContent = segmentCode(i + 1, mult)));
  }

  /** Sperrt oder öffnet alle Tasten außer lastKey. */
  function setEnabled(on) {
    enabled = on;
    el.querySelectorAll('.key').forEach((b) => b !== lastKey && (b.disabled = !on));
  }

  function refreshQuickPicks() {
    quickRow.replaceChildren(
      ...getQuickPicks().map((code) =>
        h('button', { class: 'key key--quick', type: 'button', 'aria-label': segmentLabel(code), onClick: () => onHit(code) }, segmentShort(code)),
      ),
      h('button', { class: 'key key--miss', type: 'button', onClick: () => onHit(MISS) }, t.miss),
    );
    setEnabled(enabled);
  }

  refreshQuickPicks();
  setMult(1);
  return { el, extraRow, resetMult: () => setMult(1), setEnabled, refreshQuickPicks };
}
