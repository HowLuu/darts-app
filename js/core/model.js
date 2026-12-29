/*
 * Datensätze des Kerns (Konzept 6.3 bis 6.5). Reine Daten, ohne Speicherung.
 *
 * Ein Spiel ist ein Objekt { session, legs, turns, darts, revisions }. Maßgeblich sind immer die Darts;
 * Rest, Punkte, Bust, Sieger und Ergebnis in den anderen Datensätzen sind daraus berechnet (js/core/x01.js).
 * Entfernte Datensätze behalten ihre ID und tragen deletedAt.
 *
 * env = { now(): ISO-Zeit, id(): eindeutige ID, deviceId } wird übergeben, damit Tests wiederholbar sind.
 */

import { MISS, parseSegment } from './segments.js';

export const STATUS = Object.freeze({ running: 'running', paused: 'paused', finished: 'finished', aborted: 'aborted' });
export const FORMAT = Object.freeze({ bestOf: 'bestOf', fixedLegs: 'fixedLegs' });
export const START_SCORES = Object.freeze([301, 501]);
export const BEST_OF_LEGS = Object.freeze([1, 3, 5, 7]);
export const MAX_FIXED_LEGS = 10;

/**
 * Eindeutige ID (UUID Version 4). crypto.randomUUID gibt es nur über HTTPS oder localhost;
 * beim Aufruf über WLAN ohne HTTPS (start-iphone.bat) wird die ID aus Zufallszahlen gebildet.
 */
export function createId(cryptoApi = globalThis.crypto) {
  if (typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  const b = cryptoApi.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export const defaultEnv = Object.freeze({ now: () => new Date().toISOString(), id: () => createId(), deviceId: null });

const meta = (env, now) => ({ createdAt: now, updatedAt: now, deletedAt: null, deviceId: env.deviceId ?? null });

/** Prüft Spielformat und Anzahl der Legs. Im Solo-Modus gibt es nur Feste Legs. */
export function isValidFormat(format, playerCount) {
  if (!format || !Number.isInteger(format.legs)) return false;
  if (format.type === FORMAT.bestOf) return playerCount === 2 && BEST_OF_LEGS.includes(format.legs);
  return format.type === FORMAT.fixedLegs && format.legs >= 1 && format.legs <= MAX_FIXED_LEGS;
}

export const isValidName = (name) => typeof name === 'string' && name.trim() !== '';

/**
 * Neue X01-Session. Wirft einen Fehler bei Einstellungen, die das Konzept nicht vorsieht.
 * playerNames: { [playerId]: Name }, wie die Spieler zum Zeitpunkt des Spiels heißen. Ohne Angabe fehlt das Feld name.
 */
export function createSession({ playerIds, startScore = 501, format, firstPlayerId, playerNames = {}, inRule = 'straight', outRule = 'double' }, env, now) {
  if (!Array.isArray(playerIds) || playerIds.length < 1 || playerIds.length > 2) throw new Error('X01 braucht einen oder zwei Spieler.');
  if (playerIds.some((id) => !id) || new Set(playerIds).size !== playerIds.length) throw new Error('Spieler müssen eindeutig sein.');
  if (!START_SCORES.includes(startScore)) throw new Error(`Startwert nicht erlaubt: ${startScore}`);
  if (inRule !== 'straight' || outRule !== 'double') throw new Error('Erlaubt sind nur Straight In und Double Out.');
  if (!isValidFormat(format, playerIds.length)) throw new Error('Spielformat oder Anzahl der Legs nicht erlaubt.');
  const first = firstPlayerId ?? playerIds[0];
  if (!playerIds.includes(first)) throw new Error('Der erste Anwurf muss einem Mitspieler gehören.');
  if (Object.entries(playerNames).some(([id, name]) => !playerIds.includes(id) || !isValidName(name))) throw new Error('Namen müssen zu einem Mitspieler gehören und dürfen nicht leer sein.');
  return {
    id: env.id(),
    kind: 'match',
    modeKey: 'x01',
    settings: { startScore, inRule, outRule, format: { type: format.type, legs: format.legs }, firstPlayerId: first },
    players: playerIds.map((playerId) => (Object.hasOwn(playerNames, playerId) ? { playerId, startScore, name: playerNames[playerId] } : { playerId, startScore })),
    status: STATUS.running,
    startedAt: now,
    endedAt: null,
    closedAt: null, // gesetzt, sobald ein beendetes Spiel verlassen wurde (danach kein Undo mehr)
    result: null,
    ...meta(env, now),
  };
}

export function createLeg({ sessionId, number, starterId }, env, now) {
  return { id: env.id(), sessionId, number, starterId, winnerId: null, startedAt: now, endedAt: null, ...meta(env, now) };
}

export function createTurn({ sessionId, legId = null, playerId, number }, env, now) {
  return { id: env.id(), sessionId, legId, playerId, number, points: 0, bust: false, restBefore: null, restAfter: null, ...meta(env, now) };
}

/** Felder eines Darts, die vom Treffer abhängen. Zahl nur bei Single, Double und Triple. */
export function segmentFields(code) {
  const seg = parseSegment(code);
  if (!seg) throw new Error(`Ungültiger Treffer: ${code}`);
  const hasNumber = seg.ring === 'single' || seg.ring === 'double' || seg.ring === 'triple';
  return { ring: seg.ring, number: hasNumber ? seg.number : null, points: seg.points, segmentKey: seg.code };
}

/** Ein Ziel ist ein Feld der Scheibe oder leer. Miss ist kein Ziel. */
export function isValidTarget(target) {
  return target === null || (target !== MISS && parseSegment(target) !== null);
}

export function createDart({ id, sessionId, turnId, legId = null, playerId, seq = 0, indexInTurn, segment, target = null, targetSource, source = 'human' }, env, now) {
  if (!isValidTarget(target)) throw new Error(`Ungültiges Ziel: ${target}`);
  return {
    id: id ?? env.id(),
    sessionId,
    turnId,
    legId,
    playerId,
    seq,
    indexInTurn,
    ...segmentFields(segment),
    target,
    targetSource: target === null ? null : (targetSource ?? 'manual'),
    inputMethod: 'keys',
    zone: null,
    pos: null,
    source,
    corrected: false,
    ...meta(env, now),
  };
}

/** Der Teil eines Darts, den das Korrekturprotokoll festhält. */
export function dartValue(dart) {
  return { segmentKey: dart.segmentKey, target: dart.target, targetSource: dart.targetSource };
}

/**
 * Eintrag im Korrekturprotokoll. kind: changed, removed oder inserted. reason: undo oder correction.
 * Dazu kommt moved für nachgerückte Darts, before und after nennen dann die Zuordnung (js/state/correction.js).
 * changedAt ist der tatsächliche Zeitpunkt der Änderung.
 */
export function createRevision({ dart, kind, reason, before, after }, env, now) {
  return { id: env.id(), dartId: dart.id, sessionId: dart.sessionId, kind, reason, before, after, changedAt: now, ...meta(env, now) };
}

/** Kopie mit geänderten Feldern; updatedAt ändert sich nur, wenn sich wirklich etwas ändert. */
export function patch(record, changes, now) {
  const same = Object.entries(changes).every(([k, v]) => record[k] === v || JSON.stringify(record[k]) === JSON.stringify(v));
  return same ? record : { ...record, ...changes, updatedAt: now };
}
