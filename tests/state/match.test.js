/* Spielzustand und Anzeigewerte (js/state/match.js, js/state/match-view.js). */
import { suggestRoute } from '../../js/core/checkout.js';
import { createDraft, addChange, applyDraft } from '../../js/core/correction.js';
import { ALL_SEGMENTS, parseSegment } from '../../js/core/segments.js';
import { liveAverage, liveTotals, matchStats } from '../../js/core/stats.js';
import { replay } from '../../js/core/x01.js';
import { buildMatchView } from '../../js/state/match-view.js';
import { createMatchStore, isRunning, MAIN_PLAYER_ID } from '../../js/state/match.js';
import { bestOf, dartsTo, deepFreeze, eq, fixed, makeEnv, near, ok, random, randomDart, suite, test, throws } from '../core/harness.js';

// Der Gast bekommt je Match eine neue Kennung (E21). Im ersten Spiel jedes Tests ist es die erste der festen Umgebung.
const PLAYER_IDS = [MAIN_PLAYER_ID, 'id-1'];
const [P1, P2] = PLAYER_IDS;
const idsOf = (store) => store.getMatch().session.players.map((p) => p.playerId);
/** Anzeigewerte als Text, unabhängig von der Kennung des Gastes. */
const viewText = (store) => JSON.stringify(store.getView()).replaceAll(idsOf(store)[1] ?? 'kein Gast', 'gast');
const LEG_301 = 'T20 T20 T20 T20 T7 D20'.split(' '); // sechs Darts, danach Checkout

/** Eigener Spielzustand mit fester Uhr. Der Spielstand wird nach jeder Aktion eingefroren. */
function newStore(options = {}) {
  const store = createMatchStore(makeEnv());
  store.start({ players: 2, startScore: 501, format: fixed(1), ...options });
  deepFreeze(store.getMatch());
  return store;
}
const soloStore = (options = {}) => newStore({ players: 1, startScore: 301, ...options });

/** Wirft Darts, jeder muss angenommen werden. Liefert das letzte Ereignis. */
function hit(store, codes) {
  let event = null;
  for (const code of typeof codes === 'string' ? codes.split(' ') : codes) {
    event = store.throwDart(code);
    ok(event.type !== 'rejected', `${code} abgelehnt: ${event.reason}`);
    deepFreeze(store.getMatch());
  }
  return event;
}
/** Spielt das laufende Leg (301) so, dass winner gewinnt. Der andere wirft nur Miss. */
function winLeg(store, winner) {
  const codes = [...LEG_301];
  let event;
  do event = hit(store, [store.getView().activePlayerId === winner ? codes.shift() : 'MISS']);
  while (event.type !== 'leg' && event.type !== 'match');
  return event;
}
/** Solo-Spiel, in dem der Spieler zu Beginn einer Aufnahme genau diesen Rest hat. */
function soloAt(rest, options) {
  const store = soloStore(options);
  hit(store, dartsTo(301, rest));
  return store;
}
const player = (store, id = P1) => store.getView().players.find((p) => p.id === id);
const darts = (store, id) => player(store, id).lastTurn?.darts.join(' ') ?? null;
/** Führt eine Aktion aus, die abgelehnt werden muss, und prüft, dass der Spielstand derselbe bleibt. */
function refused(store, action, reason) {
  const before = store.getMatch();
  const copy = JSON.stringify(before);
  eq(action(), { type: 'rejected', reason });
  ok(store.getMatch() === before, `${reason}: Spielstand wurde ersetzt`);
  eq(JSON.stringify(store.getMatch()), copy, reason);
}

