/* Korrektur im laufenden Spiel: Entwurf, Vorschau, Nachrücken und Übernahme (js/state/correction.js, js/state/match.js). */
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { replay } from '../../js/core/x01.js';
import { createMatchStore } from '../../js/state/match.js';
import { bestOf, deepFreeze, eq, essence, fixed, liveDarts, makeEnv, ok, random, randomDart, suite, test } from '../core/harness.js';

const LEG_301 = 'T20 T20 T20 MISS MISS MISS T20 T7 D20';

/** Neues Spiel mit geworfenen Darts; ">" startet das nächste Leg. */
function game(codes = '', { startScore = 301, players = 2, format = fixed(1), first = 0 } = {}) {
  const store = createMatchStore(makeEnv());
  store.start({ startScore, players, format, first });
  more(store, codes);
  return store;
}
function more(store, codes) {
  for (const code of codes.split(' ').filter(Boolean)) {
    const event = code === '>' ? store.startNextLeg() : store.throwDart(code);
    if (event.type === 'rejected') throw new Error(`${code} abgelehnt: ${event.reason}`);
  }
  deepFreeze(store.getMatch());
}

/** Dart an Stelle n (ab 0) der gesamten Wurffolge. */
const dartAt = (store, n) => liveDarts(store.getMatch())[n];
const code = (store) => liveDarts(store.getMatch()).map((d) => d.segmentKey).join(' ');

const FIXES = {
  /** Vergessener Dart vor dem Dart an Stelle n. */
  insert: (store, draft, n, segment) => draft.insert(dartAt(store, n).turnId, dartAt(store, n).indexInTurn, segment),
  remove: (store, draft, n) => draft.remove(dartAt(store, n).id),
  change: (store, draft, n, segment) => draft.change(dartAt(store, n).id, segment),
};

/** Korrigiert, prüft die Vorschau und übernimmt. Das Spiel darf sich davor nicht ändern. */
function correct(store, kind, n, segment) {
  const base = store.getMatch();
  const copy = JSON.stringify(base);
  const draft = store.startCorrection();
  eq(FIXES[kind](store, draft, n, segment).ok, true, 'Änderung angenommen');
  const preview = draft.preview();
  ok(store.getMatch() === base && JSON.stringify(base) === copy, 'Vorschau hat das Spiel geändert');
  if (preview.canApply) {
    eq(store.applyCorrection(draft).type, 'corrected', 'Übernahme');
    checkRecords(base, store.getMatch(), kind);
    checkPreview(base, store.getMatch(), preview);
  } else {
    eq(store.applyCorrection(draft).type, 'rejected', 'Übernahme trotz Widerspruch');
    ok(store.getMatch() === base && JSON.stringify(base) === copy, 'Widerspruch hat das Spiel geändert');
  }
  deepFreeze(store.getMatch());
  return preview;
}

/** Kein Dart fehlt oder ist doppelt; IDs, Zeitstempel, Treffer und Protokoll stimmen. */
function checkRecords(before, after, kind) {
  const now = new Map(after.darts.map((d) => [d.id, d]));
  eq(now.size, after.darts.length, 'IDs eindeutig');
  const news = after.revisions.slice(before.revisions.length);
  const fixes = news.filter((r) => r.kind !== 'moved');
  eq(fixes.map((r) => [r.kind, r.reason]), [[{ insert: 'inserted', remove: 'removed', change: 'changed' }[kind], 'correction']], 'genau ein Eintrag für die Korrektur selbst');
  checkMoves(before, after, news);
  const { dartId } = fixes[0];
  for (const old of before.darts) {
    const d = now.get(old.id);
    ok(d, `Dart ${old.id} fehlt`);
    eq(d.createdAt, old.createdAt, 'Zeitstempel');
    if (old.id === dartId) continue;
    eq([d.segmentKey, d.deletedAt, d.corrected], [old.segmentKey, old.deletedAt, old.corrected], 'übriger Dart unverändert');
  }
  eq(after.darts.length - before.darts.length, kind === 'insert' ? 1 : 0, 'Anzahl der Darts');
  if (kind === 'insert') ok(!before.darts.some((d) => d.id === dartId), 'neue ID');
  eq(liveDarts(after).filter((d) => d.id !== dartId).map((d) => d.id), liveDarts(before).filter((d) => d.id !== dartId).map((d) => d.id), 'Reihenfolge');
  for (const t of before.turns.filter((x) => !x.deletedAt)) ok(after.turns.some((x) => x.id === t.id && x.createdAt === t.createdAt), 'Aufnahme behält ID und Zeit');
  for (const d of liveDarts(after)) {
    const turn = after.turns.find((t) => t.id === d.turnId);
    eq([d.playerId, d.legId, turn.deletedAt], [turn.playerId, turn.legId, null], 'Dart passt zur Aufnahme');
  }
}

