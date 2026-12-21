/* Einstellungen › Schnellwahl: vier frei wählbare Treffer, "Miss" ist fest. */

import { getQuickPicks, QUICK_PICK_COUNT, resetQuickPicks, setQuickPick, subscribeQuickPicks } from '../../state/quickpicks.js';
import { fill, T } from '../../texts/de.js';
import { h } from '../dom.js';
import { BULL, BULLSEYE, segmentCode, segmentLabel } from '../segments.js';
import { backLink, button, pageHeader, section, sectionFoot, segmented } from '../components.js';

export const title = T.schnellwahl.title;

export function render(ctx) {
  const t = T.schnellwahl;
  let selected = 0;
  let mult = 1;

  // Vorschau der fünf Tasten wie im Spiel; die ersten vier sind wählbar
  const slotButtons = Array.from({ length: QUICK_PICK_COUNT }, (_, i) =>
    h('button', { class: 'key key--quick', type: 'button', 'data-slot': String(i), onClick: () => select(i) }),
  );
  const preview = h(
    'div',
    { class: 'qp-preview' },
    ...slotButtons,
    h('span', { class: 'key key--miss qp-fixed', 'aria-label': `${T.game.miss}, ${t.fixed}` }, T.game.miss, h('small', null, t.fixed)),
  );
  const pickFor = h('p', { class: 'section__foot', style: 'font-size: var(--fs-sm); color: var(--c-text-2)' });

  // Auswahl: Trefferart + Zahlen (Beschriftung passt sich an: S1–S20, D1–D20, T1–T20)
  const numButtons = Array.from({ length: 20 }, (_, i) =>
    h('button', { class: 'key key--num', type: 'button', onClick: () => assign(segmentCode(i + 1, mult)) }),
  );
  const multControl = segmented({
    label: T.game.multLabel,
    options: [[1, T.game.single], [2, T.game.double], [3, T.game.triple]],
    value: mult,
    onChange: (m) => {
      mult = m;
      refresh();
    },
  });
  const picker = h(
    'div',
    { class: 'qp-picker' },
    multControl,
    h('div', { class: 'pad__row' }, ...numButtons),
    h(
      'div',
      { class: 'pad__row pad__row--two' },
      h('button', { class: 'key', type: 'button', onClick: () => assign(BULL) }, t.bull),
      h('button', { class: 'key', type: 'button', onClick: () => assign(BULLSEYE) }, t.bullseye),
    ),
    button({ label: t.reset, variant: 'ghost', block: true, onClick: () => { selected = 0; resetQuickPicks(); } }),
  );

  function select(i) {
    selected = i;
    refresh();
  }

  function assign(code) {
    setQuickPick(selected, code);
    selected = (selected + 1) % QUICK_PICK_COUNT;
    mult = 1;
    multControl.setValue(1);
    refresh();
  }

  function refresh() {
    const keys = getQuickPicks();
    slotButtons.forEach((b, i) => {
      b.textContent = segmentLabel(keys[i]);
      b.setAttribute('aria-pressed', String(i === selected));
      b.setAttribute('aria-label', `${t.key} ${i + 1}: ${segmentLabel(keys[i])}`);
    });
    numButtons.forEach((b, i) => {
      b.textContent = segmentCode(i + 1, mult);
    });
    pickFor.textContent = fill(t.pickFor, { n: selected + 1 });
  }

  ctx.onCleanup(subscribeQuickPicks(refresh));
  refresh();

  return h(
    'div',
    { class: 'page page--push' },
    backLink(t.back, '#/einstellungen'),
    pageHeader(t.title, t.intro),
    section(t.keysTitle, preview, pickFor),
    h('div', { style: 'margin-top: var(--s-3)' }, picker),
    sectionFoot(t.note),
  );
}