suite('Spielzustand: Spiel starten und verlassen', () => {
  test('Ohne Spiel gibt es keine Anzeigewerte, alle Aktionen werden abgelehnt', () => {
    const store = createMatchStore(makeEnv());
    eq([store.getView(), store.getMatch()], [null, null]);
    for (const action of [() => store.throwDart('T20'), store.undo, store.startNextLeg, store.leave]) eq(action(), { type: 'rejected', reason: 'noMatch' });
  });
  test('Neues Spiel: Startwerte, erster Anwurf, letzte Aufnahme leer', () => {
    const view = newStore({ format: bestOf(3), first: 1 }).getView();
    eq([view.phase, view.startScore, view.format, view.legNumber, view.activePlayerId, view.hasDarts], ['playing', 501, bestOf(3), 1, P2, false]);
    eq(view.turn, { darts: [], points: 0 });
    for (const p of view.players) eq([p.rest, p.legsWon, p.darts, p.average, p.leg, p.lastTurn], [501, 0, 0, null, { darts: 0, average: null }, null]);
    eq([view.legWinnerId, view.nextStarterId, view.result, view.checkout], [null, null, null, []]);
  });
  test('Ungültige Einstellungen lehnt der Kern ab, das bisherige Spiel bleibt', () => {
    const store = newStore();
    hit(store, 'T20');
    const before = store.getMatch();
    const wrong = [{ players: 1, format: bestOf(3) }, { players: 2, format: bestOf(2) }, { players: 2, format: fixed(11) }, { players: 2, format: fixed(0) }, { players: 0, format: fixed(1) }, { players: 2, format: fixed(1), startScore: 701 }, { players: 2, format: fixed(1), first: 2 }, { players: 1, format: fixed(1), first: 1 }];
    for (const options of wrong) throws(() => store.start(options), JSON.stringify(options));
    ok(store.getMatch() === before, 'Spiel wurde ersetzt');
  });
  test('„Fertig“ mitten im Spiel: abgelehnt, das Spiel läuft weiter', () => {
    const store = newStore();
    hit(store, 'T20 S5');
    refused(store, store.leave, 'notFinished');
    eq(hit(store, 'S1').type, 'turn');
  });
  /** Alles außer der Session, als dieselben Objekte. */
  const parts = ({ legs, turns, darts: list, revisions }) => [legs, turns, list, revisions];
  const PLACES = {
    'ohne Dart': () => {},
    'mitten in der Aufnahme': (store) => hit(store, 'T20 S5'),
    'nach Bust': (store) => hit(store, 'T20 T20 T20 MISS MISS MISS T20 T20 T20'),
    'am Leg-Ende': (store) => winLeg(store, P1),
    'im zweiten Leg': (store) => (winLeg(store, P1), store.startNextLeg(), hit(store, 'T20')),
    'nach einer Korrektur': (store) => {
      hit(store, 'T20 T20 T20 S1');
      const draft = store.startCorrection();
      draft.change(store.getMatch().darts[0].id, 'S1');
      eq(store.applyCorrection(draft).type, 'corrected');
    },
  };
  test('Pausieren und Fortsetzen: in jeder Lage genau derselbe Stand, dazwischen nimmt das Spiel nichts an', () => {
    for (const [name, play] of Object.entries(PLACES)) {
      const store = newStore({ startScore: 301, format: fixed(2) });
      play(store);
      const [view, before] = [viewText(store), parts(store.getMatch())];
      eq([store.pause().type, store.getView().paused, isRunning(store.getView())], ['paused', true, false], name);
      refused(store, () => store.throwDart('S1'), 'notRunning');
      refused(store, store.undo, 'notRunning');
      refused(store, store.startNextLeg, store.getView().phase === 'legFinished' ? 'notRunning' : store.startNextLeg().reason);
      refused(store, store.pause, 'notRunning');
      eq([store.resume().type, viewText(store)], ['resumed', view], name);
      ok(parts(store.getMatch()).every((part, i) => part === before[i]), `${name}: Darts geändert`);
    }
  });
  test('Spiel abbrechen: in jeder Lage endgültig und ohne Ergebnis, alle Darts bleiben; am Matchende und ohne Spiel nicht möglich', () => {
    for (const [name, play] of Object.entries(PLACES)) {
      for (const paused of [false, true]) {
        const store = newStore({ startScore: 301, format: fixed(2) });
        play(store);
        if (paused) store.pause();
        const before = parts(store.getMatch());
        let given = null;
        store.connect((states, open) => (given = [states, open]));
        eq([store.abort().type, store.getMatch(), store.getView()], ['aborted', null, null], name);
        const [[match, ...others], open] = given;
        eq([others.length, open, match.session.status, match.session.result, match.session.endedAt !== null, match.session.closedAt], [0, null, 'aborted', null, true, null], name);
        ok(parts(match).every((part, i) => part === before[i]), `${name}: Darts geändert`);
        refused(store, store.resume, 'noMatch');
      }
    }
    const done = soloStore();
    winLeg(done, P1);
    refused(done, done.abort, 'matchFinished');
    refused(done, done.pause, 'matchFinished');
  });
  test('Wechsel zwischen drei Spielen: Es läuft nie mehr als eines, jedes geht genau dort weiter; ein älterer Stand desselben Spiels nimmt keinen Dart zurück', () => {
    const store = createMatchStore(makeEnv());
    const games = new Map();
    store.connect((states) => {
      for (const match of states) games.set(match.session.id, match);
      ok([...games.values()].filter((m) => m.session.status === 'running').length <= 1, 'zwei Spiele laufen');
    });
    const expected = new Map();
    for (const code of ['T20', 'T19', 'T18']) {
      store.start({ players: 2, startScore: 501, format: fixed(1) });
      hit(store, code);
      expected.set(store.getMatch().session.id, [code]);
    }
    const ids = [...expected.keys()];
    for (const i of [0, 2, 1, 0, 0, 1]) {
      const older = games.get(ids[i]);
      store.switchTo(older);
      hit(store, 'S1');
      store.switchTo(older); // kam verspätet an: Der neuere Stand bleibt
      expected.get(ids[i]).push('S1');
      for (const id of ids) eq([games.get(id).darts.map((d) => d.segmentKey), games.get(id).session.status], [expected.get(id), id === ids[i] ? 'running' : 'paused'], 'Stand');
    }
  });
  test('Beendetes Match verlassen: Spiel ist entfernt, kein Rückgängig mehr', () => {
    const store = soloStore();
    winLeg(store, P1);
    eq(store.leave().type, 'closed');
    eq([store.getMatch(), store.getView(), store.undo()], [null, null, { type: 'rejected', reason: 'noMatch' }]);
  });
  test('Neustart: gleiche Einstellungen und gleicher erster Werfer, neues leeres Spiel, auch mitten im Spiel und nach dem Ende', () => {
    const empty = createMatchStore(makeEnv());
    refused(empty, empty.restart, 'noMatch');
    for (const options of [{ format: bestOf(5), first: 1 }, { format: fixed(4), startScore: 301 }, { players: 1, format: fixed(2), startScore: 301 }]) {
      const store = newStore(options);
      const fresh = viewText(store);
      const [id, guest] = [store.getMatch().session.id, idsOf(store)[1]];
      hit(store, 'T20 S5');
      eq(store.restart().type, 'started');
      eq([viewText(store), store.getMatch().darts.length], [fresh, 0], JSON.stringify(options));
      ok(store.getMatch().session.id !== id, 'dieselbe Spiel-ID');
      eq([idsOf(store)[0], guest === undefined || idsOf(store)[1] !== guest], [P1, true], 'Hauptspieler bleibt, Gast ist neu');
    }
    const done = newStore({ startScore: 301 });
    winLeg(done, P1);
    done.restart();
    eq([done.getView().phase, done.getView().hasDarts], ['playing', false], 'nach dem Matchende');
  });
  test('Meldung an Zuhörer: nach jeder angenommenen Änderung genau einmal mit dem neuen Stand, nie nach einer Ablehnung', () => {
    const store = createMatchStore(makeEnv());
    const seen = [];
    const stop = store.subscribe((view) => {
      eq(view, store.getView(), 'übergebener Stand');
      seen.push(view && [view.phase, view.hasDarts, isRunning(view)]);
    });
    /** Führt action aus und liefert die Meldungen dazu. */
    const told = (action) => {
      seen.length = 0;
      action();
      return [...seen];
    };
    const options = { players: 2, startScore: 301, format: fixed(1) };
    for (const action of ['undo', 'startNextLeg', 'restart', 'leave']) eq(told(() => store[action]()), [], `${action} ohne Spiel`);
    eq(told(() => store.start(options)), [['playing', false, true]], 'Start');
    eq(told(() => throws(() => store.start({ ...options, startScore: 302 }))), [], 'abgelehnter Start');
    eq(told(() => store.undo()), [], 'nichts zurückzunehmen');
    eq(told(() => store.throwDart('T20')), [['playing', true, true]], 'Dart');
    eq(told(() => store.throwDart('T21')), [], 'unbekanntes Feld');
    eq(told(() => store.leave()), [], 'Verlassen im Spiel');
    const draft = store.startCorrection();
    eq(told(() => draft.preview()), [], 'Entwurf');
    eq(told(() => store.undo()), [['playing', false, true]], 'Rückgängig');
    eq(told(() => store.applyCorrection(draft)), [], 'veralteter Entwurf');
    eq(told(() => winLeg(store, P1)).at(-1), ['matchFinished', true, false], 'Matchende');
    eq(told(() => store.undo()), [['playing', true, true]], 'Rückgängig nach dem Matchende');
    hit(store, 'D20');
    eq(told(() => store.restart()), [['playing', false, true]], 'Neustart');
    winLeg(store, P1);
    eq(told(() => store.leave()), [null], 'Fertig');
    eq(isRunning(store.getView()), false, 'ohne Spiel läuft nichts');
    stop();
    eq(told(() => store.start(options)), [], 'nach der Abmeldung');
  });
  test('Übergabe an die Speicherung: jeder angenommene Stand genau einmal und vor der Anzeige; ein beendetes Match auch geschlossen', () => {
    const store = createMatchStore(makeEnv());
    const log = [];
    const names = new Map(); // Kennung → laufende Nummer des Spiels
    const nameOf = (match) => names.get(match.session.id) ?? names.set(match.session.id, names.size + 1).get(match.session.id);
    store.connect((states, open) => log.push(['speichern', states.map((m) => `${nameOf(m)} ${m.session.closedAt ? 'geschlossen' : m.session.status} ${m.darts.length}`).join(', '), open && nameOf(open)]));
    store.subscribe((view) => log.push(['anzeigen', view === null]));
    const told = (action) => {
      log.length = 0;
      action();
      return [...log];
    };
    const options = { players: 2, startScore: 301, format: fixed(1) };
    told(() => store.start(options));
    eq(log, [['speichern', '1 running 0', 1], ['anzeigen', false]], 'Start');
    eq(told(() => store.throwDart('T20')), [['speichern', '1 running 1', 1], ['anzeigen', false]], 'Dart');
    eq(told(() => store.throwDart('T21')), [], 'abgelehnter Dart');
    eq(told(() => throws(() => store.start({ ...options, startScore: 302 }))), [], 'abgelehnter Start');
    eq(told(() => store.undo()), [['speichern', '1 running 1', 1], ['anzeigen', false]], 'Rückgängig');
    eq(told(() => store.restart()), [['speichern', '1 aborted 1, 2 running 0', 2], ['anzeigen', false]], 'Neustart mitten im Spiel bricht das alte ab, beides in einer Übergabe');
    const winner = (codes = [...LEG_301]) => {
      while (codes.length) store.throwDart(store.getView().activePlayerId === P1 ? codes.shift() : 'MISS');
      return store.getMatch().darts.length;
    };
    const darts = winner();
    eq(told(() => store.restart()), [['speichern', `2 geschlossen ${darts}, 3 running 0`, 3], ['anzeigen', false]], 'Nochmal schließt das beendete Match');
    winner();
    eq(told(() => store.leave()), [['speichern', `3 geschlossen ${darts}`, null], ['anzeigen', true]], 'Fertig');
    eq(told(() => store.restore(null)), [['anzeigen', true]], 'ein geladener Stand geht nicht zurück zur Speicherung');

    told(() => store.start(options));
    store.throwDart('T20');
    const fourth = store.getMatch();
    eq(told(() => store.start(options)), [['speichern', '4 paused 1, 5 running 0', 5], ['anzeigen', false]], 'Ein neues Spiel pausiert das laufende');
    eq(told(() => store.pause()), [['speichern', '5 paused 0', 5], ['anzeigen', false]], 'Verlassen');
    eq(told(() => store.pause()), [], 'zweimal verlassen');
    eq(told(() => store.switchTo(fourth)), [['speichern', '5 paused 0, 4 running 1', 4], ['anzeigen', false]], 'Wechsel');
    eq(told(() => store.resume()), [], 'läuft schon');
    eq(told(() => store.abort()), [['speichern', '4 aborted 1', null], ['anzeigen', true]], 'Abbrechen');
    eq(told(() => store.abort()), [], 'kein Spiel mehr');
  });
  test('Kennungen (E21): Der Hauptspieler ist immer player-1, jeder Gast bekommt je Match eine neue; das Gerät steht in jedem Datensatz', () => {
    const store = createMatchStore(makeEnv());
    store.setDeviceId('geraet-1');
    const guests = new Set();
    for (let i = 0; i < 5; i++) {
      store.start({ players: 2, startScore: 301, format: fixed(1), first: i % 2 });
      store.throwDart('T20');
      const [main, guest] = idsOf(store);
      eq(main, 'player-1');
      ok(guest && guest !== 'player-1' && guest !== 'player-2', guest);
      guests.add(guest);
      eq(store.getMatch().darts.map((d) => [d.playerId, d.deviceId]), [[[main, guest][i % 2], 'geraet-1']], 'Dart');
    }
    eq(guests.size, 5, 'verschiedene Gäste');
    store.start({ players: 1, startScore: 301, format: fixed(1) });
    eq(idsOf(store), ['player-1'], 'Solo');
  });
  test('Zwei Spielzustände beeinflussen sich nicht', () => {
    const [one, two] = [newStore(), newStore()];
    hit(one, 'T20');
    eq([one.getView().hasDarts, two.getView().hasDarts], [true, false]);
  });
});

