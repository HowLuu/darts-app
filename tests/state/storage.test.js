/*
 * Speichern und Wiederherstellen (js/state/storage.js) mit echter Datenbank. Läuft nur im Browser (tests/index.html).
 *
 * Ein "Gerät" hat eine eigene Datenbank, einen eigenen localStorage und eine eigene Fenstersperre. open() startet darauf die App ohne
 * Oberfläche, kill() beendet sie ohne jede Vorwarnung. Fehler der Datenbank sind nachgestellt, die Transaktionen dahinter sind echt.
 */
import { closeMatch, replay } from '../../js/core/x01.js';
import { createDatabase, StorageError } from '../../js/data/db.js';
import { loadMatch, saveMatch, storableMatch } from '../../js/data/matches.js';
import { PARTS, validateMatch } from '../../js/data/validate.js';
import { createMatchStore, MAIN_PLAYER_ID } from '../../js/state/match.js';
import { matchStats } from '../../js/core/stats.js';
import { COPY_KEY, createStorage } from '../../js/state/storage.js';
import { bestOf, eq, essence, fixed, liveDarts, makeEnv, newMatch, ok, play, random, randomDart, suite, test } from '../core/harness.js';
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { plain } from '../data/games.js';

const LIMITS = { window: 60, start: 250, write: 250, retry: [30, 60, 120] };
const TABLES = ['sessions', ...Object.values(PARTS)];
const LEG_301 = 'T20 T20 T20 T20 T7 D20'.split(' ');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(condition, what, ms = 4000) {
  const end = performance.now() + ms;
  while (!(await condition())) {
    if (performance.now() > end) throw new Error(`Zeit abgelaufen: ${what}`);
    await sleep(3);
  }
}

/** Fenstersperre wie Web Locks: Einer hält sie, die anderen warten der Reihe nach. */
function fakeLocks() {
  const waiting = [];
  let held = null;
  const next = () => {
    held = waiting.shift() ?? null;
    held?.grant();
  };
  return {
    of(owner) {
      return {
        request: (name, grant) => {
          waiting.push({ owner, grant });
          if (!held) queueMicrotask(() => held || next());
          return new Promise(() => {});
        },
      };
    },
    release(owner) {
      const i = waiting.findIndex((w) => w.owner === owner);
      if (i >= 0) waiting.splice(i, 1);
      if (held?.owner === owner) next();
    },
  };
}

/**
 * Datenbank mit nachgestellten Störungen. mode gilt für jeden folgenden Schreibvorgang (read: auch fürs Lesen):
 *   ok; Fehlercode; abort: bricht mitten in der echten Transaktion ab; hang: antwortet nie; slow: beginnt später (delay ms);
 *   late: schreibt sofort, bestätigt aber erst nach delay ms; lost: schreibt, meldet aber einen Verbindungsverlust
 */
function shaky(db, log) {
  const box = { mode: 'ok', reading: 'ok', delay: 0, dead: false, active: 0 };
  const never = new Promise(() => {});
  box.db = {
    close: () => db.close(),
    async read(...args) {
      if (box.dead || box.reading === 'hang') return never;
      if (box.reading === 'slow') await sleep(box.delay);
      else if (box.reading !== 'ok') throw new StorageError(box.reading);
      log.reads.push(args[0].join());
      return db.read(...args);
    },
    async write(tables, work) {
      const { mode, delay } = box;
      if (box.dead || mode === 'hang') return never;
      if (!['ok', 'abort', 'slow', 'late', 'lost'].includes(mode)) throw new StorageError(mode);
      ok(++box.active === 1 || log.overlap, 'zwei Schreibvorgänge gleichzeitig');
      try {
        if (mode === 'slow') await sleep(delay);
        if (box.dead) return await never;
        await db.write(tables, (table) => {
          work(table);
          log.writes++;
          if (mode === 'abort') throw new StorageError('failed', new DOMException('mitten in der Transaktion', 'AbortError'));
        });
        if (mode === 'late') await sleep(delay);
        if (mode === 'lost') throw new StorageError('connection');
      } finally {
        box.active--;
      }
      return box.dead ? never : undefined;
    },
  };
  return box;
}

