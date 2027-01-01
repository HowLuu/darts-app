/*
 * Oberfläche: Verlassen und Zurückkehren, Schutz vor Spielverlust, Aktualisierung während eines Spiels, Bildschirm wach halten.
 * Service Worker und Wake Lock sind hier nachgebildet. Den echten Ablauf in Chromium prüft tests/run-browser.mjs.
 */
import { eq, ok, suite, test } from '../core/harness.js';
import { breakDatabase, fakeUpdates, fixOf, gameOf, pressResult, sameGame, saved, startGame, storageOf, storeOf, waitFor, winLeg, withApp } from './app.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TWO_LEGS = { start: 301, format: { type: 'fixedLegs', legs: 2 } };
const SOLO = { ...TWO_LEGS, players: 1 };
const PAGES = ['spielen', 'start', 'training', 'statistik', 'einstellungen'];

const inApp = (fn) => () => withApp({ hash: '#/spielen' }, fn);
const leave = (app) => app.navigate('spielen', () => app.press('Verlassen'));
const back = (app) => app.navigate('spiel', () => app.press('Zurück zum Spiel'));
/** Alles, was sich mit dem Spielstand ändert, dazu Tasten und Ergebnis, ohne Statuszeile. */
const screenOf = (app) => ['.game__title', '.game__players', '.checkout', '.turn', '.pad'].map((s) => app.one(s).outerHTML).join('\n');
const openCard = (app) => app.all('.open-game').length;

function winMatch(app, store) {
  winLeg(app, store, 0);
  pressResult(app, 'Nächstes Leg');
  winLeg(app, store, 1);
}
const correct = (app) => {
  const fix = fixOf(app);
  gameOf(app).tap('T20 T20 T20 MISS');
  fix.open();
  fix.openTurn(1);
  fix.pickDart(0);
  fix.tap('S1');
  return fix;
};

/** Lage des Spiels: [Einstellungen, Weg dorthin, Meldung auf der Karte] */
const CASES = {
  'ohne Dart': [TWO_LEGS, () => {}, 'Du beginnst.'],
  'in der Aufnahme': [TWO_LEGS, (app) => gameOf(app).tap('T20 S5'), 'Du bist dran.'],
  'nach Bust': [TWO_LEGS, (app) => gameOf(app).tap('T20 T20 T20 MISS MISS MISS T20 T20 T20'), 'Gast ist dran.'],
  'am Leg-Ende': [TWO_LEGS, (app, store) => winLeg(app, store, 0), 'Du gewinnst Leg 1'],
  'im zweiten Leg': [
    TWO_LEGS,
    (app, store) => {
      winLeg(app, store, 0);
      pressResult(app, 'Nächstes Leg');
      gameOf(app).tap('T20 T20');
    },
    'Gast ist dran.',
  ],
  'nach dem Matchende': [TWO_LEGS, winMatch, 'Unentschieden'],
  'Solo in der Aufnahme': [SOLO, (app) => gameOf(app).tap('T20 S5'), 'Du bist dran.'],
  'Solo nach dem Matchende': [
    SOLO,
    (app, store) => {
      winLeg(app, store, 0);
      pressResult(app, 'Nächstes Leg');
      winLeg(app, store, 0);
    },
    'Alle Legs gespielt',
  ],
  'nach dem Menü': [
    TWO_LEGS,
    (app) => {
      gameOf(app).tap('T20 T20 T20 S1');
      app.press('Menü');
      app.press('Checkout-Hilfe');
      app.pass();
      app.press('Schließen');
      app.pass();
    },
    'Gast ist dran.',
  ],
  'nach Rückgängig': [
    TWO_LEGS,
    (app) => {
      gameOf(app).tap('T20 T20 T20 S1');
      gameOf(app).undo(2);
    },
    'Du bist dran.',
  ],
  'nach übernommener Korrektur': [TWO_LEGS, (app) => correct(app).apply(), 'Gast ist dran.'],
};

