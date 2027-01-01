/* Oberfläche: Korrektur im Spielbildschirm (Öffnen, Eingabe, Vorschau, Übernahme). */
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { replay } from '../../js/core/x01.js';
import { eq, essence, liveDarts, ok, random, randomDart, suite, test } from '../core/harness.js';
import { fixOf, gameOf, pressResult, sameGame, startGame, storeOf, winLeg, withApp } from './app.js';

const LEG_301 = 'T20 T20 T20 MISS MISS MISS T20 T7 D20';
const fixedLegs = (legs) => ({ type: 'fixedLegs', legs });
const inGame = (options, codes, fn) => () =>
  withApp({ hash: '#/spielen' }, async (app) => {
    const store = await startGame(app, options);
    const game = gameOf(app);
    if (codes) game.tap(codes);
    app.pass();
    await fn({ app, store, game, fix: fixOf(app) });
  });
const screen = (app) => ['.game__title', '.game__players', '.checkout', '.turn', '.pad'].map((s) => app.one(s).outerHTML).join('\n');
const codesOf = (match) => liveDarts(match).map((d) => d.segmentKey).join(' ');

suite('Oberfläche: Korrektur', () => {
  test('Öffnen über Dart, letzte Aufnahme und Menü; Abbrechen, Escape und Verlassen ändern nichts, auch am Leg- und Matchende', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const CASES = {
        Aufnahme: [{}, 'T20 S5 S1 T19 S7'],
        'nach Bust': [{ start: 301 }, 'T20 T20 T20 MISS MISS MISS T20 T20 S1'],
        'Leg-Ende': [{ start: 301, format: fixedLegs(2) }, LEG_301],
        Matchende: [{ start: 301 }, LEG_301],
        Solo: [{ players: 1 }, 'T20 S5 S1 T19'],
      };
      for (const [name, [options, codes]] of Object.entries(CASES)) {
        const store = await startGame(app, options);
        const game = gameOf(app);
        const fix = fixOf(app);
        game.tap(codes);
        app.pass();
        const match = store.getMatch();
        const copy = JSON.stringify(match);
        const before = [screen(app), game.status()];
        const open = { Menü: () => fix.open(), 'letzte Aufnahme': () => app.click('.pcard__last:is(button)') };
        if (store.getView().turnId) open.Dart = () => app.all('.turn__slot')[0].click();
        const close = { Abbrechen: () => app.press('Abbrechen'), Escape: () => app.doc.dispatchEvent(new app.win.KeyboardEvent('keydown', { key: 'Escape' })) };
        for (const [from, start] of Object.entries(open)) {
          for (const [way, end] of Object.entries(close)) {
            const at = `${name}, ${from}, ${way}`;
            start();
            app.pass();
            eq([fix.view(), app.visible('.game__players'), app.visible('.key--quick')], [from === 'Menü' ? 'list' : 'turn', false, from !== 'Menü'], `${at}: offen`);
            if (from === 'Menü') fix.openTurn(0);
            fix.pickDart(0);
            fix.tap('S3');
            eq(fix.view(), 'preview', `${at}: Vorschau`);
            end();
            app.pass();
            eq([app.all('.fix').length, screen(app), game.status()], [0, ...before], `${at}: danach`);
            ok(store.getMatch() === match && JSON.stringify(match) === copy, `${at}: Spiel geändert`);
          }
        }
        fix.open();
        fix.openTurn(0);
        fix.pickDart(0);
        fix.tap('S3');
        await app.go('#/spielen');
        await app.go('#/spiel');
        eq([app.all('.fix').length, screen(app)], [0, before[0]], `${name}: nach dem Verlassen`);
        ok(sameGame(store, match), `${name}: Verlassen hat das Spiel geändert`);
        await app.go('#/spielen');
      }
    }));

  test(
    'Treffer ändern: gewählter Dart, Vorschau mit vorher und nachher, Übernahme, danach Weiterspielen und Rückgängig',
    inGame({}, 'T20 S5 S1 T19 S7', ({ app, store, game, fix }) => {
      app.all('.turn__slot')[1].click();
      app.pass();
      eq([app.text('.fix__name'), fix.picked(), app.text('.fix__hint')], ['Leg 1 · Gast · Aufnahme 1', 'S7 Dart 2', 'Dart 2: neuer Treffer oder entfernen'], 'Auswahl');
      fix.tap('T20');
      eq(fix.facts(), ['1 Aufnahme ändert sich.', 'Legs: 0 : 0', 'Danach: Gast ist dran.'], 'Folgen');
      eq(fix.rows(), ['Leg 1 · Gast · Aufnahme 1 vorher T19 S7 64 · Rest 437 nachher T19 T20 117 · Rest 384'], 'vorher und nachher');
      eq(game.rests === undefined || replay(store.getMatch()).rests[store.getView().players[1].id], 437, 'noch nicht übernommen');
      fix.apply();
      eq([game.rests(), game.slots(), game.status(), app.all('.fix').length], [['435', '384'], ['T19', 'T20', '–'], 'Korrektur übernommen. Gast ist dran.', 0], 'übernommen');
      game.tap('S1');
      eq(game.rests(), ['435', '383'], 'Weiterspielen');
      game.undo(2);
      eq([game.rests(), game.slots()], [['435', '444'], ['T19', '–', '–']], 'Rückgängig nimmt den letzten Dart, nicht die Korrektur');
    }),
  );

  test(
    'Vergessenen Dart ergänzen: Folgende Darts rücken zum Gast nach, Rest, Average und Dartzahl stimmen',
    inGame({}, 'T20 T20 T20 T20 T20', ({ app, store, game, fix }) => {
      app.click('.pcard[data-player="0"] .pcard__last');
      app.pass();
      eq([fix.picked(), app.all('.fix .key--num').every((k) => k.disabled), app.one('.fix .key--undo').disabled], ['', true, true], 'nichts gewählt, Tasten gesperrt');
      fix.pickPlace(3);
      eq([app.text('.fix__hint'), app.one('.fix .key--undo').disabled], ['Stelle 3: vergessenen Treffer eingeben', true], 'Stelle');
      fix.tap('S5');
      eq(fix.facts(), ['Folgende Darts rücken nach.', '2 Aufnahmen ändern sich.', 'Legs: 0 : 0', 'Danach: Du bist dran.'], 'Folgen');
      fix.apply();
      eq([game.rests(), game.active(), game.last(0), game.last(1)], [['376', '321'], [0], { darts: ['T20', 'T20', 'S5'], sum: '125' }, { darts: ['T20', 'T20', 'T20'], sum: '180' }], 'Anzeige');
      eq([game.meta(0), game.meta(1)], ['Leg-Ø 125,00 · 3 Darts', 'Leg-Ø 180,00 · 3 Darts'], 'Average und Darts');
      eq(store.getMatch().revisions.map((r) => r.kind), ['inserted', 'moved', 'moved', 'moved'], 'Protokoll mit nachgerückten Darts');
    }),
  );

  test(
    'Dart zu viel entfernen und falschen Treffer mit Bust: Nachrücken wird angekündigt und erst mit „Übernehmen“ wirksam',
    inGame({ start: 301 }, 'T20 S5 S5 S1 T19 S7', ({ app, store, game, fix }) => {
      app.click('.pcard[data-player="0"] .pcard__last');
      app.pass();
      fix.pickDart(2);
      app.press('Entfernen');
      app.pass();
      ok(fix.facts().includes('Folgende Darts rücken nach.'), 'Hinweis');
      fix.apply();
      eq([codesOf(store.getMatch()), game.rests(), game.slots()], ['T20 S5 S1 T19 S7', ['235', '237'], ['T19', 'S7', '–']], 'entfernt');
      game.undo(5);
      game.tap('T20 T20 T20 MISS MISS MISS S20 T20 S5 S7'); // S20 war ein T20: Bust nach zwei Darts
      fix.open();
      fix.openTurn(1);
      fix.pickDart(0);
      fix.tap('T20');
      ok(fix.rows()[0].includes('Bust · Rest 121') && fix.facts().includes('Folgende Darts rücken nach.'), 'Bust in der Vorschau');
      fix.apply();
      eq([game.last(0), game.slots(), game.active()], [{ darts: ['T20', 'T20'], sum: 'Bust' }, ['S5', 'S7', '–'], [1]], 'Bust, Darts beim Gast');
    }),
  );

  test(
    'Widerspruch: „Übernehmen“ gesperrt, Grund genannt; „Weiter ändern“ sammelt im selben Entwurf',
    inGame({ start: 301, format: fixedLegs(2) }, LEG_301, ({ app, store, game, fix }) => {
      pressResult(app, 'Nächstes Leg');
      game.tap('S20');
      const match = store.getMatch();
      fix.open();
      eq(app.texts('.fix__leg h3'), ['LEG 2', 'LEG 1'], 'Legs, neueste zuerst');
      fix.openTurn(1);
      fix.pickDart(2);
      fix.tap('S20');
      eq([app.text('.fix__issue'), fix.facts()], ['So nicht möglich Leg 1 hätte keinen Sieger mehr, das nächste Leg läuft aber schon. Geh zuerst im Spiel in dieses Leg zurück.', []], 'Grund');
      eq(app.one('.fix__actions .btn--primary').disabled, true, 'gesperrt');
      app.click('.fix__actions .btn--primary');
      ok(store.getMatch() === match && fix.view() === 'preview', 'gesperrte Taste wirkt');
      app.press('Weiter ändern');
      app.pass();
      eq([fix.view(), app.texts('.fix .turn__slot strong')], ['turn', ['T20', 'T7', 'S20']], 'Entwurf bleibt');
      fix.pickDart(2);
      fix.tap('D20');
      eq([fix.facts(), app.one('.fix__actions .btn--primary').disabled], [['Es ist nichts geändert.'], true], 'zurückgeändert');
      app.press('Liste');
      app.pass();
      fix.openTurn(2);
      fix.pickDart(0);
      fix.tap('S3');
      app.press('Liste');
      app.pass();
      eq(app.texts('.fix .list__value'), ['20', '121', 'geändert', '180'], 'Liste kennzeichnet die Änderung');
      app.press('Vorschau');
      app.pass();
      fix.apply();
      eq([codesOf(store.getMatch()), game.status()], ['T20 T20 T20 S3 MISS MISS T20 T7 D20 S20', 'Korrektur übernommen. Gast ist dran.'], 'übernommen');
    }),
  );

  test(
    'Leg- und Matchende: Korrektur zum Checkout, zurück ins Leg, beendetes Match verlangt zuerst Rückgängig',
    inGame({ start: 301, format: fixedLegs(2) }, 'T20 T20 T20 MISS MISS MISS T20 T7 S20', ({ app, store, game, fix }) => {
      const last = (n, code) => {
        app.click('.pcard[data-player="0"] .pcard__last');
        app.pass();
        fix.pickDart(n);
        fix.tap(code);
      };
      last(2, 'D20');
      eq(fix.facts().slice(1), ['Legs: 0 : 0 → 1 : 0', 'Danach: Du gewinnst Leg 1'], 'Checkout');
      fix.apply();
      eq([game.result().title, game.legsWon(), game.status()], ['Du gewinnst Leg 1', [1, 0], 'Leg gewonnen mit D20!'], 'Leg-Ende');
      last(2, 'S20');
      ok(fix.facts().includes('Leg 1 ist wieder offen.'), 'Hinweis');
      fix.apply();
      eq([game.result(), game.active(), game.locked()], [null, [1], false], 'Leg läuft wieder');
      last(2, 'D20');
      fix.apply();
      pressResult(app, 'Nächstes Leg');
      winLeg(app, store, 1);
      eq(store.getView().phase, 'matchFinished', 'Matchende');
      app.click('.pcard[data-player="1"] .pcard__last');
      app.pass();
      fix.pickDart(0);
      fix.tap('S1');
      ok(app.text('.fix__issue').includes('Das Match wäre nicht mehr zu Ende') && app.one('.fix__actions .btn--primary').disabled, 'gesperrt');
      app.press('Abbrechen');
      app.pass();
      eq(game.result().title, 'Unentschieden', 'Ergebnis steht noch');
    }),
  );

  test(
    'Doppeltipp: Nach jedem Wechsel der Ansicht zählt eine halbe Sekunde kein Tipp, auch nicht nach Abbrechen und Übernehmen',
    inGame({}, 'T20 S5', ({ app, store, game, fix }) => {
      const match = store.getMatch();
      app.all('.turn__slot')[0].click();
      app.click('.fix .key--miss');
      eq(fix.view(), 'turn', 'Tipp direkt nach dem Öffnen');
      app.pass(450);
      app.click('.fix .key--miss');
      eq(fix.view(), 'turn', 'nach 450 ms');
      app.pass(100);
      app.click('.fix .key--miss');
      eq(fix.view(), 'preview', 'nach 550 ms');
      app.press('Übernehmen');
      ok(fix.view() === 'preview' && store.getMatch() === match, 'Doppeltipp hat übernommen');
      app.press('Abbrechen');
      eq(fix.view(), 'preview', 'Abbrechen gesperrt');
      app.pass();
      app.press('Übernehmen');
      const now = store.getMatch();
      game.tap('S20');
      game.undo();
      app.all('.turn__slot')[0].click();
      ok(store.getMatch() === now && app.all('.fix').length === 0, 'Tipp direkt nach dem Übernehmen');
      app.pass();
      game.tap('S20');
      eq(codesOf(store.getMatch()), 'MISS S5 S20', 'danach');
    }),
  );

  test(
    'Alle Eingabetasten wie im Spiel: Trefferart gilt für einen Dart, Bull, Bullseye, Miss und Schnellwahl; die Tasten im Spiel bleiben unberührt',
    inGame({}, 'S1', ({ app, store, game, fix }) => {
      game.mult(3);
      for (const [press, code] of [[() => fix.tap('D7'), 'D7'], [() => fix.tap('BULL'), 'BULL'], [() => fix.tap('BULLSEYE'), 'BULLSEYE'], [() => fix.tap('MISS'), 'MISS'], [() => app.click('.fix .key--quick'), 'T20']]) {
        app.all('.turn__slot')[0].click();
        app.pass();
        eq(app.texts('.fix .key--num')[0], 'S1', 'Single vorausgewählt');
        press();
        app.pass();
        fix.apply();
        eq(codesOf(store.getMatch()), code, code);
      }
      eq([app.all('.game .key').length, game.selectedMult()], [31, 'Single'], 'Tasten im Spiel');
    }),
  );

  test('Jeder Dart ist über die Liste erreichbar, auch in früheren Legs; vor dem ersten Dart ist der Menüpunkt gesperrt', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await startGame(app, { start: 301, format: fixedLegs(4) });
      const fix = fixOf(app);
      app.press('Menü');
      eq([app.all('.pad__menu .list__row')[1].disabled, app.text('.pad__menu .list__hint')], [true, 'noch keine Darts'], 'ohne Dart');
      app.pass();
      app.press('Schließen');
      app.pass();
      for (const winner of [0, 1, 0]) {
        winLeg(app, store, winner);
        pressResult(app, 'Nächstes Leg');
      }
      gameOf(app).tap('S1 S2');
      fix.open();
      const seen = [];
      const rows = app.all('.fix [data-turn]').length;
      for (let i = 0; i < rows; i++) {
        fix.openTurn(i);
        seen.push(...app.all('.fix [data-dart]').map((el) => el.dataset.dart));
        app.press('Liste');
        app.pass();
      }
      eq(seen.sort(), liveDarts(store.getMatch()).map((d) => d.id).sort(), 'alle Darts');
    }));

  test('Die Ansicht zeigt genau die gelieferten Werte, auch wenn sie nach den Spielregeln unmöglich sind', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      await startGame(app);
      gameOf(app).tap('S1');
      const real = store.startCorrection;
      const turn = { id: 'x', legNumber: 9, player: 1, round: 77, edited: false, darts: [{ id: 'd', code: 'T20', edited: false }], points: -4, bust: false, places: [2] };
      const stand = { legsWon: [7, 7], phase: 'playing', legNumber: 9, active: 1, legWinner: null, result: null };
      store.startCorrection = () => ({
        getLegs: () => [{ legNumber: 9, turns: [turn] }],
        change: () => ({ ok: true }),
        preview: () => ({ changed: true, canApply: true, shifted: false, issues: [], rows: [{ legNumber: 9, player: 1, round: 77, before: null, after: { darts: ['S1'], points: 999, rest: -3, bust: false, checkout: false } }], before: stand, after: { ...stand, legsWon: [0, 42] } }),
      });
      const fix = fixOf(app);
      fix.open();
      eq(app.text('.fix [data-turn]'), 'Gast · Aufnahme 77 T20 -4', 'Liste');
      fix.openTurn(0);
      eq(app.texts('.fix__place'), ['+ 2'], 'Stellen');
      fix.pickDart(0);
      fix.tap('S1');
      eq([fix.facts(), fix.rows()], [['1 Aufnahme ändert sich.', 'Legs: 7 : 7 → 0 : 42', 'Danach: Gast ist dran.'], ['Leg 9 · Gast · Aufnahme 77 vorher gab es nicht nachher S1 999 · Rest -3']], 'Vorschau');
      store.startCorrection = real;
    }));

  test('40 Zufallsspiele über die Tasten, je Korrekturart: danach zeigt der Bildschirm das richtige Spiel', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const seen = { insert: 0, remove: 0, change: 0 };
      // Der Gast hat in jedem Match eine neue Kennung
      const same = (match) => JSON.stringify(essence(match)).replaceAll(match.session.players[1]?.playerId ?? 'kein Gast', 'gast');
      for (let seed = 1; seed <= 40; seed++) {
        const rnd = random(31000 + seed);
        const kind = Object.keys(seen)[seed % 3];
        const options = { start: 301, players: seed % 5 ? 2 : 1 };
        // Richtiges Spiel vorab, dann mit einem Fehler über die Tasten eingeben
        const right = [];
        const truth = await startGame(app, options);
        for (let i = 0; i < 6 + seed % 9 && truth.getView().phase === 'playing'; i++) {
          right.push(randomDart(replay(truth.getMatch()), rnd, ALL_SEGMENTS));
          truth.throwDart(right.at(-1));
        }
        const want = same(truth.getMatch());
        await app.go('#/spielen');
        const at = Math.floor(rnd() * (right.length - 1));
        const typed = right.flatMap((c, i) => (i !== at ? [c] : { insert: [], remove: [c, c], change: [c === 'S3' ? 'S4' : 'S3'] }[kind]));
        const store = await startGame(app, options);
        const game = gameOf(app);
        const fix = fixOf(app);
        for (const c of typed) if (store.getView().phase === 'playing') game.tap(c);
        app.pass();
        if (codesOf(store.getMatch()) !== typed.join(' ') || store.getView().phase === 'matchFinished') {
          await app.go('#/spielen');
          continue;
        }
        const dart = liveDarts(store.getMatch())[at];
        fix.open();
        app.click(`.fix [data-turn="${dart.turnId}"]`);
        app.pass();
        if (kind === 'insert') fix.pickPlace(dart.indexInTurn);
        else fix.pickDart(dart.indexInTurn - 1);
        if (kind === 'remove') {
          app.press('Entfernen');
          app.pass();
        } else fix.tap(right[at]);
        fix.apply();
        eq(same(store.getMatch()), want, `Spiel ${seed}, ${kind}`);
        const core = replay(store.getMatch());
        eq(game.rests(), store.getMatch().session.players.map((p) => String(core.rests[p.playerId])), `Spiel ${seed}: Anzeige`);
        seen[kind]++;
        await app.go('#/spielen');
      }
      ok(Object.values(seen).every((n) => n >= 8), `zu wenige Fälle: ${JSON.stringify(seen)}`);
    }));
});