suite('Spielzustand: Eingabe und Anzeigewerte', () => {
  test('Laufende Aufnahme, Spielerwechsel und letzte Aufnahme', () => {
    const store = newStore();
    eq(hit(store, 'T20 BULL').type, 'dart');
    let view = store.getView();
    eq([view.turn, view.activePlayerId, player(store).rest, player(store).lastTurn, player(store).darts], [{ darts: ['T20', 'BULL'], points: 85 }, P1, 416, null, 0]);
    eq(hit(store, 'MISS').type, 'turn');
    view = store.getView();
    eq([view.turn.darts, view.activePlayerId, player(store).lastTurn], [[], P2, { darts: ['T20', 'BULL', 'MISS'], points: 85, bust: false, checkout: false }]);
    hit(store, 'BULLSEYE');
    eq([player(store, P2).rest, darts(store, P1)], [451, 'T20 BULL MISS']);
  });
  test('Bust: Rest bleibt, Aufnahme zählt 0 Punkte, Gegner ist dran', () => {
    const store = newStore({ startScore: 301 });
    hit(store, 'T20 T20 T20 MISS MISS MISS T20 S20 S1 MISS MISS MISS'); // Rest 40
    eq(hit(store, 'S10 T20').type, 'bust');
    const p = player(store);
    eq([p.rest, p.lastTurn, p.darts, store.getView().activePlayerId], [40, { darts: ['S10', 'T20'], points: 0, bust: true, checkout: false }, 8, P2]);
    near(p.average, (261 / 8) * 3);
  });
  test('Checkout-Weg: exakter und anderer Treffer, 3, 2 und 1 Dart, kein Finish', () => {
    const route = (rest, thrown = []) => {
      const store = soloAt(rest);
      if (thrown.length) hit(store, thrown);
      return store.getView().checkout;
    };
    for (const [rest, thrown] of [[170, []], [170, ['T20']], [170, ['T20', 'T20']], [100, []], [100, ['S20']], [100, ['S20', 'S20']], [61, ['MISS']], [40, []], [32, ['S16']], [169, []], [159, []]]) {
      eq(route(rest, thrown), suggestRoute(rest, thrown), `${rest} ${thrown.join(' ')}`);
    }
    eq([route(170), route(170, ['T20']), route(169), route(40)], [['T20', 'T20', 'BULLSEYE'], ['T20', 'BULLSEYE'], [], ['D20']]);
    const done = soloAt(40);
    hit(done, 'D20');
    eq(done.getView().checkout, [], 'nach dem Checkout');
  });
  test('Setup: mit einem und zwei Darts ohne Checkout, sonst null; richtig nach Rückgängig, Bust und Spielerwechsel', () => {
    const store = soloAt(154);
    const shown = () => [store.getView().checkout.join(' '), store.getView().setup];
    eq(shown(), ['T20 T18 D20', null], '154 mit drei Darts');
    hit(store, 'MISS');
    eq(shown(), ['', { route: ['T20', 'T18'], rest: 40, finish: 'D20' }], '154 mit zwei Darts');
    hit(store, 'T20');
    eq(shown(), ['', { route: ['T18'], rest: 40, finish: 'D20' }], '94 mit einem Dart');
    store.undo();
    eq(shown(), ['', { route: ['T20', 'T18'], rest: 40, finish: 'D20' }], 'nach Rückgängig');
    hit(store, 'T20 T18');
    eq(shown(), ['D20', null], 'neue Aufnahme mit 40');
    hit(store, 'MISS MISS');
    eq(shown(), ['D20', null], '40 mit einem Dart bleibt Checkout');
    eq(hit(store, 'T20').type, 'bust');
    eq(shown(), ['D20', null], 'nach dem Bust wieder drei Darts');
    hit(store, 'D20');
    eq(shown(), ['', null], 'nach dem Checkout');
    eq(soloAt(169).getView().setup, null, '169 mit drei Darts: kein Vorschlag');
    const two = newStore({ startScore: 301 });
    hit(two, 'T20 T20 T20 MISS MISS MISS T20'); // P1 hat 61 und zwei Darts, P2 wartet auf 301
    eq([two.getView().checkout, two.getView().setup], [['T7', 'D20'], null], '61 mit zwei Darts, Weg von 121');
    hit(two, 'MISS');
    eq(two.getView().setup, { route: ['BULL'], rest: 36, finish: 'D18' }, '61 mit einem Dart');
    hit(two, 'MISS');
    eq([two.getView().checkoutInRange, two.getView().setup], [false, null], 'Gegner mit 301');
  });
  test('Checkout-Hilfe erscheint von Rest 170 bis 2, auch ohne möglichen Weg, nie darüber und nie nach dem Checkout', () => {
    for (const [rest, shown] of [[301, false], [171, false], [170, true], [169, true], [40, true], [2, true]]) eq(soloAt(rest).getView().checkoutInRange, shown, `Rest ${rest}`);
    const store = soloAt(180);
    hit(store, 'S10');
    eq([store.getView().checkoutInRange, store.getView().checkout], [true, []], '170 mit zwei Darts');
    const done = soloAt(40);
    hit(done, 'D20');
    eq(done.getView().checkoutInRange, false, 'nach dem Checkout');
  });
  test('Kein Zielfeld: Jeder Dart hat ein leeres Ziel', () => {
    const store = newStore();
    hit(store, 'T20 S5 MISS D16');
    eq(store.getMatch().darts.map((d) => [d.target, d.targetSource]), Array(4).fill([null, null]));
  });
});

