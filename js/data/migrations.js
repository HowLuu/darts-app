/*
 * Umwandlung der Datenbank, immer von einer Version zur nächsten.
 *
 * Ein Schritt ist { to, structure(db, tx), records }:
 *   to         Version nach diesem Schritt, lückenlos ab 1
 *   structure  legt Tabellen und Suchindizes an oder ändert sie
 *   records    { tabelle: (datensatz) => neuer Datensatz }. Reine Funktionen, damit der spätere Import alte Backups
 *              mit denselben Regeln umwandeln kann. Die Kennung eines Datensatzes darf sich nicht ändern.
 *
 * WICHTIG: Einen veröffentlichten Schritt nie mehr ändern, immer einen neuen anhängen. Sonst haben Geräte
 * mit derselben Versionsnummer einen verschiedenen Aufbau.
 *
 * Alle Schritte laufen in der einen Transaktion, die der Browser beim Öffnen anlegt. Scheitert etwas, bleibt die
 * Datenbank vollständig auf dem alten Stand.
 */

export const MIGRATIONS = Object.freeze([
  {
    to: 1,
    structure(db) {
      // Bewusst ausgeschrieben und nicht aus TABLES abgeleitet: Dieser Schritt darf sich später nicht mitändern.
      db.createObjectStore('players', { keyPath: 'id' });
      db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('startedAt', 'startedAt');
      db.createObjectStore('legs', { keyPath: 'id' }).createIndex('sessionId', 'sessionId');
      db.createObjectStore('turns', { keyPath: 'id' }).createIndex('sessionId', 'sessionId');
      const darts = db.createObjectStore('darts', { keyPath: 'id' });
      darts.createIndex('sessionId', 'sessionId');
      darts.createIndex('playerTime', ['playerId', 'createdAt']);
      db.createObjectStore('dartRevisions', { keyPath: 'id' }).createIndex('sessionId', 'sessionId');
      db.createObjectStore('settings', { keyPath: 'key' });
      db.createObjectStore('device', { keyPath: 'key' });
    },
  },
]);

/** Höchste Version einer Schrittliste. Wirft einen Fehler, wenn eine Version fehlt oder doppelt ist. */
export function latestVersion(migrations) {
  migrations.forEach(({ to }, i) => {
    if (to !== i + 1) throw new Error(`Umwandlung ${i + 1} trägt die Version ${to}.`);
  });
  if (!migrations.length) throw new Error('Keine Umwandlung vorhanden.');
  return migrations.length;
}

/**
 * Führt alle Schritte nach oldVersion aus. Nur innerhalb von "upgradeneeded" aufrufen.
 * onError(fehler) wird höchstens einmal aufgerufen; die Transaktion ist dann schon abgebrochen.
 */
export function migrate(db, tx, oldVersion, migrations, onError) {
  const fail = (err) => {
    onError(err);
    try {
      tx.abort();
    } catch {
      // war schon abgebrochen
    }
  };
  // Der nächste Schritt darf erst beginnen, wenn alle Datensätze des vorigen umgewandelt sind
  const jobs = migrations.filter((step) => step.to > oldVersion).flatMap((step) => [
    (next) => {
      step.structure?.(db, tx);
      next();
    },
    ...Object.entries(step.records ?? {}).map(([table, convert]) => (next) => convertTable(tx.objectStore(table), convert, next, fail)),
  ]);
  const run = () => {
    try {
      jobs.shift()?.(run);
    } catch (err) {
      fail(err);
    }
  };
  run();
}

function convertTable(store, convert, done, fail) {
  store.openCursor().onsuccess = ({ target }) => {
    const cursor = target.result;
    if (!cursor) return done();
    try {
      cursor.update(convert(cursor.value)); // wirft, wenn der Datensatz fehlt oder eine andere Kennung hat
      cursor.continue();
    } catch (err) {
      fail(err);
    }
  };
}