suite('Oberfläche: Verlassen und Zurückkehren', () => {
  test('Verlassen und Zurückkehren: in jeder Lage und über alle fünf Hauptseiten genau derselbe Stand, die Karte zeigt ihn', async () => {
    for (const [name, [options, play, message]] of Object.entries(CASES)) {
      // Je Lage ein eigener Rahmen: Chrome bremst mehr als 200 Seitenwechsel in zehn Sekunden
      await withApp({ hash: '#/spielen' }, async (app) => {
        const store = await startGame(app, options);
        const game = gameOf(app);
        play(app, store);
        const match = store.getMatch();
        const copy = JSON.stringify(match);
        const screen = screenOf(app);
        const names = options.players === 1 ? ['Du'] : ['Du', 'Gast'];
        const rows = names.map((n, i) => `${n} Legs ${game.legsWon()[i]} Rest ${game.rests()[i]}`);
        const active = store.getView().activePlayerId === null ? [] : game.active().map((i) => rows[i]);
        const info = `301 · 2 Legs · Leg ${match.legs.length}`;
        for (const page of PAGES) {
          const at = `${name}, über ${page}`;
          await leave(app);
          if (page !== 'spielen') {
            const onStart = page === 'start' ? 1 : 0;
            await app.navigate(page, () => app.click(`.nav__link[data-route="${page}"]`));
            eq(openCard(app), onStart, `${at}: Karte nur auf „Start“ und „Neues Spiel“`);
            if (onStart) {
              const over = store.getView().phase === 'matchFinished';
              eq([app.text('.card--open-game .card__text'), app.texts('.open-game__player'), app.text('.open-game__state'), app.text('.card--open-game .btn')], [info, rows, message, over ? 'Ergebnis ansehen' : 'Fortsetzen'], `${at}: Karte auf „Start“`);
            }
            await app.navigate('spielen', () => app.click('.nav__link[data-route="spielen"]'));
          }
          eq([app.text('.card__title'), app.all('.card__text')[0].innerText, app.texts('.open-game__player'), app.texts('.open-game__player--active'), app.text('.open-game__state')], ['Offenes Spiel', info, rows, active, message], `${at}: Karte`);
          ok(!/verloren|gespeichert/.test(app.text('.card')), `${at}: kein Speicherhinweis ohne Grund`);
          await back(app);
          ok(sameGame(store, match) && JSON.stringify(match) === copy, `${at}: Spiel geändert`);
          eq(screenOf(app), screen, `${at}: Anzeige`);
        }
      });
    }
  });

  test(
    'Verlassen mit offenem Menü oder offenem Korrekturentwurf: Beides ist danach zu, der Entwurf verworfen, das Spiel unverändert',
    inApp(async (app) => {
      for (const kind of ['Menü', 'Abfrage', 'Entwurf']) {
        const store = await startGame(app, TWO_LEGS);
        const game = gameOf(app);
        game.tap('T20 T20 T20 MISS');
        const [match, copy, screen] = [store.getMatch(), JSON.stringify(store.getMatch()), screenOf(app)];
        app.press('Menü');
        if (kind === 'Abfrage') app.press('Neues Spiel starten');
        if (kind === 'Entwurf') {
          app.pass();
          app.press('Schließen');
          app.pass();
          const fix = fixOf(app);
          fix.open();
          fix.openTurn(1);
          fix.pickDart(0);
          fix.tap('S1');
          ok(app.one('.fix').innerText.includes('Aufnahme'), 'Entwurf offen');
          await app.go('#/spielen'); // die Kopfzeile ist während der Korrektur verdeckt, z. B. Zurück-Taste des Browsers
        } else await leave(app);
        ok(sameGame(store, match) && JSON.stringify(match) === copy, `${kind}: Spiel geändert`);
        eq(app.texts('.open-game__player')[0], 'Du Legs 0 Rest 121', `${kind}: Karte zeigt das Spiel ohne Entwurf`);
        await back(app);
        eq([app.all('.fix, .pad__menu, .pad__ask, .game--fix').length, screenOf(app)], [0, screen], `${kind}: nach der Rückkehr`);
        ok(sameGame(store, match) && JSON.stringify(match) === copy, `${kind}: Spiel nach der Rückkehr geändert`);
        game.tap('S1');
        eq(game.slots(), ['Miss', 'S1', '–'], `${kind}: Spiel läuft weiter`);
        await app.go('#/spielen');
      }
    }),
  );

  test(
    'Beendetes Match bleibt nach dem Verlassen offen: Rückgängig geht weiter, erst „Fertig“ schließt es',
    inApp(async (app) => {
      eq(openCard(app), 0, 'Karte ohne Spiel');
      const store = await startGame(app, TWO_LEGS);
      const game = gameOf(app);
      winMatch(app, store);
      const match = store.getMatch();
      for (let i = 0; i < 3; i++) {
        await leave(app);
        await back(app);
      }
      ok(store.getMatch() === match, 'Match geändert');
      eq(game.result().buttons, ['Zurück', 'Nochmal', 'Fertig'], 'Tasten');
      game.undo();
      eq([game.result(), game.status(), store.getView().phase], [null, 'Leg 2 läuft wieder.', 'playing'], 'Rückgängig');
      await leave(app);
      eq(app.text('.open-game__state'), 'Gast ist dran.', 'Karte nach Rückgängig');
      await back(app);
      game.tap('D20');
      app.pass();
      eq(game.result().title, 'Unentschieden', 'wieder beendet');
      await app.navigate('spielen', () => app.press('Fertig'));
      eq([store.getMatch(), openCard(app)], [null, 0], 'nach Fertig');
      await app.navigate('spielen', () => (app.win.location.hash = '#/spiel'));
      eq([app.text('h1'), openCard(app)], ['Neues Spiel', 0], 'keine Rückkehr mehr');
    }),
  );

  test(
    'Ein neues Spiel schließt das beendete Match, es steht danach nicht in der Liste',
    inApp(async (app) => {
      const store = await startGame(app, TWO_LEGS);
      winMatch(app, store);
      const match = store.getMatch();
      await leave(app);
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      eq([store.getMatch() !== match, gameOf(app).rests(), gameOf(app).result()], [true, ['501', '501'], null], 'neues Spiel');
      await saved(app);
      eq((await storageOf(app)).getOpenGames(), [], 'Liste');
    }),
  );
});

