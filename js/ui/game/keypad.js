/*
 * Eingabetasten für einen Dart: Schnellwahl, Miss, Trefferart, Zahlen, Bull und Bullseye.
 * Benutzt vom Spielbildschirm und von der Korrektur. Meldet nur die gewählte Taste; was sie bewirkt, bestimmt der Aufrufer.
 */

import { getQuickPicks } from '../../state/quickpicks.js';
import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { BULL, BULLSEYE, MISS, segmentCode, segmentLabel, segmentShort } from '../segments.js';

const HIT_MS = 150; // Aufleuchten nach einem angenommenen Dart

/** Die Tasten Bull (25) und Bullseye (50), im Spiel und in der Schnellwahl-Einstellung gleich beschriftet. */
export function bullKeys(onHit) {
  const t = T.game;
  return [
    [BULL, 'bull', t.bull, '25'],
    [BULLSEYE, 'bullseye', t.bullseye, '50'],
  ].map(([code, key, label, value]) =>
    h('button', { class: 'key', type: 'button', 'data-key': key, 'aria-label': `${label} ${value}`, onClick: (e) => onHit(code, e.currentTarget) }, label, h('small', null, value)),
  );
}

/**
 * @param {{onHit: (code: string) => (boolean | void), lastKey: HTMLElement, canSelect?: () => boolean}} opts
 *   onHit: true, wenn der Dart zählt. Nur dann leuchtet die Taste kurz auf. lastKey: Taste rechts neben Bullseye. canSelect: false sperrt den Wechsel der Trefferart.
 * @returns {{el: HTMLElement, extraRow: HTMLElement, resetMult: Function, setEnabled: (on: boolean) => void, refreshQuickPicks: Function}}
 */
export function createKeypad({ onHit, lastKey, canSelect = () => true }) {
  const t = T.game;
  let mult = 1; // 1 = Single (Standard), 2 = Double, 3 = Triple – gilt nur für den nächsten Dart
  let enabled = true;

  const flashes = new Map(); // je Taste das letzte Aufleuchten, damit schnelle Eingaben sich nicht stören

  /**
   * Lässt eine Taste kurz grau aufleuchten, bei jedem Aufruf von vorn. Nur Farbe, keine Bewegung und kein Eingriff ins Layout.
   * Zum Ende hin geht sie zur eigenen Farbe zurück, damit ein zweiter Tipp auf dieselbe Taste wieder zu sehen ist.
   */
  function flash(key) {
    flashes.get(key)?.cancel();
    const style = getComputedStyle(key);
    const hit = { backgroundColor: style.getPropertyValue('--c-key-hit').trim(), color: style.getPropertyValue('--c-text').trim() };
    const own = { backgroundColor: style.backgroundColor, color: style.color };
    flashes.set(key, key.animate([hit, { ...hit, offset: 0.5 }, own], { duration: HIT_MS, id: 'hit' }));
  }

  /** Erst der Dart, dann die Farbe. Gesperrte Taste danach: Leg oder Match ist zu Ende, das Ergebnis hat Vorrang. */
  function press(code, key) {
    if (onHit(code) === true && !key.disabled) flash(key);
  }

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
    h('button', { class: 'key key--num', type: 'button', 'data-num': String(i + 1), onClick: (e) => press(segmentCode(i + 1, mult), e.currentTarget) }),
  );
  const numRow = h('div', { class: 'pad__row' }, ...numButtons);

  const extraRow = h(
    'div',
    { class: 'pad__row pad__row--extra' },
    ...bullKeys(press),
    lastKey,
  );
  const el = h('div', { class: 'pad' }, quickRow, multRow, numRow, extraRow);
  el.addEventListener('touchstart', () => {}, { passive: true }); // ohne ihn zeigt iOS :active oft nicht an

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
        h('button', { class: 'key key--quick', type: 'button', 'aria-label': segmentLabel(code), onClick: (e) => press(code, e.currentTarget) }, segmentShort(code)),
      ),
      h('button', { class: 'key key--miss', type: 'button', onClick: (e) => press(MISS, e.currentTarget) }, t.miss),
    );
    setEnabled(enabled);
  }

  refreshQuickPicks();
  setMult(1);
  return { el, extraRow, resetMult: () => setMult(1), setEnabled, refreshQuickPicks };
}
