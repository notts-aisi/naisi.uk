import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { memberCurrentWeek, resolveCalendar } from "@/lib/courses/groupResolve";
import {
  gateGroupRegister,
  gateGroupRegisterRead,
  isAddressableId,
  loadMirrorMembers,
  awayMarkRefusal,
  isRowForWeek,
  loadRegisterMembers,
  rowsOfWeeks,
  marksExcused,
  readsFacilitatorRecord as readsFacilitatorRecordOf,
  registerSessionAccess,
  type RegisterMember,
} from "@/lib/courses/registerAccess";
import {
  givenStanding,
  registerCoverExtras,
  standingFacilitators,
  type NamedPerson,
  type RegisterCoverExtras,
} from "@/lib/courses/registerCover/view";
import { didNotHappenLine, leaversOfGroup, readRunRecords } from "@/lib/courses/programmeAttendance";
import { readRegisterEnding, type RegisterEnding } from "@/lib/courses/registerEnding";
import { readPushEmails } from "@/lib/courses/pushEmail";
import { readCoursesConfig } from "@/lib/firestore/config";
import {
  resolveSessions,
  sessionInstants,
  type ResolvedSession,
} from "@/lib/courses/sessions";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import {
  ATTENDANCE_LIMITS,
  ATTENDANCE_STATUSES,
  COVER,
  EXCUSAL_KEPT,
  EXCUSED_IN_ADVANCE,
  FACILITATOR_RECORD,
  ONLINE,
  ONLINE_SAID,
  SET_BY,
  attendanceDocId,
  cameBy,
  normalizeCourseAttendance,
  type AttendanceStatus,
  type CourseAttendanceDoc,
  type ExcusalKept,
  type LineSetterHow,
} from "@/lib/firestore/courseAttendance";
import { groupHistoryRow } from "@/lib/courses/groupChange/facts";
import { facilitatorsByFirstName } from "@/lib/courses/registerCover/people";
import { sessionInTransaction } from "@/lib/courses/registerCover/sessionInTransaction";
import {
  holdsGivenCover,
  lineMoved,
  presenceOnSave,
  saveTakesCover,
  sessionHasEnded,
  setterHow,
  startedByFacilitator,
} from "@/lib/courses/registerCover/model";
import { REGISTER_COVER_REFUSAL, tookDetail } from "@/lib/courses/registerCover/words";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import {
  CorrectionFullError,
  CorrectionMissingError,
  CorrectionNotHeldError,
  CorrectionUnfinishedError,
  namesGoneBy,
  readLineCorrection,
  writeLineCorrection,
  type WantedLine,
} from "@/lib/courses/registerCorrection/line";
import { parseCorrectionReason } from "@/lib/courses/registerCorrection/model";
import { registerCorrectionExtras, type RegisterCorrectionExtras } from "@/lib/courses/registerCorrection/view";
import { excuseFactsForGroup, type ExcuseFacts } from "@/lib/courses/excused/facts";
import { EXCUSAL_STANDS, EXCUSED_BY_ADMIN_OR_LEAD, excusalStandsFor } from "@/lib/courses/excused/marking";
import { CORRECTION_REFUSAL } from "@/lib/courses/registerCorrection/words";
import {
  normalizeCourseRun,
  normalizeCourseWeek,
  type CourseRunDoc,
} from "@/lib/firestore/courses";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { reachLateMarks } from "@/lib/surveys/checkIns/lateMark";
import { intakeNamingRun, runNamedByIntakeIfKnown } from "@/lib/applications/intakes/placing/intakeRun";
import { OLDER_SAVE_REFUSAL } from "@/lib/courses/registerLine/words";
import { marksLateBy } from "@/lib/courses/registerLine/answers";
import { lateByGoes } from "@/lib/courses/registerLine/reading";
import { intakeHoldsSessionsOnline, sessionHeldOnline } from "@/lib/courses/registerLine/startsOnline";
import { registerLineExtras, type AwayHost, type RegisterLineExtras } from "@/lib/courses/registerLine/view";
import { INTAKE_REGISTER_SHAPE, LATE_BY, registerIsTaken } from "@/lib/firestore/courseAttendance";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { firstNameOfUser, readRunLeads, standingUserOf } from "@/lib/courses/programmeLead";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { coverIsLive } from "@/lib/courses/registerCover/model";
import { readsLineNotesAt } from "@/lib/courses/registerAccess";

/**
 * THE ATTENDANCE REGISTER for one group: the whole grid on GET, one session's
 * marks on POST, an admin's correction to a LOCKED register on PATCH.
 *
 * `courseAttendance` is `read/write: if false` in firestore.rules, so no
 * client ever touches it. This file and its two siblings (`attendance/push`,
 * `participant-notes`) are the only paths to the data in either direction.
 * The access rule lives in `src/lib/courses/registerAccess.ts`: every write
 * answers to `gateGroupRegister`, and this GET to `gateGroupRegisterRead`,
 * which also lets the lead of the programme that names the run read.
 *
 * ── A COLUMN IS A SESSION, NOT A WEEK ───────────────────────────────────────
 * Columns come from `resolveSessions`, so a group that meets twice in a week
 * gets two, each with its own register document, its own held switch and its
 * own push. For every group that meets once, which is all of them today, the
 * columns and the register ids are exactly what they were.
 *
 * ── THE DRAFT / FINISHED BOUNDARY ───────────────────────────────────────────
 * A register is a DRAFT the facilitator saves as often as they like during the
 * session, and finishing it (the push route: "Finish the register" while next
 * week's email is on its schedule, "Push attendance" while the push still
 * sends that email) is the state change: the register locks and the enrolment
 * rollups are recomputed from it. After that:
 *  · POST REFUSES. A facilitator who needs a mark changed asks an admin, and
 *    the reason is not procedural: the push is what mailed the group and moved
 *    the numbers a reviewer reads, so a quiet edit afterwards would leave the
 *    record and the mirror describing different sessions.
 *  · PATCH is that admin's door, and every mark it moves appends its own
 *    `courseAudit` row saying what changed and from what to what.
 * A learner sees their own mark only once the register is pushed, which is
 * what makes the draft a draft.
 *
 * ── MID-RUN JOINERS ─────────────────────────────────────────────────────────
 * `courseEnrolments.joinedWeekNumber` travels with every member and SCOPES the
 * grid: the UI renders the cells before it as inert, and the write gate
 * REFUSES them. Without that, someone who joined in week 5 reads as four weeks
 * absent, a record that is not merely unkind but false.
 *
 * ── V2-3: THE COLUMNS ARE THE GROUP'S RHYTHM ────────────────────────────────
 * Every calendar question here is asked of the GROUP's resolved calendar: its
 * own pacing when its facilitator has set one, the run's otherwise. A group
 * that inserted its own reading week is a group that did not meet that week,
 * and a register offering a column for a session nobody held invites a
 * facilitator to mark a room full of people absent from a class that never
 * happened. Column TITLES resolve group-first too, so a week the facilitator
 * has forked and renamed reads under the name their members see.
 *
 * ── IN THE ROOM OR ONLINE ───────────────────────────────────────────────────
 * Somebody marked present, late or left early was either in the room or
 * joined online, and the register keeps which beside its marks (`online`,
 * `uid -> true` online or `false` in the room), never as a sixth mark. Every
 * mark that says somebody came writes their entry: the place the press
 * gives, or the one the register already keeps, or, the first time, their
 * own word in advance ("Joining online", `onlineSaid`), so somebody who said
 * they are joining online is put down as online until a facilitator says
 * they were in the room. Any other mark, or clearing one, takes the entry
 * away. A register written before this has none, and everybody on it was in
 * the room. An admin's correction of a finished register moves it on the
 * same lane as a mark, with its own audit row.
 *
 * ── A SESSION CANCELLED THROUGH "CHANGE A SESSION" ─────────────────────────
 * Its column reads as not held, as the lead's tabs and the register jobs
 * read it, whatever its register says, and its register needs nothing: a
 * mark, the held switch, a note and an admin's correction are refused in the
 * register's words for a session that did not happen (the push route refuses
 * it the same way). Putting the session back is "Change a session"'s own
 * "Hold it as usual", never the register's switch.
 *
 * ── EXCUSED IS AN ADMIN'S OR THE PROGRAMME'S LEAD'S ─────────────────────────
 * Only an admin or the programme's lead (`marksExcused`, whether or not they
 * also facilitate the group; never a run's track lead by that alone) sets a
 * line to excused by hand, or changes a line where an excusal stands to
 * absent or not marked. An excusal stands for a person on a session when an
 * approved request to be excused covers it, their line is excused, or the
 * register keeps that it was when somebody recorded that they came
 * (`excusalKept`). There, a facilitator, a co-facilitator and somebody given
 * the session record only that the person came (present, late, left early)
 * or put the line back to excused; a line already excused goes through their
 * save untouched, and the person's word in advance stays with it. Anywhere
 * else they save every mark but excused, as before. Anything else in their
 * save is refused in one sentence, and nothing of the save is written. A save
 * that only sets or clears excused never takes the register in a
 * facilitator's place, and leaves who took it as it was. PATCH and the
 * column's correction hold a run's track lead to the same rule: no excused
 * set, and no line where an excusal stands left absent or not marked.
 * The GET tells the page which reader is which (`caller.marksExcused`) and
 * where an excusal stands (`excusalStands`).
 */

// ---------------------------------------------------------------------------
// Wire types (the contract the AttendanceGrid renders from)
// ---------------------------------------------------------------------------

/** One column: a session the group holds, and the state of its register. */
export type AttendanceSession = {
  weekNumber: number;
  /** 1-based. Two sessions in one week differ only here and in `sessionKey`. */
  occurrence: number;
  /** `sessionKey(weekNumber, occurrence)`. The key of every map below. */
  sessionKey: string;
  weekId: string;
  title: string;
  /** Civil date of the session, or "" when the calendar cannot resolve one. */
  dateKey: string;
  /**
   * False = the session did not happen: its register says so, or it was
   * cancelled through "Change a session". Out of every denominator.
   */
  held: boolean;
  /**
   * The facilitator's note on the session as a whole. "" for a caller the
   * gate admits only as the programme's lead: a register's notes are the
   * group's facilitators' and admins'.
   */
  notes: string;
  /** ISO instant of PUSH ATTENDANCE, or null while this is still a draft. */
  pushedAt: string | null;
  /**
   * One of the group's facilitators has started this register (saved a mark
   * or set a line), so somebody else saving on it is helping, not covering
   * (`startedByFacilitator`). False with no register yet.
   */
  facilitatorStarted: boolean;
  /** ISO instants the session starts and ends, or null with no day and time. */
  startsAt: string | null;
  endsAt: string | null;
};