suite('Oberfläche: Schutz vor dem Neuladen', () => {
  /** Würde der Browser nachfragen? */
  const asks = (app) => {
    const event = new app.win.Event('beforeunload', { cancelable: true });
    app.win.dispatchEvent(event);
    return event.defaultPrevented;
  };

  test(
    'Rückfrage des Browsers nur, solange etwas nicht gespeichert ist: im Normalfall gleich nach jeder Aktion nicht mehr',
    inApp(async (app) => {
      eq(asks(app), false, 'ohne Spiel');
      const store = await startGame(app, TWO_LEGS);
      const game = gameOf(app);
      const calm = async (at) => {
        await saved(app);
        eq(asks(app), false, at);
      };
      await calm('vor dem ersten Dart');
      game.tap('T20');
      eq(asks(app), true, 'sofort nach dem Dart');
      await calm('gespeichert');
      game.undo();
      winLeg(app, store, 0);
      await calm('Leg-Ende');
      pressResult(app, 'Nächstes Leg');

      const repair = breakDatabase(app);
      game.tap('T20');
      for (const page of ['spielen', 'statistik', 'einstellungen']) {
        await app.go(`#/${page}`);
        await waitFor(() => app.visible('#notice'), 'Hinweis');
        eq(asks(app), true, `Fehler, Seite ${page}`);
      }
      repair();
      await app.go('#/spiel');
      game.tap('S1');
      await calm('Fehler behoben');
      game.undo(2);
      winLeg(app, store, 1);
      await calm('Matchende');
      await app.navigate('spielen', () => app.press('Fertig'));
      await calm('nach Fertig');
    }),
  );

  test(
    'Kann eine Seite nicht geladen werden, nennt die Fehlerseite ein nicht gespeichertes Spiel; die Rückkehr funktioniert',
    inApp(async (app) => {
      const { createElement } = app.doc;
      const lost = 'Dein Spiel ist gerade nicht richtig gespeichert. Beim Neuladen kann es verloren gehen.';
      const consoleError = app.win.console.error;
      app.win.console.error = () => {};
      const fail = (hash) =>
        waitFor(() => app.one('h1').innerText === 'Etwas ist schiefgelaufen', 'Fehlerseite', (app.doc.createElement = () => {
          app.doc.createElement = createElement;
          throw new Error('Test');
        }, app.win.location.hash = hash, 5000));
      await fail('#/statistik');
      ok(app.text('.page').includes('Deine Daten sind davon nicht betroffen.'), 'ohne Spiel');
      const store = await startGame(app, TWO_LEGS);
      gameOf(app).tap('T20');
      const match = store.getMatch();
      await saved(app);
      await fail('#/einstellungen');
      ok(app.text('.page').includes('nicht betroffen') && !app.text('.page').includes(lost), 'mit gespeichertem Spiel');
      await app.go('#/spiel');
      breakDatabase(app);
      gameOf(app).tap('S5');
      const now = store.getMatch();
      await waitFor(() => app.text('.game__warn') === 'Nur Notfallkopie', 'Warnung');
      await fail('#/training');
      ok(app.text('.page').includes(lost) && !app.text('.page').includes('nicht betroffen'), app.text('.page'));
      app.win.console.error = consoleError;
      await app.go('#/spielen');
      await back(app);
      ok(sameGame(store, now) && now !== match, 'Spiel');
    }),
  );
});

