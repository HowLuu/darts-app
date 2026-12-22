/* Korrektur beliebiger Darts als Entwurf (Konzept 4.3 und 6.5). */
import { ALL_SEGMENTS } from '../../js/core/segments.js';
import { addChange, applyDraft, createDraft, previewDraft } from '../../js/core/correction.js';
import { closeMatch, rebuild, replay, throwDart, undo } from '../../js/core/x01.js';
import { A, B, bestOf, deepFreeze, eq, essence, fixed, liveDarts, makeEnv, newMatch, newSolo, nextLeg, ok, play, playLeg, random, randomDart, suite, test } from './harness.js';

/** Entwurf mit mehreren Änderungen; jede muss angenommen werden. */
function draftWith(state, changes, env) {
  let draft = createDraft(state);
  const ids = [];
  for (const c of changes) {
    const r = addChange(draft, c, env);
    if (!r.ok) throw new Error(`Änderung abgelehnt: ${r.reason}`);
    draft = deepFreeze(r.draft);
    ids.push(r.dartId);
  }
  return { draft, ids };
}
const issueTypes = (p) => [...new Set(p.issues.map((i) => i.type))].sort();
const apply = (state, changes, env) => {
  const r = applyDraft(draftWith(state, changes, env).draft, env);
  if (!r.ok) throw new Error(`nicht übernommen: ${JSON.stringify(r.issues)}`);
  return deepFreeze(r.state);
};
const dartAt = (state, leg, turn, dart) => replay(state).legs[leg - 1].turns[turn - 1].darts[dart - 1];

/** 301: A bustet bei Rest 40 mit dem dritten Dart, B gewinnt danach das Leg mit D20. */
const LEG_B_AFTER_BUST = 'T20 T20 T20 T20 T20 T20 S20 S20 S20 S20 S20 S20 S1 S1 S18 D2 S16 D10';

suite('Korrektur: Folgen für Rest, Bust und Checkout', () => {
  test('Treffer ändern: Rest und spätere Aufnahmen werden neu berechnet, Folgen werden genannt', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'T20 T20 T20 S20 S20 S20 S1', env);
    const { draft } = draftWith(state, [{ type: 'change', dartId: dartAt(state, 1, 1, 2).id, segment: 'S20' }], env);
    const p = previewDraft(draft, env);
    eq([p.changed, p.canApply, p.affectedTurns, p.turnChanges.length], [true, true, 2, 3]);
    eq(p.turnChanges.map((c) => [c.turnNumber, c.edited, c.before.restAfter, c.after.restAfter]), [[1, true, 121, 161], [2, false, 61, 101], [3, false, 60, 100]]);
    const next = applyDraft(draft, env).state;
    eq([replay(next).rests[A], next.turns.map((t) => t.points)], [100, [140, 60, 1]]);
  });
  test('Bust entsteht und verschwindet wieder', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'T20 T20 T20 T20 S1 S20 S20 S5 S5 S2', env);
    const id = dartAt(state, 1, 3, 3).id;
    const bust = apply(state, [{ type: 'change', dartId: id, segment: 'S20' }], env);
    eq(replay(bust).leg.turns.slice(2).map((t) => [t.status, t.restAfter]), [['bust', 40], ['open', 38]]);
    const back = apply(bust, [{ type: 'change', dartId: id, segment: 'S5' }], env);
    eq(essence(back), essence(state));
  });
  test('Bust früher in der Aufnahme: überzählige Darts blockieren, bis sie entfernt sind', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'T20 T20 T20 T20 S1 S20 S20 S5 S5', env);
    const change = { type: 'change', dartId: dartAt(state, 1, 3, 1).id, segment: 'T20' };
    const { draft } = draftWith(state, [change], env);
    const p = previewDraft(draft, env);
    eq([p.canApply, issueTypes(p), p.issues[0].count], [false, ['surplusDarts'], 2]);
    const r = applyDraft(draft, env);
    eq([r.ok, r.state === state], [false, true]);
    const next = apply(state, [change, { type: 'remove', dartId: dartAt(state, 1, 3, 2).id }, { type: 'remove', dartId: dartAt(state, 1, 3, 3).id }], env);
    eq(replay(next).leg.turns.at(-1).status, 'bust');
  });
  test('Checkout entsteht: Spiel ist danach beendet', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'T20 T20 T20 T20 S1 S20 S20 S10 S10', env);
    eq(state.turns.at(-1).bust, true, 'Vorbereitung');
    const next = apply(state, [{ type: 'change', dartId: dartAt(state, 1, 3, 3).id, segment: 'D5' }], env);
    eq([next.session.status, next.session.result.type, next.session.endedAt], ['finished', 'solo', dartAt(state, 1, 3, 3).createdAt]);
  });
  test('Checkout verschwindet: beendetes Spiel bleibt beendet, die Korrektur wird blockiert', () => {
    const env = makeEnv();
    const { state } = playLeg(newMatch(env), A, env);
    const { draft } = draftWith(state, [{ type: 'change', dartId: liveDarts(state).at(-1).id, segment: 'S12' }], env);
    const p = previewDraft(draft, env);
    eq([p.canApply, issueTypes(p)], [false, ['matchNotFinished']]);
    eq(applyDraft(draft, env).state.session.status, 'finished');
  });
  test('Checkout verschwindet in einem früheren Leg: blockiert in beiden Formaten', () => {
    for (const format of [bestOf(3), fixed(3)]) {
      const env = makeEnv();
      const first = playLeg(newMatch(env, { format }), A, env).state;
      const { state } = play(nextLeg(first, env), 'S1', env);
      const { draft } = draftWith(state, [{ type: 'change', dartId: liveDarts(first).at(-1).id, segment: 'S12' }], env);
      eq(issueTypes(previewDraft(draft, env)), ['legNotFinished']);
    }
  });
});

