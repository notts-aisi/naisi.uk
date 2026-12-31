import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { groupHistoryRow } from "@/lib/courses/groupChange/facts";
import { didNotHappenLine } from "@/lib/courses/programmeAttendance";
import {
  awayMarkRefusal,
  gateGroupRegister,
  isAddressableId,
  loadRegisterMembers,
  readsLineNotesAt,
  type RegisterMember,
} from "@/lib/courses/registerAccess";
import { holdsGivenCover, lineMoved, presenceOnSave, saveTakesCover, sessionHasEnded, setterHow } from "@/lib/courses/registerCover/model";
import { facilitatorsByFirstName } from "@/lib/courses/registerCover/people";
import { sessionInTransaction } from "@/lib/courses/registerCover/sessionInTransaction";
import { tookDetail } from "@/lib/courses/registerCover/words";
import { answerCame, answerOf, isLateBy, isLineAnswer, storedOf, type LineAnswer, type LineNow, type LineSaveResult } from "@/lib/courses/registerLine/answers";
import { everyoneElseLines, lateByOf, lineMovedOn, rowsDueIn, runningUids, seenOf } from "@/lib/courses/registerLine/reading";
import { intakeHoldsSessionsOnline, sessionHeldOnline } from "@/lib/courses/registerLine/startsOnline";
import { LINE_REFUSAL, cameHereAskWords, cameHereTooSoonWords, elsewhereLineWords, lineMovedOnWords, noteTooLongWords } from "@/lib/courses/registerLine/words";
import { resolveSessions } from "@/lib/courses/sessions";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import {
  ATTENDANCE_LIMITS,
  COVER,
  FACILITATOR_RECORD,
  HELD_ONLINE_FOR_ALL,
  INTAKE_REGISTER_SHAPE,
  LATE_BY,
  LINE_NOTES,
  ONLINE,
  SET_BY,
  SHAPE,
  attendanceDocId,
  cameBy,
  normalizeCourseAttendance,
  registerIsTaken,
  type AttendanceStatus,
  type CourseAttendanceDoc,
  type FacilitatorPresence,
  type LateBy,
} from "@/lib/firestore/courseAttendance";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { isDueAt } from "@/lib/courses/dueAt/rule";
import type { SessionUser } from "@/lib/firebase/session";
import { planCallOff, type VisitFacts } from "@/lib/courses/visit/plan";
import { callOffIn, type CallOffInput } from "@/lib/courses/visit/save";
import { alreadyMarkedWords } from "@/lib/courses/visit/words";
import { reachLateMarks } from "@/lib/surveys/checkIns/lateMark";

