/* Einstiegspunkt der App: Navigation aufbauen, Router starten, PWA anbinden. */

import { APP } from './config.js';
import { isRunning, matchStore } from './state/match.js';
import { T } from './texts/de.js';
import { h } from './ui/dom.js';
import { button, pageHeader } from './ui/components.js';
import { renderNav, setActiveNav } from './ui/nav.js';
import { guardReload } from './ui/reload-guard.js';
import { createRouter } from './ui/router.js';
import { applyUpdate, getPwaState, holdReload, initPwa, subscribePwa } from './pwa/register.js';

const navEl = document.getElementById('nav');
const outlet = document.getElementById('main');
const toastRegion = document.getElementById('toasts');

renderNav(navEl);

// Seiten werden erst beim Aufruf geladen (dynamischer Import)
const routes = {
  start: () => import('./ui/pages/start.js'),
  spielen: () => import('./ui/pages/spielen.js'),
  training: () => import('./ui/pages/training.js'),
  statistik: () => import('./ui/pages/statistik.js'),
  einstellungen: () => import('./ui/pages/einstellungen.js'),
  design: () => import('./ui/pages/design.js'),
  erscheinungsbild: () => import('./ui/pages/erscheinungsbild.js'),
  schnellwahl: () => import('./ui/pages/schnellwahl.js'),
  spiel: () => import('./ui/pages/spiel.js'),
};

const router = createRouter({
  routes,
  outlet,
  onNavigate: (routeId) => {
    setActiveNav(navEl, routeId);
    document.body.dataset.route = routeId ?? '';
    document.body.classList.remove('is-scrolled');
  },
  notFound: () => ({
    title: T.notFound.title,
    node: h('div', { class: 'page' }, pageHeader(T.notFound.title, T.notFound.text), button({ label: T.notFound.home, variant: 'primary', href: '#/start' })),
  }),
  onError: () => ({
    title: T.error.title,
    node: h(
      'div',
      { class: 'page' },
      pageHeader(T.error.title, matchStore.getView() ? T.error.textGame : T.error.text),
      button({ label: T.error.reload, variant: 'primary', onClick: () => location.reload() }),
    ),
  }),
});

router.start();

// iOS-Verhalten: Beim Scrollen erscheint oben eine kleine Titelleiste (css/layout.css, .topbar)
outlet.addEventListener(
  'scroll',
  () => document.body.classList.toggle('is-scrolled', outlet.scrollTop > 44),
  { passive: true },
);

// --- Update-Hinweis (nur wenn eine neue Version bereitliegt und gerade kein Spiel läuft) ---
let updateToast = null;
let pagesLoaded = false;

/**
 * Lädt beim Spielstart alle Seiten der laufenden Version. So mischen sich im Spiel nie zwei Versionen, auch wenn dieser Tab
 * eingefroren ist, während ein zweiter aktualisiert: Von der neuen Version erfährt er dann erst, wenn die alten Dateien weg sind.
 */
function loadAllPages() {
  if (pagesLoaded) return;
  pagesLoaded = true;
  Promise.allSettled(Object.values(routes).map((load) => load()));
}

function refreshUpdate() {
  const running = isRunning(matchStore.getView());
  const { updateAvailable } = getPwaState();
  if (running) loadAllPages();
  if (updateAvailable && !running && !updateToast) {
    updateToast = h(
      'div',
      { class: 'toast', role: 'status' },
      h('span', { class: 'toast__text' }, T.update.available),
      button({ label: T.update.apply, variant: 'secondary', onClick: applyUpdate }),
    );
    toastRegion.append(updateToast);
  } else if (running) {
    updateToast?.remove();
    updateToast = null;
  }
}
subscribePwa(refreshUpdate);

// --- Schutz des Spiels, das nur im Arbeitsspeicher liegt ---
matchStore.subscribe((view) => {
  guardReload(isRunning(view) && view.hasDarts);
  holdReload(view !== null); // auch das Ergebnis bleibt stehen, bis es mit "Fertig" geschlossen ist
  refreshUpdate();
});

initPwa();

console.info(`${APP.name} ${APP.version} (Phase ${APP.phase}: ${APP.phaseName})`);