suite('Oberfläche: Aktualisierung während eines Spiels', () => {
  const toast = (app) => app.all('.toast').length;
  const loadedPages = (app) => new Set(app.win.performance.getEntriesByType('resource').map((r) => r.name.match(/ui\/pages\/(\w+)\.js/)?.[1]).filter(Boolean)).size;

  test(
    'Ohne Spiel unverändert: Hinweis sofort, nach der Übernahme lädt die App sofort neu',
    inApp(async (app) => {
      const updates = await fakeUpdates(app);
      eq(toast(app), 0, 'vorher');
      updates.offer();
      eq(toast(app), 1, 'Hinweis');
      ok(loadedPages(app) < 9, 'Seiten werden ohne Spiel nicht vorgeladen');
      updates.takeOver();
      await waitFor(() => updates.log.reloads === 1, 'Neuladen');
    }),
  );

  test(
    'Im Spiel kein Hinweis und kein Neuladen, auch wenn ein zweiter Tab aktualisiert; alle Seiten sind vorher geladen. Nach „Fertig“ lädt die App neu',
    inApp(async (app) => {
      const updates = await fakeUpdates(app);
      const store = await startGame(app, TWO_LEGS);
      const game = gameOf(app);
      updates.offer();
      eq(toast(app), 0, 'Hinweis vor dem ersten Dart');
      await waitFor(() => loadedPages(app) === 9, 'alle neun Seiten geladen');
      game.tap('T20 S5');
      updates.takeOver(); // zweiter Tab hat bestätigt
      await sleep(80);
      eq([updates.log.reloads, toast(app), game.slots()], [0, 0, ['T20', 'S5', '–']], 'nach der Übernahme');
      game.undo(2);
      winMatch(app, store);
      await sleep(80);
      for (const page of ['spielen', 'einstellungen', 'erscheinungsbild', 'design']) await app.go(`#/${page}`); // das Ergebnis ist noch offen
      await app.go('#/spiel');
      eq([updates.log.reloads, toast(app), game.result().title], [0, 1, 'Unentschieden'], 'Matchende: Hinweis, Ergebnis bleibt');
      game.undo();
      eq(toast(app), 0, 'Rückgängig: Hinweis wieder weg');
      game.tap('D20');
      app.pass();
      eq(toast(app), 1, 'wieder beendet');
      app.press('Fertig');
      await waitFor(() => updates.log.reloads === 1, 'Neuladen nach Fertig');
    }),
  );

  test(
    'Pausiert und gespeichert hält ein Spiel die neue Version nicht mehr auf (B4): Hinweis nach dem Verlassen, weg nach der Rückkehr, neu geladen erst nach dem Speichern',
    inApp(async (app) => {
      const updates = await fakeUpdates(app);
      const store = await startGame(app, TWO_LEGS);
      updates.offer();
      gameOf(app).tap('T20');
      await saved(app);
      for (let i = 0; i < 2; i++) {
        eq(toast(app), 0, 'im Spiel');
        await leave(app);
        eq(toast(app), 1, 'nach dem Verlassen');
        await back(app);
      }
      updates.takeOver();
      await sleep(80);
      eq(updates.log.reloads, 0, 'im laufenden Spiel');
      const repair = breakDatabase(app);
      await leave(app);
      await waitFor(() => app.visible('#notice'), 'Warnung');
      await sleep(80);
      eq([updates.log.reloads, store.getView().paused], [0, true], 'nicht gespeichert: kein Neuladen');
      repair();
      (await storageOf(app)).show();
      await waitFor(() => updates.log.reloads === 1, 'Neuladen nach dem Speichern');
    }),
  );

  test(
    'Ein verlassenes Spiel ohne Dart ist nicht gespeichert und wird deshalb nicht von selbst neu geladen',
    inApp(async (app) => {
      const updates = await fakeUpdates(app);
      const store = await startGame(app, TWO_LEGS);
      updates.offer();
      updates.takeOver();
      await leave(app);
      await saved(app);
      await sleep(80);
      eq([updates.log.reloads, store.getView().paused], [0, true]);
    }),
  );

  test(
    'Liegt das Update schon vor dem Spiel bereit, verschwindet der Hinweis mit dem Start; „Nochmal“ schiebt das Neuladen weiter auf',
    inApp(async (app) => {
      const updates = await fakeUpdates(app);
      updates.offer();
      const store = await startGame(app, TWO_LEGS);
      eq(toast(app), 0, 'im Spiel');
      await waitFor(() => loadedPages(app) === 9, 'alle neun Seiten geladen');
      updates.takeOver();
      winMatch(app, store);
      pressResult(app, 'Nochmal');
      await sleep(80);
      eq([updates.log.reloads, toast(app)], [0, 0], 'Nochmal');
      winMatch(app, store);
      app.press('Aktualisieren'); // Hinweis am Matchende, die neue Version ist schon übernommen
      await waitFor(() => updates.log.reloads === 1, 'Neuladen nach Tipp auf den Hinweis');
    }),
  );

  test(
    'Einstellungen: Mit offenem Spiel fragt „Jetzt aktualisieren“ nach und sagt, was mit ihm geschieht. Abbrechen und Doppeltipp ändern nichts',
    inApp(async (app) => {
      const updates = await fakeUpdates(app);
      const store = await startGame(app, TWO_LEGS);
      const ask = async () => {
        await app.go('#/einstellungen');
        app.press('Jetzt aktualisieren');
        const text = app.text('.start-ask p');
        app.press('Abbrechen');
        await app.go('#/spiel');
        return text;
      };
      updates.offer();
      eq(await ask(), 'Dein Spiel hat noch keinen Dart und ist deshalb nicht gespeichert.', 'ohne Dart');
      const repair = breakDatabase(app);
      gameOf(app).tap('T20');
      await waitFor(() => app.text('.game__warn'), 'Warnung');
      eq(await ask(), 'Dein Spiel ist gerade nicht richtig gespeichert und kann verloren gehen.', 'nicht gespeichert');
      repair();
      gameOf(app).tap('T20');
      await saved(app);
      const worker = updates.offer();
      const match = store.getMatch();
      await app.go('#/einstellungen');
      app.press('Jetzt aktualisieren');
      eq([app.text('.start-ask__title'), app.text('.start-ask p'), app.texts('.start-ask .btn'), app.doc.activeElement.innerText], ['Aktualisieren?', 'Dein Spiel ist gespeichert. Danach geht es auf „Start“ weiter.', ['Abbrechen', 'Aktualisieren'], 'Abbrechen'], 'Abfrage');
      app.press('Aktualisieren'); // Doppeltipp
      eq([worker.messages.length, app.all('.start-ask').length], [0, 1], 'Doppeltipp');
      app.press('Abbrechen');
      eq([worker.messages.length, app.all('.start-ask').length, app.doc.activeElement.innerText, sameGame(store, match)], [0, 0, 'Jetzt aktualisieren', true], 'Abbrechen');

      app.press('Jetzt aktualisieren');
      app.pass();
      let prevented = null;
      app.win.addEventListener('beforeunload', (event) => (prevented = event.defaultPrevented));
      app.press('Aktualisieren');
      eq(worker.messages, [{ type: 'SKIP_WAITING' }], 'Bestätigung');
      updates.takeOver();
      await waitFor(() => updates.log.reloads === 1, 'Neuladen');
      eq(prevented, false, 'keine zweite Rückfrage des Browsers');
    }),
  );

  test(
    'Einstellungen: Ohne Spiel aktualisiert die Taste wie bisher ohne Abfrage',
    inApp(async (app) => {
      const updates = await fakeUpdates(app);
      const worker = updates.offer();
      await app.go('#/einstellungen');
      app.press('Jetzt aktualisieren');
      eq([worker.messages.length, app.all('.start-ask').length], [1, 0]);
    }),
  );
});

