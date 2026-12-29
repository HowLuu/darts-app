/*
 * Spiele speichern und laden mit echter Datenbank. Läuft nur im Browser (tests/index.html).
 * Jeder Test benutzt eine eigene Datenbank "darts-test-…" und löscht sie danach.
 */
import { undo } from '../../js/core/x01.js';
import { createDatabase, StorageError } from '../../js/data/db.js';
import { loadMatch, saveMatch, storableMatch } from '../../js/data/matches.js';
import { PARTS } from '../../js/data/validate.js';
import { bestOf, eq, liveDarts, makeEnv, newMatch, ok, play, playLeg, random, suite, test, A } from '../core/harness.js';
import { fix, plain, randomGame, step } from './games.js';

const TABLES = ['sessions', ...Object.values(PARTS)];

function dbTest(name, fn) {
  test(name, async () => {
    const db = createDatabase({ name: `darts-test-${Date.now()}-${Math.random().toString(36).slice(2)}` });
    try {
      await fn(db);
    } finally {
      await db.close();
      await new Promise((resolve) => (indexedDB.deleteDatabase(db.name).onsuccess = resolve));
    }
  });
}

/** Alles, was wirklich in den Tabellen steht, je Tabelle nach Kennung sortiert (so liefert es die Datenbank). */
const dump = (db) => db.read(TABLES, (t) => TABLES.map((name) => t(name).getAll()));
const counts = async (db) => (await dump(db)).map((list) => list.length);
const back = (state, env, times = 1) => (times ? back(undo(state, env).state, env, times - 1) : state);

/** Lädt das Spiel und vergleicht es Feld für Feld mit dem Teil, der gespeichert sein muss. */
async function sameInDatabase(db, state, what) {
  const loaded = await loadMatch(db, state.session.id);
  const want = storableMatch(state);
  if (!want) return eq(loaded, { ok: false, reason: 'notFound' }, what);
  ok(loaded.ok, `${what}: ${JSON.stringify(loaded.problems ?? loaded.reason)}`);
  eq(loaded.recalculated, [], `${what}: nachgerechnet`);
  eq(plain(loaded.stored), plain(want), `${what}: gespeichert`);
  eq(plain(loaded.match), plain(want), `${what}: geladen`);
  return loaded;
}

