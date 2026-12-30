import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntakeIfKnown } from "@/lib/applications/intakes/placing/intakeRun";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { leadFirstNamesOf, readRunLeads } from "@/lib/courses/programmeLead";
import { isAddressableId } from "@/lib/addressableId";
import {
  gateGroupRegister,
  loadRegisterMembers,
  readSessionRegister,
  registerSessionAccess,
} from "@/lib/courses/registerAccess";
import { holdsCover } from "@/lib/courses/registerCover/model";
import { resolveSessions, type ResolvedSession } from "@/lib/courses/sessions";
import { isBlockWeek, partsOf } from "@/lib/courses/weekBlocks/model";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { ATTENDANCE_STATUSES, attendanceDocId, type AttendanceStatus } from "@/lib/firestore/courseAttendance";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import {
  COURSE_SESSION_REPORTS_COLLECTION,
  SESSION_REPORT_LIMITS,
  normalizeSessionReport,
  sessionReportId,
  type CourseSessionReportDoc,
  type ReportPart,
} from "@/lib/firestore/courseSessionReports";
import { CAME, reportWindowOf, windowStateAt, type ReportWindow, type WindowState } from "./model";
import { REPORT_REFUSAL } from "./words";

/**
 * WHO WRITES A SESSION REPORT, AND WHAT A SESSION'S REPORT CAN PICK FROM, in
 * one place: the report route and the facilitator's page both ask here, so
 * the page offers exactly what the route will take.
 *
 * ── WHO ─────────────────────────────────────────────────────────────────────
 * A live facilitator of THIS group (named in `facilitatorUids` with standing,
 * on a group that is not archived), on a run that is not being destroyed;
 * and whoever took one session's register in a facilitator's place, for
 * that session, while it holds (`gateCoveringReportWriter`). Each writes
 * their own report: a co-facilitator never reads
 * another's, and the programme's lead and admins read reports on the
 * programme's own page and write none. A missing group and a group the caller
 * does not facilitate are one 403, so probing ids tells nobody which groups
 * exist; an admin, who could read the group anyway, is told it is missing or
 * that reports are its facilitators' to write.
 *
 * ── WHAT IT PICKS FROM ──────────────────────────────────────────────────────
 * The session's register: its rows as the writer sees them on the register
 * (`loadRegisterMembers`: the people Publish has told), never the group's own
 * facilitators, and who of them the register has down as here, as its marks
 * stand when asked, whether or not it is finished yet. The week's
 * parts come from the group's own copy of the week when it has one, the run's
 * otherwise: what the group read.
 */

/** One person a report can pick: their uid and the name the register gives them. */
export type ReportPerson = { uid: string; name: string; firstName: string };

export type ReportGate =
  | {
      ok: true;
      group: CourseGroupDoc;
      run: CourseRunDoc;
      /** True for a facilitator who is also an admin: the register shows them everybody placed. */
      isAdmin: boolean;
      /** The writer's role, for the name the register shows each person by (`nameForViewer`). */
      role: string;
      /**
       * The facilitators whose place the writer took, for a writer admitted
       * because they took this session's register (`gateCoveringReportWriter`):
       * the report is labelled "covering for Josh". Empty for a facilitator.
       */
      coveringFor: string[];
    }
  | { ok: false; status: 403 | 404; error: string };

/** The gate's answer to somebody it admits. */
export type ReportWriter = Extract<ReportGate, { ok: true }>;

/**
 * Decide whether `actor` may write a report on this group, off the group's
 * document and its run's. The answer carries the status and a sentence, never
 * a response, so the module stays free of `next/server`.
 */
export async function gateReportWriter(db: Firestore, actor: SessionUser, groupId: string): Promise<ReportGate> {
  if (!isAddressableId(groupId)) return { ok: false, status: 404, error: "Group not found" };
  const groupSnap = await db.collection("courseGroups").doc(groupId).get();
  const group = groupSnap.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
  const facilitates = Boolean(
    group && !group.archived && isNamedWithStanding(actor, "courseGroups.facilitatorUids", group.facilitatorUids),
  );
  if (!facilitates) {
    if (actor.role !== "admin") return { ok: false, status: 403, error: "Forbidden" };
    // Reachable only by an admin, who could read the group anyway.
    if (!group) return { ok: false, status: 404, error: "Group not found" };
    return { ok: false, status: 403, error: REPORT_REFUSAL.notYours };
  }
  if (!group || !isAddressableId(group.runId)) return { ok: false, status: 404, error: "Group not found" };
  const runSnap = await db.collection("courseRuns").doc(group.runId).get();
  // A run being destroyed is gone already for everybody it served.
  if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true) {
    return { ok: false, status: 404, error: "Group not found" };
  }
  return {
    ok: true,
    group,
    run: normalizeCourseRun(runSnap.id, runSnap.data() ?? {}),
    isAdmin: actor.role === "admin",
    role: actor.role,
    coveringFor: [],
  };
}