const place = (d) => ({ playerId: d.playerId, turnId: d.turnId, indexInTurn: d.indexInTurn });

/** E16: genau ein Eintrag je Dart mit anderem Spieler, anderer Aufnahme oder anderer Position, keiner für die übrigen. */
function checkMoves(before, after, news) {
  const old = new Map(before.darts.map((d) => [d.id, JSON.stringify(place(d))]));
  const want = after.darts.filter((d) => !d.deletedAt && old.has(d.id) && old.get(d.id) !== JSON.stringify(place(d)));
  const moves = news.filter((r) => r.kind === 'moved');
  const line = (id, a, b) => [id, JSON.stringify(a), JSON.stringify(b)].join(' > ');
  eq(moves.map((r) => line(r.dartId, r.before, r.after)).sort(), want.map((d) => line(d.id, JSON.parse(old.get(d.id)), place(d))).sort(), 'nachgerückte Darts im Protokoll');
  const causes = news.filter((r) => r.kind !== 'moved');
  for (const r of moves) eq([r.reason, r.changedAt, r.sessionId, r.causedBy], ['correction', causes[0].changedAt, after.session.id, causes.map((c) => c.id)], 'Grund, Zeitpunkt und Auslöser');
  eq(new Set(after.revisions.map((r) => r.id)).size, after.revisions.length, 'IDs im Protokoll eindeutig');
}

/** Die Vorschau nennt genau die Aufnahmen,die sich wirklich ändern, mit den Werten des Kerns. */
function checkPreview(before, after, preview) {
  const rows = (match) =>
    new Map(replay(match).legs.flatMap((l) => l.turns).map((t) => [`${t.legNumber}/${t.number}`, JSON.stringify([t.darts.map((d) => d.segmentKey), t.points, t.restAfter, t.status])]));
  const [a, b] = [rows(before), rows(after)];
  const changed = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
  const players = before.session.players.length;
  const shown = preview.rows.map((r) => `${r.legNumber}/${(r.round - 1) * players + 1}`);
  eq(shown.length, changed.length, 'Zahl der geänderten Aufnahmen');
  preview.rows.forEach((r) => {
    if (r.after) ok([...b.values()].includes(JSON.stringify([r.after.darts, r.after.points, r.after.rest, r.after.bust ? 'bust' : r.after.checkout ? 'checkout' : r.after.open ? 'open' : 'complete'])), 'nachher wie im Spiel');
  });
  const core = replay(after);
  const ids = after.session.players.map((p) => p.playerId);
  eq([preview.after.phase, preview.after.legsWon, preview.after.active], [core.phase, ids.map((id) => core.legsWon[id]), core.activePlayerId === null ? null : ids.indexOf(core.activePlayerId)], 'Stand danach');
}

const issues = (preview) => preview.issues.map((i) => i.type);