export type AttendancePayload = {
  group: { id: string; name: string };
  /**
   * The grid's COLUMNS, in plan order: every session that has started (see
   * `columnsFor`). Breaks carry no week and no session, so they never appear.
   */
  sessions: AttendanceSession[];
  /**
   * The grid's ROWS: active members of the group, name-sorted. Names only,
   * by the names rule for the caller (`nameForViewer`: the committee and
   * admins see "Priya Shah (Pri)", a facilitator who is not on it the name
   * people go by). For anybody but an admin, only people Publish has told
   * their group. Somebody whose place records weeks in this group while they
   * are in another now is a row too, carrying those weeks (`inGroupWeeks`):
   * their cells in any other week are inert, and a mark there is refused.
   */
  members: RegisterMember[];
  /**
   * True when somebody placed in the group is not a row yet because Publish
   * has not told them their group. Never true for an admin.
   */
  notYetTold: boolean;
  /**
   * SOMEBODY WHO LEFT THE GROUP, read only, as the facilitator's group page shows "Sam
   * Whitfield, Left Fri 13 Nov": the people the lead's Attendance tab lists
   * in this group as having left (`leaversOfGroup`, the grid's own rule, so
   * the two agree), named as the rows are, name-sorted, each with the marks
   * this group's registers hold for them. They are NOT rows of the register: nobody can mark them
   * (a write's marks are checked against `members`), they count in no tally,
   * and nothing chases a session after they left, which is blank.
   */
  leavers: AttendanceLeaver[];
  /**
   * The marks, `sessionKey -> uid -> status`. Sparse in BOTH directions: an
   * absent key means "not marked", which is a real and common state (nobody
   * has opened the register yet) and is deliberately distinct from "absent".
   */
  records: Record<string, Record<string, AttendanceStatus>>;
  /**
   * WHERE EACH PERSON WHO CAME WAS, `sessionKey -> uid -> online`: true
   * joined online, false in the room, as the register keeps it beside the
   * marks above. Rows only, and only beside a mark that says they came
   * (present, late, left early). Somebody who came with no entry was in the
   * room: every register written before this was kept.
   */
  online: Record<string, Record<string, boolean>>;
  /**
   * WHO SAID THEY ARE JOINING ONLINE ("Joining online" on their programme
   * page), `sessionKey -> uids`, for each column: the grid says so beside
   * their cell, and puts them down as online when they are marked as having
   * come. Rows only, in the rows' order.
   */
  onlineSaid: Record<string, string[]>;
  /**
   * Post-session notes about individual participants, `sessionKey -> uid ->
   * note`. PERSONAL DATA ABOUT A NAMED STUDENT: served only to the group's
   * live facilitators and admins (`readsNotes` on the gate's answer), never
   * to the programme's lead, the cohort or the member it is about. Empty for
   * the lead, who reads the marks. The drawer that renders them says so in as
   * many words.
   */
  participantNotes: Record<string, Record<string, string>>;
  /**
   * True for an admin: the grid's own lane on a finished column (its cells,
   * and the resend of the week's email). Who corrects a finished register
   * with a reason is `caller.corrects`, which adds the people leading the
   * programme.
   */
  canEditPushed: boolean;
  /**
   * How this register ends, every value from a record: which button it is,
   * the session it finishes, when next week's email goes and who is chased if
   * nobody finishes. The page words it (`registerEndingWords.ts`).
   */
  ending: RegisterEnding;
  /**
   * WHO TOLD US IN ADVANCE THAT THEY CAN'T MAKE A SESSION ("Can't make it" on
   * their programme page, `src/lib/courses/cantMakeIt/`): each session of
   * the group, a column or still to come, where a row of the register said
   * so and is still excused on it, soonest first, with its day and whether
   * it has ended. Rows only, as every map here is. The grid says it over the
   * table for a session that has not ended, and beside the mark in a cell.
   */
  cantMakeIt: AttendanceCantMakeIt[];
  /**
   * WHO SET EACH LINE, AND WHEN, `sessionKey -> uid -> {name, at, how}`:
   * rows only, named by the names rule for the reader. `how: "self"` is the
   * person's own word before the session. A register written before lines
   * were stamped has none, and shows nobody.
   */
  setBy: RegisterCoverExtras["setBy"];
  /** WHO TOOK A SESSION'S REGISTER IN A FACILITATOR'S PLACE, by session key; absent for a session nobody covered. */
  covers: RegisterCoverExtras["covers"];
  /**
   * WHETHER EACH OF THE GROUP'S FACILITATORS WAS THERE, by session key. Sent
   * ONLY to admins and the programme's lead, never to a run's track lead by
   * that alone and never to anybody who facilitates the group: the key is
   * absent from every other reader's answer.
   */
  facilitatorRecord?: RegisterCoverExtras["facilitatorRecord"];
  /**
   * The group's facilitators who stand behind the role, by name: who Finish
   * asks about, and whose place a cover takes. `you` marks the reader.
   */
  facilitators: (NamedPerson & { you: boolean })[];
  /** What the reader may do here, so the page offers nothing a route would refuse. */
  caller: AttendanceCaller;
  /**
   * CORRECTED LINES, `sessionKey -> uid -> story`: what the line said
   * before, who set that and when, who corrected it and when, and who asked.
   * The reason only for the people who correct registers and the person who
   * gave it. Empty for somebody given one session.
   */
  corrections: RegisterCorrectionExtras["corrections"];
  /**
   * REQUESTS ABOUT LINES, `sessionKey -> uid -> request`: a waiting ask, or
   * what became of the newest one. Its reason and reply only for the people
   * who correct registers and the person who asked. Empty for somebody given
   * one session.
   */
  requests: RegisterCorrectionExtras["requests"];
  /**
   * REQUESTS TO BE EXCUSED, `sessionKey -> uid -> "waiting" | "excused"`:
   * for each row and each session on the page (a column, or one still to
   * come), one of two facts and nothing else (`src/lib/courses/excused/
   * facts.ts`): asked and waiting, or excused by an approved request. Never
   * the reason, never how often. Absent sessions and rows have none.
   */
  excuseRequests: ExcuseFacts;
  /**
   * WHERE AN EXCUSAL STANDS, `sessionKey -> uids`, for each column, rows
   * only, in the rows' order: an approved request to be excused covers the
   * person and the session, their line is excused, or somebody who does not
   * decide excusals recorded that they came over an excused line (the
   * register's `excusalKept`, read only beside a mark that says they came).
   * For a reader who is not an admin or the programme's lead
   * (`caller.marksExcused` false), such a cell offers only excused and the
   * marks that say the person came. Never who decided anything.
   */
  excusalStands: Record<string, string[]>;
} & Partial<RegisterLineExtras>;

/** What the reader is on this register, and what they may do on each session of it. */
export type AttendanceCaller = {
  standing: "admin" | "facilitator" | "lead" | "given";
  /** A live facilitator of the group, whatever else they are: their saves are stamped as a facilitator's and take nobody's place. */
  facilitates: boolean;
  readsNotes: boolean;
  readsFacilitatorRecord: boolean;
  /**
   * Corrects a finished register, a line or a whole column, with a reason:
   * an admin, or somebody leading the programme while the group is not
   * archived. A facilitator of the group asks for a correction instead.
   */
  corrects: boolean;
  /**
   * Marks somebody excused by hand, and changes an excusal that stands: an
   * admin, or the programme's lead, whether or not they also facilitate the
   * group (`marksExcused`); never a run's track lead by that alone. Anybody
   * else's register offers no Excused, and on a cell where an excusal stands
   * (`excusalStands`) only Excused and the marks that say the person came.
   */
  marksExcused: boolean;
  /** By session key, for each column. */
  sessions: Record<string, { writes: boolean; checksIn: boolean; readsCheckInTotals: boolean; reports: boolean; holdsCover: boolean }>;
};

/** One session where somebody told us in advance they can't make it. */
export type AttendanceCantMakeIt = {
  sessionKey: string;
  weekNumber: number;
  occurrence: number;
  /** Civil date of the session, "" when it has none. */
  dateKey: string;
  /** The session has ended: nothing more to say about it before it. */
  ended: boolean;
  /** The register's rows who said so, in the rows' order. */
  uids: string[];
};

/** Somebody who left the group, as the register lists them: read only. */
export type AttendanceLeaver = {
  uid: string;
  /**
   * Their name by the names rule for the caller, as the register's own rows
   * and the lead's tabs name people: never an address.
   */
  displayName: string;
  /** "Left Fri 13 Nov", or "Left" when the day is not on record. */
  left: string;
  /** Their marks on this group's registers, `sessionKey -> status`. */
  records: Record<string, AttendanceStatus>;
  /**
   * The sessions among those they joined online, by key. Absent when they
   * joined none online: every one was in the room.
   */
  online?: string[];
};

/** POST's answer. `marked` counts cells written, including cells cleared. */
export type AttendanceMarkResult = {
  ok: true;
  sessionKey: string;
  weekNumber: number;
  occurrence: number;
  marked: number;
  held: boolean;
};

/** PATCH's answer: the same, plus how many audit rows it appended. */
export type AttendanceEditResult = AttendanceMarkResult & { logged: number };

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

/** Matches the rules' `weekNumber` bounds and COURSE_FIELD_LIMITS.maxWeekPlanEntries. */
const MAX_WEEK_NUMBER = 60;