suite('Spielzustand: Legs, Anwurf und Ergebnis', () => {
  test('Leg-Ende: letzte Aufnahme bleibt sichtbar, im neuen Leg ist sie bei beiden leer', () => {
    const store = newStore({ startScore: 301, format: fixed(3) });
    eq(winLeg(store, P1).type, 'leg');
    let view = store.getView();
    eq([view.phase, view.legWinnerId, view.activePlayerId, view.nextStarterId, player(store).rest], ['legFinished', P1, null, P2, 0]);
    eq([player(store).lastTurn, darts(store, P2)], [{ darts: ['T20', 'T7', 'D20'], points: 121, bust: false, checkout: true }, 'MISS MISS MISS']);
    eq([player(store).leg, player(store).legsWon], [{ darts: 6, average: 150.5 }, 1]);
    eq(store.startNextLeg().type, 'legStarted');
    view = store.getView();
    eq([view.phase, view.legNumber, view.activePlayerId, view.nextStarterId, view.legWinnerId], ['playing', 2, P2, null, null]);
    for (const p of view.players) eq([p.rest, p.lastTurn, p.leg], [301, null, { darts: 0, average: null }]);
    eq([player(store).darts, player(store).average, player(store).legsWon], [6, 150.5, 1], 'Match-Werte bleiben');
  });
  test('Anwurf wechselt nach jedem Leg, der angekündigte Werfer beginnt wirklich (Leg-Anzahl 1–10, beide ersten Spieler)', () => {
    for (let legs = 1; legs <= 10; legs++) {
      for (const first of [0, 1]) {
        const store = newStore({ startScore: 301, format: fixed(legs), first });
        for (let leg = 0; leg < legs; leg++) {
          const starter = PLAYER_IDS[(first + leg) % 2];
          eq(store.getView().activePlayerId, starter, `${legs} Legs, Leg ${leg + 1}`);
          winLeg(store, PLAYER_IDS[leg % 2]);
          if (leg === legs - 1) break;
          eq(store.getView().nextStarterId, PLAYER_IDS[(first + leg + 1) % 2], 'angekündigter Werfer');
          store.startNextLeg();
          deepFreeze(store.getMatch());
        }
        const { phase, result, nextStarterId } = store.getView();
        eq([phase, nextStarterId, result.type, result.winnerId], ['matchFinished', null, legs % 2 ? 'win' : 'draw', legs % 2 ? P1 : null], `${legs} Legs`);
      }
    }
  });
  test('Best of 1, 3, 5, 7: knappstes und klarstes Ergebnis', () => {
    for (const legs of [1, 3, 5, 7]) {
      const need = (legs + 1) / 2;
      const clear = Array(need).fill(P2);
      const close = [...Array.from({ length: legs - 1 }, (_, i) => PLAYER_IDS[i % 2]), P2];
      for (const winners of [clear, close]) {
        const store = newStore({ startScore: 301, format: bestOf(legs) });
        winners.forEach((winner, i) => {
          if (i > 0) store.startNextLeg();
          eq(winLeg(store, winner).type, i === winners.length - 1 ? 'match' : 'leg', `Best of ${legs}, Leg ${i + 1}`);
        });
        const { result } = store.getView();
        eq([result.type, result.winnerId, result.legsWon], ['win', P2, { [P1]: winners.length - need, [P2]: need }]);
      }
    }
  });
  test('Alle 76 Formate von Anfang bis Ende, klar und abwechselnd gewonnen, danach Neustart mit demselben ersten Spieler', () => {
    const setups = [];
    for (const startScore of [301, 501]) {
      for (let legs = 1; legs <= 10; legs++) setups.push({ players: 1, startScore, format: fixed(legs), first: 0 });
      for (const first of [0, 1]) {
        for (const legs of [1, 3, 5, 7]) setups.push({ players: 2, startScore, format: bestOf(legs), first });
        for (let legs = 1; legs <= 10; legs++) setups.push({ players: 2, startScore, format: fixed(legs), first });
      }
    }
    eq(setups.length, 76);
    const CODES = { 301: LEG_301, 501: 'T20 T20 T20 T20 T20 T20 T20 T19 D12'.split(' ') };
    for (const options of setups) {
      const { players, startScore, format, first } = options;
      const store = newStore(options);
      const fresh = viewText(store);
      for (const pattern of players === 1 ? [() => 0] : [() => 0, () => 1, (leg) => leg % 2, (leg) => (leg + 1) % 2]) {
        const won = [0, 0];
        for (let leg = 0; ; leg++) {
          const at = `${JSON.stringify(options)}, Leg ${leg + 1}`;
          const ids = idsOf(store);
          eq(store.getView().activePlayerId, ids[players === 1 ? 0 : (first + leg) % 2], `${at}: Anwurf`);
          const winner = pattern(leg);
          const codes = [...CODES[startScore]];
          while (codes.length) store.throwDart(store.getView().activePlayerId === ids[winner] ? codes.shift() : 'MISS');
          won[winner]++;
          const over = format.type === 'bestOf' ? won[winner] * 2 > format.legs : leg + 1 === format.legs;
          const view = store.getView();
          eq([view.phase, view.players.map((p) => p.legsWon)], [over ? 'matchFinished' : 'legFinished', won.slice(0, players)], at);
          if (!over) {
            eq(store.startNextLeg().type, 'legStarted', at);
            continue;
          }
          const type = players === 1 ? 'solo' : won[0] === won[1] ? 'draw' : 'win';
          eq([view.result.type, view.result.winnerId], [type, type === 'win' ? ids[won[0] > won[1] ? 0 : 1] : null], `${at}: Ergebnis`);
          break;
        }
        store.restart();
        eq(viewText(store), fresh, `${JSON.stringify(options)}: Neustart`);
      }
    }
  });
  test('Solo: derselbe Spieler bleibt am Zug, Ergebnis ohne Sieger', () => {
    const store = soloStore({ format: fixed(2) });
    winLeg(store, P1);
    eq(store.getView().nextStarterId, P1);
    store.startNextLeg();
    winLeg(store, P1);
    const view = store.getView();
    eq([view.players.length, view.result.type, view.result.winnerId, player(store).legsWon], [1, 'solo', null, 2]);
  });
});

