/*
 * Rückfrage des Browsers vor dem Neuladen oder Schließen ("Seite verlassen?").
 * Den Text bestimmt der Browser. Safari auf iPhone und iPad zeigt diese Rückfrage nicht.
 *
 * Wann sie nötig ist, entscheidet js/app.js. Die Datei weiß nichts vom Spiel.
 */

function ask(event) {
  event.preventDefault();
  event.returnValue = true; // für ältere Browser
}

/** Rückfrage ein- oder ausschalten. Nur eingeschaltet hängt überhaupt etwas am Fenster. */
export function guardReload(on) {
  if (on) window.addEventListener('beforeunload', ask); // mehrfaches Einschalten hat keine Wirkung
  else window.removeEventListener('beforeunload', ask);
}
