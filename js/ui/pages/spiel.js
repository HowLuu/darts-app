/*
 * Spielbildschirm (Vollbild, ohne Tab-Leiste, ohne Scrollen). Adresse: #/spiel
 *
 * Er nimmt Eingaben entgegen, gibt sie an den Spielzustand (js/state/match.js) weiter und zeigt dessen Anzeigewerte.
 * Hier steht keine Spielregel: Rest, Bust, Checkout, Spielerwechsel, Legs, Ergebnis und Checkout-Weg kommen fertig aus
 * getView(), die Meldungen richten sich nach dem Ereignis des Kerns.
 *
 * Menü (js/ui/game/menu.js) und Sicherheitsabfragen liegen über den ausgeblendeten Tasten. Sie ändern am Spiel nichts, solange
 * weder "Neues Spiel starten" noch "Spiel abbrechen" bestätigt ist. Beides beendet das laufende Match endgültig.
 *
 * Tipp auf einen Dart der laufenden Aufnahme oder auf "Letzte Aufnahme" öffnet die Korrektur (js/ui/game/correction.js). Sie
 * ersetzt vorübergehend die ganze Spielansicht. Das Spiel ändert sich erst mit "Übernehmen".
 *
 * Am Leg- und Matchende steht das Ergebnis (js/ui/game/result.js) an der Stelle der Eingabetasten. Ein neues Leg beginnt
 * nur über "Nächstes Leg".
 *
 * Wer diese Seite verlässt, egal auf welchem Weg, pausiert das Spiel, ihr Aufruf setzt es fort. Ein Wechsel zu einer anderen App
 * pausiert nicht. Solange das Match läuft und diese Seite offen ist, bleibt der Bildschirm wach (js/ui/wake-lock.js).
 *
 * Ein gespeichertes Spiel ist nach dem Neuladen wieder da. Ohne Spiel öffnet sich "Neues Spiel".
 * Klappt das Speichern nicht, steht das unter dem Titel, solange es so ist (js/state/storage.js).
 */

import { getCheckoutHelp, setCheckoutHelp, subscribeCheckoutHelp } from '../../state/checkout-help.js';
import { isRunning, matchStore } from '../../state/match.js';
import { subscribeQuickPicks } from '../../state/quickpicks.js';
import { storage } from '../../state/storage.js';
import { fill, T } from '../../texts/de.js';
import { button } from '../components.js';
import { h } from '../dom.js';
import { correctionPanel } from '../game/correction.js';
import { createKeypad } from '../game/keypad.js';
import { menuPanel } from '../game/menu.js';
import { resultPanel } from '../game/result.js';
import { icon } from '../icons.js';
import { averageText, formatText, playerName, starterText, turnText } from '../match-text.js';
import { replaceRoute } from '../router.js';
import { points, segmentLabel, segmentShort } from '../segments.js';
import { wakeLock } from '../wake-lock.js';

export const title = T.game.title;

/** So lange (ms) ist die Eingabe beim Wechsel zwischen Tastenfeld, Ergebnis, Menü und Abfrage gesperrt: Ein Doppeltipp löst dort nichts aus. */
const SWITCH_LOCK = 500;