suite('Spielzustand: Leg- und Match-Werte', () => {
  /** Average und Darts eines Spielers: [Leg, Match] */
  const both = (store, id) => {
    const p = store.getView().players.find((x) => x.id === id);
    return [p.leg.darts, p.darts];
  };

  test('Best of 3 mit 2:1: Leg-Werte beginnen neu, frühere Legs bleiben erhalten, Match-Werte aus allen Darts', () => {
    const store = newStore({ startScore: 301, format: bestOf(3) });
    const legs = [];
    // P1 gewinnt Leg 1 mit 6 und Leg 3 mit 9 Darts, P2 Leg 2; der andere wirft Miss
    for (const [winner, extra] of [[P1, 0], [P2, 0], [P1, 1]]) {
      if (legs.length) store.startNextLeg();
      eq([both(store, P1)[0], player(store).leg.average], [0, null], 'Leg beginnt leer');
      if (extra) hit(store, 'MISS MISS MISS MISS MISS MISS'); // beide eine Aufnahme ohne Punkte
      winLeg(store, winner);
      const { id } = store.getMatch().legs.at(-1);
      legs.push({ id, ...player(store).leg });
      eq(both(store, P1)[1], legs.reduce((n, l) => n + l.darts, 0), 'jeder Dart genau einmal');
    }
    const view = store.getView();
    eq([view.phase, view.result.winnerId, view.players.map((p) => p.legsWon), view.legNumber], ['matchFinished', P1, [2, 1], 3], 'Ergebnis und gespielte Legs');
    eq(legs.map((l) => l.darts), [6, 3, 9], 'Darts je Leg');
    for (const l of legs) eq(liveTotals(store.getMatch(), P1, l.id).darts, l.darts, 'früheres Leg unverändert');
    for (const l of legs) near(liveTotals(store.getMatch(), P1, l.id).average, l.average, 'früherer Average unverändert');
    eq(player(store).darts, 18, 'Gesamtdarts');
    near(player(store).average, (602 / 18) * 3, 'Match-Average aus allen Punkten und Darts');
    ok(Math.abs(player(store).average - legs.reduce((n, l) => n + l.average, 0) / 3) > 1, 'nicht der Mittelwert der Leg-Averages');
  });

  test('Feste Leg-Anzahl und Solo: alle Legs zählen, auch wenn die Mehrheit schon feststeht', () => {
    for (const players of [1, 2]) {
      const store = newStore({ startScore: 301, players, format: fixed(4) });
      for (let leg = 1; leg <= 4; leg++) {
        if (leg > 1) store.startNextLeg();
        winLeg(store, P1);
        eq([store.getView().legNumber, both(store, P1), store.getView().phase], [leg, [6, 6 * leg], leg === 4 ? 'matchFinished' : 'legFinished'], `${players} Spieler, Leg ${leg}`);
        near(player(store).average, 150.5);
      }
      eq([store.getView().result.type, store.getView().result.winnerId], players === 1 ? ['solo', null] : ['win', P1], 'Ergebnis');
    }
  });

  test('Bust im zweiten Leg: nur geworfene Darts, keine Punkte, gleich in Leg und Match; Rückgängig und Korrektur rechnen neu', () => {
    const store = soloStore({ format: fixed(3) });
    winLeg(store, P1);
    store.startNextLeg();
    hit(store, 'T20 T20 T20 S20 S20 S20'); // Rest 61
    eq(hit(store, 'T20').type, 'bust');
    eq(both(store, P1), [7, 13], 'Bust mit einem Dart zählt einen Dart');
    near(player(store).leg.average, (240 / 7) * 3, 'Leg');
    near(player(store).average, (541 / 13) * 3, 'Match');
    const values = () => store.getView().players.map((p) => [p.rest, p.leg, p.darts, p.average]);
    const before = values();
    store.undo();
    eq(both(store, P1), [6, 12], 'nach Rückgängig');
    hit(store, 'T20');
    eq(values(), before, 'erneut geworfen');
    const draft = store.startCorrection();
    eq(draft.change(store.getMatch().darts.filter((d) => !d.deletedAt).at(-2).id, 'S1').ok, true); // Rest 80 statt 61: T20 ist kein Bust mehr
    eq(store.applyCorrection(draft).type, 'corrected');
    eq([both(store, P1), store.getView().turn.points], [[6, 12], 60], 'Aufnahme läuft wieder');
    near(player(store).leg.average, (221 / 6) * 3, 'Leg nach Korrektur');
    near(player(store).average, (522 / 12) * 3, 'Match nach Korrektur');
  });

  test('Rückgängig über die Leg-Grenze: Karte zeigt wieder das frühere Leg, die Match-Darts stimmen', () => {
    const store = newStore({ startScore: 301, format: fixed(2) });
    winLeg(store, P1);
    const ended = JSON.stringify(store.getView());
    store.startNextLeg();
    eq([both(store, P1), both(store, P2)], [[0, 6], [0, 3]], 'neues Leg');
    hit(store, 'MISS MISS MISS');
    eq(both(store, P2), [3, 6], 'Gast wirft');
    for (let i = 0; i < 3; i++) store.undo();
    eq([both(store, P1), both(store, P2)], [[0, 6], [0, 3]], 'zurück am Beginn von Leg 2');
    store.undo();
    eq([store.getView().legNumber, both(store, P1)], [1, [3, 3]], 'Leg 1 wieder offen');
    hit(store, 'D20');
    eq(JSON.stringify(store.getView().players.map((p) => [p.leg, p.darts, p.average])), JSON.stringify(JSON.parse(ended).players.map((p) => [p.leg, p.darts, p.average])), 'wieder gewonnen');
  });

  test('Match-Zusammenfassung und spätere Statistik nennen dieselben Werte; First 9 und Checkout-Quote mit festen Zahlen', () => {
    const store = newStore({ startScore: 301, format: bestOf(3) });
    winLeg(store, P1);
    store.startNextLeg();
    winLeg(store, P1);
    const s = matchStats([store.getMatch()], P1);
    eq([s.darts, s.legsPlayed, s.legsWon, s.wins], [player(store).darts, store.getView().legNumber, player(store).legsWon, 1]);
    near(s.average, player(store).average);
    near(s.first9Average, 150.5);
    eq([s.doubleChances, s.checkouts, s.checkoutRate], [2, 2, 1]);
  });
});

