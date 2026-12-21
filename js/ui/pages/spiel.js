/*
 * Spielbildschirm (Vollbild, ohne Tab-Leiste, ohne Scrollen).
 *
 * Phase 1b: Bedienbare VORSCHAU mit vorläufiger Rechenlogik (js/preview/x01-preview.js).
 * Es wird nichts gespeichert. In Phase 2/3 wird derselbe Bildschirm an die getestete Spiellogik angebunden.
 *
 * Adresse: #/spiel/<Startwert>/<Spielerzahl>/<erster Spieler>, z. B. #/spiel/501/2/0
 */

import * as X01 from '../../preview/x01-preview.js';
import { getQuickPicks, subscribeQuickPicks } from '../../state/quickpicks.js';
import { fill, T } from '../../texts/de.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { BULL, BULLSEYE, MISS, points, segmentCode, segmentLabel, segmentShort } from '../segments.js';

export const title = T.game.title;

const fmtAvg = (v) => (v === null ? '–' : v.toFixed(1).replace('.', ','));

/** Liest Startwert, Spielerzahl und ersten Spieler aus der Adresse; ungültige Werte → Standard. */
export function parseGameParams(rest = []) {
  const start = [301, 501].includes(Number(rest[0])) ? Number(rest[0]) : 501;
  const players = Number(rest[1]) === 1 ? 1 : 2;
  const first = players === 2 && Number(rest[2]) === 1 ? 1 : 0;
  return { start, players, first };
}

