import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import { attendanceDocId, joinedOnline, normalizeCourseAttendance, type CourseAttendanceDoc } from "@/lib/firestore/courseAttendance";
import { normalizeCourseEnrolment, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { exerciseResponseId } from "@/lib/firestore/courseExercises";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { COURSE_WEEK_WORK_COLLECTION, courseWeekWorkId } from "@/lib/firestore/courseWeekWork";
import { normalizeCourseRun, normalizeCourseWeek, type CourseRunDoc } from "@/lib/firestore/courses";
import { countsFromArchivedGroup } from "../archivedWeeks";
import { asksFactsOf, readAsks, weekNumberOf } from "../askAgain/model";
import { pieceFactsOf, type PieceRef } from "../coursework/pieceFacts";
import { pieceMarksOf, readMarksOf } from "../coursework/readMarks";
import { linesOf, type LineReads, type WeekLine } from "../dueAt/line";
import { FINISHING_COLLECTION } from "../finishing/model";
import { liveGroupsOf } from "../finishing/runEnd";
import { registerOwed } from "../groupArchive/restored";
import { runWeekRef } from "../groupResolve";
import { resolveSessions, sessionInstants, type ResolvedSession } from "../sessions";
import { allBlocks, isBlockWeek } from "../weekBlocks/model";
import { sessionSourceFor } from "../weekWork/readers";
import { weekDueOf } from "../weekWork/sessionDue";
import { intakeRuleId, normalizeIntakeRule, type IntakeRule, type RulePiece } from "./model";
import { certificateEndOf, normalizePresenting, presentingId, type PresentingRecord } from "./presenting";
import { standingOf, type Standing, type StandingPieceInput } from "./standing";

/**
 * THE READERS OF AN INTAKE'S CERTIFICATE RULE AND OF WHERE PEOPLE STAND
 * AGAINST IT, on the server. They decide nothing about who may read: each is
 * called only by a page or route that has already admitted its reader (the
 * course's lead and admins for everybody's standing; the person for their
 * own), and none of them names anybody.
 *
 *  - `readIntakeRule`: the rule by its address, or null (none saved, or a
 *    document of another kind: a combined form's run reads as none).
 *  - `readStandings`: everybody taking part in a run, for staff. One read of
 *    each: the rule, the run's groups, its registers, its places, its answer
 *    rows and its week records (each one equality on the run), and the run's
 *    own weeks the rule's pieces are in (by address, for their names).
 *  - `readOwnStanding`: one person, by their own place: the same reads,
 *    narrowed to them.
 *
 * WHAT A LINE IS, is the one rule's (`linesOf`): each session a person was
 * due at, from the group they were in that week, a one-week visit's host in
 * its week, and a week spent in a group archived since read from that
 * group's finished registers of sessions held (`countsFromArchivedGroup`), as
 * the Sessions tab reads them, and from its sessions that did not happen
 * (called off, or a register saying so), which read as not held, as the
 * owner's rule reads any session that did not happen. One thing is read here
 * as the Sessions tab says it and the line does not: a session that passed
 * while its group was archived (it started at or after the group was last
 * archived and before it was restored) and has NO register document is owed
 * by nobody (`registerOwed`) and did not happen, so it is read as `not-held`
 * rather than as still to come. A register somebody opened for it and never
 * finished is still to come, as every unfinished register is.
 *
 * WHAT A PIECE'S FACTS ARE, is `pieceFactsOf`'s, from the person's own row
 * of the piece, the team's marks and the latest asks on their week record,
 * and the start of the session they were due at that week (`weekDueOf`). A
 * piece's name is read from the run's own week, where the rule's save read
 * it; a piece no longer in its week is named "" (the rule still asks for it
 * until it is saved again).
 *
 * Who is counted: every learner's place on the run that is taking part
 * (active, or completed) and is in a group. Who a page then lists, and by
 * which name, is that page's, by the register's own rule.
 *
 * WHERE PRESENTING COUNTS, each reader reads the presenting records too (one
 * more read: the run's by one equality, one person's by address) and hands
 * `standingOf` the way chosen and the way recorded, never the line of why;
 * and the course is over at `certificateEndOf`, the later of its last
 * session and the end of the occasion's latest date (the second where one is
 * set, else the first), and never while no first date is set. With
 * presenting off neither is read, and every answer is as it was.
 */

type Raw = Record<string, unknown>;

/** THE RULE, by its address; null with none saved or a document of another kind. */
export async function readIntakeRule(db: Firestore, runId: string): Promise<IntakeRule | null> {
  if (!runId || runId.includes("/")) return null;
  const snap = await db.collection(FINISHING_COLLECTION).doc(intakeRuleId(runId)).get();
  const rule = snap.exists ? normalizeIntakeRule(snap.id, (snap.data() ?? {}) as Raw) : null;
  return rule && rule.runId === runId ? rule : null;
}

/** One person taking part, by uid, with where they stand: no group, no name (the page that lists them decides both). */
export type PersonStanding = { uid: string; standing: Standing };

export type RunStandings = {
  rule: IntakeRule;
  /** The course is over for its certificate (`certificateEndOf`: its last session, or the end of the occasion's latest date where presenting counts and that is later; never while presenting counts and no first date is set). */
  over: boolean;
  people: PersonStanding[];
};

/** What the standing of the run's people is worked out from, read once. */
type RunRead = {
  run: CourseRunDoc;
  /** Every group of the run, archived ones among them. */
  groups: readonly CourseGroupDoc[];
  /** Registers, by document id. */
  registers: ReadonlyMap<string, CourseAttendanceDoc>;
  /** Answer rows, by document id. */
  rows: ReadonlyMap<string, Raw>;
  /** Week records, by document id, as stored: the team's marks and the asks are read off them. */
  records: ReadonlyMap<string, Raw>;
  /** Each piece's name and week number as the run's own week holds them, by `{weekId}/{blockId}`. */
  names: ReadonlyMap<string, { name: string; weekNumber: number }>;
  /** Where presenting counts, each person's presenting record by uid. */
  presenting?: ReadonlyMap<string, PresentingRecord>;
};

/** A place taking part, in a group. */
function takesPart(place: CourseEnrolmentDoc, runId: string): boolean {
  return place.runId === runId && place.role === "learner" && place.uid !== "" && (place.status === "active" || place.status === "completed") && place.groupId !== null;
}

/** The run's own weeks the pieces are in, read by address: each piece's name and week number. */
async function readPieceNames(db: Firestore, runId: string, pieces: readonly RulePiece[]): Promise<Map<string, { name: string; weekNumber: number }>> {
  const weekIds = [...new Set(pieces.map((piece) => piece.weekId))].filter((weekId) => weekId && !weekId.includes("/"));
  const out = new Map<string, { name: string; weekNumber: number }>();
  if (weekIds.length === 0) return out;
  const snaps = await db.getAll(...weekIds.map((weekId) => runWeekRef(db, runId, weekId)));
  for (const snap of snaps) {
    if (!snap.exists) continue;
    const week = normalizeCourseWeek(snap.id, (snap.data() ?? {}) as Raw);
    if (!isBlockWeek(week)) continue;
    for (const block of allBlocks(week.blocks)) {
      const name = block.type === "task" ? block.title : block.type === "linkBox" ? block.label : block.type === "writtenAnswer" ? "" : null;
      if (name !== null) out.set(`${snap.id}/${block.id}`, { name, weekNumber: week.weekNumber });
    }
  }
  return out;
}

/** The standing of one place, from the run read once. */
function standingFrom(read: RunRead, rule: IntakeRule, place: CourseEnrolmentDoc, now: Date, over: boolean): Standing | null {
  const { run } = read;
  const live = liveGroupsOf(run.id, read.groups);
  const liveById = new Map(live.map((group) => [group.id, group]));
  const resolved = new Map(live.map((group) => [group.id, resolveSessions(run, group)]));
  const registerOf = (groupId: string, session: Pick<ResolvedSession, "weekNumber" | "occurrence">) =>
    read.registers.get(attendanceDocId(run.id, groupId, session.weekNumber, session.occurrence)) ?? null;
  // A group archived since: its finished registers of sessions held count, and a session that did not happen (called
  // off, or a register saying so) keeps its line, read as not held, as any session that did not happen is. The line
  // asks only for the groups a place's weeks were spent in, so every archived group of the run is handed in and none
  // is read for anybody else.
  const archived = new Map(
    read.groups
      .filter((group) => group.archived && group.runId === run.id && !liveById.has(group.id))
      .map((group) => [
        group.id,
        resolveSessions(run, group).filter((session) => {
          const register = registerOf(group.id, session);
          return countsFromArchivedGroup(session, register) || session.cancelled || register?.held === false;
        }),
      ]),
  );
  const reads: LineReads = {
    sessionsOf: (groupId) => resolved.get(groupId) ?? archived.get(groupId) ?? null,
    registerOf: (groupId, session) => {
      const register = registerOf(groupId, session);
      if (!register) return null;
      return {
        // A session called off through Change a session did not happen, whatever its register says.
        held: !session.cancelled && register.held,
        pushedAt: register.pushedAt instanceof Date ? register.pushedAt : null,
        status: register.records[place.uid] ?? null,
        online: joinedOnline(register, place.uid),
      };
    },
  };
  /**
   * A session that passed while its group was archived: NO register document for it, and it started at or after the
   * group was last archived and before it was restored. Owed by nobody, and it did not happen. A register somebody
   * opened and never finished counts for nobody, as every unfinished register does.
   */
  const notOwed = (line: WeekLine): boolean => {
    if (line.kind !== "waiting" || !line.groupId || !line.sessionKey) return false;
    const group = liveById.get(line.groupId);
    const session = resolved.get(line.groupId)?.find((each) => each.sessionKey === line.sessionKey);
    if (!group || !session || registerOf(group.id, session) !== null) return false;
    const { startsAt, endsAt } = sessionInstants(session);
    const archivedAt = group.archivedAt ?? null;
    if (!archivedAt || !startsAt || startsAt.getTime() < archivedAt.getTime()) return false;
    return endsAt !== null && endsAt.getTime() <= now.getTime() && !registerOwed(group, startsAt);
  };
  const lines = linesOf(place, reads).map((line) => (notOwed(line) ? { ...line, kind: "not-held" as const } : line));

  // The pieces' facts, a week at a time, against the session the person was due at that week.
  const source = sessionSourceFor(run, live, place.uid, place);
  const pieces: StandingPieceInput[] = [];
  const weekIds = [...new Set(rule.pieces.map((piece) => piece.weekId))];
  for (const weekId of weekIds) {
    const inWeek = rule.pieces.filter((piece) => piece.weekId === weekId);
    const refs: PieceRef[] = inWeek.map((piece) => ({ id: piece.blockId, kind: piece.kind, title: read.names.get(`${weekId}/${piece.blockId}`)?.name ?? "" }));
    const rows = new Map(inWeek.map((piece) => [piece.blockId, read.rows.get(exerciseResponseId(run.id, place.uid, weekId, piece.blockId)) ?? null]));
    const record = read.records.get(courseWeekWorkId(run.id, place.uid, weekId)) ?? null;
    const weekNumber = read.names.get(`${weekId}/${inWeek[0].blockId}`)?.weekNumber ?? weekNumberOf(weekId);
    const facts = pieceFactsOf({
      pieces: refs,
      rows,
      owner: { runId: run.id, uid: place.uid },
      dueAt: weekDueOf(source, weekNumber).at,
      now,
      marks: pieceMarksOf(readMarksOf(record)),
      asks: asksFactsOf(readAsks(record)),
    });
    facts.forEach((fact, index) => {
      const piece = inWeek[index];
      pieces.push({ piece: { weekId, blockId: piece.blockId, kind: piece.kind, weekNumber, name: fact.title }, facts: { piece: fact.piece, ask: fact.ask } });
    });
  }
  // In the rule's own order, which is the page order it was saved in.
  const order = new Map(rule.pieces.map((piece, index) => [`${piece.weekId}/${piece.blockId}`, index]));
  pieces.sort((a, b) => (order.get(`${a.piece.weekId}/${a.piece.blockId}`) ?? 0) - (order.get(`${b.piece.weekId}/${b.piece.blockId}`) ?? 0));

  const record = read.presenting?.get(place.uid) ?? null;
  return standingOf({ rule, lines, pieces, over, joinedFrom: place.joinedWeekNumber, presenting: record && { chose: record.chose, presented: record.presented } });
}

/** The run's registers, by document id. */
function registersOf(docs: ReadonlyArray<{ id: string; data: () => Raw | undefined }>, runId: string): Map<string, CourseAttendanceDoc> {
  const out = new Map<string, CourseAttendanceDoc>();
  for (const doc of docs) {
    const register = normalizeCourseAttendance(doc.id, doc.data() ?? {});
    if (register.runId === runId) out.set(doc.id, register);
  }
  return out;
}

/** The run's presenting records, by uid: only documents of that kind, of this run. */
function presentingOf(docs: ReadonlyArray<{ id: string; data: () => Raw | undefined }>, runId: string): Map<string, PresentingRecord> {
  const out = new Map<string, PresentingRecord>();
  for (const doc of docs) {
    const record = normalizePresenting(doc.id, doc.data() ?? {});
    if (record && record.runId === runId) out.set(record.uid, record);
  }
  return out;
}

/** The answer rows and week records of the pieces, kept by document id: only those of the rule's pieces' weeks. */
function keepRows(docs: ReadonlyArray<{ id: string; data: () => Raw | undefined }>, runId: string, weekIds: ReadonlySet<string>): Map<string, Raw> {
  const out = new Map<string, Raw>();
  for (const doc of docs) {
    const data = doc.data() ?? {};
    if (data.runId === runId && typeof data.weekId === "string" && weekIds.has(data.weekId)) out.set(doc.id, data);
  }
  return out;
}

/**
 * EVERYBODY TAKING PART IN A RUN, AND WHERE EACH STANDS, for staff; null
 * when no rule is saved or the course gives no certificate (nothing is said
 * anywhere), for a run no intake names (`runNamedByIntake`), and for a run
 * gone or being destroyed. The clock is `now`: whether the run is over, what
 * is late.
 */
export async function readStandings(db: Firestore, run: CourseRunDoc, now: Date): Promise<RunStandings | null> {
  const [rule, named, runSnap] = await Promise.all([readIntakeRule(db, run.id), runNamedByIntake(db, run.id), db.collection("courseRuns").doc(run.id).get()]);
  if (!rule || !rule.gives || !named || !runSnap.exists || runSnap.data()?.destroying === true) return null;
  const weekIds = new Set(rule.pieces.map((piece) => piece.weekId));
  const [groupSnap, placeSnap, registerSnap, rowSnap, recordSnap, names, presentingSnap] = await Promise.all([
    db.collection("courseGroups").where("runId", "==", run.id).get(),
    db.collection("courseEnrolments").where("runId", "==", run.id).get(),
    db.collection("courseAttendance").where("runId", "==", run.id).get(),
    weekIds.size > 0 ? db.collection("courseExerciseResponses").where("runId", "==", run.id).get() : null,
    weekIds.size > 0 ? db.collection(COURSE_WEEK_WORK_COLLECTION).where("runId", "==", run.id).get() : null,
    readPieceNames(db, run.id, rule.pieces),
    rule.presenting === true ? db.collection(FINISHING_COLLECTION).where("runId", "==", run.id).get() : null,
  ]);
  const groups = groupSnap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => group.runId === run.id);
  const registers = registersOf(registerSnap.docs, run.id);
  const read: RunRead = {
    run,
    groups,
    registers,
    rows: rowSnap ? keepRows(rowSnap.docs, run.id, weekIds) : new Map(),
    records: recordSnap ? keepRows(recordSnap.docs, run.id, weekIds) : new Map(),
    names,
    ...(presentingSnap ? { presenting: presentingOf(presentingSnap.docs, run.id) } : {}),
  };
  const over = certificateEndOf(run, groups, rule, now).over;
  const people = placeSnap.docs
    .map((doc) => normalizeCourseEnrolment(doc.id, doc.data() ?? {}))
    .filter((place) => takesPart(place, run.id))
    .flatMap((place) => {
      const standing = standingFrom(read, rule, place, now, over);
      return standing ? [{ uid: place.uid, standing }] : [];
    })
    .sort((a, b) => a.uid.localeCompare(b.uid));
  return { rule, over, people };
}

