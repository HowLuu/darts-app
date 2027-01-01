/*
 * Oberfläche: Spiel nach dem Neuladen fortsetzen, Hinweise bei Speicherfehlern, zweites Fenster.
 * Ein zweiter Rahmen mit derselben Box findet Datenbank und Notfallkopie des ersten vor, wie die App nach einem Neustart.
 * Die Speicherung selbst prüft tests/state/storage.test.js, das echte Neuladen und zwei echte Tabs tests/run-browser.mjs.
 */
import { T } from '../../js/texts/de.js';
import { eq, ok, suite, test } from '../core/harness.js';
import { askAbort, fixOf, breakDatabase, gameOf, newBox, pressResult, saved, startGame, storageOf, storeOf, waitFor, winLeg, withApp } from './app.js';

const TWO_LEGS = { start: 301, format: { type: 'fixedLegs', legs: 2 } };
const NOTICE = 'Speichern klappt gerade nicht. Dein Spiel liegt als Notfallkopie auf diesem Gerät. Die App versucht es weiter.';
const screenOf = (app) => ['.game__title', '.game__players', '.checkout', '.turn', '.pad'].map((s) => app.one(s).outerHTML).join('\n');

/** Führt fn(open) mit einem gemeinsamen Speicher aus. open(fn, options) startet darauf die App neu. */
async function sameDevice(fn) {
  const box = newBox();
  try {
    await fn((run, options = {}) => withApp({ box, ...options }, run), box);
  } finally {
    await box.clear();
  }
}

suite('Oberfläche: Spiel fortsetzen', () => {
  const CASES = {
    'in der Aufnahme': [(app) => gameOf(app).tap('T20 S5'), 'Du bist dran.', 'Fortsetzen'],
    'nach Bust': [(app) => gameOf(app).tap('T20 T20 T20 MISS MISS MISS T20 T20 T20'), 'Gast ist dran.', 'Fortsetzen'],
    'am Leg-Ende': [(app, store) => winLeg(app, store, 0), 'Du gewinnst Leg 1', 'Fortsetzen'],
    'im zweiten Leg ohne Dart': [
      (app, store) => {
        winLeg(app, store, 0);
        pressResult(app, 'Nächstes Leg');
      },
      'Gast ist dran.',
      'Fortsetzen',
    ],
    'nach einer Korrektur': [
      (app) => {
        gameOf(app).tap('T20 T20 T20 S1');
        const fix = fixOf(app);
        fix.open();
        fix.openTurn(1);
        fix.pickDart(0);
        fix.tap('S1');
        fix.apply();
      },
      'Gast ist dran.',
      'Fortsetzen',
    ],
    'am Matchende': [
      (app, store) => {
        winLeg(app, store, 0);
        pressResult(app, 'Nächstes Leg');
        winLeg(app, store, 1);
      },
      'Unentschieden',
      'Ergebnis ansehen',
    ],
  };

  for (const [name, [play, message, action]] of Object.entries(CASES)) {
    test(`Neu geladen ${name}: Die App öffnet „Start“, die Karte zeigt das Spiel, „${action}“ führt zu genau demselben Stand`, () =>
      sameDevice(async (open) => {
        let before;
        await open(
          async (app) => {
            const store = await startGame(app, TWO_LEGS);
            play(app, store);
            await saved(app);
            before = [JSON.stringify(store.getView()), screenOf(app)];
          },
          { hash: '#/spielen' },
        );
        await open(async (app) => {
          const store = await storeOf(app);
          eq([app.text('h1'), app.win.location.hash, app.all('.card--open-game').length, app.visible('#notice')], ['Darts', '#/start', 1, false], 'Start');
          eq([app.text('.open-game__state'), app.text('.card--open-game .btn')], [message, action], 'Karte');
          await app.navigate('spiel', () => app.press(action));
          eq([JSON.stringify(store.getView()), screenOf(app)], before, 'Spielbildschirm');
          if (name === 'am Matchende') {
            await app.navigate('spielen', () => app.press('Fertig'));
            await saved(app);
          } else gameOf(app).undo();
        });
        if (name === 'am Matchende')
          await open((app) => {
            eq(app.all('.card--open-game').length, 0, 'nach „Fertig“ nicht mehr angeboten');
            ok(app.text('.page').includes('Kein offenes Spiel'), app.text('.page'));
          });
      }));
  }

  test('Neu geladen auf der Adresse des Spiels: Es öffnet sich nicht von selbst, sondern steht auf „Start“ (E9)', () =>
    sameDevice(async (open) => {
      await open(
        async (app) => {
          await startGame(app, TWO_LEGS);
          gameOf(app).tap('T20');
          await saved(app);
        },
        { hash: '#/spielen' },
      );
      await open((app) => eq([app.doc.body.dataset.route, app.text('.card--open-game .btn')], ['start', 'Fortsetzen']), { hash: '#/spiel' });
      await open((app) => eq([app.text('h1'), app.text('.card--open-game .btn')], ['Neues Spiel', 'Zurück zum Spiel'], 'andere Seite'), { hash: '#/spielen' });
    }));

  test('Ein beschädigtes Spiel wird auf „Start“ genannt, ein neues lässt sich starten', () =>
    sameDevice(async (open, box) => {
      let id;
      await open(
        async (app) => {
          const store = await startGame(app, TWO_LEGS);
          gameOf(app).tap('T20 T19 T18');
          await saved(app);
          id = store.getMatch().darts[1].id;
        },
        { hash: '#/spielen' },
      );
      await new Promise((resolve, reject) => {
        const request = indexedDB.open(box.dbName);
        request.onsuccess = () => {
          const tx = request.result.transaction('darts', 'readwrite');
          tx.objectStore('darts').delete(id);
          tx.oncomplete = () => (request.result.close(), resolve());
          tx.onerror = reject;
        };
      });
      await open(async (app) => {
        ok(app.text('.page').includes('Spiel nicht lesbar') && app.all('.card--open-game, .list').length === 0, app.text('.page'));
        await app.go('#/spielen');
        await app.navigate('spiel', () => app.press(/^Spiel starten/));
        gameOf(app).tap('S1');
        await saved(app);
        await app.go('#/start');
        eq([app.text('.card--open-game .btn'), app.all('.section button').length], ['Fortsetzen', 0]);
        ok(/^Spiel nicht lesbar 301 · 2 Legs · \d\d\.\d\d\., \d\d:\d\d · bleibt gespeichert$/.test(app.texts('.section .list__row').join()), `beschädigtes einzeln genannt: ${app.texts('.section .list__row')}`);
      });
    }));
});

