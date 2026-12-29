/*
 * Prüft die Datensätze eines Spiels, bevor der Kern damit rechnet (Phase 4). Reine Funktion, ändert nichts, wirft nie.
 *
 * Geprüft wird nur, was maßgeblich ist: Kennungen, Zugehörigkeiten, Treffer, Einstellungen und Zeiten. Werte, die der Kern aus
 * den Darts berechnet (Punkte, Rest, Bust, Sieger, Ergebnis), dürfen abweichen; sie rechnet matches.js beim Laden neu.
 * seq ist bei entfernten Darts nicht eindeutig und deshalb kein Fehler.
 */

import { isValidFormat, isValidName, isValidTarget, segmentFields, START_SCORES, STATUS } from '../core/model.js';
import { isValidSegment } from '../core/segments.js';
import { DARTS_PER_TURN, replay } from '../core/x01.js';

/** Teile eines Spiels im Kern und die zugehörigen Tabellen. */
export const PARTS = Object.freeze({ legs: 'legs', turns: 'turns', darts: 'darts', revisions: 'dartRevisions' });

const isText = (v) => typeof v === 'string' && v !== '';
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Genau das Format von toISOString(): Nur so lassen sich Zeiten als Text vergleichen. */
const isTime = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
const isTimeOrNull = (v) => v === null || isTime(v);
const isCount = (v) => Number.isInteger(v) && v >= 1;
const alive = (record) => record.deletedAt === null;

const REVISIONS = { changed: [true, true], removed: [true, false], inserted: [false, true], moved: [true, true] }; // before, after vorhanden

/** Liste der Fehler: { table, id, reason }. Leer: Der Kern kann mit dem Spiel rechnen. */
export function validateMatch(match) {
  const problems = [];
  const report = (table, id, reason) => problems.push({ table, id: id ?? null, reason });

  if (!isObject(match) || !isObject(match.session) || Object.keys(PARTS).some((part) => !Array.isArray(match[part]))) {
    report('sessions', match?.session?.id, 'incomplete');
    return problems;
  }
  checkSession(match.session, (reason) => report('sessions', match.session.id, reason));

  // Erst die einzelnen Datensätze, dann ihre Verweise: Fehlt schon eine Kennung, sagen die Verweise nichts aus
  const byId = {};
  for (const [part, table] of Object.entries(PARTS)) {
    byId[part] = new Map();
    for (const record of match[part]) {
      if (!isObject(record) || !isText(record.id)) {
        report(table, null, 'id');
        continue;
      }
      if (byId[part].has(record.id)) report(table, record.id, 'duplicateId');
      byId[part].set(record.id, record);
      if (record.sessionId !== match.session.id) report(table, record.id, 'sessionId');
      if (!isTime(record.createdAt) || !isTime(record.updatedAt) || !isTimeOrNull(record.deletedAt)) report(table, record.id, 'time');
    }
  }
  if (problems.length) return problems;

  const players = new Set(match.session.players.map((p) => p.playerId));
  for (const leg of match.legs) if (!isCount(leg.number)) report('legs', leg.id, 'number');
  for (const turn of match.turns) {
    const leg = byId.legs.get(turn.legId);
    if (!leg) report('turns', turn.id, 'legId');
    else if (alive(turn) && !alive(leg)) report('turns', turn.id, 'deletedLeg');
    if (!players.has(turn.playerId)) report('turns', turn.id, 'playerId');
    if (!isCount(turn.number)) report('turns', turn.id, 'number');
  }
  for (const dart of match.darts) checkDart(dart, byId.turns.get(dart.turnId), (reason) => report('darts', dart.id, reason));
  for (const revision of match.revisions) checkRevision(revision, byId, (reason) => report('dartRevisions', revision.id, reason));
  if (problems.length) return problems;

  checkOrder(match, report);
  if (problems.length) return problems;

  const view = replay(match);
  for (const issue of view.issues) report(issue.turnId ? 'turns' : 'legs', issue.turnId ?? issue.legId, issue.type);
  if (match.session.closedAt !== null && view.phase !== 'matchFinished') report('sessions', match.session.id, 'closedButNotFinished');
  return problems;
}