/**
 * A REGISTER ON AN INTAKE'S COURSE, SAVED ONE THING AT A TIME: one line's
 * answer, the note on one line, "Held online for everybody", or "Everyone
 * else is here". Each press saves; there is no Save button.
 *
 * `POST { sessionKey, line: { uid, answer, lateBy?, seen, note?, givesUpPlace? } }`: one of
 * the six answers (`src/lib/courses/registerLine/answers.ts`) on one line,
 * with how late beside Late alone, or `answer: null` to clear the line back
 * to no answer. `seen` is the line's stamp as the page last saw it (null for
 * a line never set): a save whose line has moved on since is refused, 409,
 * with the line as it is now, and nothing is written, so two taps from two
 * phones never land out of order. `note`, when sent, is the note on that
 * line saved in the same write (empty words take it away), so an answer
 * and its note land together or not at all.
 * SOMEBODY WITH A PLACE AT ANOTHER SESSION THAT WEEK: their line takes only
 * an answer that says they came here, which gives that place up in the same
 * write (the visit called off, nobody emailed). It is refused before this
 * session has started, and asked first: without `givesUpPlace: true` on the
 * line (the person taking the register was asked, and said yes) it is
 * refused, 409, with the question and `elsewhere: { uid, groupName,
 * dateKey }` for the page to ask it, and nothing is written. On any other
 * line `givesUpPlace` is ignored.
 * `POST { sessionKey, lineNote: { uid, text } }`: the note on one line, at
 * most 500 characters of plain text; empty text takes it away.
 * `POST { sessionKey, heldOnlineForAll: boolean }`: on, every line that says
 * the person came is recorded online, and every one set after it; off, they
 * are recorded in the room.
 * `POST { sessionKey, everyoneElse: true }`: Here on every line due at the
 * session that is not set, and the lines that count as set with no mark
 * written as what they count as; never somebody with a place at another
 * session that week, and never one of the group's own facilitators whom the
 * register records as not there, this press's own record included. Its
 * answer says how many lines it set.
 *
 * ── WHO ──────────────────────────────────────────────────────────────────
 * The register's own gate (`gateGroupRegister`): the group's live
 * facilitators, somebody given THIS session while the grant holds, the
 * people leading the programme that names the run, and admins. The rows a
 * save may name are the caller's rows (`loadRegisterMembers`, under the rule
 * of who is named to whom: somebody asked to accept their group and not yet
 * accepted is a row for the course's lead and admins alone). A note on a line
 * is written by the readers of that session's notes alone (`readsLineNotesAt`). Every one of the six
 * answers is set by everybody who takes the register, "Not here: told us
 * beforehand" included: a missed week needs nobody's approval, so the person
 * taking the register records what they were told.
 *
 * ── WHICH REGISTERS ──────────────────────────────────────────────────────
 * Only a register on a course an intake names (`intakeNamingRun`). Its first
 * save stores `shape: 2` and, when the intake holds its sessions online or
 * the session is online for everybody, "Held online for everybody" on; from
 * then on every reader asks the stored shape. A register on any other course
 * is refused before the body is read, in one sentence, and so is a register
 * on an intake's course already taken the older way: their own route
 * (`attendance`) takes them exactly as it always has.
 *
 * ── IN A FACILITATOR'S PLACE ─────────────────────────────────────────────
 * As the register's own save: somebody who is not one of the group's
 * facilitators taking a line on a register none of them has started takes it
 * in their place, with the record and the history row, and a facilitator
 * recorded not there who saves anything during the session arrived late. A
 * line set to "Not here: told us beforehand" alone never takes it.
 *
 * Nobody is emailed. Somebody marked as having come while the session's
 * check-in is open gets their own row on it, with no email, as the
 * register's own save gives one.
 */

/** A session key: "w03", or "w03-2". */
const SESSION_KEY = /^w\d{2}(?:-\d)?$/;

class FinishedError extends Error {}
class OlderWayError extends Error {}
class NotYoursError extends Error {}
class FullError extends Error {}
class SessionGoneError extends Error {
  constructor(readonly reason: "gone" | "cancelled", readonly dateKey: string) {
    super(reason);
  }
}
/** Calling off the place at another session, for somebody who came here, was refused: its status and sentence. */
class CameHereRefused extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
/**
 * Marking somebody here gives their place at another session that week up,
 * and the body did not say the person taking the register was asked: the
 * question, and where that place is, for the page to ask it.
 */
class AskFirstError extends Error {
  constructor(readonly elsewhere: { uid: string; groupName: string; dateKey: string }, message: string) {
    super(message);
  }
}
class MovedOnError extends Error {
  constructor(readonly line: LineNow) {
    super("moved on");
  }
}

type Wanted =
  /**
   * One line's answer, or null to clear it; and the note on it in the same
   * write when `note` is not null ("" takes it away). `givesUpPlace`: the
   * person taking the register was asked whether marking somebody with a
   * place at another session that week here gives that place up, and said
   * yes; ignored on every other line.
   */
  | { kind: "line"; uid: string; answer: LineAnswer | null; lateBy: LateBy | null; seen: string | null; note: string | null; givesUpPlace: boolean }
  | { kind: "lineNote"; uid: string; text: string }
  | { kind: "heldOnlineForAll"; on: boolean }
  | { kind: "everyoneElse" };

/** A note's words as stored: line endings made plain and trimmed, or the sentence refusing them. */
function parseNote(raw: unknown): { ok: true; text: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: LINE_REFUSAL.noteText };
  const text = raw.replace(/\r\n?/g, "\n").trim();
  if (text.length > ATTENDANCE_LIMITS.lineNote) return { ok: false, error: noteTooLongWords(ATTENDANCE_LIMITS.lineNote) };
  return { ok: true, text };
}

