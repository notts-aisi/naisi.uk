/**
 * Every reader of a register's `held` also asks whether the session was
 * cancelled through "Change a session".
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The rule this guards
 *
 * A register (`courseAttendance`) says whether its session happened through
 * `held`, and a session nobody has opened a register for reads as held. A
 * session a facilitator cancels through "Change a session" is recorded on the
 * group (`sessionChanges`), never on a register: `resolveSessions` answers it
 * as `cancelled`, and it usually has no register at all. So a reader that
 * asks the register alone whether a session happened reads a cancelled
 * session as one that did, and chases it, counts it or shows it. The walk of
 * stage three found three: the lead's tabs (fixed in the walk), the
 * facilitators' register and Home's attendance strip (gone since
 * Home's restyle, which shows no marks on Home).
 *
 * ## How it is held
 *
 * THE TREE. Every file under `src` whose code reads a `held` property and
 * names a register (its collection, its document's type, its id, or one of
 * the shapes a register is projected into) is listed below with what it does
 * about a cancelled session, and each entry's claim is read out of the
 * source. A new reader fails this file until somebody decides.
 *
 *  - `asks`: it reads a register's `held` and asks, in the same file, whether
 *    the session was cancelled. `proof` is where.
 *  - `told`: it reads `held` only off an answer that one of the `asks`
 *    readers built (`from`), so a cancelled session already reads as not held
 *    when it arrives. Every `held` it reads is read off one of `via`, and
 *    `proof` is how it is handed that answer.
 *  - `defines`: the register's own module, which parses the stored switch
 *    and knows no session. Exactly one.
 *  - `sends`: it carries somebody's own press of the switch to the register's
 *    route, and every `held` it reads is off `via`.
 *
 * The reader the walk named that still reads a register (Home's strip is gone)
 * and the one it fixed are `asks`, and a test
 * here says so by name.
 *
 * WHAT THE READERS THEN DO is executed in
 * `tests/course-hub-stage-three-journey.test.mjs` (section 2: the lead's
 * tabs, the facilitators' register and every press of it, and the members'
 * Home after the end) and `tests/course-hub-sessions-routes.test.mjs` (a
 * cancelled session on the register, as every kind of caller).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { assertReadable, stripSource } from "./lib/stripSource.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const inSrc = (file) => relative(SRC, file).split(sep).join("/");

/** A file's code with its comments gone; `keepStrings` keeps what is between the quotes. */
function codeOf(file, keepStrings) {
  const source = readFileSync(file, "utf8");
  const code = stripSource(source, { keepStrings });
  assertReadable(source, code, inSrc(file), assert);
  return code;
}

/** A read of a `held` property, as `x.held` or `x?.held`, with what it is read off. */
const HELD_READ = /([A-Za-z_$][\w$]*)\s*\??\.held\b/g;
/** Any read of a `held` property at all. */
const READS_HELD = /\.held\b/;

/**
 * A file NAMES A REGISTER when its code says the collection or its document's
 * type (`courseAttendance`, `CourseAttendanceDoc`, `normalizeCourseAttendance`),
 * builds a register's id (`attendanceDocId`), or reads one of the shapes a
 * register is projected into: the facilitators' columns (`AttendanceSession`),
 * a member's own marks (`ownAttendance`, `OwnAttendanceSession`), the lead's
 * session facts (`GroupSessionFacts`, `groupSessions`), the rollup's facts
 * (`RegisterFact`) and the jobs' state (`RegisterState`).
 */
const NAMES_A_REGISTER =
  /\bcourseAttendance\b|CourseAttendance|\battendanceDocId\b|ownAttendance|OwnAttendance|\bAttendanceSession\b|GroupSessionFacts|\bgroupSessions\b|\bRegisterFact\b|\bRegisterState\b/;

