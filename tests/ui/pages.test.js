/* Oberfläche: Seiten, Spiel einrichten, Schnellwahl. */
import { eq, ok, suite, test } from '../core/harness.js';
import { gameOf, pressResult, startGame, storeOf, winLeg, withApp } from './app.js';

const PAGES = [
  ['start', 'Darts'],
  ['spielen', 'Neues Spiel'],
  ['training', 'Training'],
  ['statistik', 'Statistik'],
  ['einstellungen', 'Einstellungen'],
];

// ---------- Seite "Neues Spiel" ----------
const isShown = (el) => el.getClientRects().length > 0;
/** Sichtbare Abschnitte in ihrer Reihenfolge (textContent, weil die Titel in Großbuchstaben erscheinen). */
const headings = (app) => app.all('.section h2').filter(isShown).map((el) => el.textContent);
/** Sichtbare Umschalter: { Beschriftung: [Tasten] }, die gewählte Taste mit *. */
const controls = (app) =>
  Object.fromEntries(
    app
      .all('.segmented')
      .filter(isShown)
      .map((el) => [el.getAttribute('aria-label'), [...el.children].map((b) => b.textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : ''))]),
  );
const plain = (label) => label.replace('*', '');
function press(app, control, option) {
  const el = app.all('.segmented').find((s) => isShown(s) && s.getAttribute('aria-label') === control);
  const key = [...(el?.children ?? [])].find((b) => b.textContent === option);
  ok(key, `Keine Taste „${option}“ in „${control}“`);
  key.click();
}
const startLabel = (app) => app.text('.action-bar .btn');

/**
 * Spielt ein ganzes Match über die Tasten und prüft jeden Schritt gegen eine eigene, einfache Erwartung.
 * Beginnt Du, gewinnt Du jedes Leg (klarstes Ergebnis). Beginnt Gast, gewinnen beide abwechselnd (knappstes Ergebnis,
 * Unentschieden bei gerader Leg-Anzahl).
 */
function playMatch(app, store, { startScore, solo, type, legs, first }, name) {
  const game = gameOf(app);
  const won = [0, 0];
  const need = (legs + 1) / 2;
  const NAMES = ['Du', 'Gast'];
  for (let leg = 1; ; leg++) {
    const starter = solo ? 0 : (first + leg - 1) % 2;
    eq([store.getView().legNumber, game.active(), game.result(), game.rests()], [leg, [starter], null, Array(solo ? 1 : 2).fill(startScore)], `${name}: Beginn von Leg ${leg}`);
    const winner = first === 0 ? 0 : (leg - 1) % 2;
    winLeg(app, store, winner);
    won[winner]++;
    const over = type === 'bestOf' ? won[winner] === need : leg === legs;
    const { title, score, sub, buttons } = game.result();
    const at = `${name}: Ende von Leg ${leg}`;
    const verb = (i) => `${NAMES[i]} ${i ? 'gewinnt' : 'gewinnst'}`;
    const legText = solo ? `Leg ${leg} beendet` : `${verb(winner)} Leg ${leg}`;
    eq(score, solo ? `${leg} / ${legs} Legs` : won.join(' : '), `${at}, Stand`);
    eq(game.legsWon(), solo ? [leg] : won, `${at}, Karten`);
    if (!over) {
      const next = (first + leg) % 2;
      eq([title, sub, buttons], [legText, solo ? '' : `${NAMES[next]} ${next ? 'beginnt' : 'beginnst'} das nächste Leg.`, ['Zurück', 'Nächstes Leg']], at);
      eq(store.getMatch().legs.length, leg, `${at}: Leg von selbst gestartet`);
      pressResult(app, 'Nächstes Leg');
      continue;
    }
    const kind = solo ? 'solo' : won[0] === won[1] ? 'draw' : 'win';
    const best = won[0] > won[1] ? 0 : 1;
    eq([title, sub, buttons], [{ solo: 'Alle Legs gespielt', draw: 'Unentschieden', win: `${verb(best)} das Match` }[kind], legText, ['Zurück', 'Nochmal', 'Fertig']], at);
    eq(game.active(), { solo: [0], draw: [], win: [best] }[kind], `${at}: hervorgehoben`);
    if (solo) ok(!/gewinn|Gast|Unentschieden/.test(app.text('.result')), `${at}: Wertung bei Solo`);
    return { type: kind, legs: leg };
  }
}
/** Bestätigt die Abfrage, nach der kurzen Sperre gegen Doppeltipp. */
function pressReplace(app) {
  app.pass();
  app.press('Ersetzen');
}
/** Tippt „Spiel starten“ und bestätigt die Abfrage, falls es noch ein Spiel gibt. */
function pressStart(app) {
  app.press(/^Spiel starten/);
  if (app.all('.start-ask').length) pressReplace(app);
}