suite('Korrektur: Legsieger ändert sich', () => {
  /** Leg 1 geht an B, weil A bustet. Die Korrektur macht aus dem Bust einen Checkout und entfernt Bs letzte Aufnahme. */
  function legOneToB(format, env) {
    const s = play(newMatch(env, { startScore: 301, format }), 'T20 T20 T20 T20 T20 T20 T20 S1 S20 T20 S1 S20 S20 S10 S20 S20 D10', env);
    ok(s.event.type === 'leg' || s.event.type === 'match', `Vorbereitung: ${s.event.type}`);
    eq(replay(s.state).leg.winnerId, B);
    return s.state;
  }
  function changesToA(state) {
    const last = replay(state).legs[0].turns.at(-1);
    return [{ type: 'change', dartId: dartAt(state, 1, 5, 3).id, segment: 'D5' }, ...last.darts.map((d) => ({ type: 'remove', dartId: d.id }))];
  }
  test('Nur der Checkout ohne Entfernen der Folgeaufnahme wird blockiert', () => {
    const env = makeEnv();
    const state = legOneToB(fixed(2), env);
    const { draft } = draftWith(state, changesToA(state).slice(0, 1), env);
    eq(issueTypes(previewDraft(draft, env)), ['turnAfterLegEnd']);
  });
  test('Laufendes Spiel, beide Formate: Legstand wechselt, spätere Legs bleiben erhalten', () => {
    for (const format of [bestOf(5), fixed(4)]) {
      const env = makeEnv();
      const state = play(nextLeg(legOneToB(format, env), env), 'T20 T20', env).state;
      const { draft } = draftWith(state, changesToA(state), env);
      const p = previewDraft(draft, env);
      eq([p.canApply, p.legsWon.before, p.legsWon.after], [true, { [A]: 0, [B]: 1 }, { [A]: 1, [B]: 0 }]);
      eq(p.legChanges.map((c) => [c.legNumber, c.before, c.after]), [[1, B, A]]);
      const next = applyDraft(draft, env).state;
      eq([replay(next).legs[1].rests, replay(next).activePlayerId], [replay(state).legs[1].rests, B]);
    }
  });
  test('Feste Legs, beendet: aus Unentschieden wird ein Sieg', () => {
    const env = makeEnv();
    const { state } = playLeg(nextLeg(legOneToB(fixed(2), env), env), A, env);
    eq(state.session.result.type, 'draw');
    const next = apply(state, changesToA(state), env);
    eq([next.session.status, next.session.result], ['finished', { type: 'win', winnerId: A, legsWon: { [A]: 2, [B]: 0 } }]);
  });
  test('Best of: Match wäre schon früher zu Ende oder noch offen: blockiert', () => {
    let env = makeEnv();
    let state = playLeg(nextLeg(legOneToB(bestOf(3), env), env), A, env).state;
    state = playLeg(nextLeg(state, env), A, env).state;
    eq(state.session.status, 'finished', 'Vorbereitung');
    eq(issueTypes(previewDraft(draftWith(state, changesToA(state), env).draft, env)), ['legAfterMatchEnd']);
    env = makeEnv();
    state = playLeg(nextLeg(legOneToB(bestOf(3), env), env), B, env).state;
    eq(issueTypes(previewDraft(draftWith(state, changesToA(state), env).draft, env)), ['matchNotFinished']);
  });
});

