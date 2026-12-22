/* Datensätze (Konzept 6.3 bis 6.5) und erlaubte Spieleinstellungen. */
import { createId, createSession, defaultEnv, isValidFormat, patch } from '../../js/core/model.js';
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { createMatch, throwDart } from '../../js/core/x01.js';
import { A, B, bestOf, eq, fixed, makeEnv, newMatch, newSolo, ok, play, suite, test, throws } from './harness.js';

suite('Datenmodell', () => {
  test('IDs: gültige UUID, auch ohne randomUUID (WLAN ohne HTTPS), 2.000 ohne Wiederholung', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const fallback = { getRandomValues: (a) => globalThis.crypto.getRandomValues(a) };
    const seen = new Set();
    for (let i = 0; i < 1000; i++) for (const id of [createId(), createId(fallback)]) {
      ok(uuid.test(id), id);
      seen.add(id);
    }
    eq(seen.size, 2000);
  });
  test('Dart enthält alle Felder des Konzepts', () => {
    const env = makeEnv();
    const { state } = throwDart(newMatch(env), 'T20', { target: 'T19' }, env);
    const d = state.darts[0];
    for (const key of ['id', 'sessionId', 'legId', 'turnId', 'playerId', 'seq', 'indexInTurn', 'ring', 'number', 'points', 'segmentKey', 'target', 'targetSource', 'inputMethod', 'zone', 'pos', 'source', 'corrected', 'createdAt', 'updatedAt', 'deletedAt', 'deviceId']) ok(key in d, `${key} fehlt`);
    eq([d.ring, d.number, d.points, d.segmentKey, d.target, d.targetSource, d.inputMethod, d.zone, d.pos, d.source, d.corrected, d.deletedAt], ['triple', 20, 60, 'T20', 'T19', 'manual', 'keys', null, null, 'human', false, null]);
  });
  test('Zahl nur bei Single, Double und Triple; ohne Ziel bleibt das Ziel leer', () => {
    const env = makeEnv();
    for (const code of ALL_SEGMENTS) {
      const d = throwDart(newMatch(env), code, {}, env).state.darts[0];
      eq(d.number, /^[SDT]\d/.test(code) ? Number(code.slice(1)) : null, code);
      eq([d.target, d.targetSource], [null, null], code);
    }
  });
  test('Herkunft des Darts wird gespeichert (Mensch oder Computer)', () => {
    const env = makeEnv();
    eq(throwDart(newMatch(env), 'S1', { source: 'computer' }, env).state.darts[0].source, 'computer');
  });
  test('Session hält Startwert, Format, Regeln und ersten Anwurf fest', () => {
    const s = newMatch(makeEnv(), { startScore: 301, format: bestOf(5), firstPlayerId: B }).session;
    eq(s.settings, { startScore: 301, inRule: 'straight', outRule: 'double', format: { type: 'bestOf', legs: 5 }, firstPlayerId: B });
    eq([s.status, s.result, s.endedAt, s.closedAt, s.kind, s.modeKey], ['running', null, null, null, 'match', 'x01']);
  });
  test('Formate: Best of 1/3/5/7 nur zu zweit, Feste Legs 1–10 allein und zu zweit', () => {
    for (let n = -1; n <= 12; n++) {
      eq([isValidFormat(bestOf(n), 2), isValidFormat(bestOf(n), 1)], [[1, 3, 5, 7].includes(n), false], `Best of ${n}`);
      eq([isValidFormat(fixed(n), 2), isValidFormat(fixed(n), 1)], [n >= 1 && n <= 10, n >= 1 && n <= 10], `Feste Legs ${n}`);
    }
    for (const f of [null, {}, fixed(2.5), fixed('3'), { type: 'firstTo', legs: 3 }]) eq(isValidFormat(f, 2), false);
  });
  test('Nicht vorgesehene Einstellungen werden abgelehnt', () => {
    const base = { playerIds: [A, B], format: fixed(1) };
    for (const change of [{ playerIds: [] }, { playerIds: [A, A] }, { playerIds: [A, B, 'c'] }, { playerIds: [A, ''] }, { startScore: 701 }, { format: fixed(0) }, { format: fixed(11) }, { format: bestOf(2) }, { playerIds: [A], format: bestOf(3) }, { firstPlayerId: 'c' }, { inRule: 'double' }, { outRule: 'straight' }]) {
      throws(() => createSession({ ...base, ...change }, makeEnv(), 'x'), JSON.stringify(change));
    }
  });
  test('Änderungszeit ändert sich nur bei echter Änderung', () => {
    const r = { a: 1, o: { x: 1 }, updatedAt: 'alt' };
    ok(patch(r, { a: 1, o: { x: 1 } }, 'neu') === r);
    eq(patch(r, { a: 2 }, 'neu'), { a: 2, o: { x: 1 }, updatedAt: 'neu' });
  });
  test('Reihenfolge und Zuordnung der Darts, Zeitstempel im Spiel', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S1 S2 S3 S4', env);
    eq(state.darts.map((d) => [d.seq, d.indexInTurn]), [[1, 1], [2, 2], [3, 3], [4, 1]]);
    eq(state.turns.map((t) => t.number), [1, 2]);
    ok(state.darts.every((d, i) => i === 0 || d.createdAt > state.darts[i - 1].createdAt));
  });
  test('Funktioniert auch mit echter Uhr und echten IDs', () => {
    const { state } = throwDart(createMatch({ playerIds: [A], format: fixed(1) }, defaultEnv), 'T20');
    ok(state.darts[0].id.length === 36 && !Number.isNaN(Date.parse(state.darts[0].createdAt)));
  });
});