suite('Korrektur: Nachrücken', () => {
  test('Vergessenen Dart ergänzen an Stelle 1, 2 und 3: Folgende Darts rücken über Aufnahmen und Spieler nach', () => {
    const right = 'S1 T20 S5 T19 S19 S7 T20 T20 S3 D16'.split(' ');
    for (const missing of [0, 1, 2, 3, 4, 5, 6]) {
      const store = game(right.filter((_, i) => i !== missing).join(' '));
      const p = correct(store, 'insert', missing, right[missing]);
      eq([p.canApply, p.shifted], [true, true], `Dart ${missing + 1}`);
      eq(essence(store.getMatch()), essence(game(right.join(' ')).getMatch()), `Dart ${missing + 1}: wie das richtige Spiel`);
    }
  });

  test('Beispiel aus dem Plan: T20 T20, S5 vergessen, der T20 des Gastes wandert zurück', () => {
    const store = game('T20 T20 T20 T20 T20', { startScore: 501 });
    const p = correct(store, 'insert', 2, 'S5');
    const core = replay(store.getMatch());
    const guest = store.getMatch().session.players[1].playerId;
    eq([core.rests['player-1'], core.rests[guest], core.activePlayerId], [376, 321, 'player-1'], 'Rest und am Zug');
    eq(p.rows.map((r) => [r.player, r.round, r.before.darts.join(' '), r.after.darts.join(' ')]), [[0, 1, 'T20 T20 T20', 'T20 T20 S5'], [1, 1, 'T20 T20', 'T20 T20 T20']], 'Vorschau');
    const moves = store.getMatch().revisions.filter((r) => r.kind === 'moved');
    eq(moves.map((r) => [r.before.playerId, r.before.indexInTurn, r.after.playerId, r.after.indexInTurn]), [['player-1', 3, guest, 1], [guest, 1, guest, 2], [guest, 2, guest, 3]], 'Protokoll');
  });

  test('Protokoll (E16): kein Eintrag ohne neue Zuordnung, einer bei neuer Position in derselben Aufnahme, Auslöser nur aus der eigenen Korrektur', () => {
    const store = game('T20 S5 S1 T19 S7');
    correct(store, 'change', 0, 'S20'); // ändert nur den Rest
    eq(store.getMatch().revisions.map((r) => r.kind), ['changed'], 'nur der Treffer');
    correct(store, 'remove', 3); // der zweite Dart der offenen Aufnahme steht danach an Stelle 1
    const [, removed, moved] = store.getMatch().revisions;
    eq([removed.kind, moved.kind, moved.before.indexInTurn, moved.after.indexInTurn, moved.before.turnId === moved.after.turnId], ['removed', 'moved', 2, 1, true], 'neue Position');
    eq(moved.causedBy, [removed.id], 'Auslöser');
    store.undo();
    eq(store.getMatch().revisions.slice(3).map((r) => [r.kind, r.reason]), [['removed', 'undo']], 'Rückgängig danach');
  });

  test('Zu viel erfassten Dart entfernen: Folgende Darts rücken vor, leere Aufnahme fällt weg', () => {
    const right = 'T20 S5 S1 T19 S19 S7 T20'.split(' ');
    for (const twice of [0, 1, 2, 3, 4, 5]) {
      const store = game(right.flatMap((c, i) => (i === twice ? [c, c] : [c])).join(' '));
      const p = correct(store, 'remove', twice + 1);
      eq([p.canApply, p.shifted], [true, twice < 5], `Dart ${twice + 1}`); // Dart 6 steht in der letzten Aufnahme
      eq(essence(store.getMatch()), essence(game(right.join(' ')).getMatch()), `Dart ${twice + 1}: wie das richtige Spiel`);
    }
    const store = game('T20 S5 S1 S1');
    const p = correct(store, 'remove', 3);
    eq([p.shifted, p.rows.at(-1).after, replay(store.getMatch()).leg.turns.length], [false, null, 1], 'letzte Aufnahme entfällt ohne Nachrücken');
  });

  test('Falschen Treffer korrigieren: Bust entsteht oder verschwindet, die folgenden Darts rücken nach', () => {
    const start = 'T20 T20 T20 MISS MISS MISS'; // Du 121
    // S20 statt T20 erfasst: Der zweite T20 wirft in Wahrheit zu Rest 1, die nächsten Darts gehören dem Gast
    let store = game(`${start} S20 T20 S5 S7 S8`);
    let p = correct(store, 'change', 6, 'T20');
    eq([p.shifted, replay(store.getMatch()).leg.turns.map((t) => [t.status, t.darts.length])], [true, [['complete', 3], ['complete', 3], ['bust', 2], ['complete', 3]]], 'Bust entsteht');
    // Umgekehrt: Der erfasste Bust war keiner, der nächste Dart gehört noch zur Aufnahme
    store = game(`${start} T20 T20 S5 S7 S8 S9`);
    p = correct(store, 'change', 6, 'S20');
    eq([p.shifted, essence(store.getMatch())], [true, essence(game(`${start} S20 T20 S5 S7 S8 S9`).getMatch())], 'Bust verschwindet');
  });

  test('Bust und Checkout durch Nachrücken: Aufnahmen enden früher, Leg und Match werden gewonnen', () => {
    // Du: 121 nach 180. T20 vergessen, danach T7 D20: mit dem T20 ist es der Checkout
    for (const [format, phase] of [[fixed(2), 'legFinished'], [fixed(1), 'matchFinished']]) {
      const store = game('T20 T20 T20 MISS MISS MISS T7 D20', { format });
      const p = correct(store, 'insert', 6, 'T20');
      eq([p.canApply, p.after.phase, p.after.legsWon, store.getView().phase], [true, phase, [1, 0], phase], 'Checkout');
    }
    // Vor dem Checkout-Dart fehlte ein Dart: Die Aufnahme davor läuft anders, der Checkout fällt in dieselbe Aufnahme
    let store = game('T20 T20 T20 MISS MISS T20 T7 D20 S1 S1 S1', { players: 2 });
    let p = correct(store, 'insert', 5, 'MISS');
    eq([p.canApply, issues(p)], [false, ['turnAfterLegEnd']], 'nach dem Checkout stehen noch Darts: gesperrt');
    store = game('T20 T20 T20 MISS MISS MISS T20 S20 S20 MISS MISS');
    p = correct(store, 'insert', 6, 'T20');
    eq([p.shifted, replay(store.getMatch()).leg.turns.at(2).status, replay(store.getMatch()).leg.turns.at(2).darts.length], [true, 'bust', 2], 'Bust durch Nachrücken');
  });

  test('Letztes Leg eines Matches: frühere Legs bleiben unverändert', () => {
    const store = game(`${LEG_301} > T20 T20 S5 T19 S1 S1`, { format: bestOf(3) });
    const first = JSON.stringify(replay(store.getMatch()).legs[0]);
    const p = correct(store, 'insert', 9, 'S20');
    eq([p.shifted, p.rows.every((r) => r.legNumber === 2)], [true, true], 'nur Leg 2');
    const core = replay(store.getMatch());
    eq([JSON.stringify(core.legs[0]) === first, core.legs[1].turns.map((t) => t.darts.map((d) => d.segmentKey).join(' '))], [true, ['S20 T20 T20', 'S5 T19 S1', 'S1']], 'Legs');
  });

  test('Nach dem Leg-Ende geht Nachrücken, solange das nächste Leg nicht gestartet ist', () => {
    const right = 'T20 T20 T20 S1 S1 S1 T20 T7 D20';
    for (const [kind, recorded, n, segment] of [
      ['remove', 'T20 T20 T20 S1 S1 S1 S1 T20 T20', 6],
      ['insert', 'T20 T20 T20 S1 S1 T20 T7 D20', 5, 'S1'],
      ['change', 'T20 T20 T20 S1 S1 S1 T20 T7 D10', 8, 'D20'],
    ]) {
      const store = game(recorded, { format: fixed(2) });
      const p = correct(store, kind, n, segment);
      eq(p.canApply, true, kind);
      if (kind !== 'remove') eq(essence(store.getMatch()), essence(game(right, { format: fixed(2) }).getMatch()), `${kind}: Leg gewonnen`);
    }
    // Leg ist beendet, dann korrigiert: Der Gewinn bleibt oder das Leg läuft weiter
    let store = game(right, { format: fixed(2) });
    eq(store.getView().phase, 'legFinished', 'Leg-Ende');
    let p = correct(store, 'insert', 3, 'S5');
    eq([p.canApply, p.shifted, p.after.phase, p.reopenedLeg], [true, true, 'playing', 1], 'Leg wieder offen');
    store = game(right, { format: fixed(2) });
    p = correct(store, 'remove', 4);
    eq([p.shifted, p.after.phase, store.getView().phase], [true, 'playing', 'playing'], 'Entfernen öffnet das Leg');
    // Der Sieg bleibt: Vor dem Checkout fehlte ein Miss in der eigenen Aufnahme
    store = game('T20 T20 T20 MISS MISS MISS T20 S11 S10 MISS MISS MISS D20', { format: fixed(2) });
    p = correct(store, 'insert', 12, 'MISS');
    eq([p.canApply, p.after.phase, p.after.legsWon], [true, 'legFinished', [1, 0]], 'Leg bleibt gewonnen');
  });

  test('Nach Start des nächsten Legs ist Nachrücken gesperrt, mit und ohne Dart; Treffer ohne Folgen bleiben änderbar', () => {
    for (const next of ['>', '> S20', '> T20 T20 T20 S1']) {
      for (const [kind, n, segment] of [['insert', 3, 'S5'], ['remove', 4], ['change', 0, 'S1']]) {
        const p = correct(game(`${LEG_301} ${next}`, { format: fixed(2) }), kind, n, segment);
        const free = kind === 'change' && next === '>'; // Kern: ein leeres nächstes Leg entfällt, das alte läuft weiter
        eq([p.canApply, p.shifted], [free, false], `${next} ${kind}`);
      }
      const store = game(`${LEG_301} ${next}`, { format: fixed(2) });
      eq(correct(store, 'change', 4, 'S19').canApply, true, `${next}: Treffer des Verlierers`);
    }
  });

  test('Beendetes Match: gesperrt, wenn es wieder offen wäre, mit Hinweis; nach Rückgängig möglich', () => {
    for (const [kind, n, segment] of [['insert', 3, 'S5'], ['remove', 4], ['change', 8, 'S20']]) {
      const store = game(LEG_301);
      eq(store.getView().phase, 'matchFinished', 'Matchende');
      const p = correct(store, kind, n, segment);
      eq([p.canApply, issues(p)], [false, ['matchNotFinished']], kind);
    }
    let store = game(LEG_301);
    store.undo();
    deepFreeze(store.getMatch());
    eq(correct(store, 'insert', 3, 'S5').canApply, true, 'nach Rückgängig');
    // Bleibt das Match beendet, geht die Korrektur auch danach
    store = game('T20 T20 T20 MISS MISS MISS T20 S11 S10 MISS MISS MISS D20');
    const p = correct(store, 'insert', 12, 'MISS');
    eq([p.canApply, p.after.result, store.getMatch().session.status], [true, { type: 'win', winner: 0 }, 'finished'], 'bleibt beendet');
  });

  test('IDs und Zeitstempel nach allen drei Korrekturarten; neuer Dart mit neuer ID und Zeit des Nachbarn', () => {
    const codes = 'T20 T20 S5 T19 T18 S1 S20 S20';
    for (const [kind, n, segment] of [['insert', 1, 'S7'], ['remove', 1], ['change', 1, 'S1']]) {
      const store = game(codes);
      const before = store.getMatch();
      correct(store, kind, n, segment); // prüft IDs, Zeiten, Reihenfolge und Protokoll
      const after = store.getMatch();
      const revision = after.revisions.find((r) => r.kind !== 'moved');
      const dart = after.darts.find((d) => d.id === revision.dartId);
      if (kind === 'insert') eq([dart.createdAt, revision.before, revision.after.segmentKey, dart.corrected], [liveDarts(before)[0].createdAt, null, 'S7', true], 'ergänzt');
      if (kind === 'remove') eq([revision.before.segmentKey, revision.after, dart.deletedAt !== null], ['T20', null, true], 'entfernt');
      if (kind === 'change') eq([revision.before.segmentKey, revision.after.segmentKey, dart.corrected], ['T20', 'S1', true], 'geändert');
    }
  });

  for (const kind of ['insert', 'remove', 'change']) {
    test(`250 Zufallsspiele, ${{ insert: 'vergessener Dart', remove: 'Dart zu viel', change: 'falscher Treffer' }[kind]}: danach gleich dem richtigen Spiel`, () => {
      const seen = { fixed: 0, shifted: 0, legs: 0, bust: 0, ended: 0, blocked: 0 };
      for (let seed = 1; seed <= 250; seed++) {
        const rnd = random(90000 + seed);
        const options = { players: seed % 4 ? 2 : 1, format: seed % 4 && seed % 2 ? bestOf(5) : fixed(3), first: seed % 4 ? seed % 2 : 0 };
        const [truth, recorded] = [game('', options), game('', options)];
        const legs = seed % 3; // so viele richtige Legs davor
        for (let i = 0; replay(truth.getMatch()).legs.length <= legs && i < 400; i++) {
          const view = replay(truth.getMatch());
          if (view.phase === 'matchFinished') break;
          const step = view.phase === 'legFinished' ? '>' : randomDart(view, rnd, ALL_SEGMENTS);
          more(truth, step);
          more(recorded, step);
        }
        const offset = liveDarts(truth.getMatch()).length;
        const length = 2 + Math.floor(rnd() * 30);
        const at = Math.floor(rnd() * (length - 1));
        let [segment, usable] = [null, true];
        for (let i = 0; i < length && usable && truth.getView().phase === 'playing'; i++) {
          const thrown = randomDart(replay(truth.getMatch()), rnd, ALL_SEGMENTS);
          truth.throwDart(thrown);
          let typed = [thrown];
          if (i === at) {
            segment = thrown;
            const wrong = ALL_SEGMENTS[Math.floor(rnd() * ALL_SEGMENTS.length)];
            typed = { insert: [], remove: [thrown, thrown], change: [wrong === thrown ? 'MISS' : wrong] }[kind];
          }
          usable = typed.every((c) => recorded.throwDart(c).type !== 'rejected');
        }
        const n = offset + at;
        if (!usable || segment === null || !dartAt(recorded, n) || code(recorded) === code(truth)) continue;
        deepFreeze(recorded.getMatch());
        const p = correct(recorded, kind, n, segment);
        if (!p.canApply) {
          eq([recorded.getMatch().session.status, issues(p)], ['finished', ['matchNotFinished']], `Spiel ${seed}: nur ein beendetes Match darf sperren`);
          seen.blocked++;
          continue;
        }
        eq(essence(recorded.getMatch()), essence(truth.getMatch()), `Spiel ${seed}`);
        seen.fixed++;
        if (p.shifted) seen.shifted++;
        if (offset) seen.legs++;
        if (p.rows.some((r) => r.before?.bust !== r.after?.bust)) seen.bust++;
        if (p.after.phase !== 'playing') seen.ended++;
        // Weiterspielen und Rückgängig nach der Korrektur wie im richtigen Spiel
        for (const store of [truth, recorded]) store.undo();
        eq(essence(recorded.getMatch()), essence(truth.getMatch()), `Spiel ${seed}: Rückgängig danach`);
      }
      ok(seen.fixed > 150 && seen.shifted > 5 && seen.legs > 60 && seen.bust > 5 && seen.ended > 3, `zu wenige Fälle: ${JSON.stringify(seen)}`);
    });
  }
});