/** A group meeting more than twice in one week is not a shape this supports. */
const MAX_OCCURRENCE = 4;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A positive integer inside the plan's bounds, or null. */
function parseWeekParam(raw: string | null): number | null {
  if (!raw || !/^\d{1,3}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= MAX_WEEK_NUMBER ? n : null;
}

/**
 * Which columns the grid gets.
 *
 * Default: every session up to and including the cohort's CURRENT week,
 * `anchorWeekNumber`, so a group sitting in reading week still sees the taught
 * week it is anchored to rather than losing a column mid-break. Sessions that
 * have not started yet are not columns: an empty register for a session three
 * weeks out is noise a facilitator has to scroll past every time.
 *
 * `?week=N` widens that bound to include N. It is the escape hatch for the two
 * cases the default is wrong for, a group meeting on the very edge of the week
 * roll and a run whose `startDate` is not authored yet, and it can only ADD
 * columns, never hide one, so it cannot be used to make a marked session
 * vanish. The floor is the first session, so the surface is never an empty
 * table with nothing to explain itself.
 */
export function columnsFor(
  run: CourseRunDoc,
  group: CourseGroupDoc,
  sessions: ResolvedSession[],
  requestedWeek: number | null,
): ResolvedSession[] {
  let anchor = 0;
  // The week maths throws RangeError on an unusable start date, which is a
  // legitimate half-authored state rather than an error. Guarded on the
  // RESOLVED date, since a group's pacing override can be half-authored
  // exactly as a run's can.
  if (isValidDateKey(resolveCalendar(run, group).startDate)) {
    anchor = memberCurrentWeek(run, group).anchorWeekNumber;
  }
  const first = sessions[0]?.weekNumber ?? 0;
  const upTo = Math.max(anchor, requestedWeek ?? 0, first);
  return sessions.filter((s) => s.weekNumber <= upTo);
}

/** The body shape all three write paths parse out of a request. */
type SessionTarget = { weekNumber: number; occurrence: number };

function parseSessionTarget(
  body: Record<string, unknown>,
): { ok: true; value: SessionTarget } | { ok: false; error: string } {
  const weekNumber = body.weekNumber;
  if (
    typeof weekNumber !== "number" ||
    !Number.isInteger(weekNumber) ||
    weekNumber < 1 ||
    weekNumber > MAX_WEEK_NUMBER
  ) {
    return {
      ok: false,
      error: `weekNumber must be a whole number between 1 and ${MAX_WEEK_NUMBER}.`,
    };
  }
  const raw = body.occurrence;
  // ABSENT MEANS THE WEEK'S FIRST SESSION, which is what every client that
  // predates the occurrence dimension means by "week N".
  const occurrence = raw === undefined || raw === null ? 1 : raw;
  if (
    typeof occurrence !== "number" ||
    !Number.isInteger(occurrence) ||
    occurrence < 1 ||
    occurrence > MAX_OCCURRENCE
  ) {
    return {
      ok: false,
      error: `occurrence must be a whole number between 1 and ${MAX_OCCURRENCE}.`,
    };
  }
  return { ok: true, value: { weekNumber, occurrence } };
}

type IncomingMark = { uid?: unknown; status?: unknown; online?: unknown };

/**
 * The marks a write path is asking for, deduplicated by uid, LAST WINS. One
 * cell, one outcome, and the count that comes back is the number of cells that
 * actually changed hands rather than the length of the array.
 *
 * `online` is where somebody marked as having come was, when the press says
 * (true online, false in the room), keyed by uid beside the marks; a press
 * that does not say leaves it to `onlineAfter`. It is refused beside a mark
 * that does not say they came.
 */
function parseMarks(
  raw: unknown,
):
  | { ok: true; value: Map<string, AttendanceStatus | null>; online: Map<string, boolean> }
  | { ok: false; error: string } {
  const wanted = new Map<string, AttendanceStatus | null>();
  const online = new Map<string, boolean>();
  if (raw === undefined || raw === null) return { ok: true, value: wanted, online };
  if (!Array.isArray(raw)) return { ok: false, error: "marks must be a list." };
  if (raw.length > ATTENDANCE_LIMITS.maxRecords) {
    return {
      ok: false,
      error: `That's too many marks at once (maximum ${ATTENDANCE_LIMITS.maxRecords}).`,
    };
  }
  for (const entry of raw as IncomingMark[]) {
    if (!entry || typeof entry !== "object") {
      return { ok: false, error: "That mark looks malformed." };
    }
    const uid = entry.uid;
    if (typeof uid !== "string" || !uid) {
      return { ok: false, error: "That mark looks malformed." };
    }
    const status = entry.status;
    // `null` is the CLEAR instruction, and the only non-status value accepted.
    if (status !== null && !ATTENDANCE_STATUSES.includes(status as AttendanceStatus)) {
      return {
        ok: false,
        error: `status must be null or one of: ${ATTENDANCE_STATUSES.join(", ")}.`,
      };
    }
    const where = entry.online;
    if (where !== undefined && typeof where !== "boolean") {
      return { ok: false, error: "online must be true or false." };
    }
    if (typeof where === "boolean" && !cameBy(status as AttendanceStatus | null)) {
      return { ok: false, error: "online is only for somebody marked present, late or left early." };
    }
    wanted.set(uid, (status as AttendanceStatus | null) ?? null);
    if (typeof where === "boolean") online.set(uid, where);
    else online.delete(uid);
  }
  return { ok: true, value: wanted, online };
}

/**
 * WHERE SOMEBODY MARKED AS HAVING COME WAS, after a write: what the press
 * says, else what the register keeps beside a mark that already said they
 * came, else their own word in advance that they are joining online. A
 * facilitator who puts somebody in the room keeps them there through every
 * mark that still says they came.
 */
function onlineAfter(given: boolean | undefined, kept: unknown, said: unknown): boolean {
  if (typeof given === "boolean") return given;
  if (typeof kept === "boolean") return kept;
  return Boolean(said);
}

/**
 * Every uid must be an ACTIVE member of THIS group, a row of it for this
 * week (somebody whose place records a move is a row only in the weeks they
 * were in it), and no mark may land before the week they joined. Unknown uids are REFUSED, not silently dropped:
 * a register that quietly ignored half a batch would read as "marked" to the
 * facilitator who sent it.
 *
 * Clearing is exempt from the joined-week floor: a mark stranded there by an
 * edited `joinedWeekNumber` must stay removable.
 */
function checkMarksAgainstRoster(
  marks: Map<string, AttendanceStatus | null>,
  members: RegisterMember[],
  weekNumber: number,
  firstNames: ReadonlyMap<string, string> = new Map(),
): string | null {
  const byUid = new Map(members.map((m) => [m.uid, m]));
  for (const [uid, status] of marks) {
    const member = byUid.get(uid);
    if (!member) return "Someone in that batch isn't an active member of this group.";
    // A member of this group at another group's session that week (a
    // one-week visit): their line here says so and is never marked, the
    // mark lives on the host's register. Refused, clearing included.
    const away = member.awayAt?.find((each) => each.weekNumber === weekNumber);
    if (away) return awayMarkRefusal(firstNames.get(uid) ?? member.displayName, away.groupName);
    // A row of this register for some weeks and not this one: their place
    // records them in another group this week (`isRowForWeek`).
    if (status !== null && !isRowForWeek(member, weekNumber)) {
      return weekNumber < member.joinedWeekNumber
        ? `${member.displayName} hadn't joined the group in week ${weekNumber}.`
        : `${member.displayName} wasn't in this group in week ${weekNumber}.`;
    }
    if (status !== null && weekNumber < member.joinedWeekNumber) {
      return `${member.displayName} hadn't joined the group in week ${weekNumber}.`;
    }
  }
  return null;
}

/** Free-text session note, bounded and collapsed to what the doc will hold. */
function parseNotes(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "The session note must be text." };
  const text = raw.trim();
  if (text.length > ATTENDANCE_LIMITS.notes) {
    return {
      ok: false,
      error: `That note is too long (maximum ${ATTENDANCE_LIMITS.notes} characters).`,
    };
  }
  return { ok: true, value: text };
}

// ---------------------------------------------------------------------------
// Shared setup for the two write verbs
// ---------------------------------------------------------------------------

type WriteContext = {
  actor: Awaited<ReturnType<typeof getCurrentUser>> & object;
  db: FirebaseFirestore.Firestore;
  group: CourseGroupDoc;
  run: CourseRunDoc;
  runId: string;
  isAdmin: boolean;
  /** A live facilitator of this group. */
  facilitates: boolean;
  /** Leads the programme naming the run, or a track lead of it (not an admin). */
  leads: boolean;
  /** Leads the programme naming the run, and does not facilitate the group (not an admin, never a track lead by that alone). */
  leadsProgramme: boolean;
  /** The sessions the caller was given, while each holds. */
  givenSessions: string[];
  /** The group's facilitators and admins: the register's notes are theirs. */
  readsNotes: boolean;
  sessions: ResolvedSession[];
  session: ResolvedSession;
  members: RegisterMember[];
  /** The first name of each row, by uid, for a sentence about one of them. */
  firstNames: ReadonlyMap<string, string>;
  body: Record<string, unknown>;
};

/**
 * Everything both write paths need, in the order that keeps an unauthorized
 * caller from learning the API's shape: gate first, body second.
 *
 * Validating first is how an unauthorized caller gets told "maximum 40 marks"
 * instead of the uniform 403. Payload-shape errors are a description of the
 * API, and someone who may not read this register is not owed one.
 */
async function prepareWrite(
  groupId: string,
  req: Request,
): Promise<{ ok: true; ctx: WriteContext } | { ok: false; response: NextResponse }> {
  const fail = (error: string, status: number) => ({
    ok: false as const,
    response: NextResponse.json({ error }, { status }),
  });

  if (!isAddressableId(groupId)) return fail("Group not found", 404);

  const actor = await getCurrentUser();
  if (!actor) return fail("Not signed in", 401);

  const db = getAdminDb();
  if (!db) return fail("Server not configured", 500);

  const gated = await gateGroupRegister(groupId, actor, db);
  if (!gated.ok) return fail(gated.error, gated.status);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return fail("Invalid JSON body", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return fail("Expected a JSON object body.", 400);
  }

  const target = parseSessionTarget(body);
  if (!target.ok) return fail(target.error, 400);

  const [runSnap, { members, firstNames }] = await Promise.all([
    db.collection("courseRuns").doc(gated.runId).get(),
    loadRegisterMembers(db, gated.runId, groupId, { isAdmin: gated.isAdmin, staff: gated.isAdmin || gated.leadsProgramme, role: actor.role }),
  ]);
  if (!runSnap.exists) return fail("Run not found", 404);
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});

  // SESSION VALIDITY IS RECOMPUTED, never trusted: the session must be one
  // THIS GROUP holds. A break has no session to attend, and a week number
  // outside the plan would mint a register for a session that does not exist.
  const sessions = resolveSessions(run, gated.group);
  const session = sessions.find(
    (s) =>
      s.weekNumber === target.value.weekNumber &&
      s.occurrence === target.value.occurrence,
  );
  if (!session) {
    return fail(
      `Week ${target.value.weekNumber} isn't a taught session of this group's schedule.`,
      400,
    );
  }

  return {
    ok: true,
    ctx: {
      actor,
      db,
      group: gated.group,
      run,
      runId: gated.runId,
      isAdmin: gated.isAdmin,
      facilitates: gated.facilitates,
      leads: gated.leads,
      leadsProgramme: gated.leadsProgramme,
      givenSessions: gated.givenSessions,
      readsNotes: gated.readsNotes,
      sessions,
      session,
      members,
      firstNames,
      body,
    },
  };
}

/**
 * SOMEBODY GIVEN ONE SESSION writes that session's register and no other,
 * and reaches it only while the grant holds: a session of the group they
 * were not given is the same 403 as a group they have no part in. Everybody
 * else the gate admitted writes any session's.
 */
