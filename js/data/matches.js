/*
 * Spiele in der Datenbank speichern und laden (Phase 4). Rechnet nichts selbst: Maßgeblich sind die Darts, alles andere bestimmt
 * der Kern. Wann gespeichert wird und was bei einem Fehler geschieht, entscheidet js/state/storage.js.
 *
 * Gespeichert wird nur ein Spiel mit mindestens einem aktiven Dart (E11). Nimmt Rückgängig den einzigen Dart zurück, verschwindet
 * das Spiel ganz aus der Datenbank. Mit dem nächsten Dart kommt es neu hinein, ohne die zurückgenommenen Darts und ihr Protokoll.
 */

import { STATUS } from '../core/model.js';
import { rebuild } from '../core/x01.js';
import { PARTS, validateMatch } from './validate.js';

const TABLES_OF_MATCH = ['sessions', ...Object.values(PARTS)];
const alive = (record) => !record.deletedAt;

/** Offen: läuft, ist pausiert oder beendet, aber noch nicht mit "Fertig" geschlossen. Abgebrochene Spiele sind nicht offen. */
export const isOpen = ({ status, closedAt, deletedAt }) =>
  !deletedAt && (status === STATUS.running || status === STATUS.paused || (status === STATUS.finished && !closedAt));

/**
 * Der Teil eines Spielstands, der in die Datenbank gehört, oder null ohne aktiven Dart.
 *
 * War ein Spiel zwischendurch ohne aktiven Dart, beginnt es für die Datenbank erst mit dem Dart danach. Diesen Zeitpunkt nennen
 * die Datensätze selbst: ein Dart, bei dem alle früheren schon entfernt waren. Was bis dahin entfernt oder
 * protokolliert wurde, bleibt draußen. Unveränderte Datensätze sind dieselben Objekte wie im Spielstand.
 */
export function storableMatch(match) {
  if (!match.darts.some(alive)) return null;
  // Ergänzte Darts tragen die Zeit eines Nachbarn und gehören damit zum selben Abschnitt wie er
  const order = match.darts.map((d) => ({ at: d.createdAt, goneAt: d.deletedAt }));
  order.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  let start = null;
  let emptySince = ''; // ab wann alle bisherigen Darts entfernt waren
  for (const { at, goneAt } of order) {
    if (emptySince && emptySince <= at) start = at;
    if (!goneAt) break; // danach ist immer ein Dart aktiv
    if (goneAt > emptySince) emptySince = goneAt;
  }
  if (start === null) return match;
  const kept = (record) => alive(record) || record.deletedAt > start;
  return { ...match, legs: match.legs.filter(kept), turns: match.turns.filter(kept), darts: match.darts.filter(kept), revisions: match.revisions.filter((r) => r.changedAt > start) };
}

/**
 * Speichert Spielstände in einer Transaktion: alle ganz oder gar nicht. list: [{ match, previous }]. Geschrieben werden nur
 * Datensätze, die sich seit previous geändert haben. previous ist der zuletzt erfolgreich gespeicherte Stand desselben Spiels.
 * Ohne ihn wird alles geschrieben und entfernt, was von einem älteren Stand des Spiels noch da ist.
 * extra(table) läuft zuerst in derselben Transaktion und darf die Tabelle device benutzen. Wirft es, wird nichts gespeichert.
 * Liefert je Spiel { stored, written }: ob es danach in der Datenbank steht und wie viele Datensätze geschrieben wurden.
 */
export async function saveMatches(db, list, extra = null) {
  const plans = list.map(({ match, previous = null }) => planOf(match, previous));
  const tables = new Set([...(extra ? ['device'] : []), ...plans.flatMap((plan) => plan.tables)]);
  if (tables.size) {
    await db.write([...tables], (table) => {
      extra?.(table);
      for (const plan of plans) plan.run(table);
    });
  }
  return plans.map(({ stored, written }) => ({ stored, written }));
}

/** Speichert ein Spiel, siehe saveMatches(). */
export const saveMatch = async (db, match, previous = null) => (await saveMatches(db, [{ match, previous }]))[0];