export function render(ctx) {
  const t = T.game;
  matchStore.resume();
  let view = matchStore.getView();
  if (!view) {
    replaceRoute('#/spielen');
    return h('div');
  }
  ctx.onCleanup(() => matchStore.pause()); // abgelehnt und ohne Wirkung, wenn das Match beendet oder abgebrochen ist

  let status = statusOf(view);
  let lockedUntil = 0; // nach Leg- und Matchende, hebt Rückgängig auf
  let panelLockedUntil = 0; // nach dem Öffnen und Schließen von Menü und Abfrage, gilt für alle Tasten

  const indexOf = (playerId) => view.players.findIndex((p) => p.id === playerId);

  /** Meldung zum aktuellen Stand (Spielbeginn, Rückkehr zum Spiel, gewonnenes Leg). */
  function statusOf({ players, activePlayerId, legWinnerId, hasDarts }) {
    const at = (id) => players.findIndex((p) => p.id === id);
    if (legWinnerId !== null) return { text: fill(t.winMsg, { dart: segmentLabel(players[at(legWinnerId)].lastTurn.darts.at(-1)) }), good: true };
    return { text: hasDarts ? turnText(at(activePlayerId)) : starterText(at(activePlayerId)) };
  }

  const gameEl = h('div', { class: 'game' });

  // ---------- Kopfzeile ----------
  const menuBtn = h('button', { class: 'game__bar-btn', type: 'button', 'aria-expanded': 'false', onClick: () => toggleMenu() }, t.menu);
  const warnEl = h('span', { class: 'game__warn', role: 'status' });
  const showWarning = ({ warning }) => (warnEl.textContent = warning ? T.storage[`${warning}Short`] : '');
  showWarning(storage.getState());
  ctx.onCleanup(storage.subscribe(showWarning));
  const bar = h(
    'div',
    { class: 'game__bar' },
    h('a', { class: 'game__bar-btn', href: '#/spielen' }, icon('close', { size: 20 }), t.quit),
    h('span', { class: 'game__title' }, `${view.startScore} · ${formatText(view.format)}`, warnEl),
    menuBtn,
  );
  // Seitentitel für Screenreader und Fokus beim Seitenwechsel (unsichtbar)
  const heading = h('h1', { class: 'visually-hidden', tabindex: '-1', 'data-page-title': '' }, t.title);

  // ---------- Spielerkarten ----------
  const playersEl = h('div', { class: `game__players${view.players.length === 1 ? ' game__players--solo' : ''}` });

  /** Am Zug, am Leg-Ende der Leggewinner, am Matchende der Matchsieger (bei Unentschieden niemand). */
  function highlightedId() {
    const { result, activePlayerId, legWinnerId } = view;
    if (result && result.type !== 'solo') return result.winnerId;
    return activePlayerId ?? legWinnerId;
  }

  /** Average und Darts gelten für das aktuelle Leg. Die Werte des Matches stehen im Ergebnis am Matchende. */
  function playerCard(player, i) {
    const highlighted = player.id === highlightedId();
    const last = player.lastTurn;
    const lastClass = ['pcard__last', last?.bust ? 'pcard__last--bust' : '', last?.checkout ? 'pcard__last--win' : ''].filter(Boolean).join(' ');
    return h(
      'div',
      { class: `pcard${highlighted ? ' pcard--active' : ''}`, 'data-player': String(i) },
      h('div', { class: 'pcard__head' }, h('span', { class: 'pcard__name' }, playerName(i)), h('span', null, `${t.legsShort} ${player.legsWon}`)),
      h('div', { class: 'pcard__rest', 'data-rest': '' }, String(player.rest)),
      h(
        'div',
        { class: 'pcard__meta' },
        h('span', { class: 'pcard__stat' }, fill(t.legAverage, { average: '' }), h('span', { class: 'pcard__stat-value' }, averageText(player.leg.average))),
        h('span', { class: 'pcard__dot' }, ' · '),
        h('span', { class: 'pcard__stat pcard__stat--darts' }, h('span', { class: 'pcard__stat-value' }, String(player.leg.darts)), ` ${t.dartsShort}`),
      ),
      h(
        last ? 'button' : 'div',
        last ? { class: lastClass, 'data-last': '', type: 'button', 'aria-label': fill(T.correction.openTurn, { name: playerName(i) }), onClick: () => openCorrection(player.lastTurnId) } : { class: lastClass, 'data-last': '' },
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
  const slots = [0, 1, 2].map((i) => h('button', { class: 'turn__slot', type: 'button', onClick: () => openCorrection(view.turnId, i) }));
  const sumEl = h('strong', null, '0');
  const turnEl = h('div', { class: 'turn' }, ...slots, h('div', { class: 'turn__sum' }, sumEl, h('span', null, t.turnSum)));
  const statusEl = h('p', { class: 'game__status', role: 'status', 'aria-live': 'polite' });
  const middle = h('div', { class: 'game__middle' }, checkoutEl, turnEl, statusEl);

  // ---------- Tastenfeld ----------
  const undoKey = h('button', { class: 'key key--undo', type: 'button', onClick: () => undo() });
  const keypad = createKeypad({ onHit: (code) => hit(code), lastKey: undoKey, canSelect: () => !panelLocked() });
  const { el: pad, extraRow } = keypad;

  /** Hochformat: „Zurück“ neben der Aufnahme, weit weg von den Eingabetasten. Querformat: „Rückgängig“ im Tastenfeld nach Bullseye. */
  const portrait = window.matchMedia('(orientation: portrait)');
  function placeUndo() {
    const inTurn = portrait.matches;
    undoKey.setAttribute('aria-label', inTurn ? t.undoShortLabel : t.undoLabel);
    undoKey.replaceChildren(icon('undo', { size: 20 }), inTurn ? t.undoShort : t.undo);
    turnEl.classList.toggle('turn--undo', inTurn);
    extraRow.classList.toggle('pad__row--bulls', inTurn);
    if (inTurn) turnEl.append(undoKey);
    else extraRow.querySelector('[data-key="bullseye"]').after(undoKey);
  }
  placeUndo();
  portrait.addEventListener('change', placeUndo);
  ctx.onCleanup(() => portrait.removeEventListener('change', placeUndo));

  // ---------- Leg- und Matchende: Ergebnis über den ausgeblendeten Tasten, Rückgängig bleibt an seiner Stelle ----------
  const nextLegBtn = button({ label: t.nextLeg, variant: 'primary', onClick: () => nextLeg() });
  nextLegBtn.classList.add('result__next');
  const againBtn = button({ label: t.again, variant: 'primary', onClick: () => again() });
  const doneBtn = button({ label: t.done, variant: 'secondary', onClick: () => done() });
  let resultEl = null;

  function updateResult() {
    for (const el of [resultEl, nextLegBtn, againBtn, doneBtn]) el?.remove();
    resultEl = view.phase === 'playing' ? null : resultPanel(view);
    pad.classList.toggle('pad--result', resultEl !== null);
    if (!resultEl) return;
    pad.append(resultEl);
    extraRow.append(...(view.phase === 'legFinished' ? [nextLegBtn] : [againBtn, doneBtn]));
  }

  // ---------- Menü und Sicherheitsabfrage: liegen über den ausgeblendeten Tasten, höchstens eines ist offen ----------
  const menuEl = menuPanel({
    help: getCheckoutHelp(),
    onHelp: setCheckoutHelp,
    onCorrect: () => openCorrection(),
    onRestart: () => (view.hasDarts ? askRestart() : restartMatch()), // ohne Dart geht nichts verloren
    onAbort: () => showPanel(askPanel({ title: t.abortAsk, text: view.hasDarts ? t.abortText : t.abortTextEmpty, cancel: t.goOn, confirm: t.abortConfirm, onConfirm: abortMatch })),
    onClose: () => showPanel(null),
  });

  /** Sicherheitsabfrage. Ein Doppeltipp auf den Menüpunkt bestätigt sie nicht. */
  function askPanel({ title: question, text, cancel, confirm, onConfirm }) {
    return h(
      'div',
      { class: 'pad__ask', role: 'group', 'aria-label': question },
      h('strong', { class: 'pad__ask-title' }, question),
      h('p', null, text),
      h(
        'div',
        { class: 'pad__ask-actions' },
        button({ label: cancel, variant: 'secondary', onClick: () => showPanel(null) }),
        button({ label: confirm, variant: 'primary', onClick: () => !panelLocked() && onConfirm() }),
      ),
    );
  }
  function askRestart() {
    const over = view.phase === 'matchFinished';
    showPanel(askPanel({ title: t.restartAsk, text: over ? t.restartTextOver : t.restartText, cancel: over ? t.restartCancel : t.goOn, confirm: t.restartConfirm, onConfirm: restartMatch }));
  }

  let panel = null;

  function showPanel(next) {
    panel?.remove();
    panel = next;
    if (panel) pad.append(panel);
    pad.classList.toggle('pad--ask', panel !== null);
    undoKey.disabled = panel !== null; // steht im Hochformat außerhalb des verdeckten Tastenfelds
    menuBtn.setAttribute('aria-expanded', String(panel !== null));
    panelLockedUntil = performance.now() + SWITCH_LOCK;
    (panel?.querySelector('button') ?? menuBtn).focus({ preventScroll: true }); // in einer Abfrage die Taste, die nichts ändert
  }

  function toggleMenu() {
    if (panelLocked()) return;
    menuEl.setCorrect(view.hasDarts);
    menuEl.setAbort(view.phase !== 'matchFinished');
    showPanel(panel ? null : menuEl);
  }

  // ---------- Korrektur: ersetzt vorübergehend die ganze Spielansicht ----------
  let correctionEl = null;

  /** Vom Menü aus ohne Aufnahme: Dann öffnet sich die Liste. Tipps auf Darts zählen nicht, solange ein Menü offen ist. */
  function openCorrection(turnId, dart) {
    if (correctionEl || (turnId !== undefined && (panel || locked()))) return;
    if (panel) showPanel(null);
    const correction = matchStore.startCorrection();
    correctionEl = correctionPanel({ correction, turnId, dart, onCancel: closeCorrection, onApply: () => applyCorrection(correction) });
    gameEl.classList.add('game--fix');
    gameEl.append(correctionEl);
    correctionEl.focusTitle();
  }

  /** Schließt die Korrektur. Ein nicht übernommener Entwurf ist damit verworfen. */
  function closeCorrection() {
    correctionEl.remove();
    correctionEl = null;
    gameEl.classList.remove('game--fix');
    panelLockedUntil = performance.now() + SWITCH_LOCK;
    menuBtn.focus({ preventScroll: true });
  }

  function applyCorrection(correction) {
    if (matchStore.applyCorrection(correction).type === 'rejected') return;
    view = matchStore.getView();
    keypad.resetMult();
    status = statusOf(view);
    if (view.phase === 'playing') status.text = `${T.correction.applied} ${status.text}`;
    closeCorrection();
    update();
  }

  function onKeydown(event) {
    if (event.key !== 'Escape') return;
    if (correctionEl) closeCorrection();
    else if (panel) showPanel(null);
  }
  document.addEventListener('keydown', onKeydown);
  ctx.onCleanup(() => document.removeEventListener('keydown', onKeydown));

  // ---------- Aktionen: Spielzustand aufrufen, Anzeigewerte neu holen ----------
  const lock = () => (lockedUntil = performance.now() + SWITCH_LOCK);
  const panelLocked = () => performance.now() < panelLockedUntil;
  const locked = () => panelLocked() || performance.now() < lockedUntil;

  /** @returns {boolean} true, wenn der Dart zählt */
  function hit(code) {
    if (locked()) return false;
    const event = matchStore.throwDart(code);
    if (event.type === 'rejected') return false;
    view = matchStore.getView();
    keypad.resetMult(); // Double/Triple gelten nur für einen Dart
    if (event.type === 'dart') status = { text: '' };
    else if (event.type === 'bust') status = { text: `${t.bustMsg} ${turnText(indexOf(view.activePlayerId))}`, bad: true };
    else status = statusOf(view); // Aufnahme voll, Leg oder Match gewonnen
    if (view.phase !== 'playing') lock();
    update();
    return true;
  }

  function undo() {
    if (panel || panelLocked()) return;
    const before = view;
    const event = matchStore.undo();
    if (event.type !== 'rejected') lockedUntil = 0; // bewusst zurückgenommen: Der nächste Dart zählt sofort
    view = matchStore.getView();
    keypad.resetMult();
    if (event.type === 'rejected') status = { text: t.undoNone };
    else if (before.phase !== 'playing' || before.legNumber !== view.legNumber) status = { text: fill(t.undoLeg, { n: view.legNumber }) };
    else if (event.reopened) status = { text: fill(t.undoReopen, { name: playerName(indexOf(event.playerId)) }) };
    else status = { text: t.undoDart };
    update();
  }

  /** Zeigt den Beginn eines Legs oder Spiels. */
  function showStart() {
    view = matchStore.getView();
    keypad.resetMult();
    const text = starterText(indexOf(view.activePlayerId));
    status = { text: view.hasDarts ? `${fill(t.legName, { n: view.legNumber })}: ${text}` : text };
    update();
  }

  function restartMatch() {
    matchStore.restart();
    showPanel(null);
    showStart();
  }

  /** Endgültig, auch Rückgängig geht danach nicht mehr. Der Spielbildschirm verschwindet aus dem Verlauf des Browsers. */
  function abortMatch() {
    if (matchStore.abort().type !== 'rejected') replaceRoute('#/start');
  }

  function nextLeg() {
    if (locked() || matchStore.startNextLeg().type === 'rejected') return;
    lock();
    showStart();
  }

  /** Neues Match mit denselben Einstellungen und demselben ersten Spieler, ohne neue Auslosung. */
  function again() {
    if (locked()) return;
    matchStore.restart();
    lock();
    showStart();
  }

  /** Schließt das beendete Match. Danach gibt es kein Rückgängig mehr. */
  function done() {
    if (locked() || matchStore.leave().type === 'rejected') return;
    replaceRoute('#/spielen'); // „Zurück“ soll kein anderes offenes Spiel aufrufen
  }

  // ---------- Anzeige aktualisieren ----------
  /** Checkout-Hilfe (orange): Checkout, Setup oder kein Vorschlag. Ausgeschaltet bleibt die Zeile leer stehen, damit nichts springt. */
  function updateCheckout() {
    const shown = view.checkoutInRange && getCheckoutHelp();
    const { checkout, setup } = view;
    const steps = (route) => route.map((c) => h('span', { class: 'checkout__step' }, segmentLabel(c)));
    const note = (text) => h('span', { class: 'checkout__none' }, text);
    checkoutEl.className = `checkout${shown ? ' checkout--on' : ''}${shown && setup ? ' checkout--setup' : ''}`;
    checkoutEl.setAttribute('aria-label', setup ? t.setup : t.checkout);
    checkoutEl.replaceChildren(
      ...(shown
        ? [
            h('span', { class: 'checkout__label' }, setup ? t.setup : t.checkout),
            ...(setup ? [...steps(setup.route), note(fill(setup.finish ? t.setupFinish : t.setupRest, setup))] : checkout.length ? steps(checkout) : [note(t.checkoutNone)]),
          ]
        : []),
    );
  }

  function update() {
    const playing = view.phase === 'playing';
    playersEl.replaceChildren(...view.players.map(playerCard));

    // Laufende Aufnahme
    slots.forEach((slot, i) => {
      const code = view.turn.darts[i];
      const label = code ? segmentLabel(code) : '–';
      slot.className = `turn__slot${code ? '' : ' turn__slot--empty'}${label.length > 5 ? ' turn__slot--long' : ''}${playing && i === view.turn.darts.length ? ' turn__slot--next' : ''}`;
      slot.disabled = !code;
      if (code) slot.setAttribute('aria-label', fill(T.correction.openDart, { dart: label }));
      else slot.removeAttribute('aria-label');
      slot.replaceChildren(h('strong', null, label), h('span', null, code ? String(points(code)) : `${t.dart} ${i + 1}`));
    });
    sumEl.textContent = String(view.turn.points);

    updateCheckout();

    statusEl.textContent = status.text;
    statusEl.className = `game__status${status.bad ? ' game__status--bad' : ''}${status.good ? ' game__status--good' : ''}`;

    keypad.setEnabled(playing); // Rückgängig bleibt immer möglich
    updateResult();
    wakeLock.set(isRunning(view));
  }

  ctx.onCleanup(() => wakeLock.set(false));
  ctx.onCleanup(subscribeQuickPicks(() => keypad.refreshQuickPicks()));
  ctx.onCleanup(
    subscribeCheckoutHelp((on) => {
      menuEl.setHelp(on);
      updateCheckout();
    }),
  );
  update();

  gameEl.append(heading, bar, playersEl, middle, pad);
  return gameEl;
}