/** The one thing a body asks to save, or the sentence refusing it. */
function parseWanted(body: Record<string, unknown>): { ok: true; value: Wanted } | { ok: false; error: string } {
  const asked = ["line", "lineNote", "heldOnlineForAll", "everyoneElse"].filter((key) => body[key] !== undefined);
  if (asked.length !== 1) return { ok: false, error: LINE_REFUSAL.oneThing };
  if (body.everyoneElse !== undefined) {
    return body.everyoneElse === true ? { ok: true, value: { kind: "everyoneElse" } } : { ok: false, error: "everyoneElse must be true." };
  }
  if (body.heldOnlineForAll !== undefined) {
    if (typeof body.heldOnlineForAll !== "boolean") return { ok: false, error: "heldOnlineForAll must be true or false." };
    return { ok: true, value: { kind: "heldOnlineForAll", on: body.heldOnlineForAll } };
  }
  const raw = (body.line ?? body.lineNote) as Record<string, unknown> | null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "That line looks malformed." };
  const uid = raw.uid;
  if (typeof uid !== "string" || !isAddressableId(uid) || uid.length > 128) return { ok: false, error: "That line looks malformed." };
  if (body.lineNote !== undefined) {
    const note = parseNote(raw.text);
    return note.ok ? { ok: true, value: { kind: "lineNote", uid, text: note.text } } : note;
  }
  // `answer: null` clears the line, back to no answer.
  if (raw.answer !== null && !isLineAnswer(raw.answer)) return { ok: false, error: "answer must be one of: here, late, left-early, online, told-us, no-word, or null to clear the line." };
  const answer = raw.answer as LineAnswer | null;
  if (raw.lateBy !== undefined && raw.lateBy !== null && !isLateBy(raw.lateBy)) return { ok: false, error: "lateBy must be 15, 30 or 60." };
  const lateBy = isLateBy(raw.lateBy) ? raw.lateBy : null;
  if (answer === "late" && lateBy === null) return { ok: false, error: LINE_REFUSAL.lateByMissing };
  if (answer !== "late" && lateBy !== null) return { ok: false, error: LINE_REFUSAL.lateByNotLate };
  if (raw.seen !== null && typeof raw.seen !== "string") return { ok: false, error: "seen must be the line's stamp as last seen, or null." };
  if (raw.givesUpPlace !== undefined && typeof raw.givesUpPlace !== "boolean") return { ok: false, error: "givesUpPlace must be true or false." };
  // The note on the line, saved with its answer in the same write.
  let note: string | null = null;
  if (raw.note !== undefined) {
    const parsed = parseNote(raw.note);
    if (!parsed.ok) return parsed;
    note = parsed.text;
  }
  return { ok: true, value: { kind: "line", uid, answer, lateBy, seen: raw.seen as string | null, note, givesUpPlace: raw.givesUpPlace === true } };
}

/**
 * Somebody a save names must be a row of the caller's register due at this
 * session, in the register's own words: an active member of the group named
 * to the caller, due at this session by the one rule (`dueHere`), and joined by
 * then. Somebody of the group with a place at another group's session that
 * week is answered apart (`away`): a line saying they came here calls that
 * place off, and anything else on their line is refused.
 */
function rowRefusal(
  member: RegisterMember | undefined,
  weekNumber: number,
  dueHere: (uid: string, weekNumber: number) => boolean,
): { away: true } | string | null {
  if (!member) return LINE_REFUSAL.notARow;
  if (member.awayAt?.some((each) => each.weekNumber === weekNumber)) return { away: true };
  if (!dueHere(member.uid, weekNumber)) return `${member.displayName} wasn't in this group in week ${weekNumber}.`;
  if (weekNumber < member.joinedWeekNumber) return `${member.displayName} hadn't joined the group in week ${weekNumber}.`;
  return null;
}

/** Where somebody away this week is going: the host group's name and its session's day, or null when it cannot be said. */
async function hostSessionOf(
  db: FirebaseFirestore.Firestore,
  run: CourseRunDoc,
  away: ReadonlyArray<{ weekNumber: number; groupId: string }>,
  weekNumber: number,
): Promise<{ groupName: string; dateKey: string } | null> {
  const groupId = away.find((each) => each.weekNumber === weekNumber)?.groupId;
  if (!groupId || !isAddressableId(groupId)) return null;
  const snap = await db.collection("courseGroups").doc(groupId).get();
  if (!snap.exists) return null;
  const host = normalizeCourseGroup(snap.id, snap.data() ?? {});
  const at = resolveSessions(run, host).find((each) => each.weekNumber === weekNumber);
  return { groupName: host.name.trim(), dateKey: at?.dateKey ?? "" };
}