/** Was für ein Spiel zu schreiben ist: betroffene Tabellen und run(table) für die Transaktion. */
function planOf(match, previous) {
  const next = storableMatch(match);
  if (!next) return { stored: false, written: 0, tables: TABLES_OF_MATCH, run: (table) => removeAll(table, match.session.id) };
  const known = previous?.session.id === match.session.id ? storableMatch(previous) : null;
  const changes = []; // { name, put: Datensätze, drop: Kennungen }
  if (known?.session !== next.session) changes.push({ name: 'sessions', put: [next.session], drop: [] });
  for (const [part, name] of Object.entries(PARTS)) {
    const old = new Set(known?.[part]);
    const put = next[part].filter((record) => !old.has(record));
    // Nur wenn das Spiel seit previous ohne aktiven Dart war: Dann gehören gespeicherte Datensätze nicht mehr dazu
    const ids = new Set(next[part].map((record) => record.id));
    const drop = (known?.[part] ?? []).filter((record) => !ids.has(record.id)).map((record) => record.id);
    if (put.length || drop.length) changes.push({ name, put, drop });
  }
  return {
    stored: true,
    written: changes.reduce((sum, { put }) => sum + put.length, 0),
    tables: known ? changes.map(({ name }) => name) : TABLES_OF_MATCH,
    run(table) {
      if (!known) removeParts(table, match.session.id, next);
      for (const { name, put, drop } of changes) {
        for (const id of drop) table(name).delete(id);
        for (const record of put) table(name).put(record);
      }
    },
  };
}
/** Entfernt alle Datensätze eines Spiels. Läuft in der Transaktion des Aufrufers. */
function removeAll(table, sessionId) {
  table('sessions').delete(sessionId);
  removeParts(table, sessionId);
}

/** Entfernt Legs, Aufnahmen, Darts und Protokoll eines Spiels, außer denen, die in keep vorkommen. */
function removeParts(table, sessionId, keep = {}) {
  for (const [part, name] of Object.entries(PARTS)) {
    const store = table(name);
    const ids = new Set(keep[part]?.map((record) => record.id));
    store.index('sessionId').openKeyCursor(IDBKeyRange.only(sessionId)).onsuccess = ({ target }) => {
      const cursor = target.result;
      if (!cursor) return;
      if (!ids.has(cursor.primaryKey)) store.delete(cursor.primaryKey);
      cursor.continue();
    };
  }
}

const byTime = (field) => (a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0);

/**
 * Lädt ein Spiel, prüft es und lässt den Kern nachrechnen. Schreibt nie.
 *
 * { ok: true, match, stored, recalculated }: match ist der Spielstand zum Weiterspielen. recalculated nennt Datensätze, deren
 * berechnete Werte nicht zu den Darts passten; dann gilt die Rechnung. stored ist der Stand in der Datenbank, also das previous
 * für das nächste saveMatch().
 * { ok: false, reason: 'notFound' } oder { ok: false, reason: 'invalid', problems, stored }: Das Spiel bleibt unverändert gespeichert.
 */
export async function loadMatch(db, sessionId, now = new Date().toISOString()) {
  const parts = Object.keys(PARTS);
  const [session, ...lists] = await db.read(TABLES_OF_MATCH, (table) => [table('sessions').get(sessionId), ...parts.map((part) => table(PARTS[part]).index('sessionId').getAll(sessionId))]);
  if (!session && lists.every((list) => !list.length)) return { ok: false, reason: 'notFound' };
  const stored = { session, ...Object.fromEntries(parts.map((part, i) => [part, lists[i].sort(byTime(part === 'revisions' ? 'changedAt' : 'createdAt'))])) };
  const problems = validateMatch(stored);
  if (problems.length) return { ok: false, reason: 'invalid', problems, stored };

  const match = rebuild(stored, now); // unveränderte Datensätze bleiben dieselben Objekte
  const recalculated = [];
  if (match.session !== session) recalculated.push({ table: 'sessions', id: sessionId });
  for (const part of parts) match[part].forEach((record, i) => record !== stored[part][i] && recalculated.push({ table: PARTS[part], id: record.id }));
  return { ok: true, match, stored, recalculated };
}
