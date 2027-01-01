/*
 * Bedient die echte App in einem Rahmen mit fester Größe (nur im Browser, tests/index.html).
 * Der Rahmen stellt nur die Fenstergröße nach, kein iPhone: keine Safe Areas, keine Touch-Bedienung, kein Safari.
 */

const FRAME_URL = new URL('./frame.html', import.meta.url).href;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitFor(condition, what, timeout = 5000) {
  const end = performance.now() + timeout;
  for (;;) {
    const value = condition();
    if (value) return value;
    if (performance.now() > end) throw new Error(`Zeit abgelaufen: ${what}`);
    await sleep(5);
  }
}

/**
 * Eigener Speicher für die App im Rahmen: Datenbank, Notfallkopie und Fenstersperre bekommen einen eigenen Namen. So bleiben die
 * Tests voneinander und von deiner wirklich benutzten App getrennt. Mit derselben Box findet ein zweiter Rahmen alles wieder vor.
 */
export function newBox() {
  const prefix = `darts-test-${Date.now()}-${Math.random().toString(36).slice(2)}-`;
  const copyKey = `${prefix}darts.notfallkopie`;
  return {
    dbName: `${prefix}darts-app`,
    copy: () => localStorage.getItem(copyKey),
    install(win) {
      const { open } = win.IDBFactory.prototype;
      win.IDBFactory.prototype.open = function (name, ...rest) {
        return open.call(this, prefix + name, ...rest);
      };
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const original = win.Storage.prototype[method];
        win.Storage.prototype[method] = function (key, ...rest) {
          return original.call(this, key === 'darts.notfallkopie' ? copyKey : key, ...rest);
        };
      }
      const { request } = win.LockManager?.prototype ?? {};
      if (request) win.LockManager.prototype.request = function (name, ...rest) {
        return request.call(this, prefix + name, ...rest);
      };
    },
    clear() {
      localStorage.removeItem(copyKey);
      return new Promise((resolve) => (indexedDB.deleteDatabase(`${prefix}darts-app`).onsuccess = resolve));
    },
  };
}

/**
 * Öffnet die App, führt fn aus und räumt auf. Fehler in der App lassen den Test scheitern.
 * box: Speicher aus newBox(), sonst ein eigener, leerer. before(win) läuft im Rahmen, bevor die App startet.
 * ready: worauf gewartet wird, bevor fn beginnt.
 */
export async function withApp({ width = 390, height = 844, hash = '#/start', box = null, before = null, ready = null }, fn) {
  const own = box ?? newBox();
  globalThis.prepareFrame = (win) => {
    own.install(win);
    before?.(win);
  };
  const frame = document.createElement('iframe');
  frame.title = 'App im Test';
  // Sichtbar für den Browser (sonst bremst er den Rahmen), aber nicht für dich
  frame.style.cssText = `position:fixed;top:0;left:0;width:${width}px;height:${height}px;border:0;opacity:0;pointer-events:none`;
  frame.src = FRAME_URL + hash;
  document.body.append(frame);
  const errors = [];
  try {
    await waitFor(ready ? () => ready(frame.contentDocument) : () => frame.contentDocument?.querySelector('#main [data-page-title]') && frame.contentDocument.body.dataset.route !== undefined, 'App startet', 8000);
    const win = frame.contentWindow;
    win.addEventListener('error', (e) => errors.push(e.message));
    win.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
    const consoleError = win.console.error;
    win.console.error = (...args) => {
      errors.push(args.map(String).join(' '));
      consoleError.apply(win.console, args);
    };
    const style = win.document.createElement('style');
    style.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
    win.document.head.append(style);

    await fn(createApp(win));
    if (errors.length) throw new Error(`Fehler in der App: ${errors.slice(0, 3).join(' | ')}`);
  } finally {
    frame.remove();
    if (!box) await own.clear();
  }
}

