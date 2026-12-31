/*
 * Service Worker: macht die App offlinefähig.
 *
 * Strategie: Alle Dateien der App (App-Shell) werden beim Installieren in einen Cache gelegt,
 * dessen Name die Version enthält. Danach wird aus dem Cache bedient ("cache first"). So sind alle
 * Dateien immer von derselben Version, auch offline. Eine neue Version erscheint nur, wenn
 * version.js erhöht wurde. Die App bietet dann "Aktualisieren" an.
 *
 * Wichtig: Die Datenbank (IndexedDB) liegt NICHT in diesem Cache und bleibt bei
 * Updates unberührt.
 */
importScripts('./version.js');

const VERSION = self.DARTS_APP.version;
const CACHE_PREFIX = 'darts-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${VERSION}`;

// Liste aller Dateien der App. tests/run-static.mjs prüft, dass sie vollständig und korrekt ist.
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './version.js',
  './css/variables.css',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/pages.css',
  './js/theme-boot.js',
  './js/app.js',
  './js/config.js',
  './js/texts/de.js',
  './js/pwa/register.js',
  './js/core/segments.js',
  './js/core/model.js',
  './js/core/x01.js',
  './js/core/correction.js',
  './js/core/checkout-table.js',
  './js/core/checkout.js',
  './js/core/stats.js',
  './js/data/db.js',
  './js/data/matches.js',
  './js/data/migrations.js',
  './js/data/schema.js',
  './js/data/validate.js',
  './js/state/checkout-help.js',
  './js/state/correction.js',
  './js/state/match.js',
  './js/state/match-setup.js',
  './js/state/match-view.js',
  './js/state/quickpicks.js',
  './js/state/storage.js',
  './js/state/theme.js',
  './js/ui/dom.js',
  './js/ui/segments.js',
  './js/ui/icons.js',
  './js/ui/match-text.js',
  './js/ui/game/correction.js',
  './js/ui/game/keypad.js',
  './js/ui/game/menu.js',
  './js/ui/game/open-game.js',
  './js/ui/game/result.js',
  './js/ui/components.js',
  './js/ui/nav.js',
  './js/ui/reload-guard.js',
  './js/ui/router.js',
  './js/ui/wake-lock.js',
  './js/ui/pages/start.js',
  './js/ui/pages/spielen.js',
  './js/ui/pages/training.js',
  './js/ui/pages/statistik.js',
  './js/ui/pages/einstellungen.js',
  './js/ui/pages/design.js',
  './js/ui/pages/erscheinungsbild.js',
  './js/ui/pages/schnellwahl.js',
  './js/ui/pages/spiel.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon-180.png',
  './assets/icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // cache: 'reload' umgeht den HTTP-Cache, damit wirklich die neuen Dateien geladen werden
      await Promise.all(
        PRECACHE.map(async (url) => {
          const response = await fetch(new Request(url, { cache: 'reload' }));
          if (!response.ok) throw new Error(`Precache fehlgeschlagen: ${url} (${response.status})`);
          await cache.put(url, response);
        }),
      );
      // Kein automatisches skipWaiting: Die App fragt, bevor sie auf die neue Version wechselt.
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // nur eigene Dateien

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      // Seitenaufrufe (auch mit #/Route oder Suchparametern) liefern immer die App-Shell
      if (request.mode === 'navigate') {
        const shell = (await cache.match('./index.html')) ?? (await cache.match('./'));
        if (shell) return shell;
        return fetch(request);
      }

      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;

      try {
        return await fetch(request);
      } catch {
        return new Response('Offline und nicht im Cache.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })(),
  );
});
