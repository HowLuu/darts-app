/*
 * Einfacher Hash-Router (#/start, #/spielen, ...).
 * Hash-Adressen funktionieren ohne Server-Konfiguration, auch auf GitHub Pages in einem Unterordner.
 *
 * Eine Seite ist ein Modul mit:
 *   export const title = 'Titel';
 *   export function render(ctx) -> Node
 * ctx = { route, rest, onCleanup(fn) }  (onCleanup: Aufräumfunktion, läuft beim Verlassen der Seite)
 */

import { DEFAULT_ROUTE } from '../config.js';

/** Ungültige Prozent-Kodierung (z. B. "%E0%A4") darf die App nicht zum Absturz bringen. */
function safeDecode(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function parseHash(hash) {
  const parts = String(hash ?? '')
    .replace(/^#\/?/, '')
    .split('/')
    .map(safeDecode)
    .filter(Boolean);
  const route = parts[0] ?? DEFAULT_ROUTE;
  return { route, rest: parts.slice(1) };
}

/**
 * Wechselt zu einer Seite, ohne dass die bisherige im Verlauf des Browsers bleibt. Übergeben wird die vollständige Adresse: Eine kurze
 * wie "#/start" ergänzt WebKit mit der Adresse des Fensters, aus dem der Aufruf ursprünglich kommt. Steht die App in einem Rahmen, ist das die falsche.
 */
export const replaceRoute = (hash) => location.replace(new URL(hash, location.href).href);

/**
 * @param {object} opts
 * @param {Record<string, () => Promise<{title: string, render: Function}>>} opts.routes  Seiten, geladen bei Bedarf
 * @param {(ctx: object) => {title: string, node: Node}} opts.notFound
 * @param {(error: unknown) => {title: string, node: Node}} opts.onError
 * @param {HTMLElement} opts.outlet    Container für den Seiteninhalt (scrollbar)
 * @param {(routeId: string | null) => void} [opts.onNavigate]
 */
export function createRouter({ routes, notFound, onError, outlet, onNavigate }) {
  let token = 0;
  let cleanups = [];
  let first = true;

  function runCleanups() {
    for (const fn of cleanups) {
      try {
        fn();
      } catch (err) {
        console.error('Aufräumen der Seite fehlgeschlagen:', err);
      }
    }
    cleanups = [];
  }

  async function navigate() {
    const myToken = ++token;
    const { route, rest } = parseHash(location.hash);
    const loader = Object.hasOwn(routes, route) ? routes[route] : null;

    let result;
    try {
      if (loader) {
        const page = await loader();
        if (myToken !== token) return; // inzwischen wurde woandershin navigiert
        runCleanups(); // Aufräumen der vorherigen Seite, bevor die neue aufgebaut wird
        const ctx = { route, rest, onCleanup: (fn) => cleanups.push(fn) };
        result = { title: page.title, node: page.render(ctx), routeId: route };
      } else {
        runCleanups();
        result = { ...notFound({ route, rest }), routeId: null };
      }
    } catch (err) {
      if (myToken !== token) return;
      console.error('Seite konnte nicht angezeigt werden:', err);
      runCleanups();
      result = { ...onError(err), routeId: null };
    }

    outlet.replaceChildren(result.node);
    outlet.scrollTop = 0;
    document.title = result.routeId === 'start' || !result.title ? 'Darts' : `${result.title} · Darts`;
    onNavigate?.(result.routeId);

    // Fokus auf die Seitenüberschrift (Tastatur- und Screenreader-Nutzung), nicht beim ersten Laden
    if (!first) outlet.querySelector('[data-page-title]')?.focus({ preventScroll: true });
    first = false;
  }

  function start() {
    if (!location.hash || location.hash === '#' || location.hash === '#/') {
      // Startseite ohne neuen Verlaufseintrag setzen
      history.replaceState(null, '', `${location.pathname}${location.search}#/${DEFAULT_ROUTE}`);
    }
    window.addEventListener('hashchange', navigate);
    return navigate();
  }

  return { start, navigate };
}
