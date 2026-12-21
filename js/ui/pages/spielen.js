/* Neues Spiel einrichten. Bis Phase 3 führt "Spiel starten" in die Spielbildschirm-Vorschau. */

import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { button, pageHeader, section, sectionFoot, segmented } from '../components.js';

export const title = T.spielen.navTitle;

// Auswahl bleibt erhalten, solange die App geöffnet ist (dauerhaft ab Phase 4)
const choice = { start: 501, legs: 3, players: 2, first: 0 };

export function render() {
  const t = T.spielen;
  const startBtn = button({ label: '', variant: 'primary', size: 'lg', block: true, href: '#/spiel' });

  function updateHref() {
    // "Zufall" wird erst beim Antippen ausgelost
    const first = choice.first === 'r' ? Math.round(Math.random()) : choice.first;
    startBtn.setAttribute('href', `#/spiel/${choice.start}/${choice.players}/${choice.players === 2 ? first : 0}`);
  }
  function refresh() {
    startBtn.textContent = `${t.startButton} · ${choice.start} · Best of ${choice.legs}`;
    updateHref();
    firstSection.hidden = choice.players !== 2;
  }
  startBtn.addEventListener('click', updateHref);
  const set = (key) => (v) => {
    choice[key] = v;
    refresh();
  };

  const firstSection = section(
    t.first,
    segmented({ label: t.first, options: [[0, 'Du'], [1, 'Gast'], ['r', t.random]], value: choice.first, onChange: set('first') }),
  );

  const page = h(
    'div',
    { class: 'page' },
    pageHeader(t.title),
    section(t.startValue, segmented({ label: t.startValue, options: [[301, '301'], [501, '501']], value: choice.start, onChange: set('start') }), sectionFoot(t.rules)),
    section(
      t.format,
      segmented({ label: t.format, options: [1, 3, 5, 7].map((n) => [n, `Bo${n}`]), value: choice.legs, onChange: set('legs') }),
      sectionFoot(t.formatHint),
    ),
    section(t.players, segmented({ label: t.players, options: [[1, t.solo], [2, t.two]], value: choice.players, onChange: set('players') })),
    firstSection,
    h('div', { class: 'action-bar' }, startBtn, h('p', { class: 'section__foot' }, t.previewNote)),
  );
  refresh();
  return page;
}