function checkSession(session, report) {
  const { settings, players } = session;
  if (!isText(session.id)) report('id');
  if (session.kind !== 'match' || session.modeKey !== 'x01') report('mode');
  if (!Object.values(STATUS).includes(session.status)) report('status');
  if (![session.startedAt, session.createdAt, session.updatedAt].every(isTime) || ![session.endedAt, session.closedAt, session.deletedAt].every(isTimeOrNull)) report('time');
  if (!Array.isArray(players) || players.length < 1 || players.length > 2 || !players.every((p) => isObject(p) && isText(p.playerId))) return report('players');
  const ids = players.map((p) => p.playerId);
  if (new Set(ids).size !== ids.length) report('players');
  if (players.some((p) => 'name' in p && !isValidName(p.name))) report('playerName');
  if (!isObject(settings)) return report('settings');
  const { startScore, inRule, outRule, format, firstPlayerId } = settings;
  const valid = START_SCORES.includes(startScore) && players.every((p) => p.startScore === startScore) && inRule === 'straight' && outRule === 'double';
  if (!valid || !isValidFormat(format, ids.length) || !ids.includes(firstPlayerId)) report('settings');
}

function checkDart(dart, turn, report) {
  if (!turn) return report('turnId');
  if (alive(dart) && !alive(turn)) report('deletedTurn');
  if (dart.legId !== turn.legId) report('legId');
  if (dart.playerId !== turn.playerId) report('playerId');
  if (!isCount(dart.indexInTurn) || dart.indexInTurn > DARTS_PER_TURN) report('indexInTurn');
  if (!isValidSegment(dart.segmentKey)) return report('segmentKey');
  if (Object.entries(segmentFields(dart.segmentKey)).some(([field, value]) => dart[field] !== value)) report('segmentFields');
  if (dart.target !== null && !isValidTargetText(dart.target)) report('target');
}
const isValidTargetText = (target) => isText(target) && isValidTarget(target);

function checkRevision(revision, byId, report) {
  if (!byId.darts.has(revision.dartId)) report('dartId');
  if (!isTime(revision.changedAt)) report('time');
  if (revision.reason !== 'undo' && revision.reason !== 'correction') report('reason');
  const sides = Object.hasOwn(REVISIONS, revision.kind) ? REVISIONS[revision.kind] : null;
  if (!sides || isObject(revision.before) !== sides[0] || isObject(revision.after) !== sides[1]) return report('kind');
  if (revision.kind !== 'moved') return;
  if (![revision.before, revision.after].every((place) => byId.turns.has(place.turnId))) report('turnId');
  if (!Array.isArray(revision.causedBy) || !revision.causedBy.length || !revision.causedBy.every((id) => byId.revisions.has(id))) report('causedBy');
}

/** Lückenlos nummeriert: Eine Lücke heißt, dass ein Datensatz fehlt. Der Kern würde sie beim Nachrechnen still schließen. */
function checkOrder(match, report) {
  const gaps = (list, field) => list.map((r) => r[field]).sort((a, b) => a - b).some((n, i) => n !== i + 1);
  const legs = match.legs.filter(alive);
  if (!legs.length || gaps(legs, 'number')) report('legs', null, 'missingLeg');
  const group = (list, field) => {
    const groups = new Map();
    for (const r of list.filter(alive)) groups.set(r[field], [...(groups.get(r[field]) ?? []), r]);
    return groups;
  };
  for (const [legId, list] of group(match.turns, 'legId')) if (gaps(list, 'number')) report('legs', legId, 'missingTurn');
  const darts = group(match.darts, 'turnId');
  for (const turn of match.turns.filter(alive)) if (!darts.has(turn.id) || gaps(darts.get(turn.id), 'indexInTurn')) report('turns', turn.id, 'missingDart');
}
