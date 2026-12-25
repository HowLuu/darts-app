/*
 * Bildschirm wach halten (Screen Wake Lock).
 *
 * Der Browser darf ablehnen (z. B. Stromsparmodus) und gibt die Sperre von selbst frei, sobald die App nicht mehr sichtbar
 * ist. Deshalb fordern set(true) und die Rückkehr zur App sie neu an, wenn sie gerade fehlt. Fehlt die Schnittstelle oder
 * lehnt der Browser ab, passiert nichts weiter: Der Bildschirm geht dann wie gewohnt aus.
 *
 * Ob gerade gespielt wird, entscheidet der Aufrufer (js/ui/pages/spiel.js).
 */

export function createWakeLock() {
  let wanted = false;
  let lock = null;
  let busy = false;
  let again = false; // während einer laufenden Anforderung kam ein neuer Anlass dazu

  const held = () => lock !== null && !lock.released;
  const canRequest = () => typeof navigator.wakeLock?.request === 'function' && document.visibilityState === 'visible';

  /** Gleicht den Zustand an. Läuft nie doppelt, deshalb gibt es nie zwei Sperren zugleich. */
  async function sync() {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    do {
      again = false;
      try {
        if (wanted && !held() && canRequest()) {
          lock = await navigator.wakeLock.request('screen');
        } else if (!wanted && lock) {
          const old = lock;
          lock = null;
          await old.release();
        }
      } catch {
        // abgelehnt: neuer Versuch erst beim nächsten Anlass
      }
    } while (again || (!wanted && lock)); // zweiter Fall: erst nach dem Verlassen gewährt
    busy = false;
  }

  function onVisible() {
    if (document.visibilityState === 'visible') sync();
  }

  return {
    /** Bildschirm wach halten oder nicht. Ein weiteres set(true) versucht es erneut, falls die Sperre fehlt. */
    set(on) {
      wanted = on;
      if (on) document.addEventListener('visibilitychange', onVisible);
      else document.removeEventListener('visibilitychange', onVisible);
      sync();
    },
  };
}

/** Die eine Sperre der App. */
export const wakeLock = createWakeLock();