suite('Oberfläche: mehrere offene Spiele', () => {
  const OPTIONS = [TWO_LEGS, { start: 501, players: 1, format: { type: 'fixedLegs', legs: 1 } }, { start: 501, format: { type: 'bestOf', legs: 5 } }];
  const rows = (app) => app.texts('[data-game]').map((text) => text.replace(/\d\d\.\d\d\., \d\d:\d\d$/, 'ZEIT'));
  const ROWS = ['301 · 2 Legs 2 Spieler · ZEIT', '501 · 1 Leg Solo · ZEIT', '501 · Best of 5 2 Spieler · ZEIT'];
  async function playThree(app) {
    for (const [i, options] of OPTIONS.entries()) {
      await startGame(app, options);
      gameOf(app).tap(['T20', 'T19 T18', 'S1 S2 S3 S4'][i]);
      await new Promise((r) => setTimeout(r, 3)); // eigene Zeit je Spiel
      await app.go('#/start');
    }
    await saved(app);
  }

  test('„Start“: das zuletzt gespielte als Karte, die anderen als Zeilen mit Datum und Uhrzeit; ein Tipp setzt genau dieses Spiel fort, auch nach einem Neustart', () =>
    sameDevice(async (open) => {
      await open(async (app) => {
        await playThree(app);
        eq([app.text('.card--open-game .card__text'), rows(app)], ['501 · Best of 5 · Leg 1', [ROWS[1], ROWS[0]]], 'Start');
        await app.go('#/spielen');
        eq([app.all('.card--open-game').length, app.all('[data-game]').length], [1, 0], '„Neues Spiel“ zeigt nur das zuletzt gespielte');
      });
      await open(async (app) => {
        eq([app.text('.card--open-game .card__text'), rows(app)], ['501 · Best of 5 · Leg 1', [ROWS[1], ROWS[0]]], 'nach dem Neustart');
        await app.navigate('spiel', () => app.all('[data-game]')[1].click());
        eq([app.text('.game__title'), gameOf(app).slots()], ['301 · 2 Legs', ['T20', '–', '–']], 'das gewählte Spiel');
        gameOf(app).tap('S5');
        await app.navigate('spielen', () => app.press('Verlassen'));
        await app.go('#/start');
        eq([app.text('.card--open-game .card__text'), rows(app)], ['301 · 2 Legs · Leg 1', [ROWS[2], ROWS[1]]], 'neue Reihenfolge');
        await app.navigate('spiel', () => app.all('[data-game]')[1].click());
        eq([app.text('.game__title'), gameOf(app).rests()], ['501 · 1 Leg', ['390']], 'Solo');
      });
    }));

  test('Nach „Spiel abbrechen“ und „Fertig“ rückt das zuletzt gespielte nach; „Zurück“ im Browser öffnet keines', () =>
    withApp({}, async (app) => {
      await playThree(app);
      const store = await storeOf(app);
      await app.navigate('spiel', () => app.press('Fortsetzen'));
      askAbort(app);
      await app.navigate('start', () => app.press('Spiel abbrechen'));
      await waitFor(() => app.all('.card--open-game').length, 'nachgerückt');
      eq([app.text('.card--open-game .card__text'), rows(app)], ['501 · 1 Leg · Leg 1', [ROWS[0]]], 'Start');
      app.win.history.back();
      await new Promise((r) => setTimeout(r, 100));
      eq([app.win.location.hash, app.doc.body.dataset.route, store.getView().paused], ['#/start', 'start', true], 'Zurück');
      await app.navigate('spiel', () => app.press('Fortsetzen'));
      gameOf(app).tap('T20 T20 T20 T20 T20 S20 S20 S10 D20'); // Rest 390
      eq(store.getView().phase, 'matchFinished');
      app.pass();
      await app.navigate('spielen', () => app.press('Fertig'));
      await waitFor(() => app.all('.card--open-game').length, 'nachgerückt auf „Neues Spiel“');
      eq(app.text('.card--open-game .card__text'), '301 · 2 Legs · Leg 1');
    }));

  test('Lässt sich ein Spiel gerade nicht laden, steht das darunter und nichts wechselt; ein zweiter Tipp geht später', () =>
    withApp({}, async (app) => {
      await playThree(app);
      const store = await storeOf(app);
      const match = store.getMatch();
      const repair = breakDatabase(app);
      app.click('[data-game]');
      await waitFor(() => app.text('.page').includes('Das Spiel lässt sich gerade nicht laden.'), 'Hinweis');
      eq([store.getMatch() === match, app.doc.body.dataset.route], [true, 'start']);
      repair();
      await app.navigate('spiel', () => app.click('[data-game]'));
      eq(app.text('.game__title'), '501 · 1 Leg');
    }));

  test('Zwei Zeilen schnell hintereinander: Es öffnet sich das erste. Wer vorher weggeht, bleibt auf der neuen Seite', () =>
    withApp({}, async (app) => {
      await playThree(app);
      const store = await storeOf(app);
      const match = store.getMatch();
      app.click('[data-game]');
      await app.go('#/training');
      await new Promise((r) => setTimeout(r, 100));
      if (app.doc.body.dataset.route === 'training') ok(store.getMatch() === match, 'weggegangen, trotzdem gewechselt');
      await app.go('#/start');
      const first = app.all('[data-game]')[0].dataset.game;
      await app.navigate('spiel', () => app.all('[data-game]').forEach((row) => row.click()));
      eq(store.getMatch().session.id, first);
    }));
});