suite('Spiele speichern und laden (echte Datenbank)', () => {
  dbTest('25 Zufallsspiele mit allen Aktionen: nach jeder gespeichert, geladen und Feld für Feld verglichen', async (db) => {
    const count = {};
    let most = 0;
    for (let seed = 1; seed <= 25; seed++) {
      let saved = null;
      await randomGame(seed, 40, async (state) => {
        const corrected = saved && state.revisions.slice(saved.revisions.length).some((r) => r.reason === 'correction');
        const { stored, written } = await saveMatch(db, state, saved);
        eq(stored, liveDarts(state).length > 0, 'gespeichert');
        // Ein Dart ändert wenig; nach einem Neuanfang und bei einer Korrektur sind es mehr
        if (saved && liveDarts(saved).length && !corrected) most = Math.max(most, written);
        saved = state;
        await sameInDatabase(db, state, `Spiel ${seed}`);
      }, count);
    }
    for (const name of ['dart', 'undo', 'fix', 'pause', 'resume', 'leg']) ok(count[name] > 5, `zu selten: ${JSON.stringify(count)}`);
    ok(most >= 3 && most <= 6, `höchstens ${most} Datensätze je Aktion ohne Korrektur`);
  });

  dbTest('Geladen und weitergespielt: dieselben Aktionen ergeben auf beiden Ständen dasselbe', async (db) => {
    for (let seed = 101; seed <= 130; seed++) {
      const state = await randomGame(seed, 10 + (seed % 25), () => {});
      if (!storableMatch(state) || ['aborted', 'finished'].includes(state.session.status)) continue;
      await saveMatch(db, state);
      let [a, b] = [storableMatch(state), (await sameInDatabase(db, state, `Spiel ${seed}`)).match];
      const [rndA, rndB, envA, envB] = [random(seed), random(seed), makeEnv(), makeEnv()];
      for (const env of [envA, envB]) for (let i = 0; i < 500; i++) (env.now(), env.id(), env.id(), env.id(), env.id()); // Zeiten und Kennungen nach dem bisherigen Spiel
      for (let i = 0; i < 25; i++) {
        [a, b] = [step(a, rndA, envA), step(b, rndB, envB)];
        eq(plain(b), plain(a), `Spiel ${seed}, Aktion ${i + 1}`);
      }
    }
  });

  dbTest('E11: Ohne aktiven Dart steht nichts in der Datenbank, mehrmals zurück und neu eingegeben', async (db) => {
    const env = makeEnv();
    const other = play(newMatch(makeEnv()), 'S1', { ...env, id: () => `anderes-${env.id()}` }).state;
    await saveMatch(db, { ...other, session: { ...other.session, id: 'anderes' }, ...Object.fromEntries(Object.keys(PARTS).map((p) => [p, other[p].map((r) => ({ ...r, id: `a-${r.id}`, sessionId: 'anderes' }))])) });
    const rest = await counts(db);
    let state = newMatch(env);
    let saved = null;
    const go = async (next) => {
      await saveMatch(db, next, saved);
      state = saved = next;
      await sameInDatabase(db, state, 'Stand');
    };
    await go(state);
    eq(await counts(db), rest, 'neues Spiel ohne Dart');
    for (const code of ['T20', 'T19', 'T18']) {
      await go(play(state, code, env).state);
      eq(await counts(db), rest.map((n, i) => n + [1, 1, 1, 1, 0][i]), `${code}: Session, Leg, Aufnahme, Dart, kein Protokoll`);
      await go(back(state, env));
      eq(await counts(db), rest, `${code} zurück: alles entfernt, das andere Spiel bleibt`);
    }
    eq([state.darts.length, state.revisions.length], [3, 3], 'im Arbeitsspeicher bleibt der Spielstand');
    await go(play(state, 'S20', env).state);
    await go(fix(state, (d) => d.remove(liveDarts(state)[0].id), env));
    eq(await counts(db), rest, 'einziger Dart per Korrektur entfernt');
  });

  dbTest('E11: Zwischenstände übersprungen (zurück bis null und neu geworfen, dann erst gespeichert): keine Reste', async (db) => {
    const env = makeEnv();
    const first = play(newMatch(env), 'T20 T19 S5 S1', env).state;
    await saveMatch(db, first);
    const next = play(back(first, env, 4), 'S7', env).state;
    await saveMatch(db, next, first);
    await sameInDatabase(db, next, 'Neuanfang');
    eq(await counts(db), [1, 1, 1, 1, 0]);
    // Ohne Kenntnis des gespeicherten Stands ebenso
    const again = play(back(next, env), 'S8', env).state;
    await saveMatch(db, again);
    await sameInDatabase(db, again, 'ohne previous');
    eq(await counts(db), [1, 1, 1, 1, 0], 'ohne previous');
  });

  dbTest('Nur Geändertes wird geschrieben; ohne Änderung gar nichts', async (db) => {
    const env = makeEnv();
    const state = play(newMatch(env), 'T20 S5', env).state;
    eq(await saveMatch(db, state), { stored: true, written: 5 }, 'erstes Mal: alles');
    eq(await saveMatch(db, state, state), { stored: true, written: 0 }, 'unverändert');
    const next = play(state, 'S1', env).state;
    eq((await saveMatch(db, next, state)).written, 2, 'dritter Dart: Dart und Aufnahme');
    await sameInDatabase(db, next, 'Stand');
  });

  dbTest('Nachgerückte Darts (E16) stehen nach dem Laden vollständig im Protokoll', async (db) => {
    const env = makeEnv();
    const base = play(newMatch(env), 'T20 T20 T20 T20 T20', env).state;
    await saveMatch(db, base);
    const state = fix(base, (d) => d.insert(base.darts[2].turnId, 3, 'S5'), env);
    await saveMatch(db, state, base);
    const { match } = await sameInDatabase(db, state, 'Korrektur');
    const moves = match.revisions.filter((r) => r.kind === 'moved');
    eq(moves.map((r) => [r.before.playerId === r.after.playerId, r.before.indexInTurn, r.after.indexInTurn, r.causedBy.length, typeof r.changedAt]).sort(), [[false, 3, 1, 1, 'string'], [true, 1, 2, 1, 'string'], [true, 2, 3, 1, 'string']]);
  });

  dbTest('Abgebrochene Transaktion: Der alte Stand bleibt vollständig, ein neuer Versuch gelingt', async (db) => {
    const env = makeEnv();
    const base = play(newMatch(env), 'T20 T20 T20 T20 T20', env).state;
    await saveMatch(db, base);
    const before = JSON.stringify(await dump(db));
    const state = fix(base, (d) => d.insert(base.darts[2].turnId, 3, 'S5'), env);
    // Der letzte Datensatz lässt sich nicht speichern, alle davor schon
    const broken = { ...state, revisions: [...state.revisions, { id: 'kaputt', changedAt: '9999', sessionId: state.session.id, kaputt: () => {} }] };
    ok(await saveMatch(db, broken, base).then(() => false, () => true), 'Fehler kommt an');
    eq(JSON.stringify(await dump(db)), before, 'Bestand');
    await saveMatch(db, state, base);
    await sameInDatabase(db, state, 'neuer Versuch');
    const failing = { ...db, write: () => Promise.reject(new StorageError('full')) };
    eq(await saveMatch(failing, state).catch((err) => err.code), 'full', 'Speicherfehler kommt unverändert an');
  });

  dbTest('Falsch berechnete Werte: Es gilt die Rechnung aus den Darts, gemeldet und erst beim nächsten Speichern berichtigt', async (db) => {
    const env = makeEnv();
    const state = playLeg(newMatch(env), A, env).state;
    await saveMatch(db, state);
    const turn = { ...state.turns[0], points: 7, restAfter: 1 };
    const session = { ...state.session, status: 'running', result: null };
    await db.write(['turns', 'sessions'], (t) => (t('turns').put(turn), t('sessions').put(session)));
    const loaded = await loadMatch(db, state.session.id);
    eq([loaded.ok, loaded.recalculated.map((r) => r.table).sort()], [true, ['sessions', 'turns']]);
    const values = (m) => [m.session.status, m.session.result, m.turns.map((t) => [t.points, t.restAfter])];
    eq(values(loaded.match), values(state), 'richtig gerechnet');
    eq(await db.read(['turns'], (t) => t('turns').get(turn.id)), turn, 'Laden schreibt nichts');
    eq((await saveMatch(db, loaded.match, loaded.stored)).written, 2, 'berichtigt');
    eq((await loadMatch(db, state.session.id)).recalculated, [], 'danach stimmig');
  });

  dbTest('Beschädigtes Spiel: gemeldet mit Grund, unverändert in der Datenbank, andere Spiele laden normal', async (db) => {
    const env = makeEnv();
    const [bad, good] = [play(newMatch(env), 'T20 S5 S1 T19', env).state, play(newMatch(env), 'S20', env).state];
    await saveMatch(db, bad);
    await saveMatch(db, good);
    await db.write(['darts'], (t) => t('darts').delete(bad.darts[1].id));
    const before = JSON.stringify(await dump(db));
    const loaded = await loadMatch(db, bad.session.id);
    eq([loaded.ok, loaded.reason, loaded.problems[0].reason, 'match' in loaded], [false, 'invalid', 'missingDart', false]);
    eq(loaded.stored.darts.length, 3, 'vorhandene Datensätze bleiben greifbar');
    eq(JSON.stringify(await dump(db)), before, 'Bestand');
    await sameInDatabase(db, good, 'anderes Spiel');
    await db.write(['sessions'], (t) => t('sessions').delete(bad.session.id));
    eq((await loadMatch(db, bad.session.id)).reason, 'invalid', 'Session fehlt, Reste sind noch da');
    eq(await loadMatch(db, 'gibtsnicht'), { ok: false, reason: 'notFound' });
  });

  dbTest('Langes Match mit über 400 Darts: vollständig gespeichert und geladen, ein weiterer Dart schreibt höchstens vier Datensätze', async (db) => {
    const env = makeEnv();
    let state = play(newMatch(env, { format: bestOf(3) }), Array(420).fill('MISS'), env).state;
    await saveMatch(db, state);
    await sameInDatabase(db, state, '420 Darts');
    const next = play(state, 'S1', env).state;
    ok((await saveMatch(db, next, state)).written <= 4, 'Datensätze');
    state = next;
    await sameInDatabase(db, state, '421 Darts');
  });
});
