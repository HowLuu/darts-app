/* Checkout-Tabelle und Vorschlag innerhalb einer Aufnahme (Konzept 4.5). */
import { CHECKOUT_ENTRIES, getRoute, isValidRoute, suggestRoute, suggestSetup } from '../../js/core/checkout.js';
import { PREFERRED_ROUTES, SPECIAL_ROUTES, STANDARD_ROUTES } from '../../js/core/checkout-table.js';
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
  test('Bevorzugt: 119 über T19 T10 D16 und 74 über T14 D16; alle anderen Wege stehen unverändert in der Standardliste', () => {
    eq([getRoute(119), getRoute(119, 2), getRoute(74), getRoute(74, 2), getRoute(74, 1)], [['T19', 'T10', 'D16'], [], ['T14', 'D16'], ['T14', 'D16'], []]);
    eq(PREFERRED_ROUTES.map(([rest]) => rest), [119, 74], 'nur diese zwei');
    const standard = new Map(STANDARD_ROUTES);
    for (const { rest, darts, route } of CHECKOUT_ENTRIES) {
      if (rest === 119 || rest === 74) continue;
      const own = new Map(SPECIAL_ROUTES[darts] ?? []).get(rest);
      eq(route.join(' '), own ?? standard.get(rest), `Rest ${rest}, ${darts} Darts`);
    }
    // Innerhalb der Aufnahme: Weg bleibt bei exaktem Treffer, sonst neu
    eq([suggestRoute(119, ['T19']), suggestRoute(119, ['T19', 'T10']), suggestRoute(119, ['S19']), suggestRoute(74, ['T14']), suggestRoute(74, ['S14'])], [['T10', 'D16'], ['D16'], ['T20', 'D20'], ['D16'], ['S20', 'D20']]);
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

suite('Setup ohne möglichen Checkout', () => {
  const setup = (rest, darts) => {
    const s = suggestSetup(rest, darts);
    return s && [s.route.join(' '), s.rest, s.finish];
  };
  test('Ein Dart: 94 über T18 auf 40, dann D20, und weitere feste Fälle', () => {
    const want = { 94: ['T18', 40, 'D20'], 74: ['T14', 32, 'D16'], 45: ['S13', 32, 'D16'], 41: ['S9', 32, 'D16'], 3: ['S1', 2, 'D1'], 65: ['BULL', 40, 'D20'], 99: ['T20', 39, null], 110: ['T20', 50, null], 119: ['T19', 62, null], 125: ['T20', 65, null], 169: ['T20', 109, null], 170: ['T20', 110, null] };
    for (const [rest, s] of Object.entries(want)) eq(setup(Number(rest), 1), s, `Rest ${rest}`);
  });
  test('Zwei Darts: beide Felder und das Double danach', () => {
    const want = { 141: ['T17 T18', 36, 'D18'], 119: ['T19 T10', 32, 'D16'], 99: ['T20 S7', 32, 'D16'], 125: ['T20 BULL', 40, 'D20'], 134: ['T20 T14', 32, 'D16'], 160: ['T20 T20', 40, 'D20'], 170: ['T20 T20', 50, null], 169: ['T20 T20', 49, null], 159: ['T20 T20', 39, null] };
    for (const [rest, s] of Object.entries(want)) eq(setup(Number(rest), 2), s, `Rest ${rest}`);
  });
  test('Alle Reste: Setup genau dann, wenn kein Checkout möglich ist; nie Bust, nie Rest 1, danach immer mit drei Darts checkbar', () => {
    let n = 0;
    for (const darts of [1, 2]) {
      const can = new Set(finishable(darts));
      for (let rest = -2; rest <= 200; rest++) {
        const s = suggestSetup(rest, darts);
        eq(s !== null, rest >= 2 && rest <= 170 && !can.has(rest), `Rest ${rest}, ${darts} Darts`);
        if (!s) continue;
        n++;
        eq(s.route.length, darts, `Rest ${rest}: Felder`);
        eq(s.rest, rest - s.route.reduce((sum, c) => sum + points(c), 0), `Rest ${rest}: übrig`);
        ok(s.rest >= 2 && getRoute(s.rest).length > 0, `Rest ${rest}: danach ${s.rest}`);
        ok(!['bust', 'checkout'].includes(evaluateTurn(rest, s.route).status), `Rest ${rest}: ${s.route.join(' ')}`);
        eq(s.finish, getRoute(s.rest).length === 1 ? getRoute(s.rest)[0] : null, `Rest ${rest}: Double`);
      }
    }
    eq(n, 148 + 67, 'Anzahl');
  });
  test('Zwei Darts: Nach dem ersten getroffenen Feld bleibt der Vorschlag derselbe', () => {
    for (let rest = 2; rest <= 170; rest++) {
      const s = suggestSetup(rest, 2);
      if (s) eq(suggestSetup(rest - points(s.route[0]), 1), { ...s, route: s.route.slice(1) }, `Rest ${rest}`);
    }
  });
  test('Kein Setup mit drei Darts, ohne Darts oder über 170; Checkout und Setup schließen sich in jeder Aufnahme aus', () => {
    eq([suggestSetup(169, 3), suggestSetup(94, 0), suggestSetup(171, 1), suggestSetup(1, 1), suggestSetup(0, 1)], [null, null, null, null, null]);
    for (let rest = 2; rest <= 230; rest++) {
      for (const code of ALL_SEGMENTS) {
        const left = rest - points(code);
        if (left < 2 || left > 170) continue;
        eq(suggestRoute(rest, [code]).length > 0, suggestSetup(left, 2) === null, `Rest ${rest}, ${code}`);
      }
    }
  });
});