suite('Korrektur: Entwurf und Widersprüche', () => {
  test('Korrektur ohne Folgen: nur diese Aufnahme, kein Nachrücken', () => {
    const store = game('T20 S5 S1 T19 S1');
    const p = correct(store, 'change', 1, 'S20');
    eq([p.canApply, p.shifted, p.rows.map((r) => [r.before.points, r.after.points, r.before.rest, r.after.rest])], [true, false, [[66, 81, 235, 220]]], 'Vorschau');
    eq(replay(store.getMatch()).rests['player-1'], 220, 'Rest');
  });

  test('Mehrere Korrekturen in einem Entwurf, auch in verschiedenen Legs; Abbrechen verwirft alle', () => {
    const store = game(`${LEG_301} > T20 T20 S5 T19 S1`, { format: bestOf(3) });
    const base = store.getMatch();
    const draft = store.startCorrection();
    draft.change(dartAt(store, 3).id, 'S3');
    draft.insert(dartAt(store, 9).turnId, 1, 'S20');
    draft.remove(dartAt(store, 12).id);
    eq(draft.getLegs().map((l) => [l.legNumber, l.turns.map((t) => [t.edited, t.darts.length])]), [[2, [[true, 1], [true, 4]]], [1, [[false, 3], [true, 3], [false, 3]]]], 'Liste');
    const p = draft.preview();
    eq([p.canApply, p.shifted], [true, true], 'Vorschau');
    ok(store.getMatch() === base, 'Entwurf hat das Spiel geändert');
    eq(store.startCorrection().preview().changed, false, 'neuer Entwurf ist leer');
    eq(store.applyCorrection(draft).type, 'corrected', 'Übernahme');
    eq([code(store), store.getMatch().revisions.map((r) => r.kind).sort()], ['T20 T20 T20 S3 MISS MISS T20 T7 D20 S20 T20 T20 S5 S1', ['changed', 'inserted', 'moved', 'moved', 'moved', 'removed']], 'Wurffolge und Protokoll');
    checkMoves(base, store.getMatch(), store.getMatch().revisions);
  });

  test('Ergänzen in einem früheren Leg und Nachrücken im letzten im selben Entwurf: Positionen stimmen', () => {
    // Leg 1: Der Bust hat nur zwei Darts, davor wird einer ergänzt
    const store = game('T20 T20 T20 MISS MISS MISS T20 T20 MISS MISS MISS T20 T7 D20 > T20 T20 S5', { format: fixed(2) });
    const draft = store.startCorrection();
    draft.insert(dartAt(store, 6).turnId, 1, 'S1');
    draft.insert(dartAt(store, 14).turnId, 1, 'S20');
    eq([draft.preview().canApply, draft.preview().shifted], [true, true], 'Vorschau');
    store.applyCorrection(draft);
    eq(code(store), 'T20 T20 T20 MISS MISS MISS S1 T20 T20 MISS MISS MISS T20 T7 D20 S20 T20 T20 S5', 'Wurffolge');
  });

  test('Nichts geändert, zurückgeändert oder im Entwurf ergänzt und entfernt: nichts zu übernehmen', () => {
    const store = game('T20 S5');
    const base = store.getMatch();
    const draft = store.startCorrection();
    eq([draft.preview().changed, store.applyCorrection(draft).type], [false, 'rejected'], 'leer');
    draft.change(base.darts[0].id, 'S1');
    draft.change(base.darts[0].id, 'T20');
    draft.insert(base.darts[0].turnId, 3, 'S9');
    draft.remove(draft.getLegs()[0].turns[0].darts[2].id);
    eq([draft.preview().changed, draft.preview().rows, store.applyCorrection(draft).type], [false, [], 'rejected'], 'zurückgeändert');
    ok(store.getMatch() === base, 'Spiel geändert');
  });

  test('Ging das Spiel inzwischen weiter, wird ein alter Entwurf abgelehnt', () => {
    const store = game('T20 S5');
    const draft = store.startCorrection();
    draft.change(store.getMatch().darts[0].id, 'S1');
    store.throwDart('S20');
    const match = store.getMatch();
    eq([store.applyCorrection(draft).type, store.getMatch() === match], ['rejected', true], 'alter Entwurf');
    eq(createMatchStore(makeEnv()).startCorrection(), null, 'ohne Spiel');
  });

  test('Ungültige Angaben werden abgelehnt und ändern den Entwurf nicht', () => {
    const store = game('T20 S5 S1');
    const draft = store.startCorrection();
    const { id, turnId } = store.getMatch().darts[0];
    eq([draft.change(id, 'T21').ok, draft.change('x', 'S1').ok, draft.insert(turnId, 4, 'S1').ok, draft.insert('x', 1, 'S1').ok, draft.remove('x').ok], [false, false, false, false, false], 'abgelehnt');
    eq([draft.preview().changed, draft.getLegs()[0].turns[0].places], [false, [1, 2, 3]], 'Entwurf');
  });

  test('Widersprüche nennen Grund, Aufnahme und Anzahl; weitere Darts im selben Entwurf lösen sie auf', () => {
    const leg2 = { format: fixed(2) };
    const bust = 'T20 T20 T20 MISS MISS MISS T20 T20 MISS MISS MISS';
    const cases = {
      'Checkout entsteht, danach wurde geworfen': [game('T20 T20 T20 MISS MISS MISS T20 T7 S20 MISS'), 'change', 8, 'D20', 'turnAfterLegEnd'],
      'Checkout war falsch, nächstes Leg begonnen': [game(`${LEG_301} > S20`, leg2), 'change', 8, 'S20', 'legNotFinished'],
      'Einfügen in volle Aufnahme eines früheren Legs': [game(`${LEG_301} > S20`, leg2), 'insert', 3, 'S5', 'surplusDarts'],
      'Entfernen in einem früheren Leg': [game(`${LEG_301} > S20`, leg2), 'remove', 3, undefined, 'incompleteTurn'],
    };
    for (const [name, [store, kind, n, segment, type]] of Object.entries(cases)) {
      const p = correct(store, kind, n, segment);
      eq([p.canApply, p.shifted, p.issues[0].type, p.after, p.rows.length], [false, false, type, null, 1], name);
    }
    // Früheres Leg: Der Bust war keiner, der dritte Dart wird im selben Entwurf ergänzt
    const store = game(`${bust} T20 T7 D20 > S20`, leg2);
    const draft = store.startCorrection();
    draft.change(dartAt(store, 7).id, 'S1');
    eq(draft.preview().issues[0], { type: 'incompleteTurn', legNumber: 1, player: 0, round: 2, count: 1 }, 'Es fehlt ein Dart');
    draft.insert(dartAt(store, 6).turnId, 3, 'MISS');
    ok(draft.preview().issues.length > 0 && !draft.preview().issues.some((i) => i.type === 'incompleteTurn'), 'Aufnahme ist vollständig, der spätere Checkout passt nicht mehr');
    draft.change(dartAt(store, 6).id, 'MISS');
    draft.change(dartAt(store, 7).id, 'MISS');
    eq([draft.preview().canApply, store.applyCorrection(draft).type], [true, 'corrected'], 'aufgelöst');
  });

  test('Checkout war falsch und das nächste Leg hat noch keinen Dart: Leg läuft weiter', () => {
    const store = game(`${LEG_301} >`, { format: fixed(2) });
    const p = correct(store, 'change', 8, 'S20');
    eq([p.canApply, p.reopenedLeg, p.after.legsWon, store.getView().legNumber, store.getView().phase], [true, 1, [0, 0], 1, 'playing'], 'Leg 1 offen');
  });

  test('Letzter Dart wird zum Checkout: Leg gewonnen, Average und Dartzahl neu', () => {
    const store = game('T20 T20 T20 MISS MISS MISS T20 T7 S20', { format: fixed(2) });
    correct(store, 'change', 8, 'D20');
    const view = store.getView();
    eq([view.phase, view.players[0].legsWon, view.players[0].rest, view.players[0].darts, view.players[0].average], ['legFinished', 1, 0, 6, 150.5], 'Anzeigewerte');
    eq(store.startNextLeg().type, 'legStarted', 'weiterspielen');
  });
});
