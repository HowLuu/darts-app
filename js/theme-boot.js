/*
 * Erscheinungsbild (Theme) laden und anwenden.
 *
 * Läuft als normales Skript im <head>, vor dem ersten Zeichnen der Seite. Dadurch blitzt beim Start
 * nicht kurz das Standarddesign auf. Die Farben selbst stehen ausschließlich in css/variables.css.
 * Der Rest der App benutzt js/state/theme.js, nicht dieses Skript direkt.
 */
(() => {
  const IDS = Object.freeze(['green', 'dark', 'blue', 'red']);
  const DEFAULT_ID = 'green';
  const STORAGE_KEY = 'darts.settings.theme';

  /** Gespeicherte Auswahl; fehlt sie, ist sie ungültig oder der Speicher gesperrt: Standard. */
  function load() {
    try {
      const id = globalThis.localStorage.getItem(STORAGE_KEY);
      return IDS.includes(id) ? id : DEFAULT_ID;
    } catch {
      return DEFAULT_ID;
    }
  }

  /** @returns {boolean} true, wenn dauerhaft gespeichert */
  function save(id) {
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, id);
      return true;
    } catch {
      return false; // z. B. gesperrter Speicher: Auswahl gilt dann nur, solange die App geöffnet ist
    }
  }

  function apply(id) {
    const root = document.documentElement;
    root.dataset.theme = id;
    // Browserleisten und iOS-Statusleiste an den Hintergrund des Designs anpassen
    const styles = getComputedStyle(root);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', styles.getPropertyValue('--c-bg').trim());
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', id === 'dark' ? 'dark' : 'light');
  }

  globalThis.DARTS_THEME = Object.freeze({ IDS, DEFAULT_ID, STORAGE_KEY, load, save, apply });
  apply(load());
})();
