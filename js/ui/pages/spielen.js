/* Neues Spiel einrichten. Bis Schritt 4 von Phase 3 führt "Spiel starten" in die Spielbildschirm-Vorschau. */

import { FORMAT, matchSetup, PLAYER_COUNTS, RANDOM, START_SCORES } from '../../state/match-setup.js';
import { fill, T } from '../../texts/de.js';
import { h } from '../dom.js';
import { button, pageHeader, section, sectionFoot, segmented } from '../components.js';

export const title = T.spielen.navTitle;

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
    control(t.first, [[0, 'Du'], [1, 'Gast'], [RANDOM, t.random]], first, matchSetup.setFirst),
  );

  function refresh() {
    const setup = matchSetup.get();
    refreshFormat(setup);
    firstSection.hidden = setup.players === 1;
    const { type, legs } = setup.format;
    const formatText = type === FORMAT.bestOf ? `${t.bestOf} ${legs}` : fill(legs === 1 ? t.oneLeg : t.manyLegs, { n: legs });
    startBtn.textContent = `${t.startButton} · ${setup.startScore} · ${formatText}`;
  }

  startBtn.addEventListener('click', (event) => {
    try {
      const game = matchSetup.start();
      // Die Vorschau liest ihre Einstellungen bis Schritt 4 aus der Adresse
      startBtn.setAttribute('href', `#/spiel/${game.startScore}/${game.players}/${game.first}`);
    } catch (err) {
      event.preventDefault(); // vom Kern abgelehnt: auf der Seite bleiben
      console.error('Spiel konnte nicht gestartet werden:', err);
    }
  });

  const page = h(
    'div',
    { class: 'page' },
    pageHeader(t.title),
    section(t.startValue, control(t.startValue, START_SCORES.map((n) => [n, String(n)]), startScore, matchSetup.setStartScore), sectionFoot(t.rules)),
    section(t.players, control(t.players, PLAYER_COUNTS.map((n) => [n, playerNames[n]]), players, matchSetup.setPlayers)),
    formatSection,
    firstSection,
    h('div', { class: 'action-bar' }, startBtn, h('p', { class: 'section__foot' }, t.previewNote)),
  );
  refresh();
  return page;
}
