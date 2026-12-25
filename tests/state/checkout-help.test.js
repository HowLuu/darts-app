/* Schalter der Checkout-Hilfe (js/state/checkout-help.js). */
import { getCheckoutHelp, setCheckoutHelp, subscribeCheckoutHelp } from '../../js/state/checkout-help.js';
import { eq, ok, readText, suite, test } from '../core/harness.js';

suite('Spielzustand: Schalter der Checkout-Hilfe', () => {
  test('Beim Start an; meldet nur echte Änderungen, lehnt andere Werte ab, Abmelden wirkt', () => {
    eq(getCheckoutHelp(), true, 'Start');
    const seen = [];
    const stop = subscribeCheckoutHelp((on) => seen.push(on));
    try {
      eq([setCheckoutHelp(true), getCheckoutHelp()], [false, true], 'gleicher Wert');
      eq([setCheckoutHelp(false), getCheckoutHelp()], [true, false], 'aus');
      for (const value of [undefined, null, 0, 1, 'true', {}]) eq([setCheckoutHelp(value), getCheckoutHelp()], [false, false], String(value));
      eq([setCheckoutHelp(true), getCheckoutHelp()], [true, true], 'an');
      eq(seen, [false, true], 'Meldungen');
      stop();
      setCheckoutHelp(false);
      eq(seen.length, 2, 'nach dem Abmelden');
    } finally {
      stop();
      setCheckoutHelp(true);
    }
  });

  test('Speichert nichts dauerhaft und benutzt weder Kern noch Spielzustand', async () => {
    const source = (await readText('js/state/checkout-help.js')).replace(/\/\*[\s\S]*?\*\//g, '');
    ok(!/localStorage|sessionStorage|indexedDB|caches|cookie|import/.test(source), 'Speicher oder Import gefunden');
  });
});