suite('Oberfläche: Hinweise zur Speicherung', () => {
  test('Datenbank fällt im Spiel aus: Spiel läuft weiter, Hinweis im Spiel und auf jeder Seite, keine Taste wandert; danach alles wieder weg', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      await startGame(app, TWO_LEGS);
      const game = gameOf(app);
      const place = () => app.all('.key').map((k) => Object.values(k.getBoundingClientRect().toJSON()).join());
      game.tap('T20');
      await saved(app);
      const before = place();
      eq([app.text('.game__warn'), app.visible('#notice')], ['', false], 'ohne Fehler');
      const repair = breakDatabase(app);
      game.tap('S5');
      await waitFor(() => app.text('.game__warn') === 'Nur Notfallkopie', 'Hinweis im Spiel');
      eq([place(), app.visible('#notice')], [before, false], 'im Spiel');
      game.tap('S1 T19');
      eq(game.rests(), ['235', '244'], 'Spiel läuft weiter');
      for (const route of ['start', 'spielen', 'training', 'statistik', 'einstellungen']) {
        await app.go(`#/${route}`);
        eq([app.visible('#notice'), app.text('#notice')], [true, NOTICE], route);
      }
      repair();
      await app.go('#/spiel');
      game.tap('S1');
      await saved(app);
      eq(app.text('.game__warn'), '', 'Hinweis im Spiel weg');
      await app.go('#/start');
      eq(app.visible('#notice'), false, 'Hinweis weg');
    }));

  test('Datenbank fehlt schon beim Start: Hinweis, Spielen geht trotzdem', () =>
    withApp(
      {
        hash: '#/spielen',
        before: (win) => {
          win.console.warn = () => {};
          win.IDBFactory.prototype.open = () => {
            throw new win.DOMException('gesperrt (Test)', 'SecurityError');
          };
        },
      },
      async (app) => {
        eq([app.visible('#notice'), app.text('#notice')], [true, 'Der Speicher antwortet nicht. Spiele werden gerade nicht gespeichert. Die App versucht es weiter.']);
        await startGame(app, TWO_LEGS);
        gameOf(app).tap('T20 T20');
        eq([gameOf(app).slots(), app.text('.game__warn')], [['T20', 'T20', '–'], 'Nur Notfallkopie']);
      },
    ));

  test('Hinweise passen in allen Größen und Erscheinungsbildern: nichts läuft über, Kopfzeile und Tasten bleiben gleich', async () => {
    for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932], [844, 390], [820, 1180], [1180, 820], [1440, 900]]) {
      await withApp({ width, height, hash: '#/spielen' }, async (app) => {
        await startGame(app, { start: 501, format: { type: 'fixedLegs', legs: 10 } });
        const storage = await storageOf(app);
        gameOf(app).tap('T20');
        await saved(app);
        const boxOf = (s) => app.one(s).getBoundingClientRect();
        const keys = () => app.all('.key').map((k) => Object.values(k.getBoundingClientRect().toJSON()).join());
        const [bar, before] = [boxOf('.game__title').height, keys()];
        const repair = breakDatabase(app);
        for (const full of [false, true]) {
          // Auch der localStorage ist voll: längster Hinweis
          if (full) app.win.Storage.prototype.setItem = () => { throw new app.win.DOMException('voll', 'QuotaExceededError'); };
          gameOf(app).tap('MISS');
          await waitFor(() => storage.getState().warning === (full ? 'memory' : 'copy'), 'Warnung');
          for (const theme of ['green', 'dark', 'blue', 'red']) {
            app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
            const at = `${width} x ${height}, ${theme}, ${storage.getState().warning}`;
            const [warn, title] = [app.one('.game__warn'), boxOf('.game__title')];
            const range = app.doc.createRange();
            range.selectNodeContents(warn);
            const text = range.getBoundingClientRect();
            ok(range.getClientRects().length === 1 && text.width > 40, `${at}: umgebrochen oder leer`);
            ok(text.left >= title.left - 0.5 && text.right <= title.right + 0.5 && text.top >= 0 && text.bottom <= boxOf('.game__players').top + 0.5, `${at}: ragt heraus`);
            for (const link of app.all('.game__bar .btn, .game__bar a, .game__bar button')) {
              const r = link.getBoundingClientRect();
              ok(r.right <= text.left + 0.5 || r.left >= text.right - 0.5, `${at}: „${link.textContent}“ überlappt`);
            }
            eq(keys(), before, `${at}: Tasten`);
            ok(title.height <= bar + 16, `${at}: Kopfzeile wächst um ${(title.height - bar).toFixed(0)} px`);
          }
          await app.go('#/start');
          const [notice, main, nav] = ['#notice', '#main', '#nav'].map(boxOf);
          const at = `${width} x ${height}, Startseite`;
          ok(notice.height > 20 && app.one('#notice').scrollWidth <= app.one('#notice').clientWidth + 1 && notice.right <= width + 0.5, `${at}: Hinweis`);
          ok(main.bottom <= notice.top + 0.5 && (nav.width < width ? notice.left >= nav.right - 0.5 : notice.bottom <= nav.top + 0.5), `${at}: überdeckt`);
          ok(main.height >= height * 0.45, `${at}: nur ${main.height.toFixed(0)} px für die Seite`);
          await app.go('#/spiel');
        }
        repair();
      });
    }
  });

  // Die Schrift der GitHub-Rechner ist breiter als die am PC. Verdana stellt das nach, DejaVu Sans ist unter Linux gleich breit.
  test('Jeder Hinweis erscheint und verschwindet im selben Spielstand, auch mit breiter Schrift: Tasten und Anzeige bleiben gleich', async () => {
    const shown = '.key, .pad, .game__bar, .game__bar-btn, .game__players, .pcard, .pcard__last-row, .game__middle, .turn, .turn__slot, .turn__sum';
    for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [844, 390], [820, 1180], [1180, 820], [1440, 900]]) {
      for (const font of ['', 'Verdana, "DejaVu Sans", sans-serif']) {
        await withApp({ width, height, hash: '#/spielen' }, async (app) => {
          if (font) app.doc.documentElement.style.setProperty('--font', font);
          await startGame(app, { start: 501, format: { type: 'fixedLegs', legs: 10 } });
          const boxes = () => app.all(shown).map((el) => `${el.className} ${Object.values(el.getBoundingClientRect().toJSON()).join()}`);
          const eingabe = () => app.all('.key, .pad').map((el) => Object.values(el.getBoundingClientRect().toJSON()).join());
          const first = eingabe();
          for (const visit of ['', 'T20 T20 T20', 'T20 MISS MISS', 'T20 T20 T20', 'MISS MISS MISS', 'T20', 'T19 D12']) {
            if (visit) gameOf(app).tap(visit);
            const at = `${width} x ${height}${font ? ', breite Schrift' : ''}, nach „${visit}“`;
            const warn = app.one('.game__warn');
            const before = boxes();
            for (const theme of ['green', 'dark', 'blue', 'red']) {
              app.doc.documentElement.dataset.theme = theme; // nur im Rahmen
              for (const kind of ['copy', 'memory', 'off']) {
                warn.textContent = T.storage[`${kind}Short`];
                ok(warn.textContent.length > 5 && warn.getClientRects().length > 0, `${at}, ${theme}, ${kind}: Hinweis fehlt`);
                eq(boxes(), before, `${at}, ${theme}, ${kind}: erschienen`);
                warn.textContent = '';
                eq(boxes(), before, `${at}, ${theme}, ${kind}: verschwunden`);
              }
            }
            // Hochkant steht die Eingabe unter den Karten: Auch die letzte Aufnahme darf sie nicht verschieben
            if (height < width) continue;
            for (const row of app.all('.pcard__last-row')) {
              const chips = [...row.querySelectorAll('.dchip')];
              const rects = chips.map((c) => c.getBoundingClientRect());
              ok(new Set(rects.map((r) => r.top)).size <= 1, `${at}: letzte Aufnahme steht in zwei Zeilen`);
              for (const [i, chip] of chips.entries()) {
                const range = app.doc.createRange();
                range.selectNodeContents(chip);
                const text = range.getBoundingClientRect();
                ok(text.left >= rects[i].left && text.right <= rects[i].right + 0.5, `${at}: „${chip.textContent}“ ragt heraus`);
              }
              const sum = row.querySelector('.pcard__sum').getBoundingClientRect();
              ok(!rects.length || rects.at(-1).right <= sum.left, `${at}: Summe überlappt`);
            }
            if (!app.doc.querySelector('.pad--result')) eq(eingabe(), first, `${at}: Eingabe verschoben`);
          }
        });
      }
    }
  });

  test('Einstellungen nennen, ob der Browser dauerhaften Speicher zugesagt hat', () =>
    withApp({ hash: '#/einstellungen' }, async (app) => {
      const row = () => app.all('.list__item, .list li, .list > *').find((el) => el.innerText.includes('Dauerhafter Speicher'))?.innerText ?? '';
      await waitFor(() => /Zugesagt|Nicht zugesagt/.test(row()), 'Auskunft');
    }));

  test('Zweites Fenster: nur ein Hinweis, keine Navigation, nichts wird geschrieben; schließt das erste, erscheint das Spiel', () =>
    sameDevice(async (open) => {
      if (!navigator.locks) return;
      const shown = (doc) => doc?.querySelector('h1')?.innerText === 'Schon geöffnet';
      let release;
      let second;
      await open(
        async (first) => {
          await startGame(first, TWO_LEGS);
          gameOf(first).tap('T20');
          await saved(first);
          const opened = new Promise((resolve) => {
            second = open(
              async (app) => {
                eq([app.visible('#nav'), app.all('.btn').length, (await storeOf(app)).getMatch()], [false, 0, null], 'zweites Fenster');
                ok(app.text('.page').includes('Darts läuft bereits in einem anderen Fenster.'), app.text('.page'));
                app.win.location.hash = '#/spielen';
                await new Promise((r) => setTimeout(r, 60));
                eq(app.text('h1'), 'Schon geöffnet', 'keine Seite dahinter');
                app.win.location.hash = '#/start';
                resolve();
                await new Promise((r) => (release = r));
                await waitFor(() => app.doc.querySelector('.card--open-game'), 'Spiel übernommen', 5000);
                eq([app.visible('#nav'), app.text('.open-game__player')], [true, 'Du Legs 0 Rest 196'], 'übernommen');
              },
              { ready: shown },
            );
            second.catch(resolve);
          });
          await opened;
          gameOf(first).tap('S5 S40'.split(' ')[0]);
          eq(gameOf(first).slots(), ['T20', 'S5', '–'], 'erstes Fenster spielt weiter');
          gameOf(first).tap('D20');
          gameOf(first).undo();
          gameOf(first).tap('D20');
          await saved(first);
        },
        { hash: '#/spielen' },
      );
      release?.();
      await second;
    }));
});