/**
 * THE SECOND WAY TO WRITE ONE SESSION'S REPORT: whoever took that session's
 * register in a facilitator's place, while the cover holds (a lead or an
 * admin who covered it, or somebody given it, until it ends), on a live group
 * of a run that is not being destroyed. Asked only once `gateReportWriter`
 * has refused somebody. Null for anybody else, who keeps the first gate's
 * refusal. The report is theirs, one per writer per session as for any
 * writer, and records whose place they took. An admin or a lead who did not
 * take the register still writes none, and nor does somebody who took it but
 * no longer passes the register's own gate (`gateGroupRegister`, asked again
 * here): a lead replaced since, or a grant that has ended.
 */
export async function gateCoveringReportWriter(
  db: Firestore,
  actor: SessionUser,
  groupId: string,
  sessionKey: string,
  now: Date,
): Promise<ReportWriter | null> {
  if (!isAddressableId(groupId)) return null;
  // The register's own gate, asked at the moment they write: somebody who
  // took a register as the programme's lead and has stopped being it, or
  // whose grant has ended, writes nothing.
  const registerGate = await gateGroupRegister(groupId, actor, db);
  if (!registerGate.ok) return null;
  const group = registerGate.group;
  if (group.archived || !isAddressableId(group.runId)) return null;
  const register = await readSessionRegister(db, group.runId, group.id, sessionKey);
  if (!register || !holdsCover(register.cover, actor.uid, now)) return null;
  if (!registerSessionAccess(registerGate, { uid: actor.uid, sessionKey, cover: register.cover, now }).writes) return null;
  const runSnap = await db.collection("courseRuns").doc(group.runId).get();
  if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true) return null;
  return {
    ok: true,
    group,
    run: normalizeCourseRun(runSnap.id, runSnap.data() ?? {}),
    isAdmin: actor.role === "admin",
    role: actor.role,
    coveringFor: register.cover?.covering ?? [],
  };
}

/**
 * WHETHER THIS WRITER MAY NOTE PEOPLE, asked by the report route before it
 * stores any note about a person ("Anybody to mention?") and by the notes'
 * reader before it reads a writer's own back: the one predicate, so a writer
 * who takes a session without the facilitator's standing is answered here
 * once. Today it is every writer the report's gate admits.
 */
export function writesNotesAboutPeople(gated: ReportWriter): boolean {
  return gated.ok;
}

/**
 * WHETHER THIS COURSE TAKES THE REPORT IN TWO PARTS: true on a course an
 * intake names, false on any other, and null when that cannot be known (the
 * terms unread, and no combined form naming the run: `runNamedByIntakeIfKnown`),
 * which is logged. A stored report decides its own kind before this is asked
 * (`reportKindOf`).
 */
export async function courseTakesTwoParts(db: Firestore, runId: string): Promise<boolean | null> {
  const named = await runNamedByIntakeIfKnown(db, runId);
  if (named === null) console.error("[session report] could not read which kind of report the course takes", runId);
  return named;
}

/** The group's sessions, as its register's columns resolve them. */
export function sessionsOf(run: CourseRunDoc, group: CourseGroupDoc): ResolvedSession[] {
  return resolveSessions(run, group);
}

export type ReportSession = {
  window: ReportWindow;
  state: WindowState;
  /** False when the session's register says it did not happen. */
  held: boolean;
  /**
   * True once the session's register is finished (its push stamped). Until
   * then `came` is the marks so far: the report opens at the session's start,
   * and the register leads to it from then on, finished or not.
   */
  finished: boolean;
  /** Who the register has down as here, never the group's facilitators, by name. */
  came: ReportPerson[];
  /** Everybody on the register, never the group's facilitators, by name. */
  inGroup: ReportPerson[];
  /** The week's parts, as the group read it. */
  parts: ReportPart[];
  /**
   * What the register says beside each person who came, by uid: joined
   * online, and the group a visitor belongs to that week ("" for one of the
   * group's own). For the notes about people on a report in two parts.
   */
  beside: Record<string, { online: boolean; from: string }>;
  /** Who the register has down as not here (absent or excused), by name: "Ola wasn’t here." */
  notHere: ReportPerson[];
};