function createApp(win) {
  const doc = win.document;
  const all = (selector) => [...doc.querySelectorAll(selector)];
  const one = (selector) => {
    const el = doc.querySelector(selector);
    if (!el) throw new Error(`Nicht gefunden: ${selector}`);
    return el;
  };
  const text = (el) => el.innerText.replace(/\s+/g, ' ').trim();
  // Uhr der App vorstellen, damit Tests die kurze Sperre am Leg- und Matchende nicht abwarten müssen
  const { performance } = win;
  const now = performance.now.bind(performance);
  let ahead = 0;
  performance.now = () => now() + ahead;

  const app = {
    win,
    doc,
    all,
    one,
    text: (selector) => text(one(selector)),
    texts: (selector) => all(selector).map(text),
    visible: (selector) => all(selector).some((el) => el.getClientRects().length > 0),
    click: (selector) => one(selector).click(),
    /** Lässt für die App Zeit vergehen (Standard: länger als die Sperre nach Leg- und Matchende). */
    pass: (ms = 600) => (ahead += ms),
    /** Klickt das Bedienelement mit genau dieser Beschriftung (oder passend zu einem Muster). */
    press(label) {
      const match = (el) => (label instanceof RegExp ? label.test(text(el)) : text(el) === label);
      const el = all('a, button').find((e) => match(e) && e.getClientRects().length > 0);
      if (!el) throw new Error(`Keine Taste „${label}“`);
      el.click();
    },
    /** Wartet nach action auf den Aufbau der Seite route. */
    async navigate(route, action) {
      const before = doc.querySelector('#main').firstElementChild;
      action();
      await waitFor(() => doc.body.dataset.route === route && doc.querySelector('#main').firstElementChild !== before, `Seite ${route}`);
    },
    go: (hash) => app.navigate(hash.split('/')[1], () => (win.location.hash = hash)),
  };
  return app;
}

/** Spielzustand der App im Rahmen (eigene Fassung, unabhängig von der Testseite). */
export const storeOf = async (app) => (await app.win.eval(`import('${new URL('../../js/state/match.js', import.meta.url).href}')`)).matchStore;

/**
 * Ist noch genau dieses Spiel da? Legs, Aufnahmen, Darts und Protokoll müssen dieselben Objekte sein. Pausieren und Fortsetzen
 * dürfen an der Session nur Status und Änderungszeit ändern.
 */
export function sameGame(store, match) {
  const now = store.getMatch();
  const rest = ({ session: { status, updatedAt, ...session } }) => JSON.stringify(session);
  return now !== null && ['legs', 'turns', 'darts', 'revisions'].every((part) => now[part] === match[part]) && rest(now) === rest(match);
}

/** Speicherung der App im Rahmen und Warten, bis alles gespeichert ist. */
export const storageOf = async (app) => (await app.win.eval(`import('${new URL('../../js/state/storage.js', import.meta.url).href}')`)).storage;
export const saved = async (app) => {
  const storage = await storageOf(app);
  await waitFor(() => !storage.getState().unsaved, 'gespeichert');
};

/** Lässt ab jetzt jeden Zugriff der App auf ihre Datenbank scheitern, wie nach einem Verbindungsverlust unter iOS. Liefert die Reparatur. */
export function breakDatabase(app) {
  const { prototype } = app.win.IDBDatabase;
  const { transaction } = prototype;
  prototype.transaction = () => {
    throw new app.win.DOMException('Verbindung verloren (Test)', 'InvalidStateError');
  };
  const { warn } = app.win.console;
  app.win.console.warn = () => {};
  return () => {
    prototype.transaction = transaction;
    app.win.console.warn = warn;
  };
}

/** Startet ein Spiel im Spielzustand und öffnet den Spielbildschirm. */
export async function startGame(app, { start = 501, players = 2, first = 0, format = { type: 'fixedLegs', legs: 1 } } = {}) {
  const store = await storeOf(app);
  store.start({ startScore: start, players, first, format });
  await app.go('#/spiel');
  return store;
}