export function render(ctx) {
  const t = T.game;
  const params = parseGameParams(ctx.rest);
  const names = params.players === 1 ? ['Du'] : ['Du', 'Gast'];
  const newGame = () => X01.createGame({ start: params.start, names, first: params.first });

  let game = newGame();
  let mult = 1; // 1 = Single (Standard), 2 = Double, 3 = Triple – gilt nur für den nächsten Dart
  let status = { text: fill(t.hello, { name: names[params.first] }), bad: false };

  // ---------- Kopfzeile ----------
  const bar = h(
    'div',
    { class: 'game__bar' },
    h('a', { class: 'game__bar-btn', href: '#/spielen' }, icon('close', { size: 20 }), t.quit),
    h('span', { class: 'game__title' }, `${params.start} · ${t.preview}`),
    h('button', { class: 'game__bar-btn', type: 'button', onClick: () => restart() }, t.restart),
  );
  // Seitentitel für Screenreader und Fokus beim Seitenwechsel (unsichtbar)
  const heading = h('h1', { class: 'visually-hidden', tabindex: '-1', 'data-page-title': '' }, t.title);

  // ---------- Spielerkarten ----------
  const playersEl = h('div', { class: `game__players${names.length === 1 ? ' game__players--solo' : ''}` });

  function playerCard(i) {
    const active = i === game.active && game.winner === null;
    const winner = game.winner === i;
    const last = X01.lastTurn(game, i);
    const lastClass = ['pcard__last', last?.bust ? 'pcard__last--bust' : '', last?.win ? 'pcard__last--win' : ''].filter(Boolean).join(' ');
    return h(
      'div',
      { class: `pcard${active || winner ? ' pcard--active' : ''}`, 'data-player': String(i) },
      h('div', { class: 'pcard__head' }, h('span', { class: 'pcard__name' }, names[i]), h('span', null, `${t.legsShort} ${winner ? 1 : 0}`)),
      h('div', { class: 'pcard__rest', 'data-rest': '' }, String(X01.displayRest(game, i))),
      h('div', { class: 'pcard__meta' }, `Ø ${fmtAvg(X01.average(game, i))} · ${game.darts[i]} ${t.dartsShort}`),
      h(
        'div',
        { class: lastClass, 'data-last': '' },
        h('span', { class: 'pcard__last-label' }, t.lastTurn),
        h(
          'div',
          { class: 'pcard__last-row' },
          h('span', { class: 'pcard__darts' }, last ? last.darts.map((c) => h('span', { class: 'dchip' }, segmentShort(c))) : t.lastNone),
          h('strong', { class: 'pcard__sum', 'data-last-sum': '' }, last ? (last.bust ? t.bust : String(last.total)) : ''),
        ),
      ),
    );
  }

  // ---------- Mitte: Checkout-Hilfe, laufende Aufnahme, Statusmeldung ----------
  const checkoutEl = h('div', { class: 'checkout', 'aria-label': t.checkout });
  const slots = [0, 1, 2].map(() => h('div', { class: 'turn__slot' }));
  const sumEl = h('strong', null, '0');
  const turnEl = h('div', { class: 'turn' }, ...slots, h('div', { class: 'turn__sum' }, sumEl, h('span', null, t.turnSum)));
  const statusEl = h('p', { class: 'game__status', role: 'status', 'aria-live': 'polite' });
  const middle = h('div', { class: 'game__middle' }, checkoutEl, turnEl, statusEl);

  // ---------- Tastenfeld ----------
  const quickRow = h('div', { class: 'pad__row' });
  function buildQuickRow() {
    quickRow.replaceChildren(
      ...getQuickPicks().map((code) =>
        h('button', { class: 'key key--quick', type: 'button', 'aria-label': segmentLabel(code), onClick: () => hit(code) }, segmentShort(code)),
      ),
      h('button', { class: 'key key--miss', type: 'button', onClick: () => hit(MISS) }, t.miss),
    );
  }

  const multButtons = [
    [1, t.single],
    [2, t.double],
    [3, t.triple],
  ].map(([m, label]) =>
    h('button', { class: 'key key--mult', type: 'button', role: 'radio', 'data-mult': String(m), onClick: () => setMult(mult === m ? 1 : m) }, label),
  );
  const multRow = h('div', { class: 'pad__row pad__row--mult', role: 'radiogroup', 'aria-label': t.multLabel }, ...multButtons);

  const numButtons = Array.from({ length: 20 }, (_, i) =>
    h('button', { class: 'key key--num', type: 'button', 'data-num': String(i + 1), onClick: () => hit(segmentCode(i + 1, mult)) }),
  );
  const numRow = h('div', { class: 'pad__row' }, ...numButtons);

  const extraRow = h(
    'div',
    { class: 'pad__row pad__row--extra' },
    h('button', { class: 'key', type: 'button', 'data-key': 'bull', 'aria-label': `${t.bull} 25`, onClick: () => hit(BULL) }, t.bull, h('small', null, '25')),
    h('button', { class: 'key', type: 'button', 'data-key': 'bullseye', 'aria-label': `${t.bullseye} 50`, onClick: () => hit(BULLSEYE) }, t.bullseye, h('small', null, '50')),
    h('button', { class: 'key key--undo', type: 'button', 'aria-label': t.undoLabel, onClick: () => undo() }, icon('undo', { size: 20 }), t.undo),
  );
  const pad = h('div', { class: 'pad' }, quickRow, multRow, numRow, extraRow);

  // ---------- Aktionen ----------
  function setMult(m) {
    mult = m;
    update();
  }

  function hit(code) {
    const { game: next, event } = X01.throwDart(game, code);
    if (event.type === 'ignored') return;
    game = next;
    mult = 1; // Double/Triple gelten nur für einen Dart
    if (event.type === 'bust') status = { text: fill(t.bustMsg, { name: names[game.active] }), bad: true };
    else if (event.type === 'win') status = { text: fill(t.winMsg, { dart: segmentLabel(code) }), bad: false, good: true };
    else if (event.type === 'turn') status = { text: fill(t.next, { name: names[game.active] }), bad: false };
    else status = { text: '', bad: false };
    update();
  }

  function undo() {
    const { game: next, event } = X01.undo(game);
    game = next;
    mult = 1;
    if (event.type === 'dart') status = { text: t.undoDart, bad: false };
    else if (event.type === 'reopen') status = { text: fill(t.undoReopen, { name: names[event.player] }), bad: false };
    else status = { text: t.undoNone, bad: false };
    update();
  }

  function restart() {
    game = newGame();
    mult = 1;
    status = { text: fill(t.hello, { name: names[params.first] }), bad: false };
    update();
  }

  // ---------- Anzeige aktualisieren ----------
  function update() {
    playersEl.replaceChildren(...names.map((_, i) => playerCard(i)));

    // Laufende Aufnahme
    slots.forEach((slot, i) => {
      const code = game.current[i];
      slot.className = `turn__slot${code ? '' : ' turn__slot--empty'}${i === game.current.length && game.winner === null ? ' turn__slot--next' : ''}`;
      slot.replaceChildren(h('strong', null, code ? segmentLabel(code) : '–'), h('span', null, code ? String(points(code)) : `${t.dart} ${i + 1}`));
    });
    sumEl.textContent = String(X01.currentTotal(game));

    // Checkout-Hilfe (orange), nur wenn ein Finish überhaupt möglich ist (Rest 2–170)
    const rest = X01.displayRest(game, game.active);
    const route = game.winner === null ? X01.suggestCheckout(rest, 3 - game.current.length) : [];
    const show = game.winner === null && rest >= 2 && rest <= 170;
    checkoutEl.className = `checkout${show ? ' checkout--on' : ''}`;
    checkoutEl.replaceChildren(
      ...(show
        ? [
            h('span', { class: 'checkout__label' }, t.checkout),
            ...(route.length ? route.map((c) => h('span', { class: 'checkout__step' }, segmentLabel(c))) : [h('span', { class: 'checkout__none' }, t.checkoutNone)]),
          ]
        : []),
    );

    statusEl.textContent = status.text;
    statusEl.className = `game__status${status.bad ? ' game__status--bad' : ''}${status.good ? ' game__status--good' : ''}`;

    // Tastenfeld: Trefferart und dynamische Beschriftung S1–S20 / D1–D20 / T1–T20
    const done = game.winner !== null;
    multButtons.forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.mult) === mult)));
    numButtons.forEach((b, i) => {
      b.textContent = segmentCode(i + 1, mult);
      b.disabled = done;
    });
    pad.querySelectorAll('.key--quick, .key--miss, [data-key]').forEach((b) => (b.disabled = done));
    multButtons.forEach((b) => (b.disabled = done));
  }

  buildQuickRow();
  ctx.onCleanup(
    subscribeQuickPicks(() => {
      buildQuickRow();
      update();
    }),
  );
  update();

  return h('div', { class: 'game' }, heading, bar, playersEl, middle, pad);
}