/**
 * What one session's report can pick from, and whether it is open, for a
 * writer the gate has admitted. Null for a session the group does not hold,
 * one called off and one with no date: none of them has a report.
 */
export async function loadReportSession(
  db: Firestore,
  gated: ReportWriter,
  sessionKey: string,
  now: Date,
  sessions: readonly ResolvedSession[] = sessionsOf(gated.run, gated.group),
): Promise<ReportSession | null> {
  const { run, group } = gated;
  const window = reportWindowOf(sessions, sessionKey);
  if (!window) return null;
  const { session } = window;
  const [registerSnap, roster, week] = await Promise.all([
    db.collection("courseAttendance").doc(attendanceDocId(run.id, group.id, session.weekNumber, session.occurrence)).get(),
    // The register's rows as this writer sees them: the people Publish has
    // told, or everybody placed for a facilitator who is also an admin, each
    // named as the register names them for this writer.
    loadRegisterMembers(db, run.id, group.id, { isAdmin: gated.isAdmin, staff: gated.isAdmin, role: gated.role }, session.weekNumber),
    resolveWeekDoc(db, run.id, group.id, session.weekId),
  ]);
  const register = registerSnap.exists ? (registerSnap.data() ?? {}) : {};
  const marks = (register.records && typeof register.records === "object" ? register.records : {}) as Record<string, unknown>;
  const facilitators = new Set(group.facilitatorUids);
  const rows = roster.members.filter((member) => !facilitators.has(member.uid));
  const inGroup = rows
    // The first name is the one each goes by, whatever name the row shows.
    .map((member) => ({ uid: member.uid, name: member.displayName, firstName: roster.firstNames.get(member.uid) ?? "" }));
  const came = inGroup.filter((person) => {
    const mark = marks[person.uid];
    return ATTENDANCE_STATUSES.includes(mark as AttendanceStatus) && CAME.includes(mark as AttendanceStatus);
  });
  const online = (register.online && typeof register.online === "object" ? register.online : {}) as Record<string, unknown>;
  const beside: ReportSession["beside"] = {};
  for (const person of came) {
    const row = rows.find((member) => member.uid === person.uid);
    const visit = row?.visitingFrom?.find((each) => each.weekNumber === session.weekNumber);
    beside[person.uid] = { online: online[person.uid] === true, from: visit?.groupName ?? "" };
  }
  const notHere = inGroup.filter((person) => marks[person.uid] === "absent" || marks[person.uid] === "excused");
  const parts =
    week.week && isBlockWeek(week.week)
      ? partsOf(week.week.blocks)
          .slice(0, SESSION_REPORT_LIMITS.parts)
          .map((part) => ({ id: part.id, title: part.title.slice(0, SESSION_REPORT_LIMITS.partTitle) }))
      : [];
  return {
    window,
    state: windowStateAt(window, now),
    // A session called off was never held, whatever its register says (and
    // `reportWindowOf` has already refused one): the register's own switch
    // speaks only for a session that met.
    held: !session.cancelled && register.held !== false,
    finished: Boolean(register.pushedAt),
    came,
    inGroup,
    parts,
    beside,
    notHere,
  };
}

/** The caller's own report on one session, or null when they have sent none. */
export async function readOwnReport(
  db: Firestore,
  run: { id: string },
  group: { id: string },
  sessionKey: string,
  writerUid: string,
): Promise<CourseSessionReportDoc | null> {
  const snap = await db
    .collection(COURSE_SESSION_REPORTS_COLLECTION)
    .doc(sessionReportId(run.id, group.id, sessionKey, writerUid))
    .get();
  if (!snap.exists) return null;
  const report = normalizeSessionReport(snap.id, snap.data() ?? {});
  // Held to what the id says, so a row put there by hand is nobody's report.
  return report && report.runId === run.id && report.groupId === group.id && report.writerUid === writerUid ? report : null;
}

/**
 * Every lead's first name, the lead first (an intake's co-leads after the
 * lead), for "Claudia and admins read this"; empty with no lead who stands.
 */
export async function leadFirstNames(db: Firestore, runId: string): Promise<string[]> {
  return leadFirstNamesOf(await readRunLeads(db, runId));
}