/** The visit's own press to call one off, made by the person taking this register for somebody who came here. */
function cameHereCallOff(runId: string, uid: string, weekNumber: number, actor: SessionUser, now: Date): CallOffInput {
  return { runId, uid, weekNumber, byStaff: true, emailCount: null, actor, now };
}

/**
 * WHETHER THE PLACE AT THE OTHER SESSION IS CALLED OFF FOR SOMEBODY WHO CAME
 * HERE: the visit's own plan of calling it off (`planCallOff`), whatever its
 * own deadline says, since they came to their own group's session, which has
 * started (the route refuses before it starts); refused while that session's
 * own register records them as having come there.
 */
function cameHereStands(uid: string, weekNumber: number, actorUid: string, now: Date) {
  return (facts: VisitFacts): ReturnType<typeof planCallOff> => {
    const planned = planCallOff(facts, weekNumber, true, actorUid, now);
    if (!planned.ok) return planned;
    const { host, hostSession } = planned.plan;
    if (hostSession) {
      const id = attendanceDocId(facts.run.id, host.id, hostSession.weekNumber, hostSession.occurrence);
      const there = facts.registers.get(id);
      if (there && cameBy(normalizeCourseAttendance(id, there).records[uid])) {
        return { ok: false, status: 409, error: alreadyMarkedWords(facts.person.firstName, host.name, weekNumber) };
      }
    }
    return planned;
  };
}

/** One line as it stands on a stored register, as this route answers it. */
function lineNowOf(register: CourseAttendanceDoc, uid: string, viewerIsAdmin: boolean): LineNow {
  const mark = register.records[uid] ?? null;
  return {
    uid,
    answer: answerOf(mark, cameBy(mark) && register.online[uid] === true, register.heldOnlineForAll !== null),
    lateBy: lateByOf(register, uid),
    seen: seenOf(register.setBy[uid], viewerIsAdmin),
  };
}

