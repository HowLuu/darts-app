/*
 * Neues Spiel einrichten und starten. Gibt es noch ein offenes Spiel, steht oben die Karte "Offenes Spiel" mit dem Weg
 * zurück, und "Spiel starten" fragt vorher nach.
 */

import { FORMAT, matchSetup, PLAYER_COUNTS, RANDOM, START_SCORES } from '../../state/match-setup.js';
import { matchStore } from '../../state/match.js';
import { fill, T } from '../../texts/de.js';
import { h } from '../dom.js';
import { button, card, pageHeader, section, sectionFoot, segmented } from '../components.js';
import { resultPanel } from '../game/result.js';
import { formatText, playerName, starterText, turnText } from '../match-text.js';

export const title = T.spielen.navTitle;

/** So lange (ms) nimmt "Ersetzen" nach dem Öffnen der Abfrage nichts an: Ein Doppeltipp auf "Spiel starten" verwirft kein Spiel. */
const ASK_LOCK = 500;

/** Karte zum offenen Spiel. Alle Werte kommen aus getView(), die Meldung am Leg- und Matchende ist die der Ergebnisanzeige. */
function openGameCard(view) {
  const t = T.spielen;
  const active = view.players.findIndex((p) => p.id === view.activePlayerId);
  const stateText = view.phase !== 'playing' ? resultPanel(view).getAttribute('aria-label') : view.hasDarts ? turnText(active) : starterText(active);
  const el = card(
    {
      title: t.openTitle,
      text: `${view.startScore} · ${formatText(view.format)} · ${fill(T.game.legName, { n: view.legNumber })}`,
      actions: button({ label: t.openBack, variant: 'primary', block: true, href: '#/spiel' }),
    },
    h(
      'ul',
      { class: 'open-game' },
      ...view.players.map((p, i) =>
        h(
          'li',
          { class: `open-game__player${i === active ? ' open-game__player--active' : ''}` },
          h('span', null, playerName(i)),
          h('span', null, `${T.game.legsShort} ${p.legsWon}`),
          h('span', null, `${t.openRest} `, h('strong', null, String(p.rest))),
        ),
      ),
    ),
    h('p', { class: 'open-game__state' }, stateText),
    h('p', { class: 'card__text' }, t.openText),
  );
  el.classList.add('card--open-game');
  return el;
}

export function render() {
  const t = T.spielen;
  const typeNames = { [FORMAT.bestOf]: t.bestOf, [FORMAT.fixedLegs]: t.legCount };
  const startBtn = button({ label: '', variant: 'primary', size: 'lg', block: true, href: '#/spiel' });

  /** Baustein für eine Auswahl; jede Änderung aktualisiert die Seite. */
  const control = (label, options, value, set, wrap) =>
    segmented({
      label,
      options,
      value,
      wrap,
      onChange: (v) => {
        set(v);
        refresh();
      },
    });

  const { startScore, players, first } = matchSetup.get();
  const playerNames = { 1: t.solo, 2: t.two };

  // ---------- Format: Umschalter "Best of / Leg-Anzahl" (nur wenn beides erlaubt ist), darunter die Zahlen ----------
  const typeControl = control(t.format, Object.entries(typeNames), matchSetup.get().format.type, matchSetup.setFormatType);
  const formatFoot = sectionFoot('');
  let legsControl = h('div');
  let shownType = null;
  const formatSection = section(t.format, typeControl, legsControl, formatFoot);
  const formatTitle = formatSection.querySelector('h2');

  function refreshFormat({ format, formats, legChoices }) {
    const single = formats.length === 1;
    if (single) typeControl.remove();
    else if (!typeControl.parentNode) formatTitle.after(typeControl);
    typeControl.setValue(format.type);
    if (format.type !== shownType) {
      const next = control(typeNames[format.type], legChoices.map((n) => [n, String(n)]), format.legs, matchSetup.setLegs, legChoices.length > 5);
      legsControl.replaceWith(next);
      legsControl = next;
      shownType = format.type;
    }
    formatTitle.textContent = single ? typeNames[format.type] : t.format;
    formatFoot.textContent = format.type === FORMAT.bestOf ? t.bestOfHint : single ? t.legCountHintSolo : t.legCountHint;
  }

  // ---------- Erster Anwurf ----------
  const firstSection = section(
    t.first,
    control(t.first, [[0, playerName(0)], [1, playerName(1)], [RANDOM, t.random]], first, matchSetup.setFirst),
  );

  function refresh() {
    ask(false); // Auswahl geändert: Die Abfrage gilt nicht mehr
    const setup = matchSetup.get();
    refreshFormat(setup);
    firstSection.hidden = setup.players === 1;
    startBtn.textContent = `${t.startButton} · ${setup.startScore} · ${formatText(setup.format)}`;
  }

  function start(event) {
    try {
      matchSetup.start(); // danach öffnet der Link den Spielbildschirm
    } catch (err) {
      event.preventDefault(); // vom Kern abgelehnt: auf der Seite bleiben
      console.error('Spiel konnte nicht gestartet werden:', err);
    }
  }
  startBtn.addEventListener('click', (event) => {
    if (matchStore.getView() === null) return start(event);
    event.preventDefault();
    ask(true);
    askedAt = performance.now();
    cancelBtn.focus({ preventScroll: true });
  });

  // ---------- Sicherheitsabfrage, steht an der Stelle der Starttaste ----------
  let askedAt = 0;
  const cancelBtn = button({
    label: t.replaceCancel,
    variant: 'secondary',
    onClick: () => {
      ask(false);
      startBtn.focus({ preventScroll: true });
    },
  });
  const replaceBtn = button({ label: t.replaceConfirm, variant: 'primary', href: '#/spiel' });
  replaceBtn.addEventListener('click', (event) => (performance.now() < askedAt + ASK_LOCK ? event.preventDefault() : start(event)));
  const askEl = h(
    'div',
    { class: 'start-ask', role: 'group', 'aria-label': t.replaceAsk },
    h('strong', { class: 'start-ask__title' }, t.replaceAsk),
    h('p', null, t.replaceText),
    h('div', { class: 'start-ask__actions' }, cancelBtn, replaceBtn),
  );
  const actionBar = h('div', { class: 'action-bar' });
  const note = h('p', { class: 'section__foot' }, t.stageNote);

  function ask(open) {
    actionBar.replaceChildren(...(open ? [askEl] : [startBtn, note]));
  }

  const openView = matchStore.getView();
  const page = h(
    'div',
    { class: 'page' },
    pageHeader(t.title),
    openView ? openGameCard(openView) : null,
    section(t.startValue, control(t.startValue, START_SCORES.map((n) => [n, String(n)]), startScore, matchSetup.setStartScore), sectionFoot(t.rules)),
    section(t.players, control(t.players, PLAYER_COUNTS.map((n) => [n, playerNames[n]]), players, matchSetup.setPlayers)),
    formatSection,
    firstSection,
    actionBar,
  );
  refresh();
  return page;
}