/**
 * Der Rahmen läuft ohne Service Worker. Bildet einen nach und bindet die App neu daran an.
 * offer(): Eine neue Version liegt bereit. takeOver(): Sie hat übernommen, z. B. in einem zweiten Tab bestätigt.
 * find(): Eine neue Version wird gefunden und lädt noch, bis finish() oder fail() folgt. search: was bei einer Suche passiert.
 */
export async function fakeUpdates(app) {
  const { win } = app;
  const target = (props) => Object.assign(new win.EventTarget(), props);
  const worker = (state) => target({ state, messages: [], postMessage: function (message) { this.messages.push(message); } });
  const registration = target({ waiting: null, installing: null, update: async () => updates.search() });
  const container = target({ controller: worker('activated'), register: async () => registration, ready: Promise.resolve(registration) });
  Object.defineProperty(win.navigator, 'serviceWorker', { value: container, configurable: true });
  const log = { reloads: 0 };
  win.addEventListener('pagehide', () => log.reloads++);
  const { initPwa } = await win.eval(`import('${new URL('../../js/pwa/register.js', import.meta.url).href}')`);
  const updates = {
    log,
    search: () => {},
    find() {
      const next = worker('installing');
      registration.installing = next;
      registration.dispatchEvent(new win.Event('updatefound'));
      const settle = (state) => {
        next.state = state;
        registration.installing = null;
        if (state === 'installed') registration.waiting = next;
        next.dispatchEvent(new win.Event('statechange'));
        return next;
      };
      return { finish: () => settle('installed'), fail: () => settle('redundant') };
    },
    offer: () => updates.find().finish(),
    takeOver() {
      registration.waiting = null;
      container.dispatchEvent(new win.Event('controllerchange'));
    },
  };
  await initPwa();
  return updates;
}

/** Darts, mit denen ein Leg ohne Fehlwurf endet. */
export const LEG = { 301: 'T20 T20 T20 T20 T7 D20'.split(' '), 501: 'T20 T20 T20 T20 T20 T20 T20 T19 D12'.split(' ') };

/** Spielt das laufende Leg über die Tasten: winner (0 oder 1) checkt aus, der andere wirft nur Miss. */
export function winLeg(app, store, winner) {
  const game = gameOf(app);
  const codes = [...LEG[store.getView().startScore]];
  while (codes.length) game.tap(game.active()[0] === winner ? codes.shift() : 'MISS');
  app.pass();
}

/** Drückt eine Taste des Ergebnisses und wartet die Sperre danach ab. */
export function pressResult(app, label) {
  app.press(label);
  app.pass();
}

/** Öffnet über das Menü die Abfrage „Spiel abbrechen?“ und wartet den Schutz vor Doppeltipps ab. */
export function askAbort(app) {
  app.press('Menü');
  app.press('Spiel abbrechen');
  app.pass();
}

/** Öffnet über das Menü die Abfrage „Spiel neu starten?“ und wartet den Schutz vor Doppeltipps ab. */
export function askRestart(app) {
  app.press('Menü');
  app.press('Neues Spiel starten');
  app.pass();
}

