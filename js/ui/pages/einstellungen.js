import { APP } from '../../config.js';
import { applyUpdate, checkForUpdate, getPwaState, isStandalone, subscribePwa } from '../../pwa/register.js';
import { getCheckoutHelp, setCheckoutHelp, subscribeCheckoutHelp } from '../../state/checkout-help.js';
import { matchStore } from '../../state/match.js';
import { getQuickPicks, subscribeQuickPicks } from '../../state/quickpicks.js';
import { storage } from '../../state/storage.js';
import { getTheme } from '../../state/theme.js';
import { T } from '../../texts/de.js';
import { h } from '../dom.js';
import { segmentShort } from '../segments.js';
import { badge, button, list, pageHeader, section, sectionFoot, switchRow } from '../components.js';
import { guardReload } from '../reload-guard.js';

export const title = T.einstellungen.title;

/** So lange (ms) nimmt die Bestätigung nach dem Öffnen der Abfrage nichts an: Ein Doppeltipp verwirft kein Spiel. */
const ASK_LOCK = 500;

function offlineText(status) {
  const t = T.einstellungen;
  return (
    { ready: t.offline_ready, unsupported: t.offline_unsupported, insecure: t.offline_insecure, error: t.offline_error }[status] ??
    t.offline_pending
  );
}

function updateText(pwa) {
  const t = T.einstellungen;
  if (pwa.checking) return t.updateChecking;
  if (pwa.updateAvailable) return t.updateFound;
  if (pwa.lastCheckResult === 'none') return t.updateNone;
  if (pwa.lastCheckResult === 'failed') return t.updateFailed;
  return '';
}

const quickPickSummary = () => [...getQuickPicks().map(segmentShort), T.game.miss].join(' · ');

export function render(ctx) {
  const t = T.einstellungen;
  const page = h('div', { class: 'page' }, pageHeader(t.title));

  // --- Spiel ---
  const helpRow = switchRow({ label: t.checkoutHelp, hint: t.checkoutHelpHint, value: getCheckoutHelp(), onChange: setCheckoutHelp });
  ctx.onCleanup(subscribeCheckoutHelp(helpRow.setValue));
  const gameList = list([{ key: 'quickpicks', label: t.quickPicks, hint: quickPickSummary(), href: '#/schnellwahl' }, { element: helpRow }]);
  ctx.onCleanup(
    subscribeQuickPicks(() => {
      gameList.querySelector('[data-hint="quickpicks"]').textContent = quickPickSummary();
    }),
  );
  page.append(section(t.gameTitle, gameList));

  // --- Darstellung ---
  page.append(section(t.lookTitle, list([{ key: 'theme', label: t.theme, value: T.erscheinungsbild.names[getTheme()], href: '#/erscheinungsbild' }])));

  // --- App ---
  page.append(
    section(
      t.appTitle,
      list([
        { label: t.version, value: APP.version },
        { label: t.stage, value: `Phase ${APP.phase} – ${APP.phaseName}` },
        { label: t.concept, value: APP.conceptVersion },
      ]),
    ),
  );

  // --- Dieses Gerät (Live-Werte) ---
  const deviceList = list([
    { key: 'online', label: t.online, value: '' },
    { key: 'installed', label: t.installed, value: isStandalone() ? t.installed_yes : t.installed_no },
    { key: 'offline', label: t.offline, value: '' },
    { key: 'persisted', label: t.persisted, value: '' },
  ]);
  const valueEl = (key) => deviceList.querySelector(`[data-value="${key}"]`);

  function refreshDevice() {
    valueEl('online').textContent = navigator.onLine ? t.online_yes : t.online_no;
    valueEl('offline').textContent = offlineText(getPwaState().status);
    valueEl('offline').classList.toggle('list__value--ok', getPwaState().status === 'ready');
  }
  // Zugesagt heißt: Der Browser löscht die Spiele nicht von selbst, wenn der Platz knapp wird
  Promise.resolve(navigator.storage?.persisted?.()).then(
    (on) => (valueEl('persisted').textContent = on ? t.persisted_yes : t.persisted_no),
    () => (valueEl('persisted').textContent = t.persisted_no),
  );
  refreshDevice();
  window.addEventListener('online', refreshDevice);
  window.addEventListener('offline', refreshDevice);
  ctx.onCleanup(() => {
    window.removeEventListener('online', refreshDevice);
    window.removeEventListener('offline', refreshDevice);
  });
  page.append(section(t.deviceTitle, deviceList));

  // --- Aktualisierung (Zeile wie ein iOS-Button) ---
  const updateBtn = h('button', { class: 'btn btn--ghost btn--block', type: 'button', style: 'justify-content: flex-start; background: var(--c-surface)' });

  // Mit offenem Spiel fragt die Aktualisierung nach, denn sie lädt die App neu
  let askedAt = 0;
  const cancelBtn = button({
    label: t.updateCancel,
    variant: 'secondary',
    onClick: () => {
      askEl.replaceWith(updateBtn);
      updateBtn.focus({ preventScroll: true });
    },
  });
  const confirmBtn = button({
    label: t.updateConfirm,
    variant: 'primary',
    onClick: () => {
      if (performance.now() < askedAt + ASK_LOCK) return;
      guardReload(false); // schon bestätigt, der Browser soll nicht noch einmal fragen
      applyUpdate();
    },
  });
  const askText = h('p');
  const askEl = h(
    'div',
    { class: 'start-ask', role: 'group', 'aria-label': t.updateAsk },
    h('strong', { class: 'start-ask__title' }, t.updateAsk),
    askText,
    h('div', { class: 'start-ask__actions' }, cancelBtn, confirmBtn),
  );
  function startUpdate() {
    const view = matchStore.getView();
    if (view === null) return applyUpdate();
    askText.textContent = !view.hasDarts ? t.updateAskEmpty : storage.getState().warning ? t.updateAskUnsaved : t.updateAskText;
    updateBtn.replaceWith(askEl);
    askedAt = performance.now();
    cancelBtn.focus({ preventScroll: true });
  }

  const message = sectionFoot('');
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  function refreshUpdate(pwa = getPwaState()) {
    refreshDevice();
    message.textContent = updateText(pwa);
    updateBtn.textContent = pwa.updateAvailable ? t.updateApply : t.updateCheck;
    updateBtn.onclick = pwa.updateAvailable ? startUpdate : checkForUpdate;
    updateBtn.disabled = !pwa.updateAvailable && (pwa.checking || pwa.status !== 'ready');
  }
  refreshUpdate();
  ctx.onCleanup(subscribePwa(refreshUpdate));
  page.append(section(t.updateTitle, updateBtn, message));

  // --- Spätere Funktionen ---
  page.append(section(t.soonTitle, list(t.soon.map(([label, phaseKey]) => ({ label, badge: badge(T.phase[phaseKey]) })))));

  // --- Entwicklung ---
  page.append(section(t.devTitle, list([{ label: t.designPreview, hint: t.designPreviewHint, href: '#/design' }])));

  return page;
}