suite('Spielzustand: Rückgängig', () => {
  test('Nach Spielerwechsel, Bust und innerhalb einer Aufnahme', () => {
    const store = newStore({ startScore: 301 });
    hit(store, 'T20 S5 S1');
    eq([store.undo().type, store.getView().turn.darts, store.getView().activePlayerId, player(store).lastTurn], ['undo', ['T20', 'S5'], P1, null]);
    store.undo();
    eq(store.getView().turn.darts, ['T20']);
    const bust = soloAt(40);
    hit(bust, 'S10 T20');
    bust.undo();
    eq([bust.getView().turn, player(bust).rest], [{ darts: ['S10'], points: 10 }, 30]);
  });
  test('Miss als erster, zweiter und dritter Dart: zählt als Dart mit 0 Punkten, Spielerwechsel erst nach dem dritten, Rückgängig stellt alles wieder her', () => {
    // [Darts davor, Aufnahme danach, am Zug, Rest, Darts im Leg, Average]
    for (const [before, turn, active, rest, darts, average] of [
      ['', ['MISS'], P1, 301, 0, null],
      ['S20', ['S20', 'MISS'], P1, 281, 0, null],
      ['S20 S10', [], P2, 271, 3, 30],
      ['MISS MISS', [], P2, 301, 3, 0],
    ]) {
      const store = newStore({ startScore: 301 });
      if (before) hit(store, before);
      const [view, stats] = [JSON.stringify(store.getView()), JSON.stringify(matchStats([store.getMatch()], P1))];
      eq(hit(store, 'MISS').type, turn.length ? 'dart' : 'turn', before);
      const now = store.getView();
      eq([now.turn.darts, now.activePlayerId, player(store).rest, player(store).leg.darts, player(store).leg.average], [turn, active, rest, darts, average], `„${before}“ und Miss`);
      store.undo();
      eq([JSON.stringify(store.getView()), JSON.stringify(matchStats([store.getMatch()], P1))], [view, stats], `„${before}“: Rückgängig`);
    }
  });
  test('Miss auf einen Checkout-Rest: Rest bleibt, nach Rückgängig geht der Checkout mit demselben Dart', () => {
    const store = newStore({ startScore: 301 });
    hit(store, 'T20 T20 T20 MISS MISS MISS T20 T7 MISS');
    eq([player(store).rest, store.getView().activePlayerId, store.getView().phase], [40, P2, 'playing']);
    store.undo();
    hit(store, 'D20');
    eq([player(store).rest, store.getView().phase === 'playing'], [0, false]);
  });
  test('Nach dem Checkout, nach „Nächstes Leg“ und mitten im nächsten Leg', () => {
    const store = newStore({ startScore: 301, format: fixed(2) });
    winLeg(store, P1);
    const finished = JSON.stringify(store.getView());
    const reopened = () => {
      const view = store.getView();
      eq([view.phase, view.legNumber, view.activePlayerId, view.turn.darts, player(store).rest, player(store).legsWon], ['playing', 1, P1, ['T20', 'T7'], 40, 0]);
    };
    store.undo();
    reopened();
    hit(store, 'D20');
    eq(JSON.stringify(store.getView()), finished, 'wieder beendet');
    store.startNextLeg();
    store.undo();
    reopened();
    hit(store, 'D20');
    store.startNextLeg();
    hit(store, 'S1');
    store.undo();
    eq([store.getView().legNumber, store.getView().activePlayerId, player(store, P2).rest], [2, P2, 301], 'Leg 2 bleibt gestartet');
  });
  test('Nach dem Matchende läuft das Spiel weiter und kann neu enden', () => {
    const store = newStore({ startScore: 301, format: bestOf(1) });
    eq(winLeg(store, P2).type, 'match');
    store.undo();
    eq([store.getView().phase, store.getView().result, store.getView().activePlayerId, store.getMatch().session.status], ['playing', null, P2, 'running']);
    eq(hit(store, 'D20').type, 'match');
    eq(store.getView().result.winnerId, P2);
  });
  test('Schritt für Schritt bis zum ersten Dart: jeder frühere Stand kehrt genau zurück', () => {
    const store = newStore({ startScore: 301, format: bestOf(3) });
    const history = [];
    const rnd = random(77);
    while (store.getView().phase !== 'matchFinished') {
      if (store.getView().phase === 'legFinished') store.startNextLeg();
      history.push(JSON.stringify(store.getView()));
      hit(store, [randomDart(replay(store.getMatch()), rnd, ALL_SEGMENTS)]);
    }
    ok(store.getView().legNumber > 1, 'mehrere Legs nötig');
    while (history.length) {
      eq(store.undo().type, 'undo');
      const want = JSON.parse(history.pop());
      // Vor dem ersten Dart eines späteren Legs ist das Leg gestartet; genau dort steht auch der gemerkte Stand
      eq(store.getView(), want, `noch ${history.length} Darts`);
    }
    refused(store, store.undo, 'nothingToUndo');
    eq(store.getView().hasDarts, false);
  });
});

