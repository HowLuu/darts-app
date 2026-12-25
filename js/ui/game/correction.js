/*
 * Korrektur im Spielbildschirm: Liste aller Aufnahmen, eine Aufnahme mit Eingabetasten, Vorschau mit Bestätigung.
 * Reine Anzeige: Darts, Folgen und Widersprüche liefert der Entwurf (js/state/correction.js), gerechnet wird im Kern.
 * Übernommen wird nur mit "Übernehmen" in der Vorschau.
 */

import { fill, T } from '../../texts/de.js';
import { button } from '../components.js';
import { h } from '../dom.js';
import { legWonText, matchWonText, playerName, turnText } from '../match-text.js';
import { segmentLabel, segmentShort } from '../segments.js';
import { createKeypad } from './keypad.js';

/** So lange (ms) zählt nach jedem Wechsel der Ansicht kein weiterer Tipp: Ein Doppeltipp löst nichts aus. */
const SWITCH_LOCK = 500;

/**
 * @param {{correction: object, turnId?: string, dart?: number, onApply: Function, onCancel: Function}} opts
 *   turnId: Aufnahme sofort öffnen, sonst die Liste. dart: Position (ab 0) des gewählten Darts.
 * @returns {HTMLElement & {focusTitle: Function}}
 */
export function correctionPanel({ correction, turnId = null, dart = null, onApply, onCancel }) {
  const t = T.correction;
  let lockedUntil = 0;
  let openTurn = null; // ID der geöffneten Aufnahme
  let pick = null; // { dartId } oder { place }

  const guard = (fn) => () => performance.now() >= lockedUntil && fn();
  const chips = (codes) => h('span', { class: 'pcard__darts' }, ...(codes.length ? codes.map((c) => h('span', { class: 'dchip' }, segmentShort(c))) : ['–']));
  const turnName = ({ legNumber, player, round }) => fill(t.turnName, { leg: legNumber, name: playerName(player), n: round });

  // ---------- Kopfzeile ----------
  const heading = h('h2', { class: 'game__title', tabindex: '-1' }, t.title);
  const side = h('button', { class: 'game__bar-btn', type: 'button' });
  let sideAction = null;
  side.addEventListener('click', guard(() => sideAction()));
  const bar = h('div', { class: 'game__bar' }, h('button', { class: 'game__bar-btn', type: 'button', onClick: guard(() => onCancel()) }, t.cancel), heading, side);
  const body = h('div', { class: 'fix__body' });
  const el = h('section', { class: 'fix', 'aria-label': t.title }, bar, body);

  function show(name, content, foot, [label, action]) {
    el.dataset.view = name;
    el.replaceChildren(bar, body, ...(foot ? [foot] : []));
    body.replaceChildren(...content);
    body.scrollTop = 0;
    side.textContent = label;
    side.style.visibility = label ? '' : 'hidden';
    sideAction = action;
    lockedUntil = performance.now() + SWITCH_LOCK;
    heading.focus({ preventScroll: true });
  }

  // ---------- Liste ----------
  function showList() {
    const changed = correction.preview().changed;
    show(
      'list',
      correction.getLegs().map((leg) =>
        h(
          'section',
          { class: 'fix__leg' },
          h('h3', { class: 'section__title' }, fill(T.game.legName, { n: leg.legNumber })),
          h(
            'ul',
            { class: 'list' },
            ...leg.turns.map((turn) =>
              h(
                'li',
                null,
                h(
                  'button',
                  { class: 'list__row list__row--button', type: 'button', 'data-turn': turn.id, onClick: guard(() => showTurn(turn.id)) },
                  h('span', { class: 'list__main' }, h('span', { class: 'list__label' }, fill(t.rowName, { name: playerName(turn.player), n: turn.round })), chips(turn.darts.map((d) => d.code))),
                  h('span', { class: 'list__value' }, turn.edited ? t.edited : turn.bust ? T.game.bust : String(turn.points)),
                ),
              ),
            ),
          ),
        ),
      ),
      null,
      changed ? [t.toPreview, showPreview] : ['', () => {}],
    );
  }

  // ---------- Eine Aufnahme ----------
  const removeKey = h('button', { class: 'key key--undo', type: 'button', onClick: guard(() => remove()) }, t.remove);
  const keypad = createKeypad({ onHit: (code) => guard(() => enter(code))(), lastKey: removeKey, canSelect: () => performance.now() >= lockedUntil });

  const findTurn = (id) => correction.getLegs().flatMap((l) => l.turns).find((x) => x.id === id);

  function turnContent() {
    const turn = findTurn(openTurn);
    const many = turn.darts.length > 3;
    const select = (next) =>
      guard(() => {
        pick = next;
        updateTurn();
      });
    const slot = (d, i) => {
      const label = many ? segmentShort(d.code) : segmentLabel(d.code);
      return h(
        'button',
        { class: `turn__slot${label.length > 5 ? ' turn__slot--long' : ''}`, type: 'button', 'aria-pressed': String(pick?.dartId === d.id), 'data-dart': d.id, onClick: select({ dartId: d.id }) },
        h('strong', null, label),
        h('span', null, `${T.game.dart} ${i + 1}`),
      );
    };
    const place = (n) => h('button', { class: 'fix__place', type: 'button', 'aria-pressed': String(pick?.place === n), 'aria-label': fill(t.placeLabel, { n }), 'data-place': String(n), onClick: select({ place: n }) }, `+ ${n}`);
    const number = turn.darts.findIndex((d) => d.id === pick?.dartId) + 1;
    const hint = pick?.dartId ? fill(t.hintDart, { n: number }) : pick ? fill(t.hintPlace, { n: pick.place }) : t.hintNone;
    return [
      h('strong', { class: 'fix__name' }, turnName(turn)),
      h('div', { class: 'fix__darts', style: `--n: ${Math.max(3, turn.darts.length)}` }, ...turn.darts.map(slot)),
      h('span', { class: 'fix__label' }, t.places),
      h('div', { class: 'fix__places' }, ...turn.places.map(place)),
      h('p', { class: 'fix__hint', role: 'status' }, hint),
    ];
  }

  function updateTurn() {
    body.replaceChildren(...turnContent());
    keypad.setEnabled(pick !== null);
    removeKey.disabled = !pick?.dartId;
  }

  function showTurn(id, position = null) {
    openTurn = id;
    const dartId = findTurn(id).darts[position]?.id;
    pick = dartId ? { dartId } : null;
    keypad.resetMult();
    show('turn', turnContent(), keypad.el, [t.toList, showList]);
    updateTurn();
  }

  function enter(code) {
    if (!pick) return;
    const r = pick.dartId ? correction.change(pick.dartId, code) : correction.insert(openTurn, pick.place, code);
    if (r.ok) showPreview();
  }

  function remove() {
    if (pick?.dartId && correction.remove(pick.dartId).ok) showPreview();
  }

  // ---------- Vorschau ----------
  function issueText({ type, count, ...at }) {
    const text = t.issues[type] ?? t.issues.other;
    return fill(count === 1 ? (t.issuesOne[type] ?? text) : text, { turn: at.round ? turnName(at) : '', leg: at.legNumber, n: count });
  }

  function standText({ legsWon }) {
    return legsWon.join(' : ');
  }

  /** Was nach der Übernahme gilt: Sieger, Ergebnis oder wer am Zug ist. */
  function nextText({ phase, result, active, legWinner, legNumber, legsWon }) {
    if (result) return { win: () => matchWonText(result.winner), draw: () => T.game.matchDraw, solo: () => T.game.matchSolo }[result.type]();
    if (phase === 'playing') return turnText(active);
    return legsWon.length > 1 ? legWonText(legWinner, legNumber) : fill(T.game.legDone, { n: legNumber });
  }

  function state(label, turn, gone) {
    let value = [gone];
    if (turn) {
      const result = turn.bust ? T.game.bust : turn.checkout ? T.game.checkout : turn.points === null ? '' : String(turn.points);
      value = [chips(turn.darts), h('span', { class: 'fix__sum' }, result, turn.rest === null ? '' : ` · ${fill(t.rest, { n: turn.rest })}`)];
    }
    return h('div', { class: `fix__state${turn?.bust ? ' pcard__last--bust' : ''}` }, h('span', { class: 'fix__label' }, label), ...value);
  }

  function showPreview() {
    const p = correction.preview();
    const facts = [];
    if (!p.changed) facts.push(t.unchanged);
    if (p.shifted) facts.push(t.shifted);
    if (p.after) {
      facts.push(fill(p.rows.length === 1 ? t.countOne : t.count, { n: p.rows.length }));
      if (p.reopenedLeg) facts.push(fill(t.reopened, { n: p.reopenedLeg }));
      const [a, b] = [standText(p.before), standText(p.after)];
      facts.push(fill(t.legs, { stand: a === b ? a : `${a} → ${b}` }), fill(t.next, { text: nextText(p.after) }));
    }
    const applyBtn = button({ label: t.apply, variant: 'primary', disabled: !p.canApply, onClick: guard(() => onApply()) });
    const moreBtn = button({ label: t.more, variant: 'secondary', onClick: guard(() => (openTurn ? showTurn(openTurn) : showList())) });
    show(
      'preview',
      [
        p.issues.length ? h('div', { class: 'fix__issue', role: 'alert' }, h('strong', null, t.blocked), h('p', null, issueText(p.issues[0]))) : null,
        facts.length ? h('ul', { class: 'fix__facts' }, ...facts.map((text) => h('li', null, text))) : null,
        ...p.rows.map((row) =>
          h('div', { class: 'fix__row' }, h('strong', { class: 'fix__name' }, turnName(row)), state(t.before, row.before, t.none), state(t.after, row.after, t.gone)),
        ),
      ].filter(Boolean),
      h('div', { class: 'fix__actions' }, moreBtn, applyBtn),
      [t.toList, showList],
    );
  }

  if (turnId && findTurn(turnId)) showTurn(turnId, dart);
  else showList();
  el.focusTitle = () => heading.focus({ preventScroll: true });
  return el;
}