export async function POST(req: Request, ctx: { params: Promise<{ groupId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { groupId } = await ctx.params;
  if (!isAddressableId(groupId)) return NextResponse.json({ error: "Group not found" }, { status: 404 });
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const gated = await gateGroupRegister(groupId, actor, db);
  if (!gated.ok) return NextResponse.json({ error: gated.error }, { status: gated.status });
  const { group, runId, isAdmin, facilitates, leads } = gated;

  // A register on any course an intake does not name is taken the older way,
  // and is refused before its body is read.
  const intake = await intakeNamingRun(db, runId);
  if (!intake) return NextResponse.json({ error: LINE_REFUSAL.olderWay }, { status: 409 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Expected a JSON object body." }, { status: 400 });
  }
  if (typeof body.sessionKey !== "string" || !SESSION_KEY.test(body.sessionKey)) {
    return NextResponse.json({ error: "sessionKey must name one of the group's sessions." }, { status: 400 });
  }
  const parsed = parseWanted(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const wanted = parsed.value;

  const runSnap = await db.collection("courseRuns").doc(runId).get();
  if (!runSnap.exists) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const session = resolveSessions(run, group).find((each) => each.sessionKey === body.sessionKey);
  if (!session) return NextResponse.json({ error: "sessionKey must name one of the group's sessions." }, { status: 400 });

  // Somebody given one session takes that session's register and no other.
  if (!isAdmin && !facilitates && !leads && !gated.givenSessions.includes(session.sessionKey)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (session.cancelled) {
    return NextResponse.json({ error: didNotHappenLine(group.name.trim() || "This group", session.dateKey) }, { status: 409 });
  }
  const writesNote = wanted.kind === "lineNote" || (wanted.kind === "line" && wanted.note !== null);
  if (writesNote && !readsLineNotesAt(gated, session.sessionKey)) {
    return NextResponse.json({ error: LINE_REFUSAL.noteNotYours }, { status: 403 });
  }
  // A note is about the person on the line and never reaches them, so nobody
  // writes, changes or takes away the note on their own line.
  if (writesNote && (wanted.kind === "line" || wanted.kind === "lineNote") && wanted.uid === actor.uid) {
    return NextResponse.json({ error: LINE_REFUSAL.noteOwnLine }, { status: 403 });
  }

  const [{ members, firstNames, awayHosts, dueHere }, holdsOnline, coverable] = await Promise.all([
    loadRegisterMembers(db, runId, groupId, { isAdmin: gated.isAdmin, staff: gated.isAdmin || gated.leadsProgramme, role: actor.role }),
    intakeHoldsSessionsOnline(db, intake),
    facilitates ? Promise.resolve([]) : facilitatorsByFirstName(db, group),
  ]);
  // SOMEBODY WITH A PLACE AT ANOTHER SESSION THAT WEEK has a line here that
  // says where they are going. The person taking the register may set it to
  // an answer that says they came here after all, which calls that place off
  // in the same write; any other answer, and a note, are refused.
  let cameHere: { uid: string; firstName: string } | null = null;
  if (wanted.kind === "line" || wanted.kind === "lineNote") {
    const member = members.find((each) => each.uid === wanted.uid);
    const refusal = rowRefusal(member, session.weekNumber, dueHere);
    if (typeof refusal === "string") return NextResponse.json({ error: refusal }, { status: 400 });
    if (refusal?.away && member) {
      const firstName = firstNames.get(member.uid) || member.displayName;
      if (wanted.kind === "line" && wanted.answer !== null && answerCame(wanted.answer)) cameHere = { uid: member.uid, firstName };
      else {
        const host = await hostSessionOf(db, run, awayHosts.get(member.uid) ?? [], session.weekNumber);
        const words = wanted.kind === "line" ? elsewhereLineWords(firstName, host?.groupName ?? "", host?.dateKey ?? "") : awayMarkRefusal(firstName, host?.groupName ?? "");
        return NextResponse.json({ error: words }, { status: 400 });
      }
    }
  }
  const startsOnline = holdsOnline || sessionHeldOnline(group, session);

  const ref = db.collection("courseAttendance").doc(attendanceDocId(runId, groupId, session.weekNumber, session.occurrence));
  const now = new Date();
  let result: LineSaveResult | null = null;
  const cameMarks: (AttendanceStatus | null)[] = [];

  try {
    await db.runTransaction(async (tx) => {
      cameMarks.length = 0;
      const snap = await tx.get(ref);
      const fresh = await sessionInTransaction(tx, db, run, groupId, session);
      if (!fresh.ok) throw new SessionGoneError(fresh.reason, fresh.dateKey);
      const data = snap.data() ?? {};
      const stored = normalizeCourseAttendance(snap.id || ref.id, data);
      if (data.pushedAt) throw new FinishedError();
      const firstSave = stored.shape !== INTAKE_REGISTER_SHAPE;
      // Taken the older way before this route reached it: its own route keeps it.
      if (firstSave && registerIsTaken(data)) throw new OlderWayError();
      if (!isAdmin && !facilitates && !leads && !holdsGivenCover(stored.cover, actor.uid, now)) throw new NotYoursError();
      // Came here after all: their place at the other session that week is
      // called off by the visit's own writer, read here and written with
      // this line. Nobody is emailed.
      const calledOff = cameHere ? await callOffIn(tx, db, cameHereCallOff(runId, cameHere.uid, session.weekNumber, actor, now), cameHereStands(cameHere.uid, session.weekNumber, actor.uid, now), false) : null;
      if (calledOff && !calledOff.ok) {
        // Called off since the page was opened: their line changed, and is an ordinary line now.
        if ("kind" in calledOff && calledOff.kind === "no-visit") throw new MovedOnError(lineNowOf(stored, cameHere?.uid ?? "", isAdmin));
        throw new CameHereRefused(calledOff.status === 404 ? 409 : calledOff.status, calledOff.error);
      }
      // ANY OTHER ANSWER THAT SAYS THEY CAME: their place, read again here, so
      // a visit arranged (or one here called off) since the roster was read is
      // not met by a line saying they came to this session as well.
      if (!cameHere && wanted.kind === "line" && wanted.answer !== null && answerCame(wanted.answer)) {
        const placeSnap = await tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(runId, wanted.uid)));
        const place = placeSnap.exists ? normalizeCourseEnrolment(placeSnap.id, placeSnap.data() ?? {}) : null;
        if (!place || place.runId !== runId || place.status !== "active" || !isDueAt(place, { groupId, weekNumber: session.weekNumber })) {
          throw new MovedOnError(lineNowOf(stored, wanted.uid, isAdmin));
        }
      }
      if (cameHere && calledOff?.ok) {
        const where = { groupName: calledOff.plan.host.name.trim(), dateKey: calledOff.plan.hostSession?.dateKey ?? "" };
        // Not before this session has started: until then nobody has come to
        // it, and the visit is called off on its own, telling the people it told.
        if (!fresh.startsAt || now.getTime() < fresh.startsAt.getTime()) {
          throw new CameHereRefused(409, cameHereTooSoonWords(cameHere.firstName, where.groupName, where.dateKey));
        }
        // Asked first: the register cannot give that place back, so it is
        // given up only once the person taking the register has said yes.
        if (wanted.kind !== "line" || !wanted.givesUpPlace) {
          throw new AskFirstError({ uid: cameHere.uid, ...where }, cameHereAskWords(cameHere.firstName, where.groupName, where.dateKey));
        }
      }

      const heldBefore = firstSave ? (stored.heldOnlineForAll !== null || startsOnline) : stored.heldOnlineForAll !== null;
      const heldAfter = wanted.kind === "heldOnlineForAll" ? wanted.on : heldBefore;
      const records: Record<string, AttendanceStatus | FieldValue> = {};
      const online: Record<string, boolean | FieldValue> = {};
      const lateBy: Record<string, LateBy | FieldValue> = {};
      const stamps: Record<string, { byUid: string; at: Date; how: ReturnType<typeof setterHow> } | FieldValue> = {};
      const notes: Record<string, { text: string; byUid: string; at: Date } | FieldValue> = {};
      let changedLines = 0;
      let storedAnswer: LineAnswer | null = null;

      /** One line written: its mark, online beside a mark that says they came, how late beside Late, and its stamp when it moved. */
      const writeLine = (uid: string, mark: AttendanceStatus, where: boolean | null, by: LateBy | null): boolean => {
        const beforeMark = stored.records[uid] ?? null;
        const beforeOnline = cameBy(beforeMark) ? stored.online[uid] === true : undefined;
        const afterOnline = cameBy(mark) ? where === true : undefined;
        const movedLine =
          lineMoved({ mark: beforeMark, online: beforeOnline }, { mark, online: afterOnline }) || lateByOf(stored, uid) !== by;
        records[uid] = mark;
        if (cameBy(mark)) online[uid] = where === true;
        else if (Object.hasOwn(stored.online, uid) || Object.hasOwn((data[ONLINE] ?? {}) as object, uid)) online[uid] = FieldValue.delete();
        if (by !== null) lateBy[uid] = by;
        else if (Object.hasOwn((data[LATE_BY] ?? {}) as object, uid)) lateBy[uid] = FieldValue.delete();
        if (movedLine) {
          stamps[uid] = { byUid: actor.uid, at: now, how: setterHow(facilitates) };
          if (mark !== "excused") changedLines += 1;
        }
        cameMarks.push(mark);
        return movedLine;
      };
      /** One line cleared, back to no answer: its mark, where they were, how late and who set it go. */
      const clearLine = (uid: string) => {
        const has = (field: string) => Object.hasOwn((data[field] ?? {}) as object, uid);
        if (has("records")) records[uid] = FieldValue.delete();
        if (has(ONLINE)) online[uid] = FieldValue.delete();
        if (has(LATE_BY)) lateBy[uid] = FieldValue.delete();
        if (has(SET_BY)) stamps[uid] = FieldValue.delete();
      };
      /** The note on one line: written, or taken away by empty words. */
      const writeNote = (uid: string, text: string) => {
        if (text) notes[uid] = { text, byUid: actor.uid, at: now };
        else if (Object.hasOwn((data[LINE_NOTES] ?? {}) as object, uid)) notes[uid] = FieldValue.delete();
      };

      if (wanted.kind === "line") {
        if (lineMovedOn(wanted.seen, stored.setBy[wanted.uid], isAdmin)) throw new MovedOnError(lineNowOf(stored, wanted.uid, isAdmin));
        if (wanted.answer === null) clearLine(wanted.uid);
        else {
          const target = storedOf(wanted.answer, wanted.lateBy, heldAfter);
          writeLine(wanted.uid, target.mark, target.online, target.lateBy);
          // What the line reads as now it is stored: Joined online while held online for everybody is Here.
          storedAnswer = answerOf(target.mark, target.online === true, heldAfter);
        }
        if (wanted.note !== null) writeNote(wanted.uid, wanted.note);
      } else if (wanted.kind === "lineNote") {
        writeNote(wanted.uid, wanted.text);
      } else if (wanted.kind === "heldOnlineForAll") {
        // Every line that says the person came follows the switch; nobody's
        // answer or stamp moves with it: who switched it, and when, is kept
        // on the switch.
        for (const [uid, mark] of Object.entries(stored.records)) {
          if (cameBy(mark)) online[uid] = wanted.on;
        }
      } else {
        // Whether each of the group's facilitators was there, as this press
        // leaves the record: a press that takes the register in their place
        // during the session records every one with no entry not there, in
        // the same write (asked as "would take it", before the lines are
        // chosen). The line of one recorded not there is left to set, and
        // Finish waits for it.
        const wouldCover =
          !facilitates &&
          !sessionHasEnded(fresh.endsAt, now) &&
          saveTakesCover({ changedLines: 1, cover: stored.cover, markedByUid: stored.markedByUid, setBy: stored.setBy, facilitatorUids: group.facilitatorUids });
        const recordAfter: Record<string, Pick<FacilitatorPresence, "state">> = { ...stored.facilitatorRecord };
        if (wouldCover) for (const facilitator of coverable) recordAfter[facilitator.uid] ??= { state: "not-there" };
        const due = rowsDueIn(members, session.weekNumber, dueHere);
        const running = runningUids({
          rows: due.map((row) => row.uid),
          facilitatorUids: group.facilitatorUids,
          facilitatorRecord: recordAfter,
          cover: stored.cover,
        });
        const notThere = new Set(group.facilitatorUids.filter((uid) => recordAfter[uid]?.state === "not-there"));
        const lines = everyoneElseLines({ rows: members, weekNumber: session.weekNumber, dueHere, register: stored, running, heldOnlineForAll: heldAfter, leaves: notThere });
        for (const [uid, line] of lines) writeLine(uid, line.mark, line.online, null);
      }

      const keys = new Set([...Object.keys((data.records ?? {}) as object), ...Object.keys(records)]);
      for (const [uid, mark] of Object.entries(records)) if (typeof mark !== "string") keys.delete(uid);
      if (keys.size > ATTENDANCE_LIMITS.maxRecords) throw new FullError();

      // TAKEN IN A FACILITATOR'S PLACE, as the register's own save takes it.
      const takesCover =
        !facilitates &&
        saveTakesCover({
          changedLines,
          cover: stored.cover,
          markedByUid: stored.markedByUid,
          setBy: stored.setBy,
          facilitatorUids: group.facilitatorUids,
        });
      const presence: Record<string, { state: "not-there" | "late" | "there"; arrivedAt?: Date; byUid: string; at: Date; how: "cover" | "arrived" }> = {};
      if (takesCover && !sessionHasEnded(fresh.endsAt, now)) {
        for (const facilitator of coverable) {
          if (stored.facilitatorRecord[facilitator.uid]) continue;
          presence[facilitator.uid] = { state: "not-there", byUid: actor.uid, at: now, how: "cover" };
        }
      }
      if (facilitates) {
        const arrived = presenceOnSave({ uid: actor.uid, cover: stored.cover, entry: stored.facilitatorRecord[actor.uid], now, endsAt: fresh.endsAt });
        if (arrived) presence[actor.uid] = { ...arrived, byUid: actor.uid, at: now, how: "arrived" };
      }

      tx.set(
        ref,
        {
          runId,
          groupId,
          weekNumber: session.weekNumber,
          occurrence: session.occurrence,
          [SHAPE]: INTAKE_REGISTER_SHAPE,
          ...(Object.keys(records).length > 0 ? { records } : {}),
          ...(Object.keys(online).length > 0 ? { [ONLINE]: online } : {}),
          ...(Object.keys(lateBy).length > 0 ? { [LATE_BY]: lateBy } : {}),
          ...(Object.keys(stamps).length > 0 ? { [SET_BY]: stamps } : {}),
          ...(Object.keys(notes).length > 0 ? { [LINE_NOTES]: notes } : {}),
          // Switched on (by the press, or by the first save of a register that
          // starts online), or off; left as it is otherwise.
          ...(heldAfter && stored.heldOnlineForAll === null ? { [HELD_ONLINE_FOR_ALL]: { byUid: actor.uid, at: now } } : {}),
          ...(!heldAfter && stored.heldOnlineForAll !== null ? { [HELD_ONLINE_FOR_ALL]: null } : {}),
          ...(takesCover ? { [COVER]: { kind: "self", byUid: actor.uid, at: now, covering: coverable.map((each) => each.uid) } } : {}),
          ...(Object.keys(presence).length > 0 ? { [FACILITATOR_RECORD]: presence } : {}),
          ...(changedLines > 0 ? { markedByUid: actor.uid } : {}),
          updatedAt: FieldValue.serverTimestamp(),
          ...(fresh.startsAt ? { sessionAt: fresh.startsAt } : {}),
        },
        { merge: true },
      );
      calledOff?.write();
      if (takesCover) {
        tx.set(
          db.collection(COURSE_AUDIT_COLLECTION).doc(),
          groupHistoryRow({
            kind: "register-covered",
            run: { id: runId },
            group,
            actor,
            detail: tookDetail(session.weekNumber, coverable.map((each) => each.firstName), ""),
            weekId: session.weekId,
            after: { kind: "self", covering: coverable.length },
          }),
        );
      }

      const key = session.sessionKey;
      if (wanted.kind === "line") {
        const by = wanted.answer === "late" ? wanted.lateBy : null;
        const stamp = stamps[wanted.uid];
        const seen = wanted.answer === null ? null : stamp ? now.toISOString() : seenOf(stored.setBy[wanted.uid], isAdmin);
        result = {
          ok: true,
          sessionKey: key,
          line: { uid: wanted.uid, answer: storedAnswer, lateBy: by, seen },
          ...(wanted.note !== null ? { lineNote: { uid: wanted.uid, text: wanted.note, at: wanted.note ? now.toISOString() : null } } : {}),
        };
      } else if (wanted.kind === "lineNote") {
        result = { ok: true, sessionKey: key, lineNote: { uid: wanted.uid, text: wanted.text, at: wanted.text ? now.toISOString() : null } };
      } else if (wanted.kind === "heldOnlineForAll") {
        result = { ok: true, sessionKey: key, heldOnlineForAll: wanted.on };
      } else {
        result = { ok: true, sessionKey: key, set: Object.keys(records).length, at: now.toISOString() };
      }
    });
  } catch (err) {
    if (err instanceof MovedOnError) {
      const firstName = firstNames.get(err.line.uid) ?? "";
      return NextResponse.json({ error: lineMovedOnWords(firstName, err.line.answer, err.line.lateBy), line: err.line }, { status: 409 });
    }
    if (err instanceof CameHereRefused) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AskFirstError) return NextResponse.json({ error: err.message, elsewhere: err.elsewhere }, { status: 409 });
    if (err instanceof FinishedError) return NextResponse.json({ error: LINE_REFUSAL.finished }, { status: 409 });
    if (err instanceof OlderWayError) return NextResponse.json({ error: LINE_REFUSAL.olderWay }, { status: 409 });
    if (err instanceof NotYoursError) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (err instanceof FullError) {
      return NextResponse.json(
        { error: `This register is full (maximum ${ATTENDANCE_LIMITS.maxRecords} people). A group this size needs splitting.` },
        { status: 409 },
      );
    }
    if (err instanceof SessionGoneError) {
      return NextResponse.json(
        {
          error:
            err.reason === "cancelled"
              ? didNotHappenLine(group.name.trim() || "This group", err.dateKey)
              : `Week ${session.weekNumber} isn't a taught session of this group's schedule.`,
        },
        { status: 409 },
      );
    }
    throw err;
  }

  // THE CHECK-IN, as the register's own save reaches it: somebody marked
  // there while it is open gets their own row on it, with no email.
  if (cameMarks.some((mark) => cameBy(mark))) {
    try {
      await reachLateMarks(db, { runId, group, session, marked: cameMarks, markedBy: actor.uid, now: new Date() });
    } catch (err) {
      console.error("[attendance line] the check-in's late rows failed", runId, groupId, session.sessionKey, err instanceof Error ? err.message : String(err));
    }
  }
  return NextResponse.json(result);
}
