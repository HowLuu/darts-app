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
  lastCheckResult: null, // null | 'none' | 'found' | 'failed'
};

/** So lange (ms) darf eine Suche samt Laden der neuen Version dauern, danach gilt sie als fehlgeschlagen. */
const CHECK_TIMEOUT = 20000;

let registration = null;
let incoming = null; // zuletzt gefundene neue Version, egal ob von der App oder vom Browser gesucht
let reloading = false;
let held = false; // Neuladen aufschieben, siehe holdReload()
let reloadPending = false;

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
  incoming = worker;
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
      if (held) {
        reloadPending = true; // z. B. in einem zweiten Tab aktualisiert
        return;
      }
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

/** Wartet, bis eine gefundene Version vollständig geladen ist. Scheitert das, z. B. weil eine Datei fehlt, ist auch die Suche gescheitert. */
function loaded(worker) {
  return new Promise((resolve, reject) => {
    const check = () => {
      if (worker.state === 'redundant') reject(new Error('Die neue Version ließ sich nicht laden'));
      else if (worker.state !== 'installing') resolve();
    };
    worker.addEventListener('statechange', check);
    check();
  });
}

async function searchUpdate() {
  incoming = registration.installing; // lädt vielleicht schon, weil der Browser selbst gesucht hat
  await registration.update();
  // Ein gefundener Worker meldet sich asynchron über "updatefound"; kurz abwarten
  await new Promise((resolve) => setTimeout(resolve, 1200));
  if (incoming) await loaded(incoming);
}

/** Manuelle Update-Prüfung (Einstellungen). Eine schon bereitliegende Version bleibt auch nach einer gescheiterten Suche angeboten. */
export async function checkForUpdate() {
  if (!registration) return;
  update({ checking: true, lastCheckResult: null });
  let failed = false;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Zeit abgelaufen')), CHECK_TIMEOUT);
  });
  try {
    await Promise.race([searchUpdate(), timeout]);
  } catch (err) {
    failed = true;
    console.warn('Update-Prüfung nicht möglich:', err);
  }
  clearTimeout(timer);
  if (registration.waiting && navigator.serviceWorker.controller) state.updateAvailable = true;
  update({ checking: false, lastCheckResult: state.updateAvailable ? 'found' : failed ? 'failed' : 'none' });
}

/**
 * Schiebt das Neuladen nach einer Übernahme der neuen Version auf (true) oder holt es nach (false).
 * Wann das nötig ist, entscheidet js/app.js.
 */
export function holdReload(on) {
  held = on;
  if (on || !reloadPending) return;
  // Erst nach dem laufenden Klick: Die Seite, zu der er führt, steht dann schon in der Adresse
  setTimeout(() => {
    if (held || reloading) return;
    reloading = true;
    location.reload();
  });
}

/** Wartende neue Version aktivieren; die Seite lädt danach automatisch neu. Ein Aufschub gilt dann nicht mehr. */
export function applyUpdate() {
  held = false;
  if (registration?.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  else location.reload();
}
