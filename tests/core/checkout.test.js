/* Checkout-Tabelle und Vorschlag innerhalb einer Aufnahme (Konzept 4.5). */
import { CHECKOUT_ENTRIES, getRoute, isValidRoute, suggestRoute } from '../../js/core/checkout.js';
import { ALL_SEGMENTS, parseSegment, points } from '../../js/core/segments.js';
import { evaluateTurn } from '../../js/core/x01.js';
import { eq, ok, suite, test } from './harness.js';

/** Alle mit n Darts checkbaren Reste, durch vollständiges Ausprobieren bestimmt. */
function finishable(n) {
  const doubles = ALL_SEGMENTS.filter((c) => parseSegment(c).isDouble).map(points);
  const all = [...new Set(ALL_SEGMENTS.map(points))];
  let rests = new Set(doubles);
  for (let i = 1; i < n; i++) rests = new Set([...rests].flatMap((r) => all.map((p) => r + p)));
  return [...rests].sort((a, b) => a - b);
}

suite('Checkout-Tabelle', () => {
  test('Alle 285 Einträge: Summe stimmt, letztes Feld ist ein Double, passt in die Darts, ergibt im Spiel einen Checkout', () => {
    eq(CHECKOUT_ENTRIES.length, 285);
    for (const { rest, darts, route } of CHECKOUT_ENTRIES) {
      ok(isValidRoute(route, rest, darts), `Rest ${rest} mit ${darts} Darts: ${route.join(' ')}`);
      eq(evaluateTurn(rest, route).status, 'checkout', `Rest ${rest}`);
    }
  });
  test('Vollständig: genau die checkbaren Reste haben einen Weg (162 / 102 / 21), alle anderen keinen', () => {
    for (const [darts, count] of [[3, 162], [2, 102], [1, 21]]) {
      const want = finishable(darts);
      eq(want.length, count, `${darts} Darts`);
      const got = [];
      for (let rest = -5; rest <= 501; rest++) if (getRoute(rest, darts).length) got.push(rest);
      eq(got, want, `${darts} Darts`);
    }
    for (const r of [169, 168, 166, 165, 163, 162, 159, 171, 1, 0]) eq(getRoute(r), []);
    eq([getRoute(40, 0), getRoute(40, 4)], [[], []]);
  });
  test('Von Lukas bestätigte Fassung: geänderte und ausgewählte Wege', () => {
    const want = {
      3: { 170: 'T20 T20 BULLSEYE', 130: 'T20 S20 BULLSEYE', 125: 'BULL T20 D20', 110: 'T20 S18 D16', 107: 'T19 S18 D16', 104: 'T18 S18 D16', 101: 'T17 S10 D20', 100: 'T20 D20', 61: 'BULL D18', 50: 'S10 D20', 32: 'D16', 3: 'S1 D1' },
      2: { 110: 'T20 BULLSEYE', 107: 'T19 BULLSEYE', 104: 'T18 BULLSEYE', 101: 'T17 BULLSEYE', 100: 'T20 D20', 50: 'S10 D20' },
      1: { 50: 'BULLSEYE', 40: 'D20', 2: 'D1' },
    };
    for (const [darts, list] of Object.entries(want)) for (const [rest, way] of Object.entries(list)) eq(getRoute(Number(rest), Number(darts)).join(' '), way, `Rest ${rest}, ${darts} Darts`);
  });
  test('Ungültige Wege werden erkannt; die Tabelle ist von außen nicht veränderbar', () => {
    eq([isValidRoute(['T20', 'S20'], 80), isValidRoute(['T20', 'D20'], 101), isValidRoute(['S10', 'D20'], 50, 1), isValidRoute([], 0), isValidRoute(['X', 'D20'], 40)], [false, false, false, false, false]);
    getRoute(40)[0] = 'X';
    eq(getRoute(40), ['D20']);
  });
});

suite('Checkout-Vorschlag in der Aufnahme', () => {
  test('Exakt das vorgeschlagene Feld getroffen: bisheriger Weg bleibt, bei jedem Rest bis zum Checkout', () => {
    for (const { rest, route } of CHECKOUT_ENTRIES.filter((e) => e.darts === 3)) {
      for (let i = 0; i <= route.length; i++) eq(suggestRoute(rest, route.slice(0, i)), route.slice(i), `Rest ${rest} nach ${i} Darts`);
    }
  });
  test('Jeder andere Treffer: neuer Weg aus neuem Rest und verbleibenden Darts (alle Reste, alle 63 Treffer)', () => {
    let n = 0;
    for (let rest = 2; rest <= 230; rest++) {
      const first = getRoute(rest);
      for (const code of ALL_SEGMENTS) {
        if (code === first[0]) continue;
        eq(suggestRoute(rest, [code]), getRoute(rest - points(code), 2), `Rest ${rest}, ${code}`);
        n++;
      }
    }
    ok(n > 14000);
  });
  test('Gleiche Punktzahl, anderes Feld: es wird trotzdem neu nachgeschlagen', () => {
    // Eigene kleine Tabelle, in der man den Unterschied sieht
    const calls = [];
    const lookup = (rest, darts) => {
      calls.push([rest, darts]);
      return { '60/3': ['S20', 'S8', 'D16'], '40/2': ['D20'] }[`${rest}/${darts}`] ?? [];
    };
    eq(suggestRoute(60, ['S20'], lookup), ['S8', 'D16'], 'exaktes Feld');
    eq(calls, [[60, 3]]);
    eq(suggestRoute(60, ['D10'], lookup), ['D20'], 'gleiche Punktzahl');
    eq(calls.slice(1), [[60, 3], [40, 2]]);
  });
  test('Beispiele: 170 über T20 bleibt, 121 mit S20 wechselt, Miss bei 50, nach Bust kein Vorschlag', () => {
    eq(suggestRoute(170, ['T20']), ['T20', 'BULLSEYE']);
    eq(suggestRoute(121, ['S20']), getRoute(101, 2));
    eq(suggestRoute(50, ['MISS']), ['S10', 'D20']);
    eq(suggestRoute(50, ['MISS', 'MISS']), ['BULLSEYE']);
    eq(suggestRoute(180, ['T20']), getRoute(120, 2));
    eq(suggestRoute(20, ['T20']), []);
  });
});