suite('Korrektur: Entfernen, Einfügen, Ziel, Protokoll', () => {
  test('Entfernen in einer früheren Aufnahme hinterlässt eine Lücke und wird blockiert', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S1 S2 S3 S4', env);
    const p = previewDraft(draftWith(state, [{ type: 'remove', dartId: dartAt(state, 1, 1, 2).id }], env).draft, env);
    eq([p.canApply, p.issues.map((i) => [i.type, i.turnNumber, i.missing])], [false, [['incompleteTurn', 1, 1]]]);
  });
  test('Entfernen und Einfügen: IDs bleiben, nur Nummern ändern sich', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S1 S2 S3 S4', env);
    const [d1, d2, d3, d4] = liveDarts(state);
    const { draft, ids } = draftWith(state, [{ type: 'remove', dartId: d2.id }, { type: 'insert', turnId: d1.turnId, index: 1, segment: 'S20' }], env);
    const next = applyDraft(draft, env).state;
    eq(liveDarts(next).map((d) => [d.id, d.seq, d.indexInTurn, d.segmentKey]), [[ids[1], 1, 1, 'S20'], [d1.id, 2, 2, 'S1'], [d3.id, 3, 3, 'S3'], [d4.id, 4, 1, 'S4']]);
    ok(![d1.id, d2.id, d3.id, d4.id].includes(ids[1]), 'neue ID nicht eindeutig');
    ok(next.darts.find((d) => d.id === d2.id).deletedAt, 'entfernter Dart nicht markiert');
  });
  test('Zeit eines eingefügten Darts: vom vorherigen, sonst vom nächsten; Protokoll mit echter Zeit', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S1 S2', env);
    const [d1, d2] = liveDarts(state);
    for (const [index, source] of [[1, d1], [2, d1], [3, d2]]) {
      const next = apply(state, [{ type: 'insert', turnId: d1.turnId, index, segment: 'S3' }], env);
      const added = next.darts.at(-1);
      eq([added.createdAt, added.indexInTurn, added.corrected], [source.createdAt, index, true], `Position ${index}`);
      ok(next.revisions[0].changedAt > d2.createdAt, 'Protokollzeit');
      eq([next.revisions[0].kind, next.revisions[0].before, next.revisions[0].after.segmentKey], ['inserted', null, 'S3']);
    }
  });
  test('Einfügen in eine volle Aufnahme: überzähliger Dart blockiert; vierte Position gibt es nicht', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S1 S2 S3', env);
    const turnId = state.turns[0].id;
    eq(issueTypes(previewDraft(draftWith(state, [{ type: 'insert', turnId, index: 1, segment: 'S5' }], env).draft, env)), ['surplusDarts']);
    for (const index of [0, 4, 1.5]) eq(addChange(createDraft(state), { type: 'insert', turnId, index, segment: 'S5' }, env).reason, 'invalidIndex');
  });
  test('Letzte Aufnahme ganz entfernen: Aufnahme verschwindet, Spieler ist wieder dran', () => {
    const env = makeEnv();
    const { state } = play(newMatch(env), 'S1 S2 S3 S4', env);
    const next = apply(state, [{ type: 'remove', dartId: liveDarts(state)[3].id }], env);
    eq([replay(next).leg.turns.length, replay(next).activePlayerId], [1, B]);
  });
  test('Ganze Aufnahme in der Mitte entfernen: Lücke wird genannt und blockiert', () => {
    const env = makeEnv();
    const { state } = play(newMatch(env), 'S1 S1 S1 S2 S2 S2 S3', env);
    const changes = replay(state).leg.turns[1].darts.map((d) => ({ type: 'remove', dartId: d.id }));
    const p = previewDraft(draftWith(state, changes, env).draft, env);
    eq([p.canApply, p.issues.map((i) => [i.type, i.turnNumber, i.missing])], [false, [['incompleteTurn', 2, 3]]]);
  });
  test('Beschädigte Daten: Aufnahme beim falschen Spieler wird erkannt', () => {
    const env = makeEnv();
    const { state } = play(newMatch(env), 'S1 S1 S1 S2', env);
    const broken = { ...state, turns: state.turns.map((t, i) => (i === 1 ? { ...t, playerId: A } : t)) };
    eq(replay(broken).issues.map((i) => [i.type, i.turnNumber]), [['wrongPlayer', 2]]);
  });
  test('Ziel ändern und löschen, wird protokolliert; Punkte bleiben gleich', () => {
    const env = makeEnv();
    const state = deepFreeze(throwDart(newSolo(env), 'S20', { target: 'T20', targetSource: 'training' }, env).state);
    const id = state.darts[0].id;
    const changed = apply(state, [{ type: 'target', dartId: id, target: 'T19' }], env);
    eq([changed.darts[0].target, changed.darts[0].targetSource, changed.darts[0].points], ['T19', 'manual', 20]);
    const cleared = apply(changed, [{ type: 'target', dartId: id, target: null }], env);
    eq([cleared.darts[0].target, cleared.darts[0].targetSource], [null, null]);
    eq(cleared.revisions.map((r) => [r.before.target, r.after.target]), [['T20', 'T19'], ['T19', null]]);
    eq(addChange(createDraft(state), { type: 'target', dartId: id, target: 'MISS' }, env).reason, 'invalidTarget');
  });
  test('Mehrere Änderungen an einem Dart ergeben einen Protokolleintrag', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S1', env);
    const dartId = state.darts[0].id;
    const next = apply(state, [{ type: 'change', dartId, segment: 'S5' }, { type: 'target', dartId, target: 'T5' }, { type: 'change', dartId, segment: 'T5' }], env);
    eq(next.revisions.map((r) => [r.kind, r.reason, r.before.segmentKey, r.after.segmentKey]), [['changed', 'correction', 'S1', 'T5']]);
    eq([next.darts[0].id, next.darts[0].corrected, next.darts[0].createdAt], [dartId, true, state.darts[0].createdAt]);
  });
  test('Zurückgeänderter oder wieder entfernter Dart: keine Änderung, nichts zu übernehmen', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S1', env);
    const dartId = state.darts[0].id;
    const a = draftWith(state, [{ type: 'change', dartId, segment: 'S5' }, { type: 'change', dartId, segment: 'S1' }], env).draft;
    let { draft, ids } = draftWith(state, [{ type: 'insert', turnId: state.turns[0].id, index: 2, segment: 'S5' }], env);
    draft = addChange(draft, { type: 'remove', dartId: ids[0] }, env).draft;
    for (const d of [a, draft]) {
      eq([previewDraft(d, env).changed, previewDraft(d, env).canApply], [false, false]);
      ok(applyDraft(d, env).state === state);
    }
  });
  test('Abbrechen: Entwurf und Vorschau verändern das Spiel nicht', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'T20 T20 T20', env);
    const copy = JSON.stringify(state);
    previewDraft(draftWith(state, [{ type: 'change', dartId: state.darts[0].id, segment: 'S1' }], env).draft, env);
    eq(JSON.stringify(state), copy);
  });
  test('Unbekannte Darts, Aufnahmen, Treffer und Änderungsarten werden abgelehnt', () => {
    const env = makeEnv();
    const { state } = play(newSolo(env), 'S1 S2', env);
    const back = undo(state, env).state;
    const d = createDraft(back);
    const id = back.darts[0].id;
    const reason = (c) => addChange(d, c, env).reason;
    eq(reason({ type: 'change', dartId: 'x', segment: 'S1' }), 'unknownDart');
    eq(reason({ type: 'change', dartId: back.darts[1].id, segment: 'S1' }), 'unknownDart', 'per Undo entfernt');
    eq(reason({ type: 'change', dartId: id, segment: 'S25' }), 'invalidSegment');
    eq(reason({ type: 'insert', turnId: 'x', index: 1, segment: 'S1' }), 'unknownTurn');
    eq(reason({ type: 'insert', turnId: back.turns[0].id, index: 1, segment: 'S99' }), 'invalidSegment');
    eq(reason({ type: 'anders', dartId: id }), 'unknownChange');
  });
  test('Auch nach dem Schließen korrigierbar; das Spiel bleibt geschlossen', () => {
    const env = makeEnv();
    const state = deepFreeze(closeMatch(playLeg(newMatch(env), A, env).state, env).state);
    const next = apply(state, [{ type: 'change', dartId: dartAt(state, 1, 2, 1).id, segment: 'S20' }], env);
    eq([next.session.status, next.session.closedAt, replay(next).rests[B]], ['finished', state.session.closedAt, replay(state).rests[B] - 19]);
  });
  test('200 zufällige Korrekturen: übernommen = vollständige Neuberechnung ohne Widerspruch, sonst unverändert', () => {
    let applied = 0;
    let blocked = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const rnd = random(5000 + seed);
      const env = makeEnv();
      let state = newMatch(env, { startScore: 301, format: seed % 2 ? bestOf(3) : fixed(2) });
      for (let i = 0; i < 10 + rnd() * 80 && state.session.status === 'running'; i++) {
        if (replay(state).phase === 'legFinished') state = nextLeg(state, env);
        state = deepFreeze(throwDart(state, randomDart(replay(state), rnd, ALL_SEGMENTS), {}, env).state);
      }
      const list = liveDarts(state);
      const dart = list[Math.floor(rnd() * list.length)];
      const change = rnd() < 0.8 ? { type: 'change', dartId: dart.id, segment: ALL_SEGMENTS[Math.floor(rnd() * 63)] } : { type: 'remove', dartId: dart.id };
      const { draft } = draftWith(state, [change], env);
      const p = previewDraft(draft, env);
      const r = applyDraft(draft, env);
      eq(r.ok, p.canApply);
      if (r.ok) {
        applied++;
        eq(replay(r.state).issues, []);
        eq(rebuild(r.state, 'später'), r.state);
        eq(r.state.darts.map((d) => d.id), state.darts.map((d) => d.id), 'IDs');
        eq(r.state.revisions.length, state.revisions.length + 1);
      } else {
        blocked++;
        ok(r.state === state);
      }
    }
    ok(applied >= 40 && blocked >= 40, `übernommen ${applied}, blockiert ${blocked}`);
  });
});