function sessionRefusal(ctx: WriteContext): NextResponse | null {
  if (ctx.isAdmin || ctx.facilitates || ctx.leads) return null;
  if (ctx.givenSessions.includes(ctx.session.sessionKey)) return null;
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

/**
 * A session cancelled through "Change a session" met nobody: its register
 * needs nothing, and nothing written to it could count. Each write verb asks
 * this once its own gate has answered, so a refusal it gave before still
 * comes first.
 */
function cancelledSessionRefusal(ctx: WriteContext): NextResponse | null {
  if (!ctx.session.cancelled) return null;
  return NextResponse.json(
    { error: didNotHappenLine(ctx.group.name.trim() || "This group", ctx.session.dateKey) },
    { status: 409 },
  );
}

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------

/** The facts with every "waiting" taken out: what somebody given one session is sent. */
function excusedOnly(facts: ExcuseFacts): ExcuseFacts {
  const out: ExcuseFacts = {};
  for (const [sessionKey, people] of Object.entries(facts)) {
    for (const [uid, fact] of Object.entries(people)) {
      if (fact === "excused") (out[sessionKey] ??= {})[uid] = fact;
    }
  }
  return out;
}

/**
 * THE GET'S EXTRAS FOR A REGISTER ON AN INTAKE'S COURSE, or null while no
 * column is one. Whether an intake names the run is asked only while a
 * column is still to be taken and none is stored as that kind already; a
 * read that fails says nothing new, and the answer is as it was.
 */
async function lineExtrasFor(
  db: FirebaseFirestore.Firestore,
  input: {
    runId: string;
    run: CourseRunDoc;
    group: CourseGroupDoc;
    columns: ResolvedSession[];
    registerDocs: FirebaseFirestore.DocumentSnapshot[];
    registerBySessionKey: ReadonlyMap<string, CourseAttendanceDoc>;
    members: RegisterMember[];
    awayHosts: ReadonlyMap<string, Array<{ weekNumber: number; groupId: string }>> | undefined;
    dueHere: (uid: string, weekNumber: number) => boolean;
    readsLineNotesAt: (sessionKey: string) => boolean;
    viewerUid: string;
    now: Date;
  },
): Promise<RegisterLineExtras | null> {
  const { runId, run, group, columns, registerBySessionKey } = input;
  const untaken = new Set(
    columns
      .filter((column) => {
        const snap = input.registerDocs.find((doc) => doc.id === attendanceDocId(runId, group.id, column.weekNumber, column.occurrence));
        return !snap?.exists || !registerIsTaken(snap.data() ?? {});
      })
      .map((column) => column.sessionKey),
  );
  const stored = columns.some((column) => registerBySessionKey.get(column.sessionKey)?.shape === INTAKE_REGISTER_SHAPE);
  let intake: Awaited<ReturnType<typeof intakeNamingRun>> = null;
  let holdsOnline = false;
  if (untaken.size > 0) {
    try {
      intake = await intakeNamingRun(db, runId);
      if (intake) holdsOnline = await intakeHoldsSessionsOnline(db, intake);
    } catch (err) {
      console.error("[attendance] could not read which intake names the run", runId, err instanceof Error ? err.message : String(err));
    }
  }
  if (!stored && !intake) return null;
  // Where each row away goes, read only for the weeks of the new kind's
  // columns, and that session's own register, for whether it records them
  // as having come.
  const hostIds = [...new Set([...(input.awayHosts?.values() ?? [])].flat().map((each) => each.groupId))].filter(isAddressableId);
  const hosts = new Map<string, CourseGroupDoc>();
  if (hostIds.length > 0) {
    for (const snap of await db.getAll(...hostIds.map((id) => db.collection("courseGroups").doc(id)))) {
      if (snap.exists) hosts.set(snap.id, normalizeCourseGroup(snap.id, snap.data() ?? {}));
    }
  }
  const hostSessionOf = (uid: string, weekNumber: number): { host: CourseGroupDoc; at: ResolvedSession } | null => {
    const groupId = input.awayHosts?.get(uid)?.find((each) => each.weekNumber === weekNumber)?.groupId;
    const host = groupId ? hosts.get(groupId) : undefined;
    const at = host ? resolveSessions(run, host).find((each) => each.weekNumber === weekNumber) : undefined;
    return host && at ? { host, at } : null;
  };
  const hostRegisterIds = new Set<string>();
  for (const column of columns) {
    for (const [uid] of input.awayHosts ?? []) {
      const where = hostSessionOf(uid, column.weekNumber);
      if (where) hostRegisterIds.add(attendanceDocId(runId, where.host.id, where.at.weekNumber, where.at.occurrence));
    }
  }
  const hostRegisters = new Map<string, CourseAttendanceDoc>();
  if (hostRegisterIds.size > 0) {
    for (const snap of await db.getAll(...[...hostRegisterIds].map((id) => db.collection("courseAttendance").doc(id)))) {
      if (snap.exists) hostRegisters.set(snap.id, normalizeCourseAttendance(snap.id, snap.data() ?? {}));
    }
  }
  const hostOf = (uid: string, weekNumber: number): AwayHost | null => {
    const where = hostSessionOf(uid, weekNumber);
    if (!where) return null;
    const there = hostRegisters.get(attendanceDocId(runId, where.host.id, where.at.weekNumber, where.at.occurrence));
    return { groupName: where.host.name.trim(), dateKey: where.at.dateKey, went: cameBy(there?.records[uid]) };
  };
  // Who reads a note on a line, beside the facilitators and the admins: the
  // course's lead, and the person given each session while it is theirs, by
  // first name. Read only for a reader of the notes.
  const readers = columns.some((column) => input.readsLineNotesAt(column.sessionKey)) ? await noteReadersFor(db, { runId, run, group, registers: registerBySessionKey, now: input.now }) : null;
  return registerLineExtras({
    columns: columns.map((column) => ({ sessionKey: column.sessionKey, weekNumber: column.weekNumber })),
    registers: registerBySessionKey,
    untaken,
    intakesCourse: intake !== null,
    rows: input.members,
    dueHere: input.dueHere,
    readsLineNotesAt: input.readsLineNotesAt,
    viewerUid: input.viewerUid,
    facilitatorUids: group.facilitatorUids,
    startsOnline: (sessionKey) => {
      if (intake === null || !untaken.has(sessionKey)) return false;
      const column = columns.find((each) => each.sessionKey === sessionKey);
      return holdsOnline || (column !== undefined && sessionHeldOnline(group, column));
    },
    hostOf,
    leadFirstNames: readers?.leads ?? [],
    leadUnread: readers?.leadUnread === true,
    givenFirstName: (sessionKey) => readers?.given.get(sessionKey) ?? null,
  });
}

/**
 * WHO READS A NOTE ON A LINE, BY FIRST NAME, beside the group's facilitators
 * and the admins: every lead of the course who stands (`readRunLeads`: the
 * lead, then an intake's co-leads), and
 * for each session given to somebody who is not one of the group's
 * facilitators, that person while the session is theirs and the grant stands
 * (they still run things on the programme: `givenStanding`, the cover view's
 * own answer; the register's gate refuses anybody else). Never a given
 * person the register's gate counts as leading the run (`doesTrackLeadWork`,
 * a run's track lead) who is neither an admin nor the programme's lead: the
 * gate does not count them as given the session, so they read no notes
 * (`readsLineNotesAt`), and naming them would name a reader who never reads.
 * A read of that which fails for somebody is logged and leaves them named,
 * as they were before it was asked: it never fails the register. First
 * names only, never an address. A lead whose account holds no first name is
 * sent as "": they still read, and the sheet says the course's lead without
 * a name. When the read of who leads fails, no lead is sent and
 * `leadUnread` says so, so the sheet says the course's lead reads notes when
 * it has one: never a lead who may not exist, never one left out.
 */
async function noteReadersFor(
  db: FirebaseFirestore.Firestore,
  input: { runId: string; run: CourseRunDoc; group: CourseGroupDoc; registers: ReadonlyMap<string, CourseAttendanceDoc>; now: Date },
): Promise<{ leads: string[]; given: Map<string, string>; leadUnread: boolean }> {
  const givenBy = new Map<string, string>();
  for (const [sessionKey, register] of input.registers) {
    const cover = register.cover;
    if (cover?.kind !== "given" || !coverIsLive(cover, input.now) || input.group.facilitatorUids.includes(cover.byUid)) continue;
    if (isAddressableId(cover.byUid)) givenBy.set(sessionKey, cover.byUid);
  }
  const uids = [...new Set(givenBy.values())];
  let leadUnread = false;
  const [leads, snaps, standing] = await Promise.all([
    readRunLeads(db, input.runId).catch((err) => {
      console.error("[attendance] could not read the run's lead", input.runId, err instanceof Error ? err.message : String(err));
      leadUnread = true;
      return [];
    }),
    uids.length > 0 ? db.getAll(...uids.map((uid) => db.collection("users").doc(uid))) : Promise.resolve([]),
    // Whether each still stands: a read that fails leaves them named, as before it was asked.
    uids.length > 0
      ? givenStanding(db, [...input.registers.values()], input.run, input.now).catch((err) => {
          console.error("[attendance] could not read whether the people given a session still stand", input.runId, err instanceof Error ? err.message : String(err));
          return new Map<string, boolean>();
        })
      : Promise.resolve(new Map<string, boolean>()),
  ]);
  const firstNames = new Map(snaps.filter((snap) => snap.exists).map((snap) => [snap.id, firstNameOfUser((snap.data() ?? {}) as Record<string, unknown>)]));
  // Somebody the register's gate counts as leading the run (its own predicate,
  // asked of their stored account) is not given the session there, so they
  // read its notes only as an admin or the programme's lead.
  const leadsNotGiven = new Set<string>();
  for (const snap of snaps) {
    if (!snap.exists) continue;
    try {
      const staffing = await runStaffingOf(db, standingUserOf(snap.id, (snap.data() ?? {}) as Record<string, unknown>), { id: input.runId, trackLeadUids: input.run.trackLeadUids });
      if (doesTrackLeadWork(staffing) && !staffing.isAdmin && staffing.leadOf === null) leadsNotGiven.add(snap.id);
    } catch (err) {
      console.error("[attendance] could not read whether a person given a session leads the run", input.runId, snap.id, err instanceof Error ? err.message : String(err));
    }
  }
  const leadUids = new Set(leads.map((lead) => lead.uid));
  const given = new Map<string, string>();
  for (const [sessionKey, uid] of givenBy) {
    if (!leadUids.has(uid) && standing.get(uid) !== false && !leadsNotGiven.has(uid)) given.set(sessionKey, firstNames.get(uid) ?? "");
  }
  return { leads: leads.map((lead) => lead.firstName), given, leadUnread };
}

export async function GET(
  req: Request,
  ctx: { params: Promise<{ groupId: string }> },
) {
  const { groupId } = await ctx.params;
  // An unaddressable id names no group at all, so answering it plainly leaks
  // nothing: the same 404 the P8 routes give before their own gate.
  if (!isAddressableId(groupId)) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const weekParam = new URL(req.url).searchParams.get("week");
  const requestedWeek = parseWeekParam(weekParam);
  // Present-but-unparseable is an error; absent is the default view.
  if (weekParam !== null && requestedWeek === null) {
    return NextResponse.json(
      { error: `week must be a whole number between 1 and ${MAX_WEEK_NUMBER}.` },
      { status: 400 },
    );
  }

  // Reading is one person wider than marking: the lead of the programme
  // that names the run reads every register of it (`gateGroupRegisterRead`),
  // its marks and none of its notes (`readsNotes`).
  const gated = await gateGroupRegisterRead(groupId, actor, db);
  if (!gated.ok) {
    return NextResponse.json({ error: gated.error }, { status: gated.status });
  }
  const { group, runId } = gated;
  const now = new Date();
  // Somebody GIVEN a session, and admitted no other way, reads that
  // session's register and nothing else of the group: no other column, no
  // session still to come, nobody who left, and nobody and nothing of
  // another week.
  const onlyGiven = !gated.isAdmin && !gated.facilitates && !gated.leads;

  // The run's records too, for who left this group: the lead's grid works
  // that out from the whole run (somebody staff took off is listed where a
  // register last marked them), and the register asks the same function.
  const [runSnap, { members: groupRows, notYetTold, awayHosts, dueHere }, runRecords] = await Promise.all([
    db.collection("courseRuns").doc(runId).get(),
    loadRegisterMembers(db, runId, groupId, { isAdmin: gated.isAdmin, staff: gated.isAdmin || gated.leadsProgramme, role: actor.role }),
    onlyGiven ? Promise.resolve(null) : readRunRecords(db, runId),
  ]);
  if (!runSnap.exists) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  const leaving = runRecords ? leaversOfGroup(runRecords, groupId, now, { staff: gated.isAdmin || gated.leadsProgramme }) : [];
  const leaverMarks = new Map(leaving.map((leaver) => [leaver.uid, {} as Record<string, AttendanceStatus>]));
  const leaverOnline = new Map(leaving.map((leaver) => [leaver.uid, [] as string[]]));
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const sessions = resolveSessions(run, group);
  const columns = onlyGiven
    ? sessions.filter((session) => gated.givenSessions.includes(session.sessionKey))
    : columnsFor(run, group, sessions, requestedWeek);
  // Somebody given a session opens that one register: the rows its week's
  // column draws, and of every per-week field that week's alone (`rowsOfWeeks`).
  const members = onlyGiven ? rowsOfWeeks(groupRows, columns.map((column) => column.weekNumber)) : groupRows;

  // Three `getAll`s, one round trip: the canonical week docs (titles only),
  // this group's forked copies of the same weeks, and the registers
  // themselves. All addressed, so no queries, no indexes, and the register ids
  // are `attendanceDocId`, which is construct-only by contract. The two week
  // reads are deduplicated because two sessions of one week share a week doc.
  const weekCollection = db.collection("courseRuns").doc(runId).collection("weeks");
  const forkCollection = db.collection("courseGroups").doc(groupId).collection("weeks");
  const weekIds = [...new Set(columns.map((c) => c.weekId))].filter(isAddressableId);
  // The sessions still to end that are not columns yet: somebody may have
  // told us they can't make one ("Can't make it"), and the register says so
  // before its column is drawn. A session cancelled through "Change a
  // session" meets nobody, so nothing is said of it.
  const columnKeys = new Set(columns.map((c) => c.sessionKey));
  const ahead = sessions.filter((s) => {
    if (onlyGiven || s.cancelled || columnKeys.has(s.sessionKey)) return false;
    const { endsAt } = sessionInstants(s);
    return endsAt !== null && endsAt.getTime() > now.getTime();
  });
  const [weekDocs, forkDocs, registerDocs, aheadDocs] = await Promise.all([
    weekIds.length
      ? db.getAll(...weekIds.map((id) => weekCollection.doc(id)))
      : Promise.resolve([]),
    weekIds.length
      ? db.getAll(...weekIds.map((id) => forkCollection.doc(id)))
      : Promise.resolve([]),
    columns.length
      ? db.getAll(
          ...columns.map((c) =>
            db
              .collection("courseAttendance")
              .doc(attendanceDocId(runId, groupId, c.weekNumber, c.occurrence)),
          ),
        )
      : Promise.resolve([]),
    ahead.length
      ? db.getAll(...ahead.map((s) => db.collection("courseAttendance").doc(attendanceDocId(runId, groupId, s.weekNumber, s.occurrence))))
      : Promise.resolve([]),
  ]);

  // Canonical first, the group's fork laid over it: the same overlay the
  // overview route applies to the rail, so staff and members read one title.
  const titleByWeekId = new Map<string, string>();
  for (const doc of [...weekDocs, ...forkDocs]) {
    if (doc.exists) {
      titleByWeekId.set(doc.id, normalizeCourseWeek(doc.id, doc.data() ?? {}).title);
    }
  }

  // Columns keyed by DOC ID rather than by array position: `getAll` does
  // answer in request order, but a register landing under the wrong session's
  // column is a silent, plausible-looking lie, and `attendanceDocId` makes the
  // id to session map free.
  const sessionByDocId = new Map(
    columns.map((c) => [
      attendanceDocId(runId, groupId, c.weekNumber, c.occurrence),
      c,
    ]),
  );
  const memberUids = new Set(members.map((m) => m.uid));
  const records: AttendancePayload["records"] = {};
  const online: AttendancePayload["online"] = {};
  const onlineSaid: AttendancePayload["onlineSaid"] = {};
  const participantNotes: AttendancePayload["participantNotes"] = {};
  const stateByKey = new Map<string, { held: boolean; notes: string; pushedAt: string | null }>();
  // Who told us in advance, by session: every register read, the columns' and
  // the sessions still to come.
  const registerBySessionKey = new Map<string, CourseAttendanceDoc>();
  for (const snap of [...registerDocs, ...aheadDocs]) {
    if (!snap.exists) continue;
    const register = normalizeCourseAttendance(snap.id, snap.data() ?? {});
    registerBySessionKey.set(register.sessionKey, register);
  }

  for (const snap of registerDocs) {
    const column = sessionByDocId.get(snap.id);
    if (!snap.exists || !column) continue;
    const data = snap.data() ?? {};
    const raw = (data.records ?? {}) as Record<string, unknown>;
    const week: Record<string, AttendanceStatus> = {};
    for (const [uid, status] of Object.entries(raw)) {
      if (!ATTENDANCE_STATUSES.includes(status as AttendanceStatus)) continue;
      // Somebody who left the group: their marks are theirs to keep, read
      // only, beside the register and never in it.
      const left = leaverMarks.get(uid);
      if (left) {
        left[column.sessionKey] = status as AttendanceStatus;
        continue;
      }
      // THE ROSTER IS THE FILTER: a mark left behind by someone no longer in
      // the group, and not listed as having left it, has no row to sit in,
      // and shipping their uid would hand out an identifier for a person no
      // longer in this facilitator's group.
      if (!memberUids.has(uid)) continue;
      week[uid] = status as AttendanceStatus;
    }
    if (Object.keys(week).length > 0) records[column.sessionKey] = week;

    // Where each row who came was, beside their mark and nowhere else, and
    // who said they are joining online. Read off the register as its own
    // reader keeps them; somebody who left keeps the sessions they joined
    // online with their marks.
    const kept = normalizeCourseAttendance(snap.id, data);
    const where: Record<string, boolean> = {};
    for (const [uid, status] of Object.entries(week)) {
      if (cameBy(status) && typeof kept.online[uid] === "boolean") where[uid] = kept.online[uid];
    }
    if (Object.keys(where).length > 0) online[column.sessionKey] = where;
    for (const [uid, sessionKeys] of leaverOnline) {
      if (cameBy(kept.records[uid]) && kept.online[uid] === true) sessionKeys.push(column.sessionKey);
    }
    const said = members.map((m) => m.uid).filter((uid) => kept.onlineSaid[uid]);
    if (said.length > 0) onlineSaid[column.sessionKey] = said;

    // A register's notes go to the group's facilitators and admins only: a
    // caller the gate admits as the programme's lead is sent none of them.
    const rawNotes = (gated.readsNotes ? (data.participantNotes ?? {}) : {}) as Record<string, unknown>;
    const notes: Record<string, string> = {};
    for (const [uid, note] of Object.entries(rawNotes)) {
      if (!memberUids.has(uid)) continue;
      // On a register of an intake's course, never the note on the reader's own line.
      if (kept.shape === INTAKE_REGISTER_SHAPE && uid === actor.uid) continue;
      if (typeof note !== "string" || !note) continue;
      notes[uid] = note.slice(0, ATTENDANCE_LIMITS.participantNote);
    }
    if (Object.keys(notes).length > 0) participantNotes[column.sessionKey] = notes;

    // Through the collection's own reader, which takes a stored Timestamp
    // and a Date alike.
    const pushedAt = normalizeCourseAttendance(snap.id, data).pushedAt;
    stateByKey.set(column.sessionKey, {
      held: data.held !== false,
      notes: gated.readsNotes && typeof data.notes === "string" ? data.notes : "",
      pushedAt: pushedAt ? pushedAt.toISOString() : null,
    });
  }

  const ending = await readRegisterEnding(db, {
    run,
    group,
    sessions,
    columns: columns.map((session) => ({
      session,
      finished: Boolean(stateByKey.get(session.sessionKey)?.pushedAt),
    })),
    now,
    registers: registerBySessionKey,
    // Who the register's rows are for: its count of the people placed says how many more it leaves out.
    staff: gated.isAdmin || gated.leadsProgramme,
  });

  const leavers: AttendanceLeaver[] = leaving
    .map((leaver) => ({
      uid: leaver.uid,
      displayName: nameForViewer(actor, accountNamesOf(runRecords?.accounts.get(leaver.uid) ?? {}), "NAISI member"),
      left: leaver.left,
      records: leaverMarks.get(leaver.uid) ?? {},
      ...((leaverOnline.get(leaver.uid) ?? []).length > 0 ? { online: leaverOnline.get(leaver.uid) } : {}),
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.uid.localeCompare(b.uid));

  // Somebody told us in advance, and the register still has them excused:
  // the rows of that session's week only (somebody moved from a week is a row
  // of this group for the weeks they were in it, `isRowForWeek`; a line left
  // on a later week by a move names nobody here), in their order, soonest
  // session first.
  const cantMakeIt: AttendanceCantMakeIt[] = [];
  for (const session of [...columns, ...ahead]) {
    const register = registerBySessionKey.get(session.sessionKey);
    if (!register) continue;
    const uids = members
      .filter((m) => isRowForWeek(m, session.weekNumber))
      .map((m) => m.uid)
      .filter((uid) => register.excusedInAdvance[uid] && register.records[uid] === "excused");
    if (uids.length === 0) continue;
    const { endsAt } = sessionInstants(session);
    cantMakeIt.push({
      sessionKey: session.sessionKey,
      weekNumber: session.weekNumber,
      occurrence: session.occurrence,
      dateKey: session.dateKey,
      ended: session.cancelled || (endsAt !== null && endsAt.getTime() <= now.getTime()),
      uids,
    });
  }

  // Who set each line, who covered, and (for admins and the programme's
  // lead, never a facilitator of the group, never a run's track lead by that
  // alone) whether each facilitator was there: the columns' registers only.
  const columnRegisters = columns
    .map((column) => registerBySessionKey.get(column.sessionKey))
    .filter((register): register is CourseAttendanceDoc => register !== undefined);
  const readsFacilitatorRecord = readsFacilitatorRecordOf(gated);
  // Who corrects a finished register: admins, and the people leading the
  // programme while the group is not archived (the write gate's own rule).
  const corrects = gated.isAdmin || (gated.leads && !group.archived);
  const [extras, facilitators, corrections, excuseRequests, marksExcusedHere] = await Promise.all([
    registerCoverExtras(db, {
      registers: columnRegisters,
      rows: memberUids,
      viewer: { uid: actor.uid, isAdmin: gated.isAdmin, role: actor.role },
      readsFacilitatorRecord,
      run,
      now,
    }),
    standingFacilitators(db, group, { isAdmin: gated.isAdmin, role: actor.role }),
    // Corrected lines and the requests about lines (`registerCorrection/view.ts`).
    registerCorrectionExtras(db, {
      runId,
      groupId,
      registers: columnRegisters,
      rows: memberUids,
      viewer: { uid: actor.uid, isAdmin: gated.isAdmin, role: actor.role },
      corrects,
      onlyGiven,
    }),
    // Requests to be excused: one of two facts per row per session, for the
    // group's facilitators, the people leading the programme and admins
    // (`src/lib/courses/excused/facts.ts`). Somebody admitted only through a
    // session given to them is sent "excused" for that session's column, which
    // they need to take its register, and never "waiting".
    excuseFactsForGroup(db, {
      runId,
      groupId,
      uids: memberUids,
      sessionKeys: [...columns, ...ahead].map((session) => session.sessionKey),
    }).then((facts) => (onlyGiven ? excusedOnly(facts) : facts)),
    // Whether the reader marks somebody excused by hand, so the page offers
    // Excused only to the people the marking route lets write it.
    marksExcused(db, actor, gated, run),
  ]);
  // Where an excusal stands, per column: the facts, the marks and the
  // register's `excusalKept`, rows only.
  const excusalStands: AttendancePayload["excusalStands"] = {};
  for (const column of columns) {
    const marks = records[column.sessionKey] ?? {};
    const kept = registerBySessionKey.get(column.sessionKey)?.excusalKept ?? {};
    const uids = members
      .map((m) => m.uid)
      .filter((uid) => excusalStandsFor({ approved: excuseRequests[column.sessionKey]?.[uid] === "excused", mark: marks[uid], kept: Object.hasOwn(kept, uid) }));
    if (uids.length > 0) excusalStands[column.sessionKey] = uids;
  }
  const caller: AttendanceCaller = {
    standing: gated.isAdmin ? "admin" : gated.facilitates ? "facilitator" : gated.leads ? "lead" : "given",
    facilitates: gated.facilitates,
    readsNotes: gated.readsNotes,
    readsFacilitatorRecord,
    corrects,
    marksExcused: marksExcusedHere,
    sessions: Object.fromEntries(
      columns.map((column) => {
        const access = registerSessionAccess(gated, {
          uid: actor.uid,
          sessionKey: column.sessionKey,
          cover: registerBySessionKey.get(column.sessionKey)?.cover ?? null,
          now,
        });
        const { writes, checksIn, readsCheckInTotals, reports, holdsCover } = access;
        return [column.sessionKey, { writes, checksIn, readsCheckInTotals, reports, holdsCover }];
      }),
    ),
  };

  // A REGISTER ON AN INTAKE'S COURSE: how late, the notes on lines (to their
  // readers alone), held online for everybody, who has a place at a later
  // session that week and who runs the session. Absent for every other
  // register, whose answer is as it was (`src/lib/courses/registerLine/view.ts`).
  const lineExtras = await lineExtrasFor(db, { runId, run, group, columns, registerDocs, registerBySessionKey, members, awayHosts, dueHere, readsLineNotesAt: (sessionKey) => readsLineNotesAt(gated, sessionKey), viewerUid: actor.uid, now });

  // AN ADMIN'S RESEND ON A FINISHED REGISTER OF THE NEW KIND: what the week's
  // email would do now, for the session the page shows (the week asked for,
  // else the foot's), in `ending.pushEmails` beside the unfinished ones and
  // from the same decision (`readPushEmails`). It says "sends" only while the
  // email has not gone, so the page offers the Resend only then, and never a
  // second time once it has. Admins only (the push refuses `force` to anybody
  // else), never on the schedule, never on any other register; a read that
  // fails offers no Resend and fails nothing.
  if (lineExtras && gated.isAdmin && !ending.scheduled) {
    const shown = columns
      .filter((column) => Boolean(stateByKey.get(column.sessionKey)?.pushedAt) && lineExtras.shape[column.sessionKey] === INTAKE_REGISTER_SHAPE)
      .filter((column) => (requestedWeek !== null ? column.weekNumber === requestedWeek : ending.focus?.sessionKey === column.sessionKey))
      .map((column) => column.sessionKey);
    if (shown.length > 0) {
      try {
        const config = await readCoursesConfig(db);
        Object.assign(
          ending.pushEmails,
          await readPushEmails(db, { run, group, sessions, sessionKeys: shown, scheduled: false, config, appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "", staff: true }),
        );
      } catch (err) {
        console.error("[attendance] could not read what a resend would email", groupId, err instanceof Error ? err.message : String(err));
      }
    }
  }

  const payload: AttendancePayload = {
    group: { id: group.id, name: group.name },
    sessions: columns.map((c) => {
      const state = stateByKey.get(c.sessionKey);
      return {
        weekNumber: c.weekNumber,
        occurrence: c.occurrence,
        sessionKey: c.sessionKey,
        weekId: c.weekId,
        title: titleByWeekId.get(c.weekId) ?? "",
        dateKey: c.dateKey,
        // A session with no register yet HELD, which is the same default the
        // normaliser applies: nobody has said otherwise. A session cancelled
        // through "Change a session" did not happen, whatever its register
        // says, as the lead's tabs and the register jobs read it.
        held: !c.cancelled && (state?.held ?? true),
        notes: state?.notes ?? "",
        pushedAt: state?.pushedAt ?? null,
        facilitatorStarted: startedByFacilitator(registerBySessionKey.get(c.sessionKey) ?? null, group.facilitatorUids),
        startsAt: sessionInstants(c).startsAt?.toISOString() ?? null,
        endsAt: sessionInstants(c).endsAt?.toISOString() ?? null,
      };
    }),
    members,
    notYetTold,
    leavers,
    records,
    online,
    onlineSaid,
    participantNotes,
    canEditPushed: gated.isAdmin,
    ending,
    cantMakeIt,
    setBy: extras.setBy,
    covers: extras.covers,
    ...(extras.facilitatorRecord ? { facilitatorRecord: extras.facilitatorRecord } : {}),
    facilitators: facilitators.map((each) => ({ ...each, you: each.uid === actor.uid })),
    caller,
    corrections: corrections.corrections,
    requests: corrections.requests,
    excuseRequests,
    excusalStands,
    ...(lineExtras ?? {}),
  };

  return NextResponse.json(payload);
}

// ---------------------------------------------------------------------------
// POST: marking a DRAFT register
// ---------------------------------------------------------------------------

/** Thrown inside a transaction, answered as a status outside it. */
class RegisterFullError extends Error {}
/** POST met a register that has already been pushed. */
class RegisterLockedError extends Error {}
/** POST by somebody given the session, met a grant that no longer holds. */
class RegisterNotYoursError extends Error {}
/** POST asked a session to be marked as not held, which Change this week now does. */
class NotHeldMovedError extends Error {}
/** A save that would take an untaken register the older way on a course an intake names, or cannot tell whether one does. */
class TakesTheOlderWayError extends Error {
  constructor(readonly unknown: boolean) {
    super(unknown ? OLDER_SAVE_REFUSAL.unknown : OLDER_SAVE_REFUSAL.intake);
  }
}
/** A save by somebody who does not decide excusals set excused where none stands, or absent or not marked where one does; its message is the sentence. */
class ExcusedRefusedError extends Error {}
/** POST met a session the group, read in the transaction, no longer holds as it did. */
class SessionChangedError extends Error {
  constructor(
    readonly reason: "gone" | "cancelled",
    readonly dateKey: string,
  ) {
    super(reason);
  }
}

/** One line's stamp as it is written. */
type LineSetterStamp = { byUid: string; at: Date; how: LineSetterHow };

/** One facilitator's entry as it is written. */
type FacilitatorPresenceStamp = {
  state: "there" | "late" | "not-there";
  arrivedAt?: Date;
  byUid: string;
  at: Date;
  how: "cover" | "arrived" | "finish" | "changed";
};

export async function POST(
  req: Request,
  ctx: { params: Promise<{ groupId: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { groupId } = await ctx.params;
  const prepared = await prepareWrite(groupId, req);
  if (!prepared.ok) return prepared.response;
  const notYours = sessionRefusal(prepared.ctx);
  if (notYours) return notYours;
  const cancelled = cancelledSessionRefusal(prepared.ctx);
  if (cancelled) return cancelled;
  const { actor, db, runId, session, members, firstNames, body, group, facilitates } = prepared.ctx;

  const parsedMarks = parseMarks(body.marks);
  if (!parsedMarks.ok) {
    return NextResponse.json({ error: parsedMarks.error }, { status: 400 });
  }
  const wanted = parsedMarks.value;
  const givenOnline = parsedMarks.online;

  const hasHeld = body.held !== undefined;
  if (hasHeld && typeof body.held !== "boolean") {
    return NextResponse.json({ error: "held must be true or false." }, { status: 400 });
  }
  const hasNotes = body.notes !== undefined;
  let notes = "";
  if (hasNotes) {
    // The register's notes are its facilitators' and admins': somebody
    // leading the programme, or given the session, saves marks only.
    if (!prepared.ctx.readsNotes) {
      return NextResponse.json({ error: REGISTER_COVER_REFUSAL.notes }, { status: 403 });
    }
    const parsed = parseNotes(body.notes);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    notes = parsed.value;
  }

  if (wanted.size === 0 && !hasHeld && !hasNotes) {
    return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  }

  const rosterError = checkMarksAgainstRoster(wanted, members, session.weekNumber, firstNames);
  if (rosterError) return NextResponse.json({ error: rosterError }, { status: 400 });

  // EXCUSED, AND AN EXCUSAL THAT STANDS, ARE AN ADMIN'S OR THE PROGRAMME'S
  // LEAD'S (`marksExcused`). Anybody else's save may carry a line that is
  // already excused, which goes through untouched; where an excusal stands
  // for a person (an approved request, an excused line, or `excusalKept`)
  // they record only that the person came, or put the line back to excused;
  // and they set excused nowhere else. Whether an approved request stands is
  // read only for the lines whose mark could need one.
  const decidesExcusals = wanted.size === 0 || (await marksExcused(db, actor, prepared.ctx, prepared.ctx.run));
  const notCame = decidesExcusals ? [] : [...wanted].filter(([, status]) => !cameBy(status)).map(([uid]) => uid);
  const approved =
    notCame.length > 0
      ? await excuseFactsForGroup(db, { runId, groupId, uids: new Set(notCame), sessionKeys: [session.sessionKey] })
      : {};

  // Somebody who is not one of the group's facilitators may take the register
  // in their place with this save: the facilitators whose place it would take
  // are the ones who stand behind the role now, read before the transaction.
  const coverable = facilitates ? [] : await facilitatorsByFirstName(db, group);

  const ref = db
    .collection("courseAttendance")
    .doc(attendanceDocId(runId, groupId, session.weekNumber, session.occurrence));
  // The register's OWN value after the write, not the request's: a POST that
  // sends no `held` must report what the session actually is rather than
  // assuming the default.
  let held = true;
  const now = new Date();

  // ON A COURSE AN INTAKE NAMES, A REGISTER IS TAKEN ONE LINE AT A TIME (the
  // line route), so this save never takes one the older way there: a grid
  // drawn there by mistake (a read that failed) cannot stamp the session for
  // the rest of term. Asked only while the register is untaken and not stored
  // as the new kind; when it cannot be known, nothing is stored and the
  // caller is told to try again. A run a combined form names goes on exactly
  // as before (`runNamedByIntakeIfKnown` answers false there).
  const before = await ref.get();
  const couldTake = !registerIsTaken(before.data() ?? {}) && (before.data() ?? {}).shape !== INTAKE_REGISTER_SHAPE;
  const intakeNamed = couldTake ? await runNamedByIntakeIfKnown(db, runId) : false;

  try {
    // A TRANSACTION for one document, because the 40-key cap is a property of
    // the MERGED map: two facilitators marking the same session concurrently
    // would each see room and both be right, and the register would end up
    // over the cap that `normalizeCourseAttendance` then silently truncates on
    // read. Raw keys, not the normalised ones, so a doc already over the cap
    // is counted honestly rather than as 40.
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      // THE SESSION AS THE GROUP SAYS IT NOW, read in this transaction: the
      // start the register keeps (`sessionAt`) and the end a late arrival is
      // measured against are never worked out from a group read before it,
      // so a register marked as the group's weeks are re-dated keeps the
      // session's real start.
      const fresh = await sessionInTransaction(tx, db, prepared.ctx.run, groupId, session);
      if (!fresh.ok) throw new SessionChangedError(fresh.reason, fresh.dateKey);
      const { startsAt, endsAt } = fresh;
      const data = snap.data() ?? {};
      held = hasHeld ? body.held === true : data.held !== false;
      // THE LOCK. A pushed register has already mailed the group and moved the
      // rollups a reviewer reads; a later draft-lane write would leave the two
      // describing different sessions. PATCH is the admin's door.
      if (data.pushedAt) throw new RegisterLockedError();
      // "It didn't happen" now lives with the two cancels in Change this week:
      // a NEW not-held is refused; a register that already says it reads and
      // saves as before.
      if (hasHeld && body.held === false && data.held !== false) throw new NotHeldMovedError();
      const stored = normalizeCourseAttendance(snap.id, data);
      // Somebody given this session holds it only while the grant does: read
      // again here, against the register as it is now.
      if (!prepared.ctx.isAdmin && !facilitates && !prepared.ctx.leads && !holdsGivenCover(stored.cover, actor.uid, now)) {
        throw new RegisterNotYoursError();
      }
      if (intakeNamed !== false && !registerIsTaken(data) && data.shape !== INTAKE_REGISTER_SHAPE) {
        throw new TakesTheOlderWayError(intakeNamed === null);
      }

      const raw = (data.records ?? {}) as Record<string, unknown>;
      const keptBefore = stored.excusalKept;
      // WHERE AN EXCUSAL STANDS for a person on this session: an approved
      // request covers it, their line is excused now, or the register keeps
      // that it was when somebody recorded that they came.
      const stands = (uid: string): boolean =>
        excusalStandsFor({
          approved: approved[session.sessionKey]?.[uid] === "excused",
          mark: stored.records[uid],
          kept: Object.hasOwn(keptBefore, uid),
        });
      // The lines this save writes. For somebody who does not decide
      // excusals, a line excused before it and excused in it is left as it
      // was; excused where no excusal stands, and absent or not marked where
      // one does, are refused, whole.
      const lines = decidesExcusals
        ? wanted
        : new Map([...wanted].filter(([uid, status]) => !(status === "excused" && raw[uid] === "excused")));
      for (const [uid, status] of decidesExcusals ? [] : lines) {
        if (cameBy(status)) continue;
        if (status === "excused" && !stands(uid)) throw new ExcusedRefusedError(EXCUSED_BY_ADMIN_OR_LEAD);
        if (status !== "excused" && stands(uid)) throw new ExcusedRefusedError(EXCUSAL_STANDS);
      }
      const keys = new Set(Object.keys(raw));
      for (const [uid, status] of lines) {
        if (status === null) keys.delete(uid);
        else keys.add(uid);
      }
      if (keys.size > ATTENDANCE_LIMITS.maxRecords) throw new RegisterFullError();

      // `set(..., { merge: true })` rather than `update()`: it creates the
      // register on the first mark of a session and merges the `records` MAP
      // key by key on every later one, so two facilitators marking different
      // people never overwrite each other. It is also the dot-safe form: with
      // `update()` a uid would be parsed as a field PATH, whereas nested keys
      // in `set()` are literal field names.
      const records: Record<string, AttendanceStatus | FieldValue> = {};
      for (const [uid, status] of lines) {
        // Clearing removes the MAP KEY (never the document): the register is
        // shared, and "not marked" is the absence of a key, not a status.
        records[uid] = status === null ? FieldValue.delete() : status;
      }
      // An admin's or the lead's mark makes the line theirs. The note that the
      // person told us in advance they can't make it ("Can't make it") goes
      // with the excused mark it came with, so the person's "I can make it
      // after all" can never clear a mark they made. Anybody else's mark keeps
      // it: they only record that the person came, or put the line back to
      // excused, which restores it as it was (and while the line says they
      // came, the person's own page reads it as filled in, not as their word).
      // Only a key that is there is deleted, so a register nobody told keeps
      // no such map.
      const toldBefore = (data[EXCUSED_IN_ADVANCE] ?? {}) as Record<string, unknown>;
      const toldTakenOver: Record<string, FieldValue> = {};
      for (const uid of decidesExcusals ? lines.keys() : []) {
        if (Object.hasOwn(toldBefore, uid)) toldTakenOver[uid] = FieldValue.delete();
      }
      // AN EXCUSAL THAT STOOD (`excusalKept`): kept, with the stamp of the
      // excused line it displaced, when somebody who does not decide
      // excusals records that a person came over it; taken away when they put
      // the line back to excused (which restores that stamp, below), and by
      // any write of the line by an admin or the lead.
      const kept: Record<string, ExcusalKept | FieldValue> = {};
      for (const [uid, status] of lines) {
        if (!decidesExcusals && cameBy(status) && raw[uid] === "excused") kept[uid] = stored.setBy[uid] ?? true;
        else if (Object.hasOwn(keptBefore, uid) && (decidesExcusals || status === "excused")) kept[uid] = FieldValue.delete();
      }
      // Where each person marked as having come was (`onlineAfter`): kept
      // only beside a mark that said they came before this write. Any other
      // mark takes their entry away.
      const recordsBefore = (data.records ?? {}) as Record<string, unknown>;
      const onlineBefore = (data[ONLINE] ?? {}) as Record<string, unknown>;
      const saidBefore = (data[ONLINE_SAID] ?? {}) as Record<string, unknown>;
      const where: Record<string, boolean | FieldValue> = {};
      for (const [uid, status] of lines) {
        if (cameBy(status)) {
          const kept = cameBy(recordsBefore[uid] as AttendanceStatus) ? onlineBefore[uid] : undefined;
          where[uid] = onlineAfter(givenOnline.get(uid), kept, saidBefore[uid]);
        } else if (Object.hasOwn(onlineBefore, uid)) {
          where[uid] = FieldValue.delete();
        }
      }

      // WHO SET EACH LINE: a line this save moved (its mark, or where somebody
      // who came was) is stamped with who saved it and when; a line it cleared
      // loses its stamp; a line it did not move keeps the one it had.
      const stamps: Record<string, LineSetterStamp | FieldValue> = {};
      // Lines this save moved that say who came or not (what can take the
      // register in a facilitator's place), and how many moved at all and
      // only set or cleared excused: marking somebody excused by hand is an
      // admin's or the lead's job, and never takes the register.
      let changedLines = 0;
      let movedLines = 0;
      let excusalLines = 0;
      for (const [uid, status] of lines) {
        const beforeMark = ATTENDANCE_STATUSES.includes(recordsBefore[uid] as AttendanceStatus)
          ? (recordsBefore[uid] as AttendanceStatus)
          : null;
        const beforeOnline = typeof onlineBefore[uid] === "boolean" ? (onlineBefore[uid] as boolean) : undefined;
        const afterOnline = cameBy(status) ? (where[uid] as boolean) : undefined;
        if (!lineMoved({ mark: beforeMark, online: beforeOnline }, { mark: status, online: afterOnline })) continue;
        movedLines += 1;
        if (status === "excused" || (status === null && beforeMark === "excused")) excusalLines += 1;
        // A line put back to excused by somebody who does not decide
        // excusals gets back the stamp its excused line had: an approval's
        // stays an approval's.
        const restored = !decidesExcusals && status === "excused" ? keptBefore[uid] : undefined;
        if (status === null) {
          if (stored.setBy[uid]) stamps[uid] = FieldValue.delete();
        } else if (restored && restored !== true) {
          stamps[uid] = restored;
        } else {
          stamps[uid] = { byUid: actor.uid, at: now, how: setterHow(facilitates) };
          if (status !== "excused") changedLines += 1;
        }
      }
      // A save that only sets or clears excused leaves the register as it
      // was taken, or not: the first take is still somebody's register save.
      const excusalOnly = movedLines > 0 && excusalLines === movedLines && !hasHeld && !hasNotes;

      // TAKEN IN A FACILITATOR'S PLACE: an admin's or a lead's first line on a
      // register nobody covered and none of its facilitators has started
      // stamps the cover in the same write, so a register is never taken in
      // somebody's place without the record, and the facilitators whose place
      // it takes are recorded as not there.
      const takesCover =
        !facilitates &&
        saveTakesCover({
          changedLines,
          cover: stored.cover,
          markedByUid: stored.markedByUid,
          setBy: stored.setBy,
          facilitatorUids: prepared.ctx.group.facilitatorUids,
        });
      const presence: Record<string, FacilitatorPresenceStamp> = {};
      // Only during the session or before it: a register caught up after the
      // session ended records nobody as not there (nobody taking it then
      // knows); an admin or the programme's lead can say who was.
      if (takesCover && !sessionHasEnded(endsAt, now)) {
        for (const facilitator of coverable) {
          if (stored.facilitatorRecord[facilitator.uid]) continue;
          presence[facilitator.uid] = { state: "not-there", byUid: actor.uid, at: now, how: "cover" };
        }
      }
      // A facilitator recorded not there because somebody covered for them,
      // saving anything during the session, arrived late, at this moment.
      if (facilitates) {
        const arrived = presenceOnSave({
          uid: actor.uid,
          cover: stored.cover,
          entry: stored.facilitatorRecord[actor.uid],
          now,
          endsAt,
        });
        if (arrived) presence[actor.uid] = { ...arrived, byUid: actor.uid, at: now, how: "arrived" };
      }

      tx.set(
        ref,
        {
          // The id is construct-only by contract, so the parts live as fields.
          runId,
          groupId,
          weekNumber: session.weekNumber,
          occurrence: session.occurrence,
          records,
          ...(Object.keys(toldTakenOver).length > 0 ? { [EXCUSED_IN_ADVANCE]: toldTakenOver } : {}),
          ...(Object.keys(kept).length > 0 ? { [EXCUSAL_KEPT]: kept } : {}),
          ...(Object.keys(where).length > 0 ? { [ONLINE]: where } : {}),
          ...(Object.keys(stamps).length > 0 ? { [SET_BY]: stamps } : {}),
          // On a register of an intake's course, how late goes with every mark but Late.
          ...(stored.shape === INTAKE_REGISTER_SHAPE && lateByGoes(lines, data[LATE_BY], data.records).length > 0 ? { [LATE_BY]: Object.fromEntries(lateByGoes(lines, data[LATE_BY], data.records).map((uid) => [uid, FieldValue.delete()])) } : {}),
          ...(takesCover
            ? { [COVER]: { kind: "self", byUid: actor.uid, at: now, covering: coverable.map((each) => each.uid) } }
            : {}),
          ...(Object.keys(presence).length > 0 ? { [FACILITATOR_RECORD]: presence } : {}),
          ...(excusalOnly
            ? {}
            : {
                markedByUid: actor.uid,
              }),
          updatedAt: FieldValue.serverTimestamp(),
          ...(hasHeld ? { held: body.held === true } : {}),
          ...(hasNotes ? { notes } : {}),
          // Only when it resolves: the field is documented as absent
          // otherwise, and a merge must not write `undefined`.
          ...(startsAt ? { sessionAt: startsAt } : {}),
        },
        { merge: true },
      );
      if (takesCover) {
        tx.set(
          db.collection(COURSE_AUDIT_COLLECTION).doc(),
          groupHistoryRow({
            kind: "register-covered",
            run: { id: runId },
            group: prepared.ctx.group,
            actor,
            detail: tookDetail(session.weekNumber, coverable.map((each) => each.firstName), ""),
            weekId: session.weekId,
            after: { kind: "self", covering: coverable.length },
          }),
        );
      }
    });
  } catch (err) {
    if (err instanceof RegisterNotYoursError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (err instanceof ExcusedRefusedError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof SessionChangedError) {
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
    if (err instanceof NotHeldMovedError) {
      return NextResponse.json({ error: REGISTER_COVER_REFUSAL.didNotHappen }, { status: 409 });
    }
    if (err instanceof TakesTheOlderWayError) {
      return NextResponse.json({ error: err.message }, { status: err.unknown ? 503 : 409 });
    }
    if (err instanceof RegisterLockedError) {
      return NextResponse.json(
        {
          error:
            "This register has been pushed, so it's locked. An admin can still correct it.",
        },
        { status: 409 },
      );
    }
    if (err instanceof RegisterFullError) {
      return NextResponse.json(
        {
          error: `This register is full (maximum ${ATTENDANCE_LIMITS.maxRecords} people). A group this size needs splitting.`,
        },
        { status: 409 },
      );
    }
    throw err;
  }

  // THE CHECK-IN: somebody marked there while the session's check-in is open
  // gets their own row on it, with no email (`reachLateMarks`, one read when
  // none is open). The mark is kept whatever happens there.
  try {
    await reachLateMarks(db, { runId, group: prepared.ctx.group, session, marked: [...wanted.values()], markedBy: actor.uid, now: new Date() });
  } catch (err) {
    console.error("[attendance] the check-in's late rows failed", runId, groupId, session.sessionKey, err);
  }

  const result: AttendanceMarkResult = {
    ok: true,
    sessionKey: session.sessionKey,
    weekNumber: session.weekNumber,
    occurrence: session.occurrence,
    marked: wanted.size,
    held,
  };
  return NextResponse.json(result);
}

// ---------------------------------------------------------------------------
// PATCH: correcting a FINISHED register, a line at a time
// ---------------------------------------------------------------------------

/**
 * CORRECTING LINES OF A FINISHED REGISTER: admins, the programme's lead and
 * the run's track leads (`leads` on the gate). A facilitator of the group
 * asks for a correction instead (`.../attendance/requests`), and is told so.
 *
 * Every correction needs a reason (`parseCorrectionReason`): a page from
 * before reasons were asked sends none, and is told in one plain sentence.
 * Whether a session happened is corrected for the whole column
 * (`.../attendance/column`), never on this lane. A session's note may change
 * here beside the lines, on the admin's lane only: the notes are the
 * facilitators' and admins'.
 *
 * What it writes, in one transaction, is `src/lib/courses/registerCorrection/line.ts`:
 * each line, who set it, that it was corrected, the figures in full, and one
 * history row per line with what it said before, the reason and the request.
 * Nobody is emailed.
 */
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ groupId: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { groupId } = await ctx.params;
  const prepared = await prepareWrite(groupId, req);
  if (!prepared.ok) return prepared.response;
  const { actor, db, runId, isAdmin, leads, facilitates, sessions, session, members, firstNames, body, group } = prepared.ctx;

  // WHO, before the body is looked at any further: an admin or somebody
  // leading the programme. A facilitator of the group asks instead.
  if (!isAdmin && !leads) {
    return NextResponse.json(
      { error: facilitates ? CORRECTION_REFUSAL.facilitator : "Forbidden" },
      { status: 403 },
    );
  }
  const cancelled = cancelledSessionRefusal(prepared.ctx);
  if (cancelled) return cancelled;

  const reason = parseCorrectionReason(body.reason, {
    preview: false,
    missing: CORRECTION_REFUSAL.oldPage,
    empty: CORRECTION_REFUSAL.reason,
    text: CORRECTION_REFUSAL.reasonText,
    line: CORRECTION_REFUSAL.reasonLine,
    link: CORRECTION_REFUSAL.reasonLink,
  });
  if (!reason.ok) return NextResponse.json({ error: reason.error }, { status: 400 });
  // Whether it happened is the whole column's (`.../attendance/column`).
  if (body.held !== undefined) {
    return NextResponse.json({ error: CORRECTION_REFUSAL.held }, { status: 400 });
  }

  const parsedMarks = parseMarks(body.marks);
  if (!parsedMarks.ok) {
    return NextResponse.json({ error: parsedMarks.error }, { status: 400 });
  }
  // The SESSION note travels this lane too, for the people the register's
  // notes are written for: an admin correcting a finished register is
  // exactly who writes "the fire alarm went off at 19:20" afterwards.
  // Participant notes stay on their own route.
  const hasNotes = body.notes !== undefined;
  let notes = "";
  if (hasNotes) {
    if (!prepared.ctx.readsNotes) {
      return NextResponse.json({ error: REGISTER_COVER_REFUSAL.notes }, { status: 403 });
    }
    const parsed = parseNotes(body.notes);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    notes = parsed.value;
  }
  // How late beside Late, kept only on a register of an intake's course (`readLineCorrection`).
  const lateBys = marksLateBy(body.marks);
  if (!lateBys) return NextResponse.json({ error: "lateBy must be 15, 30 or 60, beside late." }, { status: 400 });
  const wanted = new Map<string, WantedLine>(
    [...parsedMarks.value].map(([uid, status]) => [uid, { mark: status, online: parsedMarks.online.get(uid), ...(lateBys.has(uid) ? { lateBy: lateBys.get(uid) } : {}) }]),
  );
  if (wanted.size === 0 && !hasNotes) {
    return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  }

  const rosterError = checkMarksAgainstRoster(parsedMarks.value, members, session.weekNumber, firstNames);
  if (rosterError) return NextResponse.json({ error: rosterError }, { status: 400 });

  const now = new Date();
  // Excused is set only by an admin or the programme's lead, on a finished
  // register as on a draft, and only they change a line where an excusal
  // stands to absent or not marked: a run's track lead corrects every other
  // line. Asked of the gate's answer alone here (a facilitator never reaches
  // this), and whether an approved request stands only for the lines whose
  // mark could need one.
  const decidesExcusals = await marksExcused(db, actor, prepared.ctx, prepared.ctx.run);
  const notCame = decidesExcusals ? [] : [...wanted].filter(([, line]) => !cameBy(line.mark)).map(([uid]) => uid);
  const approved =
    notCame.length > 0
      ? await excuseFactsForGroup(db, { runId, groupId, uids: new Set(notCame), sessionKeys: [session.sessionKey] })
      : {};
  // Read OUTSIDE the transaction: who the figures belong to, and the name
  // each person goes by for the history's sentence. Neither is a value the
  // correction races with, and a transaction that queries cannot then write.
  const [mirrorMembers, names] = await Promise.all([
    loadMirrorMembers(db, runId, groupId),
    namesGoneBy(db, wanted.keys()),
  ]);

  let logged = 0;
  let changed = 0;
  try {
    await db.runTransaction(async (tx) => {
      const plan = await readLineCorrection(tx, db, {
        run: prepared.ctx.run,
        groupId,
        session,
        sessions,
        mirrorMembers,
        wanted,
        now,
      });
      if (!decidesExcusals && plan.moved.some((line) => line.after.mark === "excused")) {
        throw new ExcusedRefusedError(EXCUSED_BY_ADMIN_OR_LEAD);
      }
      const leavesExcusal = (line: (typeof plan.moved)[number]): boolean =>
        !cameBy(line.after.mark) &&
        line.after.mark !== "excused" &&
        excusalStandsFor({
          approved: approved[session.sessionKey]?.[line.uid] === "excused",
          mark: plan.register.records[line.uid],
          kept: Object.hasOwn(plan.register.excusalKept, line.uid),
        });
      if (!decidesExcusals && plan.moved.some(leavesExcusal)) throw new ExcusedRefusedError(EXCUSAL_STANDS);
      changed = plan.moved.length;
      const notesBefore = plan.register.notes ?? "";
      const notesMoved = hasNotes && notes !== notesBefore;
      logged = writeLineCorrection(tx, db, plan, {
        run: { id: runId },
        group,
        session,
        actor,
        reason: reason.value,
        names,
        asked: null,
        notes: notesMoved ? { value: notes } : null,
        now,
        excusalHeld: !decidesExcusals,
      });
    });
  } catch (err) {
    if (err instanceof CorrectionMissingError) {
      return NextResponse.json({ error: CORRECTION_REFUSAL.noRegister }, { status: 404 });
    }
    if (err instanceof CorrectionUnfinishedError) {
      return NextResponse.json({ error: CORRECTION_REFUSAL.notFinished }, { status: 409 });
    }
    if (err instanceof CorrectionNotHeldError) {
      return NextResponse.json({ error: CORRECTION_REFUSAL.alreadyNotHeld }, { status: 409 });
    }
    if (err instanceof ExcusedRefusedError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof CorrectionFullError) {
      return NextResponse.json(
        { error: `This register is full (maximum ${ATTENDANCE_LIMITS.maxRecords} people).` },
        { status: 409 },
      );
    }
    throw err;
  }

  const result: AttendanceEditResult = {
    ok: true,
    sessionKey: session.sessionKey,
    weekNumber: session.weekNumber,
    occurrence: session.occurrence,
    marked: changed,
    held: true,
    logged,
  };
  return NextResponse.json(result);
}
