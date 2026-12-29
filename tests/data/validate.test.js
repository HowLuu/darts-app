/* Prüfung geladener Spiele und E11 (was in die Datenbank gehört), ohne Datenbank. Läuft in Node und im Browser. */
import { bestOf, eq, liveDarts, makeEnv, newMatch, nextLeg, ok, play, playLeg, random, suite, test, A } from '../core/harness.js';
import { closeMatch, pauseMatch, undo } from '../../js/core/x01.js';
import { storableMatch } from '../../js/data/matches.js';
import { TABLES } from '../../js/data/schema.js';
import { PARTS, validateMatch } from '../../js/data/validate.js';
import { fix, plain, randomGame } from './games.js';

const copy = (match) => JSON.parse(JSON.stringify(match));
const back = (state, env, times = 1) => (times ? back(undo(state, env).state, env, times - 1) : state);

/** Spiel mit zwei Legs, Rückgängig, Korrektur mit Nachrücken und offener Aufnahme. */
function sample() {
  const env = makeEnv();
  let state = nextLeg(playLeg(newMatch(env, { format: bestOf(3), playerNames: { [A]: 'Anna' } }), A, env).state, env);
  state = back(play(state, 'T20 S5 S1 T19 S7', env).state, env);
  const second = liveDarts(state).at(-3);
  return fix(state, (d) => d.insert(second.turnId, second.indexInTurn, 'S3'), env);
}