suite('Spielzustand: Nichts ändert sich unbemerkt', () => {
  test('Abgelehnte Aktionen lassen den Spielstand genau gleich', () => {
    const fresh = newStore();
    refused(fresh, fresh.undo, 'nothingToUndo');
    for (const code of ['S21', 'T25', '', null, undefined]) refused(fresh, () => fresh.throwDart(code), 'invalidSegment');
    refused(fresh, fresh.startNextLeg, 'playing');
    refused(fresh, fresh.leave, 'notFinished');
    const store = newStore({ startScore: 301, format: fixed(2) });
    winLeg(store, P1);
    refused(store, () => store.throwDart('T20'), 'legFinished');
    refused(store, store.leave, 'notFinished');
    store.startNextLeg();
    winLeg(store, P2);
    refused(store, () => store.throwDart('T20'), 'matchFinished');
    refused(store, store.startNextLeg, 'matchFinished');
  });
  test('Anzeigewerte berechnen ändert nichts und erzeugt weder Dart noch Leg', () => {
    const store = newStore({ startScore: 301, format: fixed(2) });
    const check = (what) => {
      const before = store.getMatch();
      const copy = JSON.stringify(before);
      const first = JSON.stringify(store.getView());
      eq(JSON.stringify(store.getView()), first, `${what}: zweimal gleich`);
      ok(store.getMatch() === before, `${what}: Spielstand ersetzt`);
      eq(JSON.stringify(store.getMatch()), copy, what);
    };
    check('Spielstart');
    hit(store, 'T20 S5');
    check('laufende Aufnahme');
    store.undo();
    store.undo();
    winLeg(store, P1);
    eq([store.getMatch().legs.length, store.getView().nextStarterId], [1, P2]);
    check('Leg-Ende mit nächstem Werfer');
    eq(store.getMatch().legs.length, 1, 'kein Leg angelegt');
    store.startNextLeg();
    winLeg(store, P1);
    check('Matchende');
  });
  test('Anzeigewerte ändern lässt Spielstand und nächste Anzeige unberührt', () => {
    const store = newStore();
    hit(store, 'T20 T20 T20');
    const want = JSON.stringify(store.getView());
    const view = store.getView();
    view.players[0].lastTurn.darts.push('S1');
    view.format.legs = 9;
    view.turn.darts.push('S1');
    eq(JSON.stringify(store.getView()), want);
  });
  test('Anzeigewerte passen auch nach einer Korrektur des Kerns', () => {
    const store = newStore();
    hit(store, 'T20 T20 T20 S1');
    const match = store.getMatch();
    const draft = addChange(createDraft(match), { type: 'change', dartId: match.darts[2].id, segment: 'S5' }, makeEnv());
    const { state, ok: applied } = applyDraft(draft.draft, makeEnv());
    ok(applied, 'Korrektur nicht übernommen');
    const [one, two] = buildMatchView(state).players;
    eq([one.rest, one.lastTurn.darts, one.average, two.rest], [376, ['T20', 'T20', 'S5'], 125, 500]);
  });
});