suite('Oberfläche: Seiten und Spiel einrichten', () => {
  test('Tab-Leiste führt zu allen fünf Seiten und markiert die aktive', () =>
    withApp({ hash: '#/einstellungen' }, async (app) => {
      for (const [route, heading] of PAGES) {
        await app.navigate(route, () => app.click(`.nav__link[data-route="${route}"]`));
        eq(app.text('h1'), heading, 'Überschrift');
        eq(app.all('.nav__link[aria-current="page"]').map((el) => el.dataset.route), [route], 'aktiver Punkt');
      }
    }));

  test('Startseite: „Neues Spiel“ führt zur Einrichtung, von dort startet 501 mit zwei Spielern', () =>
    withApp({}, async (app) => {
      eq(app.texts('.card__actions .btn'), ['Neues Spiel'], 'Tasten der Startseite');
      await app.navigate('spielen', () => app.press('Neues Spiel'));
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      eq(gameOf(app).rests(), ['501', '501'], 'Rest');
      eq(gameOf(app).active(), [0], 'Du beginnst');
      eq(app.visible('#nav'), false, 'Tab-Leiste');
    }));

  test('Neues Spiel: Reihenfolge, Vorauswahl und Wechsel zwischen Best of, Leg-Anzahl und Solo', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      eq(headings(app), ['Startwert', 'Spieler', 'Format', 'Erster Anwurf'], 'Reihenfolge');
      eq([controls(app).Format, controls(app)['Best of'], startLabel(app)], [['Best of*', 'Leg-Anzahl'], ['1', '3*', '5', '7'], 'Spiel starten · 501 · Best of 3']);
      press(app, 'Best of', '5');
      app.press('Leg-Anzahl');
      eq([controls(app)['Leg-Anzahl'], startLabel(app)], [['1', '2', '3*', '4', '5', '6', '7', '8', '9', '10'], 'Spiel starten · 501 · 3 Legs']);
      eq(controls(app)['Best of'], undefined, 'Zahlen von Best of');
      press(app, 'Leg-Anzahl', '1');
      eq(startLabel(app), 'Spiel starten · 501 · 1 Leg');
      app.press('Best of');
      eq(startLabel(app), 'Spiel starten · 501 · Best of 5');
      app.press('Solo');
      eq(headings(app), ['Startwert', 'Spieler', 'Leg-Anzahl'], 'Solo');
      eq([Object.keys(controls(app)), startLabel(app)], [['Startwert', 'Spieler', 'Leg-Anzahl'], 'Spiel starten · 501 · 1 Leg'], 'Solo ohne Best of');
      ok(!app.text('#main').includes('Best of'), 'Best of bei Solo sichtbar');
      press(app, 'Leg-Anzahl', '10');
      app.press('2 Spieler');
      eq([headings(app), startLabel(app)], [['Startwert', 'Spieler', 'Format', 'Erster Anwurf'], 'Spiel starten · 501 · Best of 5'], 'zurück');
      app.press('Leg-Anzahl');
      eq(startLabel(app), 'Spiel starten · 501 · 10 Legs');
      ok(!/Feste Legs/i.test(app.text('#main')), 'alter Begriff');
    }));

  test('Neues Spiel: Auswahl bleibt beim Seitenwechsel erhalten, der Umschalter behält den Fokus', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      app.press('301');
      const option = app.all('.segmented__option').find((el) => el.innerText === 'Leg-Anzahl');
      option.focus();
      option.click();
      ok(app.doc.activeElement === option, 'Fokus verloren');
      press(app, 'Leg-Anzahl', '4');
      await app.go('#/statistik');
      await app.go('#/spielen');
      eq(startLabel(app), 'Spiel starten · 301 · 4 Legs');
    }));

  test('Alle 76 gültigen Kombinationen über die Seite, vom ersten Dart bis zum richtigen Matchende über die Tasten gespielt', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const seen = { count: 0, legs: 0, win: 0, draw: 0, solo: 0 };
      for (const startScore of ['301', '501']) {
        for (const players of ['Solo', '2 Spieler']) {
          press(app, 'Startwert', startScore);
          press(app, 'Spieler', players);
          const solo = players === 'Solo';
          for (const type of solo ? ['Leg-Anzahl'] : controls(app).Format.map(plain)) {
            if (!solo) press(app, 'Format', type);
            for (const legs of controls(app)[type].map(plain)) {
              for (const first of solo ? [0] : [0, 1]) {
                press(app, 'Startwert', startScore);
                press(app, 'Spieler', players);
                if (!solo) press(app, 'Format', type);
                press(app, type, legs);
                if (!solo) press(app, 'Erster Anwurf', ['Du', 'Gast'][first]);
                await app.navigate('spiel', () => app.press(/^Spiel starten/));
                const name = `${startScore}, ${players}, ${type} ${legs}, Anwurf ${first + 1}`;
                const view = store.getView();
                const format = { type: type === 'Best of' ? 'bestOf' : 'fixedLegs', legs: Number(legs) };
                eq([view.startScore, view.players.length, view.format, view.players.findIndex((p) => p.id === view.activePlayerId)], [Number(startScore), solo ? 1 : 2, format, first], name);
                const title = `${startScore} · ${type === 'Best of' ? `Best of ${legs}` : `${legs} ${legs === '1' ? 'Leg' : 'Legs'}`}`;
                eq([app.text('.game__title'), gameOf(app).rests(), gameOf(app).active()], [title, Array(solo ? 1 : 2).fill(startScore), [first]], `${name}: Spielbildschirm`);
                eq([app.win.location.hash, gameOf(app).status()], ['#/spiel', first ? 'Gast beginnt.' : 'Du beginnst.'], `${name}: Adresse und Meldung`);
                const kind = playMatch(app, store, { startScore, solo, type: format.type, legs: format.legs, first }, name);
                await app.navigate('spielen', () => app.press('Fertig'));
                eq([store.getMatch(), app.all('.start-ask').length], [null, 0], `${name}: geschlossen`);
                seen.legs += kind.legs;
                seen[kind.type]++;
                seen.count++;
              }
            }
          }
        }
      }
      eq(seen, { count: 76, legs: 382, win: 46, draw: 10, solo: 20 }, 'Kombinationen, gespielte Legs und Ergebnisse');
    }));

  test('Zufall: Spielzustand und Spielbildschirm haben denselben ersten Werfer, einmal ausgelost', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const original = app.win.Math.random;
      app.press('Zufall');
      for (const [number, first] of [[0.2, 0], [0.8, 1], [0.49, 0], [0.5, 1]]) {
        let draws = 0;
        app.win.Math.random = () => (draws++, number);
        await app.navigate('spiel', () => pressStart(app));
        eq([draws, store.getMatch().session.settings.firstPlayerId === store.getView().players[first].id, gameOf(app).active()], [1, true, [first]], `Zahl ${number}`);
        await app.go('#/spielen');
        eq(controls(app)['Erster Anwurf'], ['Du', 'Gast', 'Zufall*'], 'Auswahl');
      }
      app.win.Math.random = original;
    }));

  test('Zufall: im ganzen Match und bei „Nochmal“ nur beim ersten Start ausgelost', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const original = app.win.Math.random;
      press(app, 'Best of', '5');
      app.press('Zufall');
      let draws = 0;
      app.win.Math.random = () => (draws++, 0.8); // Gast
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      const game = gameOf(app);
      app.win.Math.random = () => (draws++, 0.1); // eine zweite Auslosung würde Du ergeben
      for (let match = 1; match <= 3; match++) {
        [0, 1, 0, 1, 0].forEach((winner, i) => {
          if (i > 0) pressResult(app, 'Nächstes Leg');
          eq(game.active(), [(1 + i) % 2], `Match ${match}, Leg ${i + 1}: Anwurf`);
          winLeg(app, store, winner);
        });
        eq(game.result().title, 'Du gewinnst das Match', `Match ${match}`);
        pressResult(app, 'Nochmal');
      }
      eq([draws, game.active(), game.status()], [1, [1], 'Gast beginnt.'], 'Auslosungen');
      app.win.Math.random = original;
    }));

  test('„Spiel starten“ fragt nach, solange ein Spiel offen ist. Abbrechen ändert nichts, Ersetzen startet das neue', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const two = { start: 301, format: { type: 'fixedLegs', legs: 2 } };
      const cases = {
        'noch ohne Dart': () => {},
        'mitten in der Aufnahme': () => gameOf(app).tap('T20 S5'),
        'am Leg-Ende': () => winLeg(app, store, 0),
        'im zweiten Leg': () => {
          winLeg(app, store, 0);
          pressResult(app, 'Nächstes Leg');
          gameOf(app).tap('T20');
        },
        'nach dem Matchende': () => {
          winLeg(app, store, 0);
          pressResult(app, 'Nächstes Leg');
          winLeg(app, store, 1);
        },
      };
      for (const [name, play] of Object.entries(cases)) {
        await startGame(app, two);
        play();
        const screen = app.one('.game').innerHTML;
        await app.navigate('spielen', () => app.press('Verlassen'));
        const match = store.getMatch();
        const copy = JSON.stringify(match);
        const page = app.one('.page').innerText;
        eq(app.all('.start-ask').length, 0, `${name}: Abfrage schon beim Öffnen`);

        app.press(/^Spiel starten/);
        eq([app.text('.start-ask__title'), app.texts('.action-bar .btn'), app.win.location.hash], ['Vorhandenes Spiel ersetzen?', ['Abbrechen', 'Ersetzen'], '#/spielen'], name);
        ok(store.getMatch() === match, `${name}: schon vor der Bestätigung ersetzt`);
        app.press('Abbrechen');
        eq([app.all('.start-ask').length, app.one('.page').innerText], [0, page], `${name}: Seite nach Abbrechen`);
        ok(store.getMatch() === match && JSON.stringify(match) === copy, `${name}: Spiel geändert`);
        await app.go('#/spiel');
        eq(app.all('.pcard, .turn, .result').map((el) => el.outerHTML).filter((x) => !screen.includes(x)).length, 0, `${name}: Anzeige nach der Rückkehr`);

        await app.navigate('spielen', () => app.press('Verlassen'));
        app.press(/^Spiel starten/);
        app.press('Ersetzen'); // Doppeltipp auf „Spiel starten“
        await new Promise((resolve) => setTimeout(resolve, 30));
        eq([store.getMatch() === match, app.win.location.hash, app.all('.start-ask').length], [true, '#/spielen', 1], `${name}: Doppeltipp`);
        await app.navigate('spiel', () => pressReplace(app));
        ok(store.getMatch() !== match, `${name}: nicht ersetzt`);
        eq([store.getMatch().darts.length, app.text('.game__title'), gameOf(app).result()], [0, '501 · Best of 3', null], `${name}: neues Spiel`);
        await app.navigate('spielen', () => app.press('Verlassen'));
      }
    }));

  test('Abfrage bei „Spiel starten“: geänderte Auswahl schließt sie, Abbrechen lost nichts aus, abgelehnter Start behält das alte Spiel', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await startGame(app, { start: 301 });
      await app.navigate('spielen', () => app.press('Verlassen'));
      const match = store.getMatch();
      app.press(/^Spiel starten/);
      app.press('Zufall');
      eq([app.all('.start-ask').length, startLabel(app)], [0, 'Spiel starten · 501 · Best of 3'], 'Auswahl geändert');

      const original = app.win.Math.random;
      let draws = 0;
      app.win.Math.random = () => (draws++, 0.8);
      app.press(/^Spiel starten/);
      app.press('Abbrechen');
      eq([draws, store.getMatch() === match], [0, true], 'Abbrechen');

      const { start } = store;
      const consoleError = app.win.console.error;
      let logged = 0;
      app.win.console.error = () => logged++;
      store.start = () => {
        throw new Error('abgelehnt');
      };
      app.press(/^Spiel starten/);
      pressReplace(app);
      await new Promise((resolve) => setTimeout(resolve, 50));
      eq([app.win.location.hash, logged, store.getMatch() === match], ['#/spielen', 1, true], 'abgelehnt');
      store.start = start;
      app.win.console.error = consoleError;
      draws = 0;
      await app.navigate('spiel', () => pressReplace(app));
      eq([draws, gameOf(app).active()], [1, [1]], 'Ersetzen lost einmal aus');
      app.win.Math.random = original;
    }));

  test('Lehnt der Kern den Start ab, bleibt die Seite stehen', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      const store = await storeOf(app);
      const start = store.start;
      const consoleError = app.win.console.error;
      let logged = 0;
      app.win.console.error = () => logged++;
      store.start = () => {
        throw new Error('abgelehnt');
      };
      app.press(/^Spiel starten/);
      await new Promise((resolve) => setTimeout(resolve, 50));
      eq([app.win.location.hash, logged, store.getMatch()], ['#/spielen', 1, null]);
      store.start = start;
      app.win.console.error = consoleError;
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
    }));

  test('301 und Solo: Anwurf entfällt, Spielbildschirm zeigt einen Spieler mit 301', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      app.press('301');
      app.press('Solo');
      ok(!headings(app).includes('Erster Anwurf'), 'Anwurf noch sichtbar');
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      eq(gameOf(app).rests(), ['301'], 'Rest');
    }));

  test('Zwei Spieler, Gast beginnt: Gast ist am Zug', () =>
    withApp({ hash: '#/spielen' }, async (app) => {
      app.press('Gast');
      await app.navigate('spiel', () => app.press(/^Spiel starten/));
      eq(gameOf(app).active(), [1], 'am Zug');
    }));

  test('Einstellungen: Schalter der Checkout-Hilfe steht unter „Spiel“, ist bedienbar und passt in schmale Bildschirme', () =>
    withApp({ width: 320, height: 568, hash: '#/einstellungen' }, async (app) => {
      const game = app.all('.section').find((el) => el.querySelector('h2')?.textContent === 'Spiel');
      const row = game.querySelector('[role="switch"]');
      eq([row.getAttribute('aria-label'), row.getAttribute('aria-checked')], ['Checkout-Hilfe', 'true'], 'Schalter');
      const box = row.getBoundingClientRect();
      ok(box.height >= 44 && box.right <= 320 && row.scrollWidth <= row.clientWidth + 1, 'Größe');
      row.click();
      eq(row.getAttribute('aria-checked'), 'false', 'aus');
      app.click('.list a[href="#/schnellwahl"]'); // die Nachbarzeile funktioniert weiter
      await new Promise((resolve) => setTimeout(resolve, 100));
      eq(app.text('h1'), 'Schnellwahl', 'Unterseite');
    }));

  test('Schnellwahl-Einstellung: Bull und Bullseye heißen in Vorschau und Zusammenfassung 25 und 50, nichts läuft über', async () => {
    for (const width of [320, 360, 390, 1180]) {
      await withApp({ width, height: 820, hash: '#/schnellwahl' }, async (app) => {
        const preview = () => app.all('.qp-preview button');
        app.click('.qp-picker [data-key="bull"]');
        app.click('.qp-picker [data-key="bullseye"]');
        eq(preview().map((b) => b.textContent), ['25', '50', 'T19', 'D20'], `${width}: Vorschau`);
        eq(preview().slice(0, 2).map((b) => b.getAttribute('aria-label')), ['Taste 1: Bull', 'Taste 2: Bullseye'], `${width}: Vorlesetext`);
        eq(app.texts('.qp-picker .pad__row--two .key'), ['Bull 25', 'Bullseye 50'], `${width}: Auswahl wie im Spiel`);
        for (const el of app.all('.qp-preview .key, .qp-picker .key')) ok(el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1, `${width}: „${el.textContent}“ läuft über`);
        await app.go('#/einstellungen');
        eq(app.text('[data-hint="quickpicks"]'), '25 · 50 · T19 · D20 · Miss', `${width}: Zusammenfassung`);
      });
    }
  });

  test('Geänderte Schnellwahl erscheint im Spiel und erfasst den richtigen Dart', () =>
    withApp({ hash: '#/schnellwahl' }, async (app) => {
      app.click('.qp-picker [data-key="bullseye"]'); // ersetzt Taste 1
      await startGame(app);
      const game = gameOf(app);
      eq(game.quick(), ['50', 'S20', 'T19', 'D20', 'Miss'], 'Schnellwahl');
      app.click('.key--quick');
      eq(game.slots(), ['Bullseye', '–', '–'], 'Dart');
      eq(game.rests(), ['451', '501'], 'Rest');
    }));
});
