/*
 * PWA-Anbindung: Service Worker registrieren, Offline-Bereitschaft und Updates melden.
 * Der Service Worker selbst steht in service-worker.js im Hauptordner.
 */

const listeners = new Set();

const state = {
  /** 'unsupported' | 'insecure' | 'registering' | 'ready' | 'error' */
  status: 'registering',
  updateAvailable: false,
  checking: false,
  lastCheckResult: null, // null | 'none' | 'found'
};

let registration = null;
let reloading = false;

export function getPwaState() {
  return { ...state };
}

export function subscribePwa(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function update(partial) {
  Object.assign(state, partial);
  for (const fn of listeners) fn(getPwaState());
}

export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function watchInstalling(worker) {
  // "installed" mit vorhandenem Controller = es gab schon eine Version, dies ist ein Update
  const check = () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      update({ updateAvailable: true, lastCheckResult: 'found' });
    }
  };
  worker.addEventListener('statechange', check);
  check(); // falls der Worker schon fertig installiert ist, bevor wir zuhören
}

/** Registriert den Service Worker. Fehler werden gemeldet, die App läuft auch ohne. */
export async function initPwa() {
  if (!('serviceWorker' in navigator)) {
    update({ status: 'unsupported' });
    return;
  }
  if (!window.isSecureContext) {
    update({ status: 'insecure' });
    return;
  }

  try {
    registration = await navigator.serviceWorker.register('./service-worker.js', {
      scope: './',
      updateViaCache: 'none', // Update-Prüfung nie aus dem HTTP-Cache (wichtig bei GitHub Pages)
    });

    if (registration.waiting && navigator.serviceWorker.controller) update({ updateAvailable: true });
    if (registration.installing) watchInstalling(registration.installing);
    registration.addEventListener('updatefound', () => {
      if (registration.installing) watchInstalling(registration.installing);
    });

    // Neue Version übernommen: einmal neu laden
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading || !state.updateAvailable) return;
      reloading = true;
      location.reload();
    });

    await navigator.serviceWorker.ready; // aktiv = Dateien sind im Cache (Precache läuft in "install")
    update({ status: 'ready' });

    // Installierte Apps (iPhone/iPad) werden oft nur aus dem Hintergrund geholt: beim Zurückkehren prüfen
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration?.update().catch(() => {});
    });
  } catch (err) {
    console.error('Service Worker konnte nicht registriert werden:', err);
    update({ status: 'error' });
  }
}

/** Manuelle Update-Prüfung (Einstellungen). */
export async function checkForUpdate() {
  if (!registration) return;
  update({ checking: true, lastCheckResult: null });
  try {
    await registration.update();
    // Ein gefundener Worker meldet sich asynchron über "statechange"; kurz abwarten
    await new Promise((resolve) => setTimeout(resolve, 1200));
    if (registration.waiting && navigator.serviceWorker.controller) state.updateAvailable = true;
  } catch (err) {
    console.warn('Update-Prüfung nicht möglich:', err);
  }
  update({ checking: false, lastCheckResult: state.updateAvailable ? 'found' : 'none' });
}

/** Wartende neue Version aktivieren; die Seite lädt danach automatisch neu. */
export function applyUpdate() {
  if (registration?.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  else location.reload();
}