suite('Spielzustand: Zufallsspiele', () => {
  test('300 Spiele in allen Formaten: Anzeige stimmt nach jeder Eingabe mit dem Kern überein, auch mit Rückgängig', () => {
    const count = { inputs: 0, undos: 0, busts: 0, checkouts: 0, legEnds: 0, refused: 0 };
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = random(1000 + seed);
      const players = seed % 4 === 0 ? 1 : 2;
      const format = players === 2 && seed % 2 ? bestOf([1, 3, 5, 7][seed % 8 >> 1]) : fixed(1 + (seed % 5));
      const store = newStore({ players, startScore: seed % 5 ? 301 : 501, format, first: players === 2 && seed % 3 === 0 ? 1 : 0 });
      for (let step = 0; step < 3000; step++) {
        const { phase, hasDarts } = store.getView();
        const back = rnd() < 0.05;
        if (phase === 'matchFinished' && !back) break;
        count.inputs++;
        if (back) {
          eq(store.undo().type, hasDarts ? 'undo' : 'rejected', `Spiel ${seed}: Rückgängig`);
          count[hasDarts ? 'undos' : 'refused']++;
        } else if (phase === 'legFinished') {
          const announced = store.getView().nextStarterId;
          store.startNextLeg();
          eq(store.getView().activePlayerId, announced, `Spiel ${seed}: angekündigter Werfer`);
          count.legEnds++;
        } else {
          const { type } = hit(store, [randomDart(replay(store.getMatch()), rnd, ALL_SEGMENTS)]);
          if (type === 'bust') count.busts++;
          if (type === 'leg' || type === 'match') count.checkouts++;
        }
        const match = store.getMatch();
        const core = replay(match);
        const view = store.getView();
        const at = `Spiel ${seed}, Eingabe ${step + 1}`;
        eq([view.phase, view.activePlayerId, view.legNumber, view.legWinnerId, view.result], [core.phase, core.activePlayerId, core.legs.length, core.leg.winnerId, core.result], at);
        eq(core.issues, [], `${at}: Widersprüche`);
        const open = core.currentTurn?.darts.map((d) => d.segmentKey) ?? [];
        eq(view.turn, { darts: open, points: open.reduce((sum, code) => sum + parseSegment(code).points, 0) }, `${at}: laufende Aufnahme`);
        for (const p of view.players) {
          const closed = (legs) => legs.flatMap((l) => l.turns).filter((t) => t.playerId === p.id && t.status !== 'open');
          // Darts und Average hier einzeln nachgezählt: Bust-Darts zählen mit, bringen aber keine Punkte
          const totals = (turns) => {
            const darts = turns.flatMap((t) => t.darts).length;
            const points = turns.filter((t) => t.status !== 'bust').flatMap((t) => t.darts).reduce((sum, d) => sum + parseSegment(d.segmentKey).points, 0);
            return { darts, average: darts ? (points / darts) * 3 : null };
          };
          const [whole, leg] = [totals(closed(core.legs)), totals(closed([core.leg]))];
          eq([p.rest, p.legsWon, p.average], [core.rests[p.id], core.legsWon[p.id], liveAverage(match, p.id)], at);
          eq([p.darts, p.leg.darts, p.average === null, p.leg.average === null], [whole.darts, leg.darts, whole.average === null, leg.average === null], `${at}: Darts`);
          if (whole.darts) near(p.average, whole.average, `${at}: Average`);
          if (leg.darts) near(p.leg.average, leg.average, `${at}: Average im Leg`);
          const last = closed([core.leg]).at(-1);
          const bust = last?.status === 'bust';
          eq(p.lastTurn, last ? { darts: last.darts.map((d) => d.segmentKey), points: bust ? 0 : last.darts.reduce((sum, d) => sum + parseSegment(d.segmentKey).points, 0), bust, checkout: last.status === 'checkout' } : null, `${at}: letzte Aufnahme`);
        }
      }
      eq(store.getView().phase, 'matchFinished', `Spiel ${seed} beendet`);
    }
    ok(count.legEnds > 300 && count.undos > 500 && count.busts > 300 && count.checkouts > 600 && count.refused > 0, `zu wenige Fälle: ${JSON.stringify(count)}`);
  });
});