/** Asking whether the session was cancelled: the resolved session's flag, or the run's record of the change. */
const ASKS_CANCELLED = /\.cancelled\b|\bcancelledIn\(/;

/**
 * What each reader does about a session cancelled through "Change a session".
 * Paths are under `src`.
 */
const READERS = {
  // ── The reader the walk named, and the one it fixed ──────────────────────
  "app/api/courses/groups/[groupId]/attendance/route.ts": {
    kind: "asks",
    proof: ["held: !c.cancelled && (state?.held ?? true)", "if (!ctx.session.cancelled) return null;"],
    why:
      "the facilitators' register: a cancelled session's column reads as not held whatever its register says, and " +
      "a mark, the switch, a note or a correction to its register is refused in the register's words for a session " +
      "that did not happen",
  },
  "lib/courses/registerCover/didNotHappen.ts": {
    kind: "asks",
    proof: ["if (session.cancelled) return false;", "return stored.pushedAt === null && stored.held;"],
    why:
      "whether a cancel or a push after the fact clears a draft's lines (It didn't happen): a session already called off " +
      "is not called off again, and a register that already says it did not happen keeps its own reading",
  },
  "lib/courses/programmeAttendance.ts": {
    kind: "asks",
    proof: ["const held = !session.cancelled && (register ? register.held : true);"],
    why:
      "the lead's tabs (the Overview, the Attendance grid and its CSV, who finished): one fact per session, read once, " +
      "a cancelled session not held",
  },

  "lib/courses/finishing/needs.ts": {
    kind: "asks",
    proof: ["session.cancelled || notHeld.has(session.sessionKey)", "if (!register.held) notHeld.add(key);"],
    why:
      "what a certificate needs: the sessions a learner's group is due to hold are counted as the record counts them, " +
      "so neither a session cancelled through Change a session nor one whose register says it was not held is one",
  },

  "lib/courses/archivedWeeks.ts": {
    kind: "asks",
    proof: [
      "return !session.cancelled && register != null && register.held && register.pushedAt instanceof Date;",
      "if (session.cancelled || !raw || raw.held === false) return false;",
    ],
    why:
      "what still counts of a week spent in a group archived since: a finished register of a session held, so neither a " +
      "session cancelled through Change a session nor one whose register says it was not held counts for anybody",
  },

  // ── Correcting a finished register (November 2026) ──────────────────────
  "lib/courses/registerCorrection/line.ts": {
    kind: "asks",
    proof: ["if (session.cancelled || !register.held) throw new CorrectionNotHeldError();"],
    why:
      "a line of a finished register corrected, by a lead or an admin or an approved request: a session that did not " +
      "happen, called off or said so on its register, has no line to correct",
  },
  "lib/courses/visit/plan.ts": {
    kind: "asks",
    proof: [
      "if (session.cancelled) return { session, error: hostCancelledWords(host.name, weekNumber) };",
      "const happening = session !== null && !session.cancelled && (register?.held ?? true) && (!host.archived || countsFromArchivedGroup(session, register));",
    ],
    why:
      "a one-week visit: a host session called off through Change a session is refused in its own sentence before its " +
      "register's held is read, a week whose own session is called off is no week to visit from, and a visit that stands " +
      "to a called-off session is said to be no longer happening",
  },
  "lib/courses/visit/removed.ts": {
    kind: "asks",
    proof: [
      "const startsAt = session && !session.cancelled ? sessionInstants(session).startsAt : null;",
      ".filter((_, index) => !(snaps[index]?.exists && snaps[index].data()?.held === false))",
    ],
    why:
      "taking somebody off the run with a visit still to come: a host session called off through Change a session is " +
      "no visit to call off, so it is passed over before any register is read, and one whose register says it did not " +
      "happen is passed over too, so the host's facilitators are told only of a visit that was still happening",
  },
  "lib/courses/takeOff/plan.ts": {
    kind: "asks",
    proof: [".filter((session) => !session.cancelled)", "if (data?.held === false) continue;"],
    why:
      "the week a person taken off comes off their group's register, for the facilitators' email: a session called off " +
      "through Change a session is no session to be marked on, so it is passed over before any register is read, and " +
      "one whose register says it did not happen is passed over too",
  },
  "lib/courses/groupArchive/read.ts": {
    kind: "asks",
    proof: ["resolveSessions(run, group).filter((session) => !session.cancelled)", "held: register.held"],
    why:
      "what archiving a group reads of its registers: only those of sessions that were not called off (whether each is " +
      "finished asked only of those that have started, who covers it of all), so a session called off is never a register " +
      "left unfinished or a session given to cover, and one said not to have happened counts as done",
  },
  "lib/courses/staffMove/plan.ts": {
    kind: "asks",
    proof: [
      "if (session.cancelled) return false;",
      "snaps[index]?.exists && snaps[index].data()?.held === false",
    ],
    why:
      "the week a move made mid-term is from (the move page and the allocation board): only the person's own sessions " +
      "that have started and were not called off through Change a session are read for a register that says it did " +
      "not happen; the week rule reads a called-off session as no meeting by its own flag, and a not-held one the same way",
  },
  "lib/courses/toldWeek.ts": {
    kind: "asks",
    proof: [
      "resolveSessions(run, group).filter((session) => !session.cancelled && session.weekNumber < week)",
      "return register.held && (cameBy(mark) || mark === \"excused\");",
    ],
    why:
      "whether a register of the group before a raised first week marks somebody as having come or been excused, which " +
      "keeps their week: only sessions not called off through Change a session are read, and a register that says its " +
      "session did not happen counts nobody",
  },
  "lib/courses/visitRequest/standing.ts": {
    kind: "asks",
    proof: [
      "return data ? !normalizeCourseAttendance(id, data).held : false;",
      "!hostSession.cancelled && input.hostNotHeld !== true",
    ],
    why:
      "where a request to go to another session stands, the one rule every reader asks: a host session called off " +
      "through Change a session and one whose register says it did not happen are read the same way, as no session " +
      "to go by, so the request can't go ahead and closes by their own session's start; the register is read by one " +
      "helper (`hostRegisterIdOf`, `notHeldIn`) for the card, the routes and the staff pages alike",
  },
  "lib/courses/visit/card.ts": {
    kind: "asks",
    proof: [
      "if (!session || session.cancelled) continue;",
      ".held === false).map((each) => each.weekNumber),",
    ],
    why:
      "a person's own visit card: a host session called off through Change a session draws no card, and neither does " +
      "one whose register says it did not happen, so the card never offers a Cancel that the person's own cancel, which " +
      "reads such a visit as none, would then refuse",
  },
  "lib/scheduler/jobs/weekReminders.ts": {
    kind: "asks",
    proof: ["if (session.cancelled) continue;", "notHeld: data ? normalizeCourseAttendance(id, data).held === false : false,"],
    why:
      "the reminders before a session: a session called off through Change a session is reminded about by nobody, and " +
      "for somebody visiting it for one week, a register that says it did not happen means their programme page draws " +
      "no visit card for it, so the reminder says neither Can't make it nor where its link is",
  },
  "lib/courses/registerCorrection/column.ts": {
    kind: "asks",
    proof: [
      "if (session.cancelled) return CORRECTION_REFUSAL.alreadyNotHeld;",
      'if (session.cancelled) return record?.kind === "cancelled" ? null : CORRECTION_REFUSAL.changed;',
    ],
    why:
      "a finished register's whole column corrected: every kind but It did happen is refused for a session that did " +
      "not happen, and It did happen is only for a session called off keeping pace or a register that says so",
  },
  "lib/courses/requests/decide.ts": {
    kind: "asks",
    proof: ["if (session.cancelled) return fail(409, REQUEST_REFUSAL.notHeld);", "if (!session || session.cancelled) return fail(409, REQUEST_REFUSAL.gone);"],
    why:
      "asking for a correction and approving one: a session that did not happen has no line to ask about, and an " +
      "approval of a line on one is refused",
  },
  "lib/courses/groupAttendance/load.ts": {
    kind: "told",
    from: ["lib/courses/programmeAttendance.ts"],
    via: ["facts"],
    proof: ["const facts = listed.sessions.get(weekNumber);"],
    why: "a group's attendance across every week: each column's facts are the lead's grid's own, which says a cancelled session was not held",
  },

  // ── Every other reader of a stored register's switch ─────────────────────
  "app/api/courses/groups/[groupId]/attendance/push/route.ts": {
    kind: "asks",
    proof: ["if (session.cancelled) {"],
    why:
      "finishing a register: a cancelled session's press is refused before its register is read, so the switch it " +
      "reads after that is a session that met; nothing is locked, mirrored or sent for a cancelled one",
  },
  "lib/courses/attendanceMirror.ts": {
    kind: "asks",
    proof: ["held: !session.cancelled && (override?.held ?? stored?.held ?? true),"],
    why: "every member's stored rollup, rebuilt from the group's registers: a cancelled session counts for nobody",
  },
  "lib/courses/dueAt/line.ts": {
    kind: "asks",
    proof: ["held: !session.cancelled && (stored?.held ?? true),", "if (!reading.held) return { ...base, kind: \"not-held\" };"],
    why: "the one line a person has for a week: a register's held read with the session it is the register of, so a session cancelled through Change a session is not held, and a reading the rollup is handed (the mirror's, which asks) counts for nobody when it is not held",
  },
  "lib/courses/ownAttendance.ts": {
    kind: "asks",
    proof: ["held: !session.cancelled && raw.held !== false,"],
    why:
      "a member's own marks, projected out of their group's registers for the run home, Home and the page somebody " +
      "reads once they have left: a cancelled session was never held",
  },
  "lib/courses/finishing/whoFinished.ts": {
    kind: "asks",
    proof: ["if (session.cancelled || register?.held === false)"],
    why: "the note under who finished: how many times a group met, a cancelled session and a register that says not held both left out",
  },
  "lib/scheduler/jobs/registerReminders.ts": {
    kind: "asks",
    proof: [".filter((session) => !session.cancelled)"],
    why: "the facilitators' reminder: a cancelled session is left out before its register is read",
  },
  "lib/scheduler/jobs/unmarkedRegisters.ts": {
    kind: "asks",
    proof: ["!session.cancelled &&"],
    why: "the task for the lead and admins: a cancelled session is left out before its register is read",
  },
  "lib/courses/sessionReports/context.ts": {
    kind: "asks",
    proof: ["held: !session.cancelled && register.held !== false,"],
    why:
      "a facilitator's session report: a session called off has no report (its window is refused before its register " +
      "is read), and one whose register says it did not happen has none either",
  },
  "lib/surveys/checkIns/weekTable.ts": {
    kind: "asks",
    proof: ["held: !session.cancelled && (register ? register.held : true)"],
    why:
      "an admin's table of the week's sessions on the Check-ins view: a cancelled session's register reads " +
      "\"Didn't happen\", and nothing is offered for it: no opening, late or not, and no reminder to its facilitators",
  },
  "lib/surveys/checkIns/sessionRead.ts": {
    kind: "asks",
    proof: ["held: !session.cancelled && register.held"],
    why:
      "the check-in's read of a session's register: a cancelled session reads as not held, so the check-in is " +
      "never offered or opened for it and nobody marked on it is reached",
  },
  "lib/courses/joiningOnline/seat.ts": {
    kind: "asks",
    proof: ["cancelled: session.cancelled,", "notHeld: !register.held,"],
    why:
      "Joining online, pressed on a programme page: a session called off is closed before its register's switch is " +
      "asked (`joiningOnlineState` answers cancelled first), so nobody is offered it or keeps a word for a session " +
      "that is not happening, and a register that says its session did not happen closes it too",
  },
  "lib/courses/allGroups/load.ts": {
    kind: "asks",
    proof: ["cancelled: one.cancelled,", "heldFalse: register?.held === false,"],
    why:
      "All groups' week column: each group's session in the programme's week is said by `weekStateOf`, handed the " +
      "session's own cancelled flag beside the register's switch, as the group's page does, so a session called off " +
      "through Change a session reads as cancelled and one that did not happen as didn't happen; nothing is chased or counted",
  },
  "lib/courses/groupPage/load.ts": {
    kind: "asks",
    proof: ["cancelled: session.cancelled,", "heldFalse: register?.held === false,"],
    why:
      "A group's page: each week's state is worked out by `weekStateOf`, which is handed the session's own cancelled " +
      "flag beside the register's switch, so a session called off through Change a session reads as cancelled and a " +
      "register that says its session did not happen reads as didn't happen; nothing on the page chases or counts either",
  },
  "lib/courses/regularTime/apply.ts": {
    kind: "asks",
    proof: ["cancelled: session.cancelled,", "notHeld: !register.held,"],
    why:
      "A new regular time takes back a \"Most weeks, not all\" tick only on a line that is still the person's own word, " +
      "asked as Can't make it asks it (`cantMakeItState`): a session called off, or a register that says its session " +
      "did not happen, is closed, so nothing is taken back from a session that is not happening",
  },
  "lib/courses/excused/ask.ts": {
    kind: "asks",
    proof: ["cancelled: session.cancelled,", "notHeld: !register.held,"],
    why:
      "Asking to be excused: a session called off is closed before its register's switch is asked (`askState` " +
      "answers cancelled first), so nobody asks about a session that is not happening, and a register that says its " +
      "session did not happen closes it too",
  },
  "lib/courses/excused/page.ts": {
    kind: "asks",
    proof: ["cancelled: !session || session.cancelled,", "notHeld: register ? !register.held : false"],
    why:
      "One request to be excused, for admins: what approving a week will do asks whether its session was called off " +
      "before the register's own switch (`approvalPlan` answers not held first), so approving a cancelled session " +
      "is never said to write a line",
  },
  "lib/courses/cantMakeIt/seat.ts": {
    kind: "asks",
    proof: ["cancelled: session.cancelled, line, now", "notHeld: !register.held,"],
    why:
      "Can't make it, pressed on a programme page: a session called off is closed before its register's switch is " +
      "asked (`cantMakeItState` answers cancelled first), so nobody is offered it or recorded as excused for a session " +
      "that is not happening, and a register that says its session did not happen closes it too",
  },

  // ── Readers handed an answer one of those built ──────────────────────────
  "app/api/admissions/forms/[roundId]/programmes/[programmeId]/registers/remind/route.ts": {
    kind: "told",
    from: ["lib/courses/programmeAttendance.ts"],
    via: ["facts"],
    proof: ["groupSessions(records, group, now)"],
    why: "Remind on the Overview reads a session's facts as the lead's tabs read them, and refuses one that did not happen",
  },
  "lib/courses/facilitatorGroup.ts": {
    kind: "told",
    from: ["lib/courses/programmeAttendance.ts"],
    via: ["facts"],
    proof: ["listGroups(records, { isAdmin: viewer.isAdmin, role: viewer.actor.role, staff: viewer.staff }, now, weeksOf(records))"],
    why:
      "a facilitator's group page and Home: each session's facts as the lead's tabs read them, so a cancelled " +
      "session is said as cancelled and its register is asked for nothing",
  },
  "lib/courses/programmeOverview.ts": {
    kind: "told",
    from: ["lib/courses/programmeAttendance.ts"],
    via: ["facts"],
    proof: ["listGroups(records, { ...viewer, staff: true }, now, weeksOf(records))"],
    why: "the Overview's sessions this week and Needs attention: each group's session facts, as the lead's tabs read them",
  },
  "lib/courses/overviewByWeek.ts": {
    kind: "told",
    from: ["lib/courses/programmeAttendance.ts"],
    via: ["facts"],
    proof: ["const facts = entry.sessions.get(weekNumber);"],
    why:
      "the Overview's attendance by week and its groups in a week: each group's session facts as the lead's tabs read them, " +
      "so a cancelled session is no session in any count and its row says it was cancelled",
  },
  "lib/courses/personPage/load.ts": {
    kind: "told",
    from: ["lib/courses/programmeAttendance.ts"],
    via: ["session"],
    proof: ["groupSessions(records, group, now)"],
    why:
      "a person's page: whether a one-week visit's session is happening, read off the host group's session facts as the " +
      "lead's tabs read them, so a visit whose session was cancelled through Change a session is no visit on the page",
  },
  "lib/surveys/leadOverview.ts": {
    kind: "told",
    from: ["lib/courses/programmeAttendance.ts"],
    via: ["facts"],
    proof: ["groupSessions(records, group, now)"],
    why:
      "the Surveys tab's Overview counts the sessions held so far that a report is about from each group's session " +
      "facts, as the lead's tabs read them, so a cancelled session is never counted as one a report is owed for",
  },
  "features/courses/AttendanceGrid.tsx": {
    kind: "told",
    from: ["app/api/courses/groups/[groupId]/attendance/route.ts"],
    // ADDED (November 2026): `panelSession` (the session the address names, or
    // the foot's) and `each` (whether any column is still a draft) are columns
    // of the same answer, as `session` is. So is `columnSession`, the column
    // whose correction sheet is open (correcting a register, the same month).
    via: ["session", "panelSession", "each", "columnSession"],
    proof: ["AttendanceSession"],
    why: "the register's grid draws the register route's own columns",
  },
  "features/courses/PushConfirm.tsx": {
    kind: "told",
    from: ["app/api/courses/groups/[groupId]/attendance/route.ts"],
    via: ["session"],
    proof: ["AttendanceSession"],
    why: "the push's confirmation names a column of the register route's own answer",
  },
  // ADDED (December 2026), with the register on an intake's course: it reads
  // the shown column's held to draw "Not held" with nothing to press, and to
  // tell a read that failed from a session that did not happen.
  "features/courses/sessionRegister/model.ts": {
    kind: "told",
    from: ["app/api/courses/groups/[groupId]/attendance/route.ts"],
    via: ["session"],
    proof: ["AttendanceSession"],
    why: "the register on an intake's course reads a column of the register route's own answer, the session it shows",
  },
  "features/courses/sessionRegister/SessionRegister.tsx": {
    kind: "told",
    from: ["app/api/courses/groups/[groupId]/attendance/route.ts"],
    via: ["session"],
    proof: ["sessionShown(data, props.session)"],
    why: "the register on an intake's course draws the column of the register route's own answer that it shows",
  },
  "features/courses/RunHomeView.tsx": {
    kind: "told",
    from: ["lib/courses/ownAttendance.ts"],
    via: ["session"],
    proof: ["ownAttendance?.sessions"],
    why: "the run home's marks are the member's own projection, as the overview route carries it",
  },
  "lib/applications/intakes/home/load.ts": {
    kind: "told",
    from: ["lib/courses/programmeAttendance.ts"],
    via: ["facts", "sessionFacts"],
    proof: ["listGroups(records, viewer, now, weeksOf(records))"],
    why: "an intake's home reads each session's held off the Attendance tab's own facts (listGroups), which say a session cancelled through Change a session was not held",
  },
  "lib/surveys/checkIns/lateMark.ts": {
    kind: "told",
    from: ["lib/surveys/checkIns/sessionRead.ts"],
    via: ["register"],
    proof: ["readRegisterMarks(db, runId, group.id, session)"],
    why: "a mark kept after the check-in opened reaches its person only while the check-in's own read says the session was held",
  },
  "lib/courses/unmarkedRegisters.ts": {
    kind: "told",
    from: ["lib/scheduler/jobs/unmarkedRegisters.ts", "lib/scheduler/jobs/registerReminders.ts"],
    via: ["state"],
    proof: ["export function isRegisterUnmarked(state: RegisterState)"],
    why: "the one predicate of a register to chase, handed its state by the two jobs, which leave a cancelled session out first",
  },

  // ── The register's own module ────────────────────────────────────────────
  "lib/firestore/courseAttendance.ts": {
    kind: "defines",
    via: ["data"],
    proof: ["held: data.held !== false"],
    why: "the one parser of the stored switch: it is handed a document and no session, and every reader of what it returns is listed here",
  },

  // ── A carrier of somebody's own press ────────────────────────────────────
  "features/courses/useAttendance.ts": {
    kind: "sends",
    via: ["patch"],
    proof: ["held: patch.held"],
    why: "carries a facilitator's press of the switch to the register's route, and reloads the columns from the route rather than reading a switch",
  },  "lib/courses/fourChoices/load.ts": {
    kind: "asks",
    proof: ["if (!session || session.cancelled) return [];", "if (register && !normalizeCourseAttendance(id, register).held) return [];"],
    why: "a participant's session card lists the week's other sessions: one called off through Change a session, or said on its register not to have happened, is left out",
  },
  "lib/courses/certificateRule/read.ts": {
    kind: "asks",
    proof: ["held: !session.cancelled && register.held,"],
    why:
      "where people stand against an intake's certificate rule: a register's held is read with the session it is the register " +
      "of, so a session called off through Change a session did not happen, and each person's week is the rule's line, which reads both the same way",
  },
  "lib/courses/sessionsTab/build.ts": {
    kind: "asks",
    proof: ["const held = !session.cancelled && (register ? register.held : true);"],
    why:
      "an intake's Sessions tab: a session called off through Change a session, or whose register says it did not happen, " +
      "is a cell that says so and counts for nobody; each person's week is the rule's line, which reads both the same way",
  },
  "lib/courses/fourChoices/yourSessions.ts": {
    kind: "asks",
    proof: ["held: !session.cancelled && register.held"],
    why: "Your sessions hands each week's register to the one line a person has for a week (linesOf), which says a session that did not happen counts for nobody; one called off through Change a session reads as not held",
  },
};

const KINDS = new Set(["asks", "told", "defines", "sends"]);

/** Every file under `src` that reads a `held` property and names a register. */
function readersInTree() {
  const files = [...walkSource(SRC)];
  assert.ok(files.length > 500, `the walk found only ${files.length} files: it is not reading the tree`);
  const found = new Set();
  for (const file of files) {
    if (!READS_HELD.test(codeOf(file, false))) continue;
    if (!NAMES_A_REGISTER.test(codeOf(file, true))) continue;
    found.add(inSrc(file));
  }
  return found;
}

/** What each `held` in a file is read off: `{ identifier: count }`. */
function heldReadsOf(code) {
  const out = {};
  for (const [, owner] of code.matchAll(HELD_READ)) out[owner] = (out[owner] ?? 0) + 1;
  return out;
}

describe("a register's held, and a session cancelled through Change a session", () => {
  test("the tree: every reader of a register's held is listed, and every listed file is one", () => {
    const found = readersInTree();
    const listed = new Set(Object.keys(READERS));
    const unlisted = [...found].filter((file) => !listed.has(file));
    assert.deepEqual(
      unlisted,
      [],
      "a file reads a register's held and is not listed: say what it does about a session cancelled through " +
        "Change a session (ask `session.cancelled` or `cancelledIn`, or read an answer that already asks)",
    );
    const gone = [...listed].filter((file) => !found.has(file));
    assert.deepEqual(gone, [], "a listed file no longer reads a register's held, or is gone: take it off the list");
  });

  test("every entry says what it is, why, and how that is shown", () => {
    for (const [file, entry] of Object.entries(READERS)) {
      assert.ok(KINDS.has(entry.kind), `${file}: unknown kind ${entry.kind}`);
      assert.ok(typeof entry.why === "string" && entry.why.length > 30, `${file}: say why`);
      assert.ok(Array.isArray(entry.proof) && entry.proof.length > 0, `${file}: no proof`);
      assert.ok(existsSync(join(SRC, file)), `${file}: not there`);
    }
    const defines = Object.entries(READERS).filter(([, entry]) => entry.kind === "defines");
    assert.deepEqual(defines.map(([file]) => file), ["lib/firestore/courseAttendance.ts"]);
  });

  test("a reader that asks says so in its code, where its entry says", () => {
    for (const [file, entry] of Object.entries(READERS)) {
      if (entry.kind !== "asks") continue;
      const code = codeOf(join(SRC, file), true);
      assert.match(code, ASKS_CANCELLED, `${file} reads a register's held and never asks whether the session was cancelled`);
      for (const proof of entry.proof) assert.ok(code.includes(proof), `${file}: "${proof}" is not in its code any more`);
    }
  });

  test("a reader that is told reads held only off the answer it is handed, from a reader that asks", () => {
    for (const [file, entry] of Object.entries(READERS)) {
      if (entry.kind !== "told") continue;
      assert.ok(entry.from.length > 0, `${file}: told by nobody`);
      for (const source of entry.from) {
        assert.equal(READERS[source]?.kind, "asks", `${file} is told by ${source}, which is not a reader that asks`);
      }
      const code = codeOf(join(SRC, file), true);
      for (const proof of entry.proof) assert.ok(code.includes(proof), `${file}: "${proof}" is not in its code any more`);
      const owners = Object.keys(heldReadsOf(codeOf(join(SRC, file), false)));
      assert.ok(owners.length > 0, `${file}: reads no held off anything`);
      for (const owner of owners) {
        assert.ok(
          entry.via.includes(owner),
          `${file} reads held off \`${owner}\`, which is not the answer it is told by: a register's own switch read ` +
            "here has to ask whether the session was cancelled",
        );
      }
    }
  });

  test("the register's own module parses the switch and knows no session; a carrier of a press reads no switch", () => {
    for (const [file, entry] of Object.entries(READERS)) {
      if (entry.kind !== "defines" && entry.kind !== "sends") continue;
      const kept = codeOf(join(SRC, file), true);
      for (const proof of entry.proof) assert.ok(kept.includes(proof), `${file}: "${proof}" is not in its code any more`);
      for (const owner of Object.keys(heldReadsOf(codeOf(join(SRC, file), false)))) {
        assert.ok(entry.via.includes(owner), `${file} reads held off \`${owner}\` as well`);
      }
      if (entry.kind === "defines") assert.doesNotMatch(kept, /\bresolveSessions\(/, `${file} resolves sessions: it is a reader, not the parser`);
    }
  });

  // Home's attendance strip, the other reader the walk named, is gone: Home
  // shows no marks since Home's restyle, and reads no register.
  test("the reader the walk of stage three named, and the one it fixed, ask", () => {
    for (const file of [
      "app/api/courses/groups/[groupId]/attendance/route.ts",
      "lib/courses/programmeAttendance.ts",
    ]) {
      assert.equal(READERS[file]?.kind, "asks", file);
    }
  });
});