/** Bedienung und Anzeige der Korrektur. Wartet nach jedem Wechsel der Ansicht den Schutz vor Doppeltipps ab. */
export function fixOf(app) {
  const then = (action) => {
    action();
    app.pass();
  };
  const fix = {
    /** Öffnet die Liste über das Menü. */
    open: () =>
      then(() => {
        app.press('Menü');
        app.press(/^Aufnahmen korrigieren/);
      }),
    view: () => app.one('.fix').dataset.view,
    /** Aufnahme in der Liste, 0 ist die neueste. */
    openTurn: (i) => then(() => app.all('.fix [data-turn]')[i].click()),
    pickDart: (i) => app.all('.fix [data-dart]')[i].click(),
    pickPlace: (n) => app.click(`.fix [data-place="${n}"]`),
    picked: () => app.texts('.fix [aria-pressed="true"]').join(),
    /** Gibt einen Treffer über die Tasten der Korrektur ein. */
    tap: (code) =>
      then(() => {
        if (code === 'MISS') app.click('.fix .key--miss');
        else if (code === 'BULL') app.click('.fix [data-key="bull"]');
        else if (code === 'BULLSEYE') app.click('.fix [data-key="bullseye"]');
        else {
          if (code[0] !== 'S') app.click(`.fix .key--mult[data-mult="${{ D: 2, T: 3 }[code[0]]}"]`);
          app.click(`.fix .key--num[data-num="${code.slice(1)}"]`);
        }
      }),
    facts: () => app.texts('.fix__facts li'),
    rows: () => app.texts('.fix__row'),
    apply: () => then(() => app.press('Übernehmen')),
  };
  return fix;
}

/** Bedienung und Anzeige des Spielbildschirms. */
export function gameOf(app) {
  const card = (i) => `.pcard[data-player="${i}"]`;
  const game = {
    /** Tippt Darts so ein wie ein Spieler: Trefferart wählen, dann die Zahl. Nie über die Schnellwahl. */
    tap(codes) {
      for (const code of codes.split(' ')) {
        if (code === 'MISS') app.click('.key--miss');
        else if (code === 'BULL') app.click('[data-key="bull"]');
        else if (code === 'BULLSEYE') app.click('[data-key="bullseye"]');
        else {
          if (code[0] !== 'S') game.mult({ D: 2, T: 3 }[code[0]]);
          app.click(`.key--num[data-num="${code.slice(1)}"]`);
        }
      }
    },
    mult: (m) => app.click(`.key--mult[data-mult="${m}"]`),
    undo: (times = 1) => {
      for (let i = 0; i < times; i++) app.click('.key--undo');
    },
    selectedMult: () => app.text('.key--mult[aria-checked="true"]'),
    numbers: () => app.texts('.key--num'),
    quick: () => app.texts('.pad__row:first-child .key'),
    rests: () => app.texts('.pcard__rest'),
    slots: () => app.texts('.turn__slot strong'),
    sum: () => app.text('.turn__sum strong'),
    active: () => app.all('.pcard--active').map((el) => Number(el.dataset.player)),
    last: (i) => ({ darts: app.texts(`${card(i)} .dchip`), sum: app.text(`${card(i)} [data-last-sum]`) }),
    meta: (i) => app.one(`${card(i)} .pcard__meta`).textContent,
    status: () => app.text('.game__status'),
    /** Weg zum Checkout. Ein Setup ist kein Checkout und steht nur in setup(). */
    route: () => app.texts('.checkout:not(.checkout--setup) .checkout__step'),
    setup: () => app.all('.checkout--setup > *').map((el) => el.textContent).join(' '),
    checkoutShown: () => app.all('.checkout--on').length === 1,
    locked: () => app.all('.game .key:not(.key--undo)').every((k) => k.disabled),
    legsWon: () => app.texts('.pcard__head span:last-child').map((s) => Number(s.replace(/\D/g, ''))),
    /** Ergebnis am Leg- und Matchende oder null: Überschrift, Stand, Zeile darunter, Tabelle, sichtbare Tasten. */
    result: () =>
      app.all('.result').length === 0
        ? null
        : {
            title: app.text('.result__title'),
            score: app.text('.result__score'),
            sub: app.texts('.result__sub').join(),
            table: app.all('.result__table tr').map((tr) => [...tr.children].map((c) => c.innerText.trim())),
            buttons: app.all('.pad button, .turn .key--undo').filter((b) => app.win.getComputedStyle(b).visibility !== 'hidden').map((b) => b.innerText.trim()),
          },
  };
  return game;
}