function newDevice() {
  const name = `darts-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const area = new Map();
  const locks = fakeLocks();
  const env = makeEnv();
  const opened = [];
  const device = {
    env,
    area,
    db: createDatabase({ name }),
    full: false,
    /** Startet die App. setup(box) stellt Störungen ein, bevor sie lädt. */
    async open({ setup = () => {}, wait = true, useLocks = true, options = {} } = {}) {
      const real = createDatabase({ name });
      const log = { reads: [], writes: 0, overlap: false, persist: 0, late: 0 };
      const box = shaky(real, log);
      setup(box);
      const store = createMatchStore(env);
      const app = { store, box, log, real };
      app.storage = createStorage({
        store,
        db: box.db,
        area: () => ({
          getItem: (key) => area.get(key) ?? null,
          setItem: (key, value) => {
            if (device.full) throw new DOMException('voll', 'QuotaExceededError');
            if (!box.dead) area.set(key, value);
          },
          removeItem: (key) => void (box.dead || area.delete(key)),
        }),
        locks: () => (useLocks ? locks.of(app) : undefined),
        persist: () => log.persist++,
        limits: LIMITS,
        ...options,
      });
      app.started = app.storage.start(() => log.late++);
      opened.push(app);
      if (wait) await app.started;
      return app;
    },
    /** Beendet die App ohne Vorwarnung: Was unterwegs ist, kommt nicht mehr an, außer die Datenbank hat es schon. */
    async kill(app) {
      app.box.dead = true;
      locks.release(app);
      await app.real.close();
    },
    async restart(app, options) {
      await device.kill(app);
      return device.open(options);
    },
    dump: () => device.db.read(TABLES, (t) => TABLES.map((table) => t(table).getAll())),
    counts: async () => (await device.dump()).map((list) => list.length),
    mark: async () => (await device.db.read(['device'], (t) => t('device').get('lastSave')))?.value ?? null,
    copy: () => JSON.parse(area.get(COPY_KEY) ?? 'null'),
    async clear() {
      for (const app of opened) await device.kill(app);
      await device.db.close();
      await new Promise((resolve) => (indexedDB.deleteDatabase(name).onsuccess = resolve));
    },
  };
  return device;
}

function deviceTest(name, fn) {
  test(name, async () => {
    const device = newDevice();
    const { warn } = console;
    console.warn = () => {}; // Speicherfehler meldet die App dort
    try {
      await fn(device);
    } finally {
      console.warn = warn;
      await device.clear();
    }
  });
}

const settled = (app) => until(() => !app.storage.getState().unsaved && !app.storage.getState().warning, 'alles gespeichert');
const warned = (app, warning = 'copy') => until(() => app.storage.getState().warning === warning, `Warnung ${warning}, jetzt ${app.storage.getState().warning}`);
const start = (app, options = {}) => app.store.start({ players: 2, startScore: 301, format: bestOf(3), ...options });
const hit = (app, codes) => {
  for (const code of codes.split(' ')) ok(app.store.throwDart(code).type !== 'rejected', code);
};
function winLeg(app, winner = 0) {
  const codes = [...LEG_301];
  while (codes.length) app.store.throwDart(app.store.getView().activePlayerId === app.store.getView().players[winner].id ? codes.shift() : 'MISS');
}
const segments = (app) => liveDarts(app.store.getMatch()).map((d) => d.segmentKey).join(' ');
const wanted = (app) => plain(app.store.getMatch() && storableMatch(app.store.getMatch()));
const shown = (app) => JSON.stringify(app.store.getView());
/** Kennungen der anderen offenen Spiele, zuletzt gespielt zuerst. */
const games = (app) => app.storage.getOpenGames().map((g) => g.id);
const idOf = (app) => app.store.getMatch().session.id;
/** Spielstand ohne das, was Pausieren, Fortsetzen und Abbrechen an der Session ändern. */
const essenceOf = (match) => {
  const { status, updatedAt, endedAt, ...session } = match.session;
  return plain({ ...match, session });
};

/** Beendet die App hart und startet neu: Spielstand und Anzeige müssen genau dieselben sein. */
async function sameAfterRestart(device, app, what, options) {
  const [match, view] = [wanted(app), shown(app)];
  const next = await device.restart(app, options);
  eq(plain(next.store.getMatch()), match, `${what}: Spielstand`);
  if (match !== null) eq(shown(next), view, `${what}: Anzeige`);
  return next;
}

suite('Speichern und Wiederherstellen (echte Datenbank)', () => {
  deviceTest('12 zufällige Matches, nach jeder Aktion hart beendet: Stand und Anzeige gleich, jede nächste Aktion läuft wie ohne Neustart', async (device) => {
    const count = {};
    let app = await device.open();
    for (let seed = 1; seed <= 12; seed++) {
      const rnd = random(seed);
      const twin = createMatchStore(makeEnv()); // dieselben Aktionen ohne Speicherung und Neustart
      const both = (action) => {
        const events = [app.store, twin].map((store) => action(store).type);
        eq(events[0], events[1], `Match ${seed}: Ereignis`);
        count[events[0]] = (count[events[0]] ?? 0) + 1;
      };
      const options = { players: seed % 4 ? 2 : 1, startScore: 301, format: seed % 4 ? bestOf(3) : fixed(2), first: seed % 4 ? seed % 2 : 0 };
      both((store) => store.start(options));
      both((store) => store.throwDart('S20')); // ohne Dart bliebe nach dem Neustart kein Spiel
      for (let i = 0; i < 45; i++) {
        const { phase } = twin.getView();
        const dice = rnd();
        const darts = liveDarts(twin.getMatch());
        if (darts.length > 1 && dice < 0.1) both((store) => store.undo());
        else if (darts.length > 3 && dice < 0.16) {
          const at = Math.floor(rnd() * darts.length);
          const segment = ALL_SEGMENTS[Math.floor(rnd() * ALL_SEGMENTS.length)];
          both((store) => {
            const draft = store.startCorrection();
            draft.change(liveDarts(store.getMatch())[at].id, segment);
            return store.applyCorrection(draft);
          });
        } else if (phase === 'matchFinished') break;
        else if (phase === 'legFinished') both((store) => store.startNextLeg());
        else {
          const code = randomDart(replay(twin.getMatch()), rnd, ALL_SEGMENTS);
          both((store) => store.throwDart(code));
        }
        await settled(app);
        app = await sameAfterRestart(device, app, `Match ${seed}, Aktion ${i + 1}`);
        const view = (store) => ({ ...essence(store.getMatch()), active: null, legs: [], legsWon: Object.values(essence(store.getMatch()).legsWon), result: store.getMatch().session.result?.type });
        eq(view(app.store), view(twin), `Match ${seed}, Aktion ${i + 1}: Vergleich ohne Neustart`);
        eq(segments(app), segments({ store: twin }), `Match ${seed}, Aktion ${i + 1}: Darts`);
      }
    }
    for (const type of ['dart', 'turn', 'bust', 'leg', 'undo', 'corrected', 'legStarted']) ok(count[type] >= 3, `zu selten: ${JSON.stringify(count)}`);
  });

  deviceTest('Neustart an besonderen Stellen: vor und nach Bust, Checkout, Leg-Ende, nächstem Leg, Korrektur mit Nachrücken, Matchende', async (device) => {
    let app = await device.open();
    const at = async (what) => {
      await settled(app);
      app = await sameAfterRestart(device, app, what);
    };
    start(app);
    hit(app, 'T20 T20 T20 MISS MISS MISS T20 S20 S1 MISS MISS MISS S10'); // Rest 40, laufende Aufnahme
    await at('vor dem Bust');
    eq(app.store.throwDart('T20').type, 'bust');
    await at('nach dem Bust');
    eq(app.store.undo().type, 'undo');
    await at('Bust zurückgenommen');
    hit(app, 'S10');
    await at('vor dem Checkout');
    eq(app.store.throwDart('D10').type, 'leg');
    await at('Leg-Ende');
    app.store.undo();
    await at('Checkout zurückgenommen');
    hit(app, 'D10');
    app.store.startNextLeg();
    await at('nächstes Leg ohne Dart');
    hit(app, 'T20 T20 T20 S1');
    await at('zweites Leg');
    const draft = app.store.startCorrection();
    const current = liveDarts(app.store.getMatch()).filter((d) => d.legId === app.store.getMatch().legs.at(-1).id);
    draft.insert(current[0].turnId, 1, 'S5');
    eq(app.store.applyCorrection(draft).type, 'corrected');
    ok(app.store.getMatch().revisions.some((r) => r.kind === 'moved'), 'nachgerückte Darts');
    await at('Korrektur mit Nachrücken');
    app.store.undo();
    app.store.undo();
    app.store.undo();
    app.store.undo();
    app.store.undo();
    winLeg(app, 0);
    eq(app.store.getView().phase, 'matchFinished');
    await at('Matchende');
    eq(app.store.undo().type, 'undo', 'Rückgängig nach dem Matchende');
    await at('letzter Dart zurückgenommen');
    hit(app, 'D20');
    await settled(app);
    const id = app.store.getMatch().session.id;
    eq(app.store.leave().type, 'closed');
    await settled(app);
    app = await device.restart(app);
    eq(app.store.getMatch(), null, 'nach „Fertig“ wird nichts angeboten');
    const { match } = await loadMatch(device.db, id);
    ok(match.session.status === 'finished' && match.session.closedAt, 'geschlossen gespeichert');
  });

  deviceTest('Erster Dart (E11): vorher kein Spiel in der Datenbank, nach Rückgängig bis null wieder keins, danach beginnt es neu', async (device) => {
    let app = await device.open();
    eq(await device.counts(), [0, 0, 0, 0, 0], 'nach dem Start');
    start(app);
    await settled(app);
    eq([await device.counts(), (await device.mark()).open], [[0, 0, 0, 0, 0], null], 'Spiel ohne Dart');
    app = await device.restart(app);
    eq(app.store.getMatch(), null, 'Spiel ohne Dart wird nicht wiederhergestellt');
    start(app);
    hit(app, 'T20');
    await settled(app);
    eq(await device.counts(), [1, 1, 1, 1, 0], 'erster Dart');
    app.store.undo();
    await settled(app);
    eq([await device.counts(), app.store.getView().hasDarts], [[0, 0, 0, 0, 0], false], 'zurückgenommen');
    hit(app, 'S5');
    await settled(app);
    app = await sameAfterRestart(device, app, 'neuer Dart');
    eq([segments(app), app.store.getMatch().revisions.length], ['S5', 0], 'ohne den alten Dart');
    app.store.undo();
    await settled(app);
    app = await device.restart(app);
    eq([app.store.getMatch(), await device.counts()], [null, [0, 0, 0, 0, 0]], 'nach Neustart weg');
  });

  deviceTest('Kennungen: player-1 bleibt, jedes Match hat einen neuen Gast, das Gerät behält seine Kennung über Neustarts', async (device) => {
    const guests = new Set();
    const devices = new Set();
    for (let i = 0; i < 3; i++) {
      const app = await device.open();
      start(app, { first: 1 });
      hit(app, 'T20');
      await settled(app);
      const [main, guest] = app.store.getMatch().session.players.map((p) => p.playerId);
      eq(main, MAIN_PLAYER_ID);
      guests.add(guest);
      const [, , , darts] = await device.dump();
      for (const dart of darts) devices.add(dart.deviceId);
      await device.kill(app);
    }
    eq([guests.size, devices.size, [...devices][0].length > 8], [3, 1, true]);
  });
});

suite('Speichern: Warteschlange', () => {
  deviceTest('60 schnelle Darts bei langsamer Datenbank: nie zwei Schreibvorgänge zugleich, wenige Transaktionen, kein Dart fehlt', async (device) => {
    const app = await device.open();
    start(app, { startScore: 501, format: fixed(10) });
    await settled(app);
    Object.assign(app.box, { mode: 'slow', delay: 25 });
    app.log.writes = 0;
    const marks = [];
    for (let i = 0; i < 60; i++) {
      hit(app, i % 2 ? 'S1' : 'MISS');
      if (i % 6 === 0) await sleep(8);
      if (i % 20 === 19) marks.push((await device.mark()).number);
    }
    await settled(app);
    ok(app.log.writes < 30 && app.log.writes > 1, `${app.log.writes} Transaktionen`);
    ok(marks.every((n, i) => i === 0 || n >= marks[i - 1]), 'Nummer wächst');
    eq(liveDarts(app.store.getMatch()).length, 60);
    app.box.mode = 'ok';
    await sameAfterRestart(device, app, 'danach');
  });

  deviceTest('„Fertig“ und sofort ein neues Spiel bei langsamer Datenbank: beide Spiele stehen richtig darin, angeboten wird das neue', async (device) => {
    let app = await device.open();
    start(app, { format: bestOf(1) });
    winLeg(app);
    await settled(app);
    const old = app.store.getMatch().session.id;
    Object.assign(app.box, { mode: 'slow', delay: 60 });
    app.store.leave();
    start(app);
    hit(app, 'T20 S5');
    await settled(app);
    app.box.mode = 'ok';
    app = await sameAfterRestart(device, app, 'neues Spiel');
    eq(segments(app), 'T20 S5');
    ok((await loadMatch(device.db, old)).match.session.closedAt, 'altes Spiel geschlossen');
  });

  deviceTest('Neues Spiel mitten im alten: Das alte ist danach pausiert und wird angeboten, solange das neue keinen Dart hat; „Nochmal“ schließt das beendete', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20 T19');
    await settled(app);
    const [id, before] = [app.store.getMatch().session.id, essenceOf(app.store.getMatch())];
    start(app);
    await settled(app);
    app = await device.restart(app);
    eq([app.store.getMatch().session.id, app.store.getView().paused, games(app)], [id, true, []], 'neues Spiel ohne Dart');
    eq(essenceOf((await loadMatch(device.db, id)).match), before, 'altes Spiel');
    start(app, { format: bestOf(1) });
    winLeg(app);
    const done = app.store.getMatch().session.id;
    app.store.restart();
    hit(app, 'S1');
    await settled(app);
    app = await sameAfterRestart(device, app, 'Nochmal');
    ok((await loadMatch(device.db, done)).match.session.closedAt, 'beendetes Match geschlossen');
    eq(essenceOf((await loadMatch(device.db, id)).match), before, 'altes Spiel weiter unverändert');
    eq(games(app), [id], 'weiter angeboten');
  });

  deviceTest('Dauerhafter Speicher wird einmal erbeten, erst nach dem ersten Speichern; eine Absage stört nicht', async (device) => {
    let asked = 0;
    const app = await device.open({ options: { persist: () => Promise.reject(new Error(`Nein ${++asked}`)) } });
    eq(asked, 0, 'beim Start');
    start(app);
    hit(app, 'T20 T20 T20');
    await settled(app);
    hit(app, 'S1');
    await settled(app);
    eq(asked, 1);
  });
});

suite('Speichern: mehrere offene Spiele', () => {
  /** Alle gespeicherten Spiele: Kennung → [Status, Darts]. Nie dürfen zwei laufen. */
  async function inDatabase(device) {
    const [sessions, , , darts] = await device.dump();
    ok(sessions.filter((s) => s.status === 'running').length <= 1, 'zwei Spiele laufen');
    darts.sort((x, y) => x.createdAt.localeCompare(y.createdAt));
    return Object.fromEntries(sessions.map((s) => [s.id, [s.status, darts.filter((d) => d.sessionId === s.id && !d.deletedAt).map((d) => d.segmentKey).join(' ')]]));
  }
  /** Beginnt je Eintrag ein Spiel mit diesen Darts. Liefert die Kennungen. */
  function begin(app, ...list) {
    return list.map((codes) => {
      start(app);
      hit(app, codes);
      return idOf(app);
    });
  }

  deviceTest('Drei Spiele im Wechsel, nach jedem Wechsel und jedem Dart hart beendet: kein Spiel und kein Dart fehlt, zuletzt gespielt steht vorn', async (device) => {
    let app = await device.open();
    const ids = begin(app, 'T20 T19', 'T18', 'T17 S1 S2 S3');
    const darts = Object.fromEntries([[ids[0], 'T20 T19'], [ids[1], 'T18'], [ids[2], 'T17 S1 S2 S3']]);
    await settled(app);
    const order = [ids[2], ids[1], ids[0]];
    for (const i of [0, 1, 2, 0, 2, 2, 1]) {
      eq([idOf(app), ...games(app)], order, 'Reihenfolge');
      if (idOf(app) === ids[i]) app.store.resume();
      else eq(await app.storage.open(ids[i]), { ok: true }, 'Wechsel');
      order.splice(order.indexOf(ids[i]), 1);
      order.unshift(ids[i]);
      await settled(app);
      app = await sameAfterRestart(device, app, 'nach dem Wechsel');
      eq(app.store.getMatch().session.status, 'running');
      hit(app, 'S7');
      darts[ids[i]] += ' S7';
      await settled(app);
      const stored = await inDatabase(device);
      eq([ids.map((id) => stored[id]), Object.keys(stored).length], [ids.map((id) => [id === ids[i] ? 'running' : 'paused', darts[id]]), 3], 'Datenbank');
      if (i) app.store.pause();
      await settled(app);
      app = await device.restart(app);
    }
  });

  deviceTest('Wechsel mitten in der Transaktion abgebrochen oder hart beendet: danach ganz alt oder ganz neu, nie gemischt', async (device) => {
    for (const mode of ['abort', 'slow', 'lost']) {
      let app = await device.open();
      const [a, b] = begin(app, 'T20 S5', 'T19');
      await settled(app);
      const before = await inDatabase(device);
      eq([before[a][0], before[b][0]], ['paused', 'running']);
      Object.assign(app.box, { mode, delay: 40 });
      await app.storage.open(a);
      await sleep(mode === 'slow' ? 0 : 20);
      await device.kill(app);
      const after = await inDatabase(device);
      eq([after[a], after[b]], mode === 'lost' ? [['running', 'T20 S5'], ['paused', 'T19']] : [before[a], before[b]], mode);
      device.area.clear(); // schlimmster Fall: auch keine Notfallkopie
      app = await device.open();
      eq([idOf(app), ...games(app)].slice(0, 2), mode === 'lost' ? [a, b] : [b, a], `${mode}: beide angeboten`);
      app.store.abort();
      await settled(app);
      await until(() => app.store.getMatch(), 'das andere rückt nach');
      app.store.abort();
      await settled(app);
      await device.kill(app);
    }
  });

  deviceTest('Wechsel und Abbruch während eines Fehlers: Die Notfallkopie trägt alle betroffenen Spiele, der nächste Start stellt sie her', async (device) => {
    let app = await device.open();
    const [a, b] = begin(app, 'T20 S5', 'T19');
    await settled(app);
    await app.storage.open(a); // beide sind jetzt bekannt
    await settled(app);
    app.box.mode = 'connection';
    await app.storage.open(b);
    await warned(app);
    hit(app, 'S1');
    eq([device.copy().matches.map((m) => [m.session.id, m.session.status, liveDarts(m).length]), device.copy().open], [[[a, 'paused', 2], [b, 'running', 2]], b], 'Kopie nach dem Wechsel');
    app = await sameAfterRestart(device, app, 'nach dem Wechsel');
    eq(games(app), [a]);
    await settled(app);
    app.box.mode = 'full';
    app.store.abort();
    await warned(app);
    app = await device.restart(app);
    await settled(app);
    eq([idOf(app), games(app), (await inDatabase(device))[b]], [a, [], ['aborted', 'T19 S1']], 'nach dem Abbruch');
    eq(device.area.size, 0);
  });

  deviceTest('Abbrechen in jeder Lage: aus der Liste verschwunden, auch nach dem Neustart; alle Darts bleiben, in keiner Wertung', async (device) => {
    const places = {
      'in der Aufnahme': () => hit(app, 'T20 S5'),
      'nach Bust': () => hit(app, 'T20 T20 T20 MISS MISS MISS T20 T20 T20'),
      'am Leg-Ende': () => winLeg(app),
      'im zweiten Leg': () => (winLeg(app), app.store.startNextLeg(), hit(app, 'T20')),
      'nach einer Korrektur': () => {
        hit(app, 'T20 T20 T20 S1');
        const draft = app.store.startCorrection();
        draft.change(liveDarts(app.store.getMatch())[0].id, 'S1');
        app.store.applyCorrection(draft);
      },
      pausiert: () => (hit(app, 'T20'), app.store.pause()),
    };
    let app = await device.open();
    const [other] = begin(app, 'T19 T18');
    await settled(app);
    const figures = (matches) => JSON.stringify(matchStats(matches, MAIN_PLAYER_ID));
    for (const [name, play] of Object.entries(places)) {
      start(app);
      play();
      const [id, before] = [idOf(app), essenceOf(app.store.getMatch())];
      eq(app.store.abort().type, 'aborted', name);
      await settled(app);
      await until(() => app.store.getMatch(), `${name}: das andere Spiel rückt nach`);
      eq([idOf(app), games(app)], [other, []], name);
      app = await device.restart(app);
      eq([idOf(app), games(app)], [other, []], `${name}, nach dem Neustart`);
      const { ok: valid, match } = await loadMatch(device.db, id);
      eq([valid, match.session.status, match.session.result], [true, 'aborted', null], name);
      eq(essenceOf(match), before, `${name}: Darts`);
      eq(figures([match]), figures([]), `${name}: Wertung`);
      eq((await app.storage.open(id)).reason, 'notFound', `${name}: nicht mehr fortsetzbar`);
    }
  });

  deviceTest('Neustart im Menü bricht das alte Spiel ab: nicht mehr angeboten, auch wenn das neue keinen Dart bekommt', async (device) => {
    let app = await device.open();
    const [id] = begin(app, 'T20 S5');
    app.store.restart();
    await settled(app);
    app = await device.restart(app);
    eq([app.store.getMatch(), games(app), await inDatabase(device)], [null, [], { [id]: ['aborted', 'T20 S5'] }]);
  });

  deviceTest('Spiel ohne Dart (B2, E11): entfällt beim Wechsel, beim neuen Spiel und beim Abbrechen; begonnene Spiele bleiben dabei immer', async (device) => {
    let app = await device.open();
    const [a] = begin(app, 'T20');
    await settled(app);
    const only = { [a]: ['paused', 'T20'] };
    const leaveEmpty = {
      'neues Spiel': () => start(app),
      Abbrechen: () => app.store.abort(),
      Verlassen: () => app.store.pause(),
      Wechsel: () => app.storage.open(a),
    };
    for (const undone of [false, true]) {
      for (const [name, action] of Object.entries(leaveEmpty)) {
        start(app);
        if (undone) {
          hit(app, 'S9');
          await settled(app); // steht schon in der Datenbank
          app.store.undo();
        }
        const gone = idOf(app);
        await action();
        await settled(app);
        ok(!games(app).includes(gone), `${name}: in der Liste`);
        eq(await inDatabase(device), name === 'Wechsel' ? { [a]: ['running', 'T20'] } : only, `${name}, zurückgenommen: ${undone}`);
      }
    }
    app = await device.restart(app);
    eq([idOf(app), games(app)], [a, []]);

    // Das Entfernen aus der Datenbank steht noch aus, während schon gewechselt wird
    start(app);
    hit(app, 'S9');
    await settled(app);
    app.box.mode = 'connection';
    app.store.undo();
    await app.storage.open(a).then(({ ok: done }) => ok(done, 'Wechsel'));
    await warned(app);
    app = await device.restart(app);
    await settled(app);
    eq([await inDatabase(device), idOf(app)], [{ [a]: ['running', 'T20'] }, a], 'Entfernen geht nicht verloren');
  });

  deviceTest('Beendetes Match beim Wechsel: wird geschlossen und nicht pausiert', async (device) => {
    const app = await device.open();
    const [a] = begin(app, 'T20');
    start(app, { format: bestOf(1) });
    winLeg(app);
    const done = idOf(app);
    await app.storage.open(a);
    await settled(app);
    const { match } = await loadMatch(device.db, done);
    eq([match.session.status, match.session.closedAt !== null, games(app)], ['finished', true, []]);
  });

  deviceTest('Spiele aus Teil A, die noch als laufend in der Datenbank stehen (B5): erscheinen in der Liste, lassen sich fortsetzen und abbrechen', async (device) => {
    let app = await device.open();
    const ids = begin(app, 'T20', 'T19', 'T18');
    await settled(app);
    await device.kill(app);
    await device.db.write(['sessions', 'device'], (t) => {
      t('sessions').openCursor().onsuccess = ({ target: { result: cursor } }) => {
        if (!cursor) return;
        cursor.update({ ...cursor.value, status: 'running' });
        cursor.continue();
      };
      t('device').put({ key: 'lastSave', value: { number: 1, open: null } }); // zuletzt ein Spiel ohne Dart
    });
    app = await device.open();
    eq([[idOf(app), ...games(app)].sort(), app.store.getView().paused, app.log.writes], [[...ids].sort(), true, 0], 'alle da, Laden schreibt nichts');
    for (let left = 3; left > 0; left--) {
      const next = games(app)[0] ?? idOf(app);
      eq(await app.storage.open(next), { ok: true });
      hit(app, 'S1');
      app.store.abort();
      await settled(app);
      if (left > 1) await until(() => app.store.getMatch(), 'nächstes rückt nach');
    }
    app = await device.restart(app);
    eq([app.store.getMatch(), games(app)], [null, []]);
  });

  deviceTest('Beschädigtes Spiel neben gesunden: erst beim Öffnen erkannt, einzeln genannt, unverändert; das laufende Spiel bleibt', async (device) => {
    const app = await device.open();
    const [bad, good] = begin(app, 'T20 T19 T18', 'T17');
    start(app);
    hit(app, 'S1');
    await settled(app);
    const [, , , darts] = await device.dump();
    await device.db.write(['darts'], (t) => void t('darts').delete(darts.filter((d) => d.sessionId === bad)[1].id));
    const dump = JSON.stringify((await device.dump())[3].filter((d) => d.sessionId === bad));
    const match = app.store.getMatch();
    eq([(await app.storage.open(bad)).reason, app.store.getMatch() === match, app.storage.getState().damaged], ['invalid', true, true]);
    eq(app.storage.getOpenGames().map((g) => [g.id, g.damaged]), [[good, false], [bad, true]]);
    eq((await app.storage.open(good)).ok, true, 'das gesunde geht');
    await settled(app);
    eq(JSON.stringify((await device.dump())[3].filter((d) => d.sessionId === bad)), dump, 'beschädigtes unverändert');
  });

  deviceTest('Öffnen ohne Antwort der Datenbank, Doppeltipp und inzwischen verlassene Seite: Das aktuelle Spiel bleibt, später geht es', async (device) => {
    const app = await device.open();
    const [a, b] = begin(app, 'T20', 'T19');
    start(app);
    hit(app, 'S1');
    await settled(app);
    const match = app.store.getMatch();
    for (const reading of ['connection', 'hang']) {
      app.box.reading = reading;
      eq([(await app.storage.open(a)).reason, app.store.getMatch() === match], ['unavailable', true], reading);
    }
    app.box.reading = 'ok';
    eq([(await app.storage.open(a, () => false)).reason, app.store.getMatch() === match], ['cancelled', true], 'Seite verlassen');
    const both = await Promise.all([app.storage.open(a), app.storage.open(b)]);
    eq([both.map((r) => r.reason ?? r.ok), idOf(app)], [[true, 'busy'], a], 'Doppeltipp');
  });

  deviceTest('Nachrücken scheitert zuerst: Die App versucht es wieder; ein inzwischen begonnenes Spiel wird nie verdrängt', async (device) => {
    const app = await device.open();
    const [a] = begin(app, 'T20');
    start(app);
    hit(app, 'S1');
    await settled(app);
    app.box.reading = 'connection';
    app.store.abort();
    await settled(app);
    await sleep(20);
    eq(app.store.getMatch(), null);
    app.box.reading = 'ok';
    await until(() => app.store.getMatch(), 'neuer Versuch');
    eq(idOf(app), a);
    start(app);
    hit(app, 'S2');
    await settled(app);
    Object.assign(app.box, { reading: 'slow', delay: 60 });
    app.store.abort();
    await sleep(30);
    start(app);
    const fresh = app.store.getMatch();
    await sleep(120);
    eq([app.store.getMatch() === fresh, games(app)], [true, [a]], 'neues Spiel bleibt');
  });

  deviceTest('60 offene Spiele: Der Start liest die Liste und ein Spiel, alle sind der Reihe nach da', async (device) => {
    let app = await device.open();
    const ids = begin(app, ...Array(60).fill('T20 T19'));
    await settled(app);
    app = await device.restart(app);
    eq([app.log.reads.length, [idOf(app), ...games(app)]], [2, ids.reverse()]);
  });
});

suite('Speichern: Fehler der Datenbank (nachgestellt)', () => {
  const FAILURES = { 'Verbindung weg': 'connection', 'Speicher voll': 'full', 'anderer Fehler': 'failed', 'keine Antwort': 'hang', 'Abbruch mitten in der Transaktion': 'abort' };

  for (const [name, mode] of Object.entries(FAILURES)) {
    deviceTest(`${name}: Spiel läuft weiter, Warnung, ganze Notfallkopie; nach dem Fehler von selbst gespeichert, Warnung und Kopie weg`, async (device) => {
      let app = await device.open();
      start(app);
      hit(app, 'T20 T20 T20');
      await settled(app);
      const before = await device.dump();
      app.box.mode = mode;
      hit(app, 'S1');
      ok(app.storage.getState().unsaved, 'offen');
      await warned(app);
      hit(app, 'S5 S7 T19'); // geht ohne Warten weiter
      app.store.undo();
      eq([app.store.getView().hasDarts, app.storage.getState()], [true, { otherWindow: false, warning: 'copy', damaged: false, unsaved: true }]);
      eq(JSON.stringify(await device.dump()), JSON.stringify(before), 'Datenbank hat den letzten vollständigen Stand');
      const copy = device.copy();
      eq([copy.matches.length, plain(copy.matches[0]), copy.open], [1, plain(app.store.getMatch()), app.store.getMatch().session.id], 'Kopie');
      await sleep(LIMITS.write + 60);
      eq(app.storage.getState().warning, 'copy', 'Warnung bleibt');
      app.box.mode = 'ok';
      await settled(app);
      eq(device.area.size, 0, 'Kopie entfernt');
      app = await sameAfterRestart(device, app, 'nach der Erholung');
      hit(app, 'S9');
      await settled(app);
    });

    deviceTest(`${name}, dann hart beendet: Der nächste Start stellt aus der Notfallkopie jeden Dart wieder her und speichert ihn`, async (device) => {
      let app = await device.open();
      start(app);
      hit(app, 'T20 T20 T20');
      await settled(app);
      app.box.mode = mode;
      hit(app, 'S1');
      await warned(app);
      hit(app, 'S5 S7 T19');
      app = await sameAfterRestart(device, app, 'aus der Kopie');
      eq(segments(app), 'T20 T20 T20 S1 S5 S7 T19');
      await settled(app);
      eq(device.area.size, 0, 'Kopie entfernt');
      await sameAfterRestart(device, app, 'danach aus der Datenbank');
    });
  }

  deviceTest('Verspätete Bestätigung: erst Warnung, dann gilt sie; auch eine dauerhaft langsame Datenbank kommt ans Ziel', async (device) => {
    let app = await device.open({ options: { limits: { ...LIMITS, retry: [100000] } } }); // ohne eigenen neuen Versuch
    app.log.overlap = true; // der verspätete Vorgang und der neue Versuch dürfen sich überschneiden
    start(app);
    await settled(app);
    Object.assign(app.box, { mode: 'late', delay: LIMITS.write + 150 });
    hit(app, 'T20');
    await warned(app);
    await settled(app);
    hit(app, 'S20 S5');
    await warned(app);
    await settled(app);
    app.box.mode = 'ok';
    app = await sameAfterRestart(device, app, 'danach');
    eq([segments(app), device.area.size], ['T20 S20 S5', 0]);
  });

  deviceTest('Ein aufgegebener Schreibvorgang, der erst später beginnt, überschreibt nie einen neueren Stand', async (device) => {
    let app = await device.open();
    app.log.overlap = true;
    start(app);
    hit(app, 'T20');
    await settled(app);
    Object.assign(app.box, { mode: 'slow', delay: LIMITS.write + 400 });
    hit(app, 'S1');
    await until(() => app.box.active === 1, 'alter Vorgang wartet');
    app.box.mode = 'ok';
    await warned(app);
    hit(app, 'S2 S3 S4');
    await settled(app);
    const writes = app.log.writes;
    await until(() => app.box.active === 0, 'alter Vorgang ist an der Reihe');
    await sleep(50);
    eq(app.log.writes, writes, 'alter Vorgang hat geschrieben');
    app = await sameAfterRestart(device, app, 'danach');
    eq(segments(app), 'T20 S1 S2 S3 S4');
  });

  deviceTest('Geschrieben, aber als Fehler gemeldet, danach Rückgängig: In der Datenbank bleibt nichts vom zurückgenommenen Dart', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20 S20 S5');
    await settled(app);
    app.box.mode = 'lost';
    hit(app, 'S1'); // neue Aufnahme des Gastes
    await warned(app);
    app.box.mode = 'connection';
    app.store.undo();
    app.box.mode = 'ok';
    await settled(app);
    const { match, stored } = await loadMatch(device.db, app.store.getMatch().session.id);
    eq([plain(match), plain(stored)], [wanted(app), wanted(app)], 'Datenbank');
    app = await sameAfterRestart(device, app, 'danach');

    // Dasselbe mit dem einzigen Dart: Die Datenbank hat das Spiel schon entfernt, die App weiß es aber nicht (E11)
    start(app);
    hit(app, 'T20');
    await settled(app);
    app.box.mode = 'lost';
    app.store.undo();
    await warned(app);
    app.box.mode = 'ok';
    hit(app, 'S7');
    await settled(app);
    app = await sameAfterRestart(device, app, 'neuer erster Dart');
    eq(segments(app), 'S7');
  });

  deviceTest('Jede Transaktion beginnt dauerhaft zu spät: Die Wartezeit wächst, bis das Speichern gelingt', async (device) => {
    const app = await device.open();
    app.log.overlap = true;
    start(app);
    await settled(app);
    Object.assign(app.box, { mode: 'slow', delay: LIMITS.write + 150 });
    hit(app, 'T20');
    await warned(app);
    await settled(app);
    app.box.mode = 'ok';
    await sameAfterRestart(device, app, 'danach');
  });

  deviceTest('Rückkehr in die App wiederholt sofort, ebenso jede Aktion; ohne Fehler geschieht nichts', async (device) => {
    const app = await device.open({ options: { limits: { ...LIMITS, retry: [100000] } } });
    start(app);
    hit(app, 'T20');
    await settled(app);
    const { writes } = app.log;
    app.storage.show();
    app.storage.hide();
    await sleep(20);
    eq([app.log.writes, device.area.size], [writes, 0], 'ohne Fehler');
    for (const again of [() => app.storage.show(), () => hit(app, 'S1')]) {
      app.box.mode = 'connection';
      hit(app, 'S5');
      await warned(app);
      app.box.mode = 'ok';
      await sleep(40);
      eq(app.storage.getState().warning, 'copy', 'wartet');
      again();
      await settled(app);
    }
  });

  deviceTest('Auch die Notfallkopie scheitert: eigene Warnung; ist wieder Platz, entsteht sie mit der nächsten Aktion', async (device) => {
    const app = await device.open();
    start(app);
    app.box.mode = 'full';
    device.full = true;
    hit(app, 'T20');
    await warned(app, 'memory');
    hit(app, 'S1');
    eq([app.storage.getState().warning, device.copy()], ['memory', null]);
    device.full = false;
    hit(app, 'S2');
    eq([app.storage.getState().warning, liveDarts(device.copy().matches[0]).length], ['copy', 3]);
    app.box.mode = 'ok';
    await settled(app);
  });

  deviceTest('App geht mitten im Schreiben in den Hintergrund und wird beendet: Die Notfallkopie entsteht sofort, der Dart ist nach dem Neustart da', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20');
    await settled(app);
    Object.assign(app.box, { mode: 'slow', delay: 100 });
    hit(app, 'T19');
    eq(device.copy(), null, 'vorher');
    app.storage.hide();
    eq([liveDarts(device.copy().matches[0]).length, app.storage.getState().warning], [2, null], 'im Hintergrund, ohne Warnung');
    app = await sameAfterRestart(device, app, 'beendet');
    await settled(app);
    eq(device.area.size, 0);
    Object.assign(app.box, { mode: 'slow', delay: 30 });
    hit(app, 'T18');
    app.storage.hide();
    await settled(app);
    eq(device.area.size, 0, 'überlebt: Kopie wieder weg');
  });
});

suite('Speichern: Notfallkopie beim Start', () => {
  /** Speichert ein Spiel mit "T20 T20 T20" und liefert Kopien davon: eine ältere und eine neuere mit einem Dart mehr. */
  async function prepare(device) {
    const app = await device.open();
    start(app);
    hit(app, 'T20 T20 T20');
    await settled(app);
    const { number } = await device.mark();
    const match = app.store.getMatch();
    const more = play(match, 'S7', device.env).state;
    const copy = (values) => device.area.set(COPY_KEY, typeof values === 'string' ? values : JSON.stringify({ format: 1, number: number + 1, open: match.session.id, matches: [more], ...values }));
    await device.kill(app);
    return { number, match, more, copy };
  }
  const opened = async (device) => {
    const app = await device.open();
    await settled(app);
    const result = [app.store.getMatch() && segments(app), app.storage.getState().damaged];
    await device.kill(app);
    return result;
  };

  deviceTest('Neuere Kopie gilt und kommt in die Datenbank, gleich alte und ältere nicht', async (device) => {
    const { number, copy } = await prepare(device);
    for (const n of [number - 5, number]) {
      copy({ number: n });
      eq(await opened(device), ['T20 T20 T20', false], `Nummer ${n - number}`);
      eq(device.area.size, 0, 'überholte Kopie entfernt');
    }
    copy({});
    eq(await opened(device), ['T20 T20 T20 S7', false], 'neuere');
    eq(await opened(device), ['T20 T20 T20 S7', false], 'danach aus der Datenbank');
    ok((await device.mark()).number > number, 'Nummer');
  });

  deviceTest('Abgeschnittene, fremde oder unstimmige Kopie: Es gilt die Datenbank, sie bleibt unverändert', async (device) => {
    const { match, more, copy, number } = await prepare(device);
    const before = JSON.stringify(await device.dump());
    const text = JSON.stringify({ format: 1, number: number + 1, open: match.session.id, matches: [more] });
    const bad = {
      leer: '',
      abgeschnitten: text.slice(0, -40),
      'halb so lang': text.slice(0, text.length / 2),
      'kein Objekt': 'null',
      Zahl: '7',
      'fremdes Format': { format: 2 },
      'ohne Format': { format: undefined },
      'ohne Nummer': { number: null },
      'Nummer als Text': { number: '99999999999999' },
      'ohne Spiele': { matches: [] },
      'Spiele fehlen': { matches: undefined },
      'offenes Spiel fehlt darin': { open: 'anderes' },
      'ein Dart fehlt': { matches: [{ ...more, darts: more.darts.slice(1) }] },
      'unbekanntes Feld': { matches: [{ ...more, darts: more.darts.map((d, i) => (i ? d : { ...d, segmentKey: 'T21' })) }] },
      'ohne Legs': { matches: [{ ...more, legs: [] }] },
      'Spiel ist null': { matches: [null] },
    };
    for (const [name, values] of Object.entries(bad)) {
      copy(values);
      eq(await opened(device), ['T20 T20 T20', false], name);
      eq(JSON.stringify(await device.dump()), before, `${name}: Datenbank`);
    }
  });

  deviceTest('Einziger Dart während eines Fehlers zurückgenommen (E11): Nach dem Neustart ist das Spiel auch aus der Datenbank verschwunden', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20');
    await settled(app);
    app.box.mode = 'connection';
    app.store.undo();
    await warned(app);
    eq(device.copy().open, null, 'nichts offen');
    app = await device.restart(app);
    await settled(app);
    eq([app.store.getMatch(), await device.counts(), device.area.size], [null, [0, 0, 0, 0, 0], 0]);
  });

  deviceTest('„Fertig“ und neues Spiel während eines Fehlers: Die Kopie trägt beide Spiele', async (device) => {
    let app = await device.open();
    start(app, { format: bestOf(1) });
    winLeg(app);
    await settled(app);
    const old = app.store.getMatch().session.id;
    app.box.mode = 'full';
    app.store.leave();
    await warned(app);
    start(app);
    hit(app, 'S3');
    eq(device.copy().matches.length, 2);
    app = await device.restart(app);
    await settled(app);
    eq(segments(app), 'S3');
    ok((await loadMatch(device.db, old)).match.session.closedAt, 'geschlossen');
  });
});

suite('Speichern: Start mit Störungen', () => {
  deviceTest('Laden schreibt nichts', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20 S5');
    await settled(app);
    app = await device.restart(app);
    await sleep(30);
    eq([app.log.writes, app.storage.getState()], [0, { otherWindow: false, warning: null, damaged: false, unsaved: false }]);
  });

  for (const [name, reading] of [['antwortet nicht', 'hang'], ['ist gesperrt', 'unavailable'], ['stammt von einer neueren App', 'newer']]) {
    deviceTest(`Datenbank ${name}: Die App startet trotzdem mit Warnung, Spielen geht; ist sie wieder da, kommt alles hinein und das alte Spiel bleibt`, async (device) => {
      let app = await device.open();
      start(app);
      hit(app, 'T20 T20');
      await settled(app);
      const [id, before] = [app.store.getMatch().session.id, wanted(app)];
      const t = performance.now();
      app = await device.restart(app, { setup: (box) => (box.reading = reading) });
      ok(performance.now() - t < LIMITS.start + 200, 'Start dauert zu lange');
      eq([app.store.getMatch(), app.storage.getState().warning], [null, 'off']);
      start(app);
      hit(app, 'S1 S2');
      eq(app.storage.getState().warning, 'copy');
      app.box.reading = 'ok';
      await settled(app);
      eq(segments(app), 'S1 S2', 'das laufende Spiel bleibt');
      app = await sameAfterRestart(device, app, 'neues Spiel');
      eq(plain((await loadMatch(device.db, id)).match), before, 'altes Spiel unverändert');
    });
  }

  deviceTest('Datenbank kommt erst nach dem Start: Ohne eigene Aktion erscheint das gespeicherte Spiel nachträglich', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20 T20');
    await settled(app);
    app = await device.restart(app, { setup: (box) => (box.reading = 'connection') });
    eq([app.store.getMatch(), app.log.late], [null, 0]);
    app.box.reading = 'ok';
    await until(() => app.log.late === 1, 'nachgeladen');
    eq([segments(app), app.log.writes], ['T20 T20', 0]);
  });

  deviceTest('Datenbank antwortet beim Start nicht, aber es gibt eine Notfallkopie: Das Spiel ist da und lässt sich weiterspielen', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20');
    await settled(app);
    app.box.mode = 'connection';
    hit(app, 'S1');
    await warned(app);
    app = await device.restart(app, { setup: (box) => Object.assign(box, { reading: 'hang', mode: 'hang' }) });
    eq([segments(app), app.storage.getState().warning], ['T20 S1', 'copy']);
    hit(app, 'S2');
    app = await device.restart(app, { setup: (box) => Object.assign(box, { reading: 'hang', mode: 'hang' }) });
    eq(segments(app), 'T20 S1 S2', 'zweiter Neustart ohne Datenbank');
    Object.assign(app.box, { reading: 'ok', mode: 'ok' });
    await settled(app);
    await sameAfterRestart(device, app, 'danach');
  });

  deviceTest('Neues Spiel ohne erreichbare Datenbank, dann hart beendet: Die Notfallkopie gilt als neuer als das alte Spiel in der Datenbank', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20 T20');
    await settled(app);
    app = await device.restart(app, { setup: (box) => Object.assign(box, { reading: 'hang', mode: 'hang' }) });
    start(app);
    hit(app, 'S1');
    app = await sameAfterRestart(device, app, 'neues Spiel');
    eq(segments(app), 'S1');
  });

  deviceTest('Beschädigtes Spiel: wird gemeldet, bleibt Byte für Byte gespeichert, andere Spiele und neue funktionieren', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'S11');
    await settled(app);
    const [other, before] = [app.store.getMatch().session.id, essenceOf(app.store.getMatch())];
    start(app);
    hit(app, 'T20 T19 T18 S1');
    await settled(app);
    const { session, darts } = app.store.getMatch();
    await device.db.write(['darts'], (t) => void t('darts').delete(darts[1].id));
    const dump = JSON.stringify(await device.dump());
    app = await device.restart(app);
    eq([app.store.getMatch().session.id, app.storage.getOpenGames().map((g) => [g.id, g.damaged, g.startScore]), app.storage.getState().damaged, app.storage.getState().warning], [other, [[session.id, true, 301]], true, null], 'das nächste lesbare Spiel rückt nach');
    eq(JSON.stringify(await device.dump()), dump, 'unverändert');
    start(app);
    hit(app, 'S9');
    await settled(app);
    eq([(await app.storage.open(session.id)).reason, segments(app)], ['invalid', 'S9'], 'es lässt sich nicht öffnen');
    app = await sameAfterRestart(device, app, 'neues Spiel');
    eq(games(app), [other, session.id], 'bleibt einzeln genannt');
    eq((await loadMatch(device.db, session.id)).reason, 'invalid', 'beschädigtes noch da');
    eq(essenceOf((await loadMatch(device.db, other)).match), before, 'anderes Spiel');
  });

  deviceTest('Großer Bestand: Mit 30.000 Darts in 150 Spielen lädt der Start nur das offene Spiel', async (device) => {
    let app = await device.open();
    start(app);
    hit(app, 'T20 T20 T20 S1');
    await settled(app);
    // 150 fertige Spiele mit je 200 Darts (100 Aufnahmen), Kennungen eindeutig
    const env = makeEnv();
    const sample = play(newMatch(env, { format: fixed(1) }), Array(200).fill('MISS'), env).state;
    for (let from = 0; from < 150; from += 30) {
      await device.db.write(TABLES, (t) => {
        for (let i = from; i < from + 30; i++) {
          const as = (r) => ({ ...r, id: `m${i}-${r.id}`, sessionId: `m${i}` });
          t('sessions').put({ ...sample.session, id: `m${i}` });
          for (const part of ['legs', 'turns', 'darts']) for (const r of sample[part]) t(PARTS[part]).put({ ...as(r), ...(r.legId ? { legId: `m${i}-${r.legId}` } : {}), ...(r.turnId ? { turnId: `m${i}-${r.turnId}` } : {}) });
        }
      });
    }
    eq((await device.counts())[3], 30004);
    const t = performance.now();
    app = await sameAfterRestart(device, app, 'offenes Spiel');
    ok(performance.now() - t < 1500, `Start dauert ${Math.round(performance.now() - t)} ms`);
    eq([app.log.reads.length, app.store.getMatch().darts.length], [2, 4], 'gelesen: letzter Stand und ein Spiel');
    ok((await loadMatch(device.db, 'm149')).ok, 'die anderen sind gültig');
  });
});

suite('Speichern: zweites Fenster (nachgestellte Sperre)', () => {
  deviceTest('Das zweite Fenster wartet, liest und schreibt nichts; schließt das erste, übernimmt es dessen neuesten Stand', async (device) => {
    const first = await device.open();
    start(first);
    hit(first, 'T20');
    await settled(first);
    const second = await device.open({ wait: false });
    eq(second.storage.getState().otherWindow, false, 'beim Neuladen kein kurzes Aufblitzen des Hinweises');
    await until(() => second.storage.getState().otherWindow, 'Hinweis');
    hit(first, 'S1 S2');
    await settled(first);
    await sleep(40);
    eq([second.log.reads.length, second.log.writes, second.store.getMatch()], [0, 0, null], 'zweites Fenster');
    const match = wanted(first);
    await device.kill(first);
    await second.started;
    eq([second.storage.getState().otherWindow, plain(second.store.getMatch())], [false, match], 'übernommen');
    hit(second, 'S3');
    await settled(second);
    eq(segments(await device.restart(second)), 'T20 S1 S2 S3');
  });

  deviceTest('Ohne Web Locks (http im WLAN) oder wenn die Sperre einen Fehler meldet, startet die App ohne Sperre', async (device) => {
    let app = await device.open({ useLocks: false });
    start(app);
    hit(app, 'T20');
    await settled(app);
    app = await device.restart(app, { options: { locks: () => ({ request: () => Promise.reject(new Error('gesperrt')) }) } });
    eq(segments(app), 'T20');
  });
});

suite('Speichern: mehrere Spiele in einer Transaktion', () => {
  deviceTest('Ein geschlossenes Match ist gültig; saveMatch() schreibt ohne device', async (device) => {
    const env = makeEnv();
    const done = closeMatch(play(newMatch(env, { startScore: 301, playerIds: ['a'] }), LEG_301, env).state, env).state;
    eq([validateMatch(done), await saveMatch(device.db, done)], [[], { stored: true, written: 10 }]);
    eq(await device.mark(), null);
  });
});
