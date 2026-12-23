/*
 * Spielbildschirm (Vollbild, ohne Tab-Leiste, ohne Scrollen). Adresse: #/spiel
 *
 * Er nimmt Eingaben entgegen, gibt sie an den Spielzustand (js/state/match.js) weiter und zeigt dessen Anzeigewerte.
 * Hier steht keine Spielregel: Rest, Bust, Checkout, Spielerwechsel und Checkout-Weg kommen fertig aus getView(),
 * die Meldungen richten sich nach dem Ereignis des Kerns.
 *
 * Ohne Spiel (z. B. nach dem Neuladen) öffnet sich "Neues Spiel". "Nächstes Leg" folgt in Schritt 5 von Phase 3.
 */

import { matchStore } from '../../state/match.js';
import { getQuickPicks, subscribeQuickPicks } from '../../state/quickpicks.js';
import { fill, T } from '../../texts/de.js';
import { button } from '../components.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { formatText, playerName, starterText, turnText } from '../match-text.js';
import { BULL, BULLSEYE, MISS, points, segmentCode, segmentLabel, segmentShort } from '../segments.js';

export const title = T.game.title;

const fmtAvg = (v) => (v === null ? '–' : v.toFixed(2).replace('.', ','));

export function render(ctx) {
  const t = T.game;
  let view = matchStore.getView();
  if (!view) {
    location.replace('#/spielen');
    return h('div');
  }

  let mult = 1; // 1 = Single (Standard), 2 = Double, 3 = Triple – gilt nur für den nächsten Dart
  let status = statusOf(view);

  const indexOf = (playerId) => view.players.findIndex((p) => p.id === playerId);

  /** Meldung zum aktuellen Stand (Spielbeginn, Rückkehr zum Spiel, gewonnenes Leg). */
  function statusOf({ players, activePlayerId, legWinnerId, hasDarts }) {
    const at = (id) => players.findIndex((p) => p.id === id);
    if (legWinnerId !== null) return { text: fill(t.winMsg, { dart: segmentLabel(players[at(legWinnerId)].lastTurn.darts.at(-1)) }), good: true };
    return { text: hasDarts ? turnText(at(activePlayerId)) : starterText(at(activePlayerId)) };
  }

  // ---------- Kopfzeile ----------
  const restartBtn = h('button', { class: 'game__bar-btn', type: 'button', onClick: () => askRestart(true) }, t.restart);
  const bar = h(
    'div',
    { class: 'game__bar' },
    h('a', { class: 'game__bar-btn', href: '#/spielen' }, icon('close', { size: 20 }), t.quit),
    h('span', { class: 'game__title' }, `${view.startScore} · ${formatText(view.format)}`),
    restartBtn,
  );
  // Seitentitel für Screenreader und Fokus beim Seitenwechsel (unsichtbar)
  const heading = h('h1', { class: 'visually-hidden', tabindex: '-1', 'data-page-title': '' }, t.title);

  // ---------- Spielerkarten ----------
  const playersEl = h('div', { class: `game__players${view.players.length === 1 ? ' game__players--solo' : ''}` });

  function playerCard(player, i) {
    const highlighted = player.id === view.activePlayerId || player.id === view.legWinnerId;
    const last = player.lastTurn;
    const lastClass = ['pcard__last', last?.bust ? 'pcard__last--bust' : '', last?.checkout ? 'pcard__last--win' : ''].filter(Boolean).join(' ');
    return h(
      'div',
      { class: `pcard${highlighted ? ' pcard--active' : ''}`, 'data-player': String(i) },
      h('div', { class: 'pcard__head' }, h('span', { class: 'pcard__name' }, playerName(i)), h('span', null, `${t.legsShort} ${player.legsWon}`)),
      h('div', { class: 'pcard__rest', 'data-rest': '' }, String(player.rest)),
      h('div', { class: 'pcard__meta' }, `Ø ${fmtAvg(player.average)} · ${player.darts} ${t.dartsShort}`),
      h(
        'div',
        { class: lastClass, 'data-last': '' },
        h('span', { class: 'pcard__last-label' }, t.lastTurn),
        h(
          'div',
          { class: 'pcard__last-row' },
          h('span', { class: 'pcard__darts' }, last ? last.darts.map((c) => h('span', { class: 'dchip' }, segmentShort(c))) : t.lastNone),
          h('strong', { class: 'pcard__sum', 'data-last-sum': '' }, last ? (last.bust ? t.bust : String(last.points)) : ''),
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

  // ---------- Sicherheitsabfrage für "Neu", liegt über den ausgeblendeten Tasten ----------
  const cancelBtn = button({ label: t.restartCancel, variant: 'secondary', onClick: () => askRestart(false) });
  const askEl = h(
    'div',
    { class: 'pad__ask', role: 'group', 'aria-label': t.restartAsk },
    h('strong', { class: 'pad__ask-title' }, t.restartAsk),
    h('p', null, t.restartText),
    h('div', { class: 'pad__ask-actions' }, cancelBtn, button({ label: t.restartConfirm, variant: 'primary', onClick: () => restart() })),
  );

  function askRestart(open) {
    pad.classList.toggle('pad--ask', open);
    if (open) pad.append(askEl);
    else askEl.remove();
    (open ? cancelBtn : restartBtn).focus({ preventScroll: true });
  }

  // ---------- Aktionen: Spielzustand aufrufen, Anzeigewerte neu holen ----------
  function setMult(m) {
    mult = m;
    update();
  }

  function hit(code) {
    const event = matchStore.throwDart(code);
    if (event.type === 'rejected') return;
    view = matchStore.getView();
    mult = 1; // Double/Triple gelten nur für einen Dart
    if (event.type === 'dart') status = { text: '' };
    else if (event.type === 'bust') status = { text: `${t.bustMsg} ${turnText(indexOf(view.activePlayerId))}`, bad: true };
    else status = statusOf(view); // Aufnahme voll, Leg oder Match gewonnen
    update();
  }

  function undo() {
    const event = matchStore.undo();
    view = matchStore.getView();
    mult = 1;
    if (event.type === 'rejected') status = { text: t.undoNone };
    else if (event.reopened) status = { text: fill(t.undoReopen, { name: playerName(indexOf(event.playerId)) }) };
    else status = { text: t.undoDart };
    update();
  }

  function restart() {
    matchStore.restart();
    view = matchStore.getView();
    mult = 1;
    status = statusOf(view);
    askRestart(false);
    update();
  }

  // ---------- Anzeige aktualisieren ----------
  function update() {
    const playing = view.phase === 'playing';
    playersEl.replaceChildren(...view.players.map(playerCard));

    // Laufende Aufnahme
    slots.forEach((slot, i) => {
      const code = view.turn.darts[i];
      const label = code ? segmentLabel(code) : '–';
      slot.className = `turn__slot${code ? '' : ' turn__slot--empty'}${label.length > 5 ? ' turn__slot--long' : ''}${playing && i === view.turn.darts.length ? ' turn__slot--next' : ''}`;
      slot.replaceChildren(h('strong', null, label), h('span', null, code ? String(points(code)) : `${t.dart} ${i + 1}`));
    });
    sumEl.textContent = String(view.turn.points);

    // Checkout-Hilfe (orange)
    checkoutEl.className = `checkout${view.checkoutInRange ? ' checkout--on' : ''}`;
    checkoutEl.replaceChildren(
      ...(view.checkoutInRange
        ? [
            h('span', { class: 'checkout__label' }, t.checkout),
            ...(view.checkout.length ? view.checkout.map((c) => h('span', { class: 'checkout__step' }, segmentLabel(c))) : [h('span', { class: 'checkout__none' }, t.checkoutNone)]),
          ]
        : []),
    );

    statusEl.textContent = status.text;
    statusEl.className = `game__status${status.bad ? ' game__status--bad' : ''}${status.good ? ' game__status--good' : ''}`;

    // Tastenfeld: Trefferart und dynamische Beschriftung S1–S20 / D1–D20 / T1–T20. Rückgängig bleibt immer möglich.
    multButtons.forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.mult) === mult)));
    numButtons.forEach((b, i) => (b.textContent = segmentCode(i + 1, mult)));
    pad.querySelectorAll('.key:not(.key--undo)').forEach((b) => (b.disabled = !playing));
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
