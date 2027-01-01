/* Einstiegspunkt der App: Navigation aufbauen, Router starten, PWA anbinden. */

import { APP } from './config.js';
import { isRunning, matchStore } from './state/match.js';
import { storage } from './state/storage.js';
import { T } from './texts/de.js';
import { h } from './ui/dom.js';
import { button, pageHeader } from './ui/components.js';
import { renderNav, setActiveNav } from './ui/nav.js';
import { guardReload } from './ui/reload-guard.js';
import { createRouter, parseHash } from './ui/router.js';
import { applyUpdate, getPwaState, holdReload, initPwa, subscribePwa } from './pwa/register.js';

const navEl = document.getElementById('nav');
const outlet = document.getElementById('main');
const noticeEl = document.getElementById('notice');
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
      pageHeader(T.error.title, storage.getState().warning ? T.error.textUnsaved : T.error.text),
      button({ label: T.error.reload, variant: 'primary', onClick: () => location.reload() }),
    ),
  }),
});

// --- Start: erst den gespeicherten Stand laden, dann die erste Seite zeigen ---

/** Hinweis anstelle einer Seite, ohne Navigation. */
function showInstead(title, text) {
  navEl.hidden = true;
  outlet.replaceChildren(h('div', { class: 'page' }, pageHeader(title, text)));
}
const loadingHint = setTimeout(() => showInstead(T.app.name, T.storage.loading), 600); // meist ist der Stand vorher da

let guarded = false;
storage.subscribe(({ otherWindow, warning, unsaved }) => {
  if (otherWindow) {
    clearTimeout(loadingHint);
    showInstead(T.storage.otherTitle, T.storage.otherText);
  }
  noticeEl.hidden = !warning;
  noticeEl.textContent = warning ? T.storage[warning] : '';
  if (unsaved !== guarded) {
    guarded = unsaved;
    guardReload(unsaved); // der Browser fragt nur nach, solange etwas nicht gespeichert ist
    refreshHold();
  }
  refreshUpdate();
});
document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? storage.hide() : storage.show()));
window.addEventListener('pagehide', storage.hide);

storage.start(() => router.navigate()).then(() => {
  clearTimeout(loadingHint);
  navEl.hidden = false;
  // Auch wenn im Spiel neu geladen wurde: Das Spiel öffnet sich nicht von selbst, „Start“ bietet es an
  if (parseHash(location.hash).route === 'spiel') history.replaceState(null, '', '#/start');
  return router.start();
});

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
  // Mit einer Speicherwarnung kein Hinweis: Er läge darüber, und das Neuladen wäre gerade riskant
  const offered = getPwaState().updateAvailable && !running && !storage.getState().warning;
  if (running) loadAllPages();
  if (offered && !updateToast) {
    updateToast = h(
      'div',
      { class: 'toast', role: 'status' },
      h('span', { class: 'toast__text' }, T.update.available),
      button({ label: T.update.apply, variant: 'secondary', onClick: applyUpdate }),
    );
    toastRegion.append(updateToast);
  } else if (!offered) {
    updateToast?.remove();
    updateToast = null;
  }
}
subscribePwa(refreshUpdate);

// --- Kein Neuladen von selbst, solange ein Spiel läuft oder etwas nicht gespeichert ist ---
function refreshHold() {
  const view = matchStore.getView();
  // Ein pausiertes Spiel steht in der Datenbank, außer es hat noch keinen Dart. Ein Ergebnis bleibt stehen, bis "Fertig" es schließt.
  const atRest = view === null || (view.paused && view.hasDarts);
  holdReload(!atRest || storage.getState().unsaved);
}
matchStore.subscribe(() => {
  refreshHold();
  refreshUpdate();
});

initPwa();

console.info(`${APP.name} ${APP.version} (Phase ${APP.phase}: ${APP.phaseName})`);