suite('Spiele prüfen', () => {
  test('Teile eines Spiels gehören zu vorhandenen Tabellen mit Suchindex', () => {
    for (const table of Object.values(PARTS)) eq(TABLES[table]?.indexes.sessionId, 'sessionId', table);
  });
  test('200 Zufallsspiele mit allen Aktionen: jeder echte Stand ist gültig, auch nach dem Filter für E11', async () => {
    const count = {};
    for (let seed = 1; seed <= 200; seed++) {
      await randomGame(seed, 45, (state) => {
        eq(validateMatch(state), [], `Spiel ${seed}`);
        const stored = storableMatch(state);
        if (stored) eq(validateMatch(stored), [], `Spiel ${seed}, gespeicherter Teil`);
      }, count);
    }
    for (const name of ['dart', 'undo', 'fix', 'pause', 'resume', 'leg']) ok(count[name] > 100, `zu selten: ${JSON.stringify(count)}`);
  });

  const cases = {
    'Session fehlt': [(m) => delete m.session, 'incomplete'],
    'Liste fehlt': [(m) => delete m.turns, 'incomplete'],
    'andere Spielart': [(m) => (m.session.modeKey = 'cricket'), 'mode'],
    'unbekannter Status': [(m) => (m.session.status = 'offen'), 'status'],
    'Startwert 500': [(m) => (m.session.settings.startScore = 500), 'settings'],
    'Best of 2': [(m) => (m.session.settings.format.legs = 2), 'settings'],
    'erster Anwurf fremd': [(m) => (m.session.settings.firstPlayerId = 'x'), 'settings'],
    'Einstellungen fehlen': [(m) => (m.session.settings = null), 'settings'],
    'zweimal derselbe Spieler': [(m) => (m.session.players[1].playerId = A), 'players'],
    'leerer Name': [(m) => (m.session.players[0].name = ' '), 'playerName'],
    'Zeit ohne Zeitzone': [(m) => (m.darts[0].createdAt = '2026-01-01T00:00:00'), 'time'],
    'Protokollzeit fehlt': [(m) => delete m.revisions[0].changedAt, 'time'],
    'doppelte Kennung': [(m) => m.darts.push({ ...m.darts[0] }), 'duplicateId'],
    'Kennung fehlt': [(m) => delete m.darts[0].id, 'id'],
    'Dart eines anderen Spiels': [(m) => (m.darts[0].sessionId = 'x'), 'sessionId'],
    'Treffer T21': [(m) => (m.darts[0].segmentKey = 'T21'), 'segmentKey'],
    'Dart mit 999 Punkten': [(m) => (m.darts[0].points = 999), 'segmentFields'],
    'Ring passt nicht': [(m) => (m.darts[0].ring = 'single'), 'segmentFields'],
    'Ziel ungültig': [(m) => (m.darts[0].target = 'MISS'), 'target'],
    'vierte Position': [(m) => (m.darts[2].indexInTurn = 4), 'indexInTurn'],
    'zwei Darts an einer Stelle': [(m) => (m.darts[1].indexInTurn = 1), 'missingDart'],
    'Dart mitten in einer Aufnahme fehlt': [(m) => m.darts.splice(1, 1), 'missingDart'],
    'letzter Dart einer vollen Aufnahme fehlt': [(m) => m.darts.splice(2, 1), 'incompleteTurn'],
    'Aufnahme fehlt': [(m) => m.turns.splice(0, 1), 'turnId'],
    'Aufnahme samt Darts fehlt': [(m) => { const { id } = m.turns[1]; m.turns.splice(1, 1); m.darts = m.darts.filter((d) => d.turnId !== id); }, 'missingTurn'],
    'Leg fehlt': [(m) => m.legs.splice(0, 1), 'legId'],
    'Leg-Nummer fehlt': [(m) => (m.legs[0].number = 3), 'missingLeg'],
    'Aufnahme entfernt, Darts nicht': [(m) => (m.turns[0].deletedAt = m.turns[0].updatedAt), 'deletedTurn'],
    'Dart beim falschen Spieler': [(m) => (m.darts[0].playerId = m.session.players[1].playerId), 'playerId'],
    'falscher Spieler am Zug': [(m) => { const t = m.turns[1]; t.playerId = A; m.darts.filter((d) => d.turnId === t.id).forEach((d) => (d.playerId = A)); }, 'wrongPlayer'],
    'Protokoll zu unbekanntem Dart': [(m) => (m.revisions[0].dartId = 'x'), 'dartId'],
    'Protokoll ohne vorherigen Wert': [(m) => (m.revisions[0].before = null), 'kind'],
    'unbekannte Protokollart': [(m) => (m.revisions[0].kind = 'toString'), 'kind'],
    'Auslöser fehlt': [(m) => (m.revisions.find((r) => r.kind === 'moved').causedBy = ['x']), 'causedBy'],
    'geschlossen, aber nicht beendet': [(m) => (m.session.closedAt = m.session.updatedAt), 'closedButNotFinished'],
  };
  for (const [name, [damage, reason]] of Object.entries(cases)) {
    test(`Beschädigt, ${name}: wird erkannt (${reason})`, () => {
      const match = copy(sample());
      eq(validateMatch(match), [], 'vorher');
      damage(match);
      const reasons = validateMatch(match).map((p) => p.reason);
      ok(reasons.includes(reason), `erkannt: ${reasons.join(', ') || 'nichts'}`);
    });
  }
  test('Beliebiger Unsinn in jedem Feld: Die Prüfung wirft nie', () => {
    const base = copy(sample());
    const junk = [undefined, null, 0, -1, 1.5, '', 'x', 'constructor', '__proto__', [], {}, [null], true];
    let caught = 0;
    const visit = (value, path) => {
      for (const key of Object.keys(value)) {
        for (const bad of junk) {
          const match = copy(base);
          let parent = match;
          for (const k of path) parent = parent[k];
          parent[key] = bad;
          if (validateMatch(match).length) caught++;
        }
        if (value[key] && typeof value[key] === 'object') visit(value[key], [...path, key]);
      }
    };
    // Je Tabelle reichen die letzten Datensätze, dort liegen Rückgängig, Ergänzung und Nachrücken
    for (const part of Object.keys(PARTS)) base[part] = base[part].slice(-3);
    visit(base, []);
    for (const bad of junk) validateMatch(bad);
    ok(caught > 500, `nur ${caught} erkannt`);
  });
});