/**
 * ONE PERSON'S OWN STANDING, by their place on the run; null with no rule, a
 * course that gives no certificate, a run that is gone or being destroyed, a
 * run no intake names (`runNamedByIntake`), or no place taking part in a
 * group. Reads the run, the rule, the run's groups and registers
 * (one equality on the run each, as everybody's standing reads them), and
 * their own rows and week records of the rule's pieces by address.
 */
export async function readOwnStanding(db: Firestore, runId: string, uid: string, now: Date): Promise<Standing | null> {
  if (!runId || runId.includes("/") || !uid || uid.includes("/")) return null;
  const [runSnap, rule, placeSnap, named] = await Promise.all([
    db.collection("courseRuns").doc(runId).get(),
    readIntakeRule(db, runId),
    db.collection("courseEnrolments").doc(`${runId}__${uid}`).get(),
    runNamedByIntake(db, runId),
  ]);
  if (!rule || !rule.gives || !named || !runSnap.exists || runSnap.data()?.destroying === true || !placeSnap.exists) return null;
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const place = normalizeCourseEnrolment(placeSnap.id, placeSnap.data() ?? {});
  if (place.uid !== uid || !takesPart(place, runId)) return null;

  const weekIds = [...new Set(rule.pieces.map((piece) => piece.weekId))].filter((weekId) => weekId && !weekId.includes("/"));
  const [groupSnap, registerSnap, rowSnaps, recordSnaps, names, presentingSnap] = await Promise.all([
    db.collection("courseGroups").where("runId", "==", runId).get(),
    db.collection("courseAttendance").where("runId", "==", runId).get(),
    rule.pieces.length > 0 ? db.getAll(...rule.pieces.map((piece) => db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, uid, piece.weekId, piece.blockId)))) : [],
    weekIds.length > 0 ? db.getAll(...weekIds.map((weekId) => db.collection(COURSE_WEEK_WORK_COLLECTION).doc(courseWeekWorkId(runId, uid, weekId)))) : [],
    readPieceNames(db, runId, rule.pieces),
    rule.presenting === true ? db.collection(FINISHING_COLLECTION).doc(presentingId(runId, uid)).get() : null,
  ]);
  const groups = groupSnap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => group.runId === runId);
  const registers = registersOf(registerSnap.docs, runId);
  const byId = (snaps: ReadonlyArray<{ id: string; exists: boolean; data: () => Raw | undefined }>) =>
    new Map(snaps.filter((snap) => snap.exists).map((snap) => [snap.id, (snap.data() ?? {}) as Raw]));
  const read: RunRead = {
    run,
    groups,
    registers,
    rows: byId(rowSnaps),
    records: byId(recordSnaps),
    names,
    ...(presentingSnap ? { presenting: presentingOf(presentingSnap.exists ? [presentingSnap] : [], runId) } : {}),
  };
  return standingFrom(read, rule, place, now, certificateEndOf(run, groups, rule, now).over);
}
