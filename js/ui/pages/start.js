/*
 * Startseite: neues Spiel, offene Spiele, letzte Spiele. Das zuletzt gespielte offene Spiel steht als Karte, alle weiteren darunter
 * als Zeilen. Keines öffnet sich von selbst (E9). Die großen Karten beider Abschnitte sind immer gleich hoch (.start-card).
 */

import { matchStore } from '../../state/match.js';
import { storage } from '../../state/storage.js';
import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { button, card, emptyState, pageHeader, section, sectionFoot } from '../components.js';
import { openGameCard, openGameRows } from '../game/open-game.js';

export const title = T.start.title;

/** Große Karte mit der gemeinsamen festen Höhe. */
function startCard(el) {
  el.classList.add('start-card');
  return el;
}

/** Karte zum zuletzt gespielten offenen Spiel oder was an ihrer Stelle steht. games: die weiteren offenen Spiele. */
function openGame(t, view, games) {
  if (view) return openGameCard(view, { actionLabel: view.result ? t.showResult : t.resume });
  if (games.some((game) => !game.damaged)) return emptyState({ iconName: 'target', title: T.storage.loading });
  if (games.length) return emptyState({ iconName: 'info', title: t.damagedTitle, text: t.damagedText });
  return emptyState({ iconName: 'target', title: t.pausedEmpty, text: t.pausedText });
}

export function render(ctx) {
  const t = T.start;

  // ---------- Offene Spiele, folgen jeder Änderung (nach "Spiel abbrechen" rückt das nächste nach) ----------
  const slot = h('div');
  const message = sectionFoot('');
  message.setAttribute('role', 'status');
  let shown = '';
  function refresh() {
    const view = matchStore.getView();
    const games = storage.getOpenGames();
    const next = JSON.stringify([view, games]);
    if (next === shown) return;
    shown = next;
    const rows = !view && games.length === 1 && games[0].damaged ? [] : games; // das eine steht schon in der Karte
    slot.replaceChildren(startCard(openGame(t, view, games)), ...(rows.length ? [openGameRows(rows, open)] : []));
  }

  let left = false;
  async function open(id) {
    message.textContent = '';
    const { ok, reason } = await storage.open(id, () => !left);
    if (ok) location.hash = '#/spiel';
    else if (reason === 'unavailable') message.textContent = t.openFailed;
  }

  ctx.onCleanup(() => (left = true));
  ctx.onCleanup(storage.subscribe(refresh)); // meldet sich auch, wenn ein Spiel nachgerückt ist
  refresh();

  return h(
    'div',
    { class: 'page page--wide' },
    pageHeader(T.app.name),
    card(
      {
        actions: [button({ label: t.newGame, variant: 'primary', size: 'lg', block: true, href: '#/spielen' })],
      },
      h(
        'div',
        { class: 'hero__head' },
        h('span', { class: 'hero__icon' }, icon('target', { size: 28 })),
        h('span', null, h('h2', { class: 'card__title' }, t.heroTitle), h('p', { class: 'card__text' }, t.heroText)),
      ),
    ),
    h(
      'div',
      { class: 'grid-2' },
      section(t.pausedTitle, slot, message),
      section(t.recentTitle, startCard(emptyState({ iconName: 'chart', title: t.recentEmpty, text: t.recentText, phaseLabel: T.phase.speicherung }))),
    ),
  );
}