suite('Was in die Datenbank gehört (E11)', () => {
  const kinds = (match) => match && [match.darts.map((d) => `${d.segmentKey}${d.deletedAt ? '-' : ''}`), match.revisions.map((r) => r.before?.segmentKey ?? r.kind), match.turns.length, match.legs.length];

  test('Ohne aktiven Dart nichts: neues Spiel, erster Dart zurückgenommen, einziger Dart als Korrektur entfernt', () => {
    const env = makeEnv();
    const empty = newMatch(env);
    eq(storableMatch(empty), null, 'neu');
    const one = play(empty, 'T20', env).state;
    ok(storableMatch(one) === one, 'ein Dart: unverändert');
    eq(storableMatch(back(one, env)), null, 'zurückgenommen');
    eq(storableMatch(fix(one, (d) => d.remove(one.darts[0].id), env)), null, 'entfernt');
  });
  test('Zurückgenommener erster Dart: weder er noch sein Protokoll kommen mit dem nächsten Dart in die Datenbank, auch nach mehrmaligem Rückgängig', () => {
    const env = makeEnv();
    let state = play(newMatch(env), 'T20', env).state;
    for (const code of ['T19', 'T18', 'T17']) {
      state = play(back(state, env), code, env).state;
      eq(kinds(storableMatch(state)), [[code], [], 1, 1], code);
    }
    eq([state.darts.length, state.revisions.length], [4, 3], 'im Arbeitsspeicher bleibt alles');
    state = play(state, 'S1 S2 S3', env).state;
    state = play(back(state, env, 4), 'D20 D19', env).state;
    eq(kinds(storableMatch(state)), [['D20', 'D19'], [], 1, 1], 'vier zurück');
  });
  test('Ein Rückgängig danach steht normal im Protokoll', () => {
    const env = makeEnv();
    let state = play(back(play(newMatch(env), 'T20', env).state, env), 'T19 S5', env).state;
    state = play(back(state, env), 'S6', env).state;
    eq(kinds(storableMatch(state)), [['T19', 'S5-', 'S6'], ['S5'], 1, 1]);
  });
  test('Zurück bis zum Anfang über ein Leg-Ende, dann neu: Auch das alte zweite Leg fehlt', () => {
    const env = makeEnv();
    let state = play(nextLeg(playLeg(newMatch(env, { startScore: 301, format: bestOf(3) }), A, env).state, env), 'S1', env).state;
    state = play(back(state, env, liveDarts(state).length), 'S20', env).state;
    eq(kinds(storableMatch(state)), [['S20'], [], 1, 1]);
  });
  test('Korrektur, bei der nie null Darts aktiv waren: Alles bleibt', () => {
    const env = makeEnv();
    const state = play(newMatch(env), 'T20 S5', env).state;
    const removed = fix(state, (d) => d.remove(state.darts[0].id), env);
    ok(storableMatch(removed) === removed, 'ersten von zwei entfernt');
    const swapped = fix(play(newMatch(env), 'T20', env).state, (d) => {
      const { id } = d.getLegs()[0].turns[0].darts[0];
      d.insert(d.getLegs()[0].turns[0].id, 2, 'S1');
      d.remove(id);
    }, env);
    ok(liveDarts(swapped).length === 1 && storableMatch(swapped) === swapped, 'im selben Entwurf ersetzt');
  });
  test('200 Zufallsspiele: genau das Spiel seit dem letzten Mal ohne aktiven Dart', async () => {
    let restarts = 0;
    for (let seed = 1; seed <= 200; seed++) {
      let gone = null; // Datensätze, die beim letzten Mal ohne aktiven Dart schon da waren
      await randomGame(500 + seed, 40, (state) => {
        const stored = storableMatch(state);
        if (!liveDarts(state).length) {
          eq(stored, null, `Spiel ${seed}: leer`);
          gone = new Set([...state.legs.filter((l) => l.deletedAt), ...state.turns, ...state.darts, ...state.revisions].map((r) => r.id));
          return;
        }
        const keep = (r) => !gone.has(r.id);
        const want = { ...state, legs: state.legs.filter(keep), turns: state.turns.filter(keep), darts: state.darts.filter(keep), revisions: state.revisions.filter(keep) };
        if (want.darts.length < state.darts.length) restarts++;
        eq(plain(stored), plain(want), `Spiel ${seed}`);
      });
    }
    ok(restarts > 500, `zu wenige Neuanfänge: ${restarts}`);
  });
  test('Pausieren und Schließen ändern nur die Session', () => {
    const env = makeEnv();
    const state = play(newMatch(env), 'T20', env).state;
    const paused = storableMatch(pauseMatch(state, env).state);
    eq([paused.session.status, paused.darts === state.darts], ['paused', true]);
    const done = playLeg(newMatch(env), A, env).state;
    ok(storableMatch(closeMatch(done, env).state).session.closedAt !== null, 'geschlossen');
  });
});