suite('Oberfläche: Suche nach einer neuen Version', () => {
  const NONE = 'Du hast die neueste Version.';
  const FOUND = 'Neue Version bereit.';
  const FAILED = 'Aktualisierung konnte gerade nicht geprüft werden. Bitte später noch einmal versuchen.';
  const message = (app) => app.text('.page [role="status"]');
  const searchBtn = (app) => app.all('.page button').find((b) => ['Nach Update suchen', 'Jetzt aktualisieren'].includes(b.innerText.trim()));
  const offline = async () => {
    throw new TypeError('kein Netz');
  };

  /** Öffnet die Einstellungen mit nachgestellter Suche. seen sammelt jede Meldung, die dort steht. */
  const searchTest = (name, fn, size = {}) =>
    test(name, () =>
      withApp(size, async (app) => {
        const updates = await fakeUpdates(app);
        await app.go('#/einstellungen');
        const seen = [];
        new app.win.MutationObserver(() => seen.at(-1) !== message(app) && seen.push(message(app))).observe(app.one('.page [role="status"]'), { childList: true, characterData: true, subtree: true });
        const search = async () => {
          app.press('Nach Update suchen');
          eq([message(app), searchBtn(app).disabled], ['Suche …', true], 'während der Suche');
          await waitFor(() => message(app) !== 'Suche …', 'Ergebnis der Suche');
        };
        await fn({ app, updates, seen, search });
      }),
    );

  searchTest('Kein Netz: Hinweis statt „neueste Version“. Danach geht die Suche wieder und findet nichts oder eine neue Version', async ({ app, updates, seen, search }) => {
    updates.search = offline;
    await search();
    eq([message(app), searchBtn(app).disabled, searchBtn(app).innerText, seen.includes(NONE), app.all('.toast').length], [FAILED, false, 'Nach Update suchen', false, 0], 'ohne Netz');
    updates.search = () => {};
    await search();
    eq([message(app), searchBtn(app).disabled], [NONE, false], 'wieder mit Netz');
    updates.search = () => void setTimeout(updates.offer, 300);
    await search();
    eq([message(app), searchBtn(app).innerText], [FOUND, 'Jetzt aktualisieren'], 'neue Version');
  });

  searchTest('Die neue Version lässt sich nicht laden, sofort oder nach zwei Sekunden: Hinweis statt „neueste Version“', async ({ app, updates, seen, search }) => {
    updates.search = () => void updates.find().fail();
    await search();
    eq(message(app), FAILED, 'sofort gescheitert');
    updates.search = () => {
      const next = updates.find();
      setTimeout(next.fail, 2000);
    };
    await search();
    eq([message(app), seen.includes(NONE), app.all('.toast').length], [FAILED, false, 0], 'spät gescheitert');
  });

  searchTest('Langsames Laden: „Suche …“ bleibt stehen, bis die neue Version bereitliegt, auch wenn der Browser sie selbst gefunden hat', async ({ app, updates, seen, search }) => {
    const next = updates.find(); // der Browser war schneller, die App sucht danach
    setTimeout(next.finish, 2500);
    await search();
    eq([message(app), seen, searchBtn(app).innerText, app.all('.toast').length], [FOUND, ['Suche …', FOUND], 'Jetzt aktualisieren', 1]);
  });

  searchTest('Dauert die Suche zu lange, endet sie mit dem Hinweis. Kommt die neue Version doch noch, wird sie angeboten', async ({ app, updates, seen, search }) => {
    const { setTimeout: wait } = app.win;
    let limit = 0;
    app.win.setTimeout = (fn, ms, ...args) => wait(fn, ms >= 10000 ? ((limit = ms), 1500) : ms, ...args); // die lange Frist kürzen
    let next;
    updates.search = () => {
      next = updates.find();
    };
    await search();
    eq([message(app), limit, searchBtn(app).disabled, seen.includes(NONE)], [FAILED, 20000, false, false], 'Frist abgelaufen');
    next.finish();
    eq([message(app), searchBtn(app).innerText, app.all('.toast').length], [FOUND, 'Jetzt aktualisieren', 1], 'doch noch geladen');
  });

  searchTest('Eine bereitliegende Version bleibt nach einer gescheiterten Suche angeboten und lässt sich übernehmen', async ({ app, updates, seen }) => {
    const { checkForUpdate, getPwaState } = await app.win.eval(`import('${new URL('../../js/pwa/register.js', import.meta.url).href}')`);
    const worker = updates.offer();
    for (const search of [offline, () => void updates.find().fail()]) {
      updates.search = search;
      await checkForUpdate();
      eq([getPwaState().updateAvailable, getPwaState().lastCheckResult, message(app), searchBtn(app).innerText, searchBtn(app).disabled, app.all('.toast').length], [true, 'found', FOUND, 'Jetzt aktualisieren', false, 1]);
    }
    ok(!seen.includes(FAILED) && !seen.includes(NONE), `Meldungen: ${seen.join(' | ')}`);
    app.press('Jetzt aktualisieren');
    eq(worker.messages, [{ type: 'SKIP_WAITING' }], 'Übernahme');
  });

  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1180, 820]]) {
    searchTest(
      `Der Hinweis passt bei ${width} x ${height}: vollständig sichtbar, nichts läuft seitlich über`,
      async ({ app, updates, search }) => {
        updates.search = offline;
        await search();
        const el = app.one('.page [role="status"]');
        el.scrollIntoView({ block: 'center' });
        const box = el.getBoundingClientRect();
        eq([message(app), el.scrollWidth <= el.clientWidth, app.doc.documentElement.scrollWidth <= width], [FAILED, true, true], 'Text und Breite');
        ok(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height, `Lage ${JSON.stringify(box)}`);
      },
      { width, height },
    );
  }
});

suite('Oberfläche: Bildschirm wach halten', () => {
  /** Nachgebildete Schnittstelle. mode: 'grant' gewährt, 'deny' lehnt ab, 'wait' antwortet erst mit answer(). */
  function fakeWakeLock(app) {
    const wake = { mode: 'grant', requests: 0, open: 0, most: 0, current: null, waiting: [] };
    class Lock extends EventTarget {
      released = false;
      async release() {
        await sleep(1);
        this.end();
      }
      end() {
        if (this.released) return;
        this.released = true;
        wake.open--;
        this.dispatchEvent(new Event('release'));
      }
    }
    const grant = () => {
      wake.open++;
      wake.most = Math.max(wake.most, wake.open);
      return (wake.current = new Lock());
    };
    const request = async (type) => {
      eq(type, 'screen', 'Art der Sperre');
      wake.requests++;
      const mode = wake.mode === 'wait' ? await new Promise((resolve) => wake.waiting.push(resolve)) : wake.mode;
      await sleep(1);
      if (mode === 'deny') throw new DOMException('abgelehnt', 'NotAllowedError');
      return grant();
    };
    wake.answer = (mode) => {
      wake.mode = 'grant';
      wake.waiting.splice(0).forEach((resolve) => resolve(mode));
    };
    Object.defineProperty(app.win.navigator, 'wakeLock', { value: { request }, configurable: true });
    return wake;
  }
  /** App in den Hintergrund (der Browser gibt die Sperre frei) oder zurück. */
  function show(app, wake, visible) {
    Object.defineProperty(app.doc, 'visibilityState', { value: visible ? 'visible' : 'hidden', configurable: true });
    if (!visible) wake.current?.end();
    app.doc.dispatchEvent(new app.win.Event('visibilitychange'));
  }
  const settle = () => sleep(25);
  const wakeTest = (name, fn) =>
    test(
      name,
      inApp(async (app) => {
        const wake = fakeWakeLock(app);
        const is = async (open, requests, what) => {
          await settle();
          eq([wake.open, wake.requests], [open, requests], `${what} (offene Sperren, Anforderungen)`);
          ok(wake.most <= 1, `${what}: zwei Sperren zugleich`);
        };
        await fn(app, wake, is);
      }),
    );

  wakeTest('Während des ganzen Spiels aktiv: Darts, Menü, Korrektur, Leg-Ende. Matchende gibt frei, „Nochmal“ und Rückgängig fordern neu an', async (app, wake, is) => {
    await is(0, 0, 'ohne Spiel');
    const store = await startGame(app, TWO_LEGS);
    const game = gameOf(app);
    await is(1, 1, 'Spielbeginn ohne Dart');
    correct(app);
    await is(1, 1, 'Korrektur offen');
    fixOf(app).apply();
    app.press('Menü');
    await is(1, 1, 'Menü offen');
    app.pass();
    app.press('Schließen');
    app.pass();
    game.undo(4);
    winLeg(app, store, 0);
    await is(1, 1, 'Leg-Ende');
    pressResult(app, 'Nächstes Leg');
    winLeg(app, store, 1);
    await is(0, 1, 'Matchende');
    game.undo();
    await is(1, 2, 'Rückgängig nach dem Matchende');
    game.tap('D20');
    app.pass();
    await is(0, 2, 'wieder beendet');
    pressResult(app, 'Nochmal');
    await is(1, 3, 'Nochmal');
  });

  wakeTest('Verlassen gibt frei, Zurückkehren fordert neu an; ein beendetes Match braucht keine Sperre', async (app, wake, is) => {
    const store = await startGame(app, TWO_LEGS);
    await is(1, 1, 'im Spiel');
    await leave(app);
    await is(0, 1, 'verlassen');
    show(app, wake, false);
    show(app, wake, true);
    await is(0, 1, 'App-Wechsel außerhalb des Spielbildschirms');
    await back(app);
    await is(1, 2, 'zurück');
    winMatch(app, store);
    await leave(app);
    await back(app);
    await is(0, 2, 'Rückkehr zum beendeten Match');
    show(app, wake, false);
    show(app, wake, true);
    await is(0, 2, 'App-Wechsel am Matchende');
  });

  wakeTest('App-Wechsel: Nach der Rückkehr wird die Sperre neu angefordert, im Hintergrund nicht', async (app, wake, is) => {
    await startGame(app, TWO_LEGS);
    await is(1, 1, 'im Spiel');
    for (let i = 1; i <= 3; i++) {
      show(app, wake, false);
      await is(0, i, 'im Hintergrund');
      show(app, wake, true);
      await is(1, i + 1, 'zurück');
    }
    wake.current.end(); // vom System freigegeben, z. B. Akku fast leer
    await is(0, 4, 'vom System freigegeben');
    gameOf(app).tap('T20');
    await is(1, 5, 'nächster Dart');
  });

  wakeTest('Ablehnung: kein Fehler, keine Meldung, keine Schleife. Neuer Versuch beim nächsten Dart und nach der Rückkehr', async (app, wake, is) => {
    await startGame(app, TWO_LEGS);
    await is(1, 1, 'gewährt');
    const text = app.text('.game');
    await leave(app);
    await settle();
    wake.mode = 'deny';
    await back(app);
    await is(0, 2, 'abgelehnt');
    eq(app.text('.game').replace('Du bist dran.', 'Du beginnst.'), text, 'gleiche Anzeige wie mit Sperre');
    await sleep(150);
    await is(0, 2, 'keine Schleife');
    gameOf(app).tap('T20');
    await is(0, 3, 'nächster Dart');
    show(app, wake, false);
    show(app, wake, true);
    await is(0, 4, 'nach der Rückkehr');
    wake.mode = 'grant';
    gameOf(app).tap('T20');
    await is(1, 5, 'wieder gewährt');
  });

  wakeTest('Späte Antwort: nach dem Verlassen sofort wieder frei; Verlassen und Zurückkehren ergibt genau eine Sperre', async (app, wake, is) => {
    wake.mode = 'wait';
    await startGame(app, TWO_LEGS);
    await leave(app);
    wake.answer('grant');
    await is(0, 1, 'erst nach dem Verlassen gewährt');
    wake.mode = 'wait';
    await back(app);
    await leave(app);
    await back(app);
    gameOf(app).tap('T20 T20');
    wake.answer('grant');
    await is(1, 2, 'inzwischen zurück');
    await leave(app);
    wake.mode = 'wait';
    await back(app);
    show(app, wake, false);
    show(app, wake, true);
    wake.answer('deny'); // danach gewährt der Browser wieder
    await is(1, 4, 'Rückkehr während der offenen Anforderung');
  });

  test(
    'Ohne Unterstützung: Das Spiel läuft ohne Fehler und ohne Meldung, auch nach App-Wechsel und Verlassen',
    inApp(async (app) => {
      for (const value of [undefined, {}]) {
        Object.defineProperty(app.win.navigator, 'wakeLock', { value, configurable: true });
        const store = await startGame(app, TWO_LEGS);
        gameOf(app).tap('T20');
        show(app, {}, false);
        show(app, {}, true);
        await leave(app);
        await back(app);
        ok(!/wach|Bildschirm bleibt|Sperre/i.test(app.text('.game')), 'Meldung');
        gameOf(app).undo();
        winMatch(app, store);
        await settle();
        eq(gameOf(app).result().title, 'Unentschieden', 'Match');
        await app.navigate('spielen', () => app.press('Fertig'));
      }
      eq((await storeOf(app)).getMatch(), null, 'geschlossen');
    }),
  );
});
