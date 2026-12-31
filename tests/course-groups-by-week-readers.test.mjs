/**
 * Every reader of a WEEK's group asks which group a person was in that week
 * (`groupForWeek`), and attendance reads as one record across the groups a
 * person was in.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The rule
 *
 * A place can carry a record of which group it was in from which week
 * (`groupsByWeek`, written only by `moveFromWeek`). Three kinds of reader
 * need a week's group, and ask `groupForWeek`, directly or through the
 * helpers made of it (`src/lib/courses/groupsByWeek.ts`):
 *
 *  - THE SESSION THEY WERE DUE AT (`sessionSourceFor`): Late, and the
 *    reminders before a session;
 *  - THEIR MARK FOR A WEEK: their own attendance, their row of the Attendance
 *    tab, the rollup on their place, who finished and what a certificate
 *    needs;
 *  - WHICH REGISTER A WEEK'S LINE IS ON: who is a row of a group's register
 *    for a session;
 *  - ANYTHING ELSE ABOUT ONE SESSION OR ONE WEEK, past or still to come:
 *    their calendar, their own excused weeks, deciding a request to be
 *    excused, "Can't make it", "Joining online" and who it tells, when a
 *    pick closes, when a sealed prediction opens, a new regular time's
 *    take-backs, This week's due dates and the group's "Week N is open"
 *    email. `tests/course-groups-by-week-sessions.test.mjs` runs those.
 *
 * Readers that mean the group they are in NOW (their facilitators, the
 * roster, who reads their work) read the place's group and nothing else.
 *
 * With no record anywhere, which is every place today, every reader reads
 * exactly as it did: the group they are in now, for every week. Each reader
 * is run here for a mover with a record and for one without, and the one
 * live case (somebody moved with no record, marked in two groups' registers
 * for one week) reads the group they are in now, only, before and after.
 *
 * Built on `tests/lib/registerWorld.mjs`: the run starts on Thursday 15
 * October 2026; Group B meets on Tuesdays at 6pm (Amara, Chloe, Farah),
 * Group A on Mondays at 6pm (Ana). Here Chloe is moved to Group A, from week
 * 3 with a record, or with none.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { GROUP, RUN, makeWorld, registerPath, seedWorld } from "./lib/registerWorld.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const made = makeWorld("__groupsByWeekReaders");
const { world, reset, lib, call, courseRoute } = made;

const { normalizeCourseEnrolment } = await lib("firestore", "courseEnrolments.ts");
const { normalizeCourseRun } = await lib("firestore", "courses.ts");
const { normalizeCourseGroup } = await lib("firestore", "courseGroups.ts");
const { sessionSourceFor, loadRunWeekStates } = await lib("courses", "weekWork", "readers.ts");
const { weekDueOf } = await lib("courses", "weekWork", "sessionDue.ts");
const { lateBy } = await lib("courses", "weekWork", "model.ts");
const { readRunRecords, buildRunAttendance, listGroups, weeksOf } = await lib("courses", "programmeAttendance.ts");
const { suggestedBy } = await lib("courses", "finishing", "record.ts");
const { certificateNeedsFor } = await lib("courses", "finishing", "needs.ts");
const { loadRegisterMembers, loadToldRegisterMembers } = await lib("courses", "registerAccess.ts");
const overview = await courseRoute("runs", "[runId]", "overview");
const register = await courseRoute("groups", "[groupId]", "attendance");
const push = await courseRoute("groups", "[groupId]", "attendance", "push");

/**
 * Wednesday 4 November 2026, noon: week 3 has met in both groups (Group A on
 * Monday 2 November, Group B on Tuesday 3 November), and week 4 has not.
 */
const NOW = new Date("2026-11-04T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const read = (path) => world.db.read(path);
const CHLOE = `courseEnrolments/${RUN}__chloe`;
const RECORD = [{ groupId: GROUP.b, fromWeek: 1 }, { groupId: GROUP.a, fromWeek: 3 }];

/** Chloe in Group A now; with `record`, from week 3, her weeks 1 and 2 Group B's. */
function moveChloe(record) {
  world.db.poke(CHLOE, { groupId: GROUP.a, ...(record ? { groupsByWeek: RECORD } : {}) });
}

const runOf = () => normalizeCourseRun(RUN, read(`courseRuns/${RUN}`));
const groupsOf = () => [GROUP.a, GROUP.b].map((id) => normalizeCourseGroup(id, read(`courseGroups/${id}`)));
const seatOf = (uid) => normalizeCourseEnrolment(`${RUN}__${uid}`, read(`courseEnrolments/${RUN}__${uid}`));

/** London wall clock of an instant, "Mon 26 Oct 18:00". */
const london = (date) =>
  date
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/London",
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
        .format(date)
        .replace(",", "")
    : null;

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  reset(seedWorld());
});

/** A finished register: marks by uid, finished the evening it met. */
function finished(groupId, weekNumber, records) {
  world.db.seed(registerPath(groupId, weekNumber), {
    runId: RUN,
    groupId,
    weekNumber,
    occurrence: 1,
    records,
    held: true,
    pushedAt: new Date("2026-10-19T20:00:00Z"),
    pushedByUid: "zach",
  });
}

/**
 * Three weeks of registers. Chloe was in Group B for weeks 1 and 2 (excused,
 * then present) and in Group A from week 3 (late). With a record, that is
 * her record; with none, she reads Group A's registers for every week.
 */
function threeWeeks() {
  finished(GROUP.b, 1, { amara: "present", chloe: "excused", farah: "present" });
  finished(GROUP.b, 2, { amara: "present", chloe: "present", farah: "late" });
  finished(GROUP.b, 3, { amara: "present", farah: "present" });
  finished(GROUP.a, 1, { ana: "present" });
  finished(GROUP.a, 2, { ana: "present" });
  finished(GROUP.a, 3, { ana: "present", chloe: "late" });
}

/** One person's row of the Attendance tab, and the group it is drawn under. */
async function tabRow(uid) {
  const model = buildRunAttendance(await readRunRecords(world.db, RUN), { isAdmin: true }, NOW);
  for (const group of model.groups) {
    const row = group.people.find((person) => person.uid === uid);
    if (row) return { group: group.id, row, model };
  }
  return { group: null, row: null, model };
}

const marksOf = (row) => row.cells.slice(0, 4).map((cell) => (cell.state === "mark" ? cell.mark : cell.state));
const totalOf = (model, groupId, weekNumber) => {
  const total = model.groups.find((group) => group.id === groupId).totals.find((each) => each.weekNumber === weekNumber);
  return `${total.came} of ${total.of}`;
};
const ownSessions = async (uid) => {
  const answer = await call(uid, overview.GET, { runId: RUN });
  assert.equal(answer.status, 200, JSON.stringify(answer.body).slice(0, 300));
  return answer.body.ownAttendance.sessions.map((session) => `${session.sessionKey} ${session.status ?? "not marked"}`);
};

// ===========================================================================
// The tree
// ===========================================================================

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const inSrc = (file) => relative(SRC, file).split(sep).join("/");

/**
 * A file READS A PLACE'S GROUP when it handles places (it names their type,
 * normalises them or addresses the collection) and reads a `groupId` off
 * something, or narrows a query by it; or it reads `.groupId` straight off a
 * variable named for a place.
 */
const HANDLES_PLACES = /\b(?:CourseEnrolmentDoc|normalizeCourseEnrolment)\b|\.collection\(\s*["']courseEnrolments["']\s*\)/;
const READS_GROUP_ID = /\.groupId\b|where\(\s*["']groupId["']/;
const READS_PLACE_GROUP = /\b(?:enrolment|seat|place|placement|learner|liveEnrolment)\??\.groupId\b/;
/**
 * A file READS A GROUP'S PEOPLE, and so the group each place names, when it
 * asks the notice audience for a group (`resolveNoticeAudience` reads each
 * place's group inside it), or asks it through a wrapper
 * (`updateEmailAudience`, which the group's notices, a cover's notice and a
 * corrected column's tell go through), or reads the group an audience
 * member's place names (`member.groupId`). It READS A PLACE'S GROUP through a
 * wrapper when it asks whether somebody takes part in a group
 * (`takesPartIn`, the group now) or still belongs to it (`stillBelongs`).
 */
const READS_GROUP_PEOPLE =
  /\bresolveNoticeAudience\([^;]*\bgroupId\b|\bmember\.groupId\b|\bupdateEmailAudience\(|\btakesPartIn(?:Week)?\(|\bstillBelongs\(/;
/**
 * A file READS A WEEK'S MARK, A WEEK'S DUE SESSION OR A REGISTER'S ROWS when
 * it addresses a register, resolves a group's sessions or is handed them,
 * asks when a week is due, or loads a register's rows, the rollup's people
 * or the Attendance tab's rows.
 */
const WEEK_READER =
  /\bfunction seesSessionLink\([\s\S]{0,600}?\bsessionKey\b|\.collection\(\s*["']courseAttendance["']\s*\)|\battendanceDocId\(|\bresolveSessions\(|\bResolvedSession\b|\bweekDueOf\(|\bdueMoment\(|\bsessionSourceFor\(|\bloadRegisterMembers\(|\bloadToldRegisterMembers\(|\bloadMirrorMembers\(|\blistGroups\(|\bbuildRunAttendance\(/;
/**
 * THE SESSION'S GROUP FOR A WEEK: the one question (`groupForWeek`, which
 * answers a one-week visit's host for its week), the helpers made of it, and
 * the wrappers that ask it for a week: the notice audience asked for a week,
 * `takesPartInWeek`, `stillBelongs` with a week.
 */
const ASKS_SESSION =
  /\b(?:groupForWeek|differsByWeek|sessionsByWeekGroup|sessionsWithGroup|groupsOfWeeks|everInGroup|isRowForWeek|stretchesIn|groupStretchesOf|inGroupForWeek|takesPartInWeek|peopleInWeek|placesLeftInWeek|sessionSourceFor)\((?!belonging\()|\.dueWith\(|\bresolveNoticeAudience\([^;)]*\bweekNumber\b|\bupdateEmailAudience\([^;)]*\bweekNumber\b|\btoldFacts\([^;)]*\bweekNumber\b|\bstillBelongs\([^;)]*\bweekNumber\b/;
/**
 * THE GROUP A PLACE BELONGS TO THAT WEEK, never a visit's host: whose member
 * they are, the copy of the week they work in and are read on, who gives the
 * feedback (`ownGroupForWeek`, and `copyGroupIdFor`, `belonging`, the week
 * states' `.belongsTo(` and `.copyGroupOf(` and the reading views'
 * `readsGroupIdFor(`, made of it), and the record of groups by week alone
 * (`hasGroupsByWeek`), which a visit never writes. A helper counts only where
 * it is called, never as a bare word.
 */
const ASKS_OWN = /\breadsGroupIdFor\(|\.belongsTo\(|\.copyGroupOf\(|\b(?:ownGroupForWeek|copyGroupIdFor|belonging|hasGroupsByWeek|visitInWeek)\(/;
/** Either. */
const ASKS_WEEK = new RegExp(`${ASKS_SESSION.source}|${ASKS_OWN.source}`);

/**
 * WHO IS DUE WHERE, THE ONE RULE (`src/lib/courses/dueAt/`): its calls ask
 * the session's group (the session a place is due at, a session's roster,
 * places left at it, the one line a week) or the group a place belongs to
 * that week (`ownGroupOf`, `visitsAt`, `movedInBy`). A call counts only in a
 * file that imports the module, or in the module itself, since some of its
 * names (`dueSessionOf`, `linesOf`, `ownGroupOf`) are also private helpers
 * elsewhere that mean something else.
 */
const DUE_AT_FILE = /^lib\/courses\/dueAt\//;
const IMPORTS_DUE_AT = /from\s*["']@\/lib\/courses\/dueAt\/[\w]+["']|from\s*["']\.{1,2}\/(?:[\w.]+\/)*dueAt\/[\w]+["']/;
const DUE_AT_SESSION = /\b(?:dueSessionOf|dueSessionsOf|isDueAt|onRegisterOf|rosterOf|peopleDueAt|placesLeft|weekLineOf|linesOf)\(/;
const DUE_AT_OWN = /\b(?:ownGroupOf|visitsAt|movedInBy)\(/;
const usesDueAt = (file, code) => DUE_AT_FILE.test(file) || IMPORTS_DUE_AT.test(code);
/** Whether a file's code asks the session's group for a week, directly or through the one rule. */
const asksSession = (file, code) => ASKS_SESSION.test(code) || (usesDueAt(file, code) && DUE_AT_SESSION.test(code));
/** Whether a file's code asks the group a place belongs to for a week, directly or through the one rule. */
const asksOwn = (file, code) => ASKS_OWN.test(code) || (usesDueAt(file, code) && DUE_AT_OWN.test(code));

/**
 * Every file that reads a place's group and a week's mark, due session or
 * register rows, and every file that asks the session's group for a week,
 * with which group it means (one or more of three), each with its reason:
 *
 *  - `week`: THE SESSION'S GROUP that week, a one-week visit's host included
 *    (`groupForWeek` or a helper made of it): the session they are due at,
 *    Late, the reminders, the register their line is on, their mark, the
 *    check-in, the meeting link.
 *  - `own`: THE GROUP THEY BELONG TO that week (`ownGroupForWeek` or a helper
 *    made of it): the copy of the week they work in, whose member they are,
 *    whose work it is to count and chase, a staff move's week rule.
 *  - `now`: the group they are in now, rightly: their facilitators, the
 *    roster, who reads their work, who is told what, or a record kept whole.
 *
 * A file that asks one of the first two and is not listed under it fails, and
 * so does a file listed under one that never asks it: the list is checked in
 * both directions.
 */
const READERS = {
  "lib/courses/groupArchive/plan.ts": {
    kinds: ["own", "now"],
    why: "whether a group may be archived: a place whose group it is now still holds a place in it; somebody moved from a week still to come still belongs to it that week (ownGroupForWeek), and a one-week visit to one of its sessions still to come is asked of the visit itself (visitInWeek), so neither is archived away",
  },
  "lib/courses/groupArchive/read.ts": {
    kinds: ["now"],
    why: "what archiving or restoring a group reads: every place on the run as stored and the group's own registers of the sessions that have started, handed whole to the plan, which decides which group each place means",
  },
  "lib/courses/visit/plan.ts": {
    kinds: ["week", "own"],
    why: "what a one-week visit would do: the weeks offered are those of the groups the place belongs to (sessionsWithGroup of belonging(place)), the host is never the group they belong to that week (ownGroupForWeek), a session's places left count everybody due at the group's session that week (placesLeftInWeek, the one rule's placesLeft), and their next session back is the one they are due at in their own group (sessionsWithGroup)",
  },
  "lib/courses/visit/save.ts": {
    kinds: ["week", "own"],
    why: "arranging or calling off a visit rebuilds the person's figures on the two registers of that week: the session's group as written (groupForWeek, the host) and the group they belong to (ownGroupForWeek)",
  },
  "lib/courses/groupChange/notice.ts": {
    kinds: ["week"],
    why: "a group's notice about one session (a room, a link, a cover) reaches the people whose session that week is the group's (updateEmailAudience handed the week), a visitor in included and a member visiting elsewhere not",
  },
  "lib/courses/updates/audience.ts": {
    kinds: ["week"],
    why: "the notice audience asked for a group and a week hands the week through to the people whose session that week is the group's (resolveNoticeAudience with the week)",
  },
  "lib/courses/visitRequest/standing.ts": {
    kinds: ["own"],
    why: "a person's own request to go to another session waits only while the group they belong to that week (ownGroupForWeek) is the one they asked from: moved for good from that week or before, the request went with the place",
  },
  "lib/courses/visitRequest/page.ts": {
    kinds: ["now"],
    why: "the admins' rows and page of requests to go to another session read each host's register of the request's week only to hand the one rule (visitRequestStandingOf, which asks the group they belong to that week) whether the session happened; the place itself is handed to that rule unread",
  },
  "lib/courses/moveRequest/own.ts": {
    kinds: ["now"],
    why: "a person's own request to change group for good names the group they asked from and the group they asked for, and the approved line reads the first session of the group they are in now, from the week the move was made: never a week's group",
  },
  "lib/courses/visitRequest/own.ts": {
    kinds: ["own"],
    why: "the week a person may ask to go to another session in is that of their next session with the group they belong to, and none is offered while a visit already stands that week (visitInWeek)",
  },
  "lib/courses/visit/card.ts": {
    kinds: ["week", "own"],
    why: "the visitor's own card names the group they stay in that week (ownGroupForWeek) and their next session back with it, the next they are due at there (sessionsWithGroup, the session's group week by week)",
  },
  "lib/courses/visit/places.ts": {
    kinds: ["week"],
    why: "places left in a group's session for one week, as a visit asks them: the one rule's count (peopleDueAt and placesLeft in lib/courses/dueAt/roster.ts), everybody due at the group's session that week: its own people, visitors in, less its people away",
  },
  "app/api/courses/groups/[groupId]/attendance/route.ts": {
    kinds: ["week"],
    why: "a mark lands only on a row of that week's register (isRowForWeek): a visitor's on the host's for that week, never their own group's, where the line says they are away and a mark for it is refused",
  },
  "features/courses/sessionRegister/model.ts": {
    kinds: ["week"],
    why: "the register on an intake's course draws a line for a row only in a week it is a row of that register (isRowForWeek over the rows the GET sends, joined by then), as the grid does, and somebody away that week as the GET's elsewhere names them; who may set a line is the line route's, which asks the rule",
  },
  "features/courses/AttendanceGrid.tsx": {
    kinds: ["week"],
    why: "the register grid draws a row's cells only in the weeks it is a row of that register (isRowForWeek), so a visitor's other weeks and a member's week away are inert and counted in no tally",
  },
  "lib/courses/facilitatorGroup.ts": {
    kinds: ["week", "own"],
    why: "the facilitator's own page counts who is expected at each week's session as the people due at it (isDueAt, the one rule), a visitor in included and a member away not; the visits standing to the group are the one rule's (visitsAt); a visitor's line names the group they belong to that week (ownGroupForWeek) and a member's line the group they visit (visitInWeek)",
  },
  "lib/email/courseFacilitatorEmails.ts": {
    kinds: ["week", "own"],
    why: "a notice about one session reaches the people whose session that week is the group's (groupForWeek): a visitor in included, a member visiting elsewhere not; for Week N is open alone (belongingToo) also the people who belong to the group that week (ownGroupForWeek) while visiting another, so that week's email can reach them in their own group's send when no other send has; and a group's rooms for the rest of term (belongingInWeeks) reaches the people who belong to the group (ownGroupForWeek) in at least one week of a session still to come, a visitor in never",
  },
  "lib/courses/termRoomsEmail/model.ts": {
    kinds: ["week"],
    why: "a group's rooms for the rest of term lists, for each person, the sessions of the weeks they are due at the group's session (groupForWeek), so a member visiting another group has that week left out; who it goes to is the notice audience's belongingInWeeks (lib/email/courseFacilitatorEmails.ts), the groups they belong to, so a visitor in is never sent it",
  },
  "lib/courses/finishing/needs.ts": {
    kinds: ["week"],
    why: "what a certificate needs counts the sessions somebody was due at, each week's from that week's session's group, a visit's host included (sessionsByWeekGroup)",
  },
  "app/api/courses/runs/[runId]/overview/route.ts": {
    kinds: ["week", "own", "now"],
    why: "their own attendance off each week's session's group's registers, a one-week visit's host for its week (sessionsWithGroup), the session they are due at (sessionSourceFor), what a certificate needs, the schedule and This week's due dates (each week's session's group, the host's in a visit's week), the card's next session and slot (their own group's card skips a visit's week), the visiting card (the host's session that week); the copy of each week is the group their place belonged to that week (resolveOwnWeekDocs, through copyGroupIdFor, named to the browser in forkedWeekGroups, never a visit's host); who they ask to swap a pack stays the group they are in now",
  },
  "app/api/courses/me/route.ts": {
    kinds: ["week"],
    why: "the week each of somebody's own courses is on for them (This week in the menu, Home's Week N of M): the week of their next session that has not ended, each week's from the session they are due at (sessionSourceFor), a visit's host in its week; the groups their weeks were spent in (groupsOfWeeks) are read with their own group, by id",
  },
  "lib/courses/attendanceMirror.ts": {
    kinds: ["week"],
    why: "the rollup on a place, rebuilt from the register of each session they were due at (dueSessionsOf, the one rule), a one-week visit's host for its week, and each register read as the one line it holds for them (recomputeRollup, through lib/courses/dueAt/line.ts)",
  },
  "lib/courses/finishing/record.ts": {
    kinds: ["week"],
    why: "a member's own finished record reads the registers of every group their weeks' sessions were in, a visit's host included, and their row of the grid",
  },
  "lib/courses/programmeAttendance.ts": {
    kinds: ["week"],
    why: "the Attendance tab: one row a person under their group now, each week's cell off the register of that week's session's group, the host's for a visit's week",
  },
  "app/api/courses/groups/[groupId]/attendance/line/route.ts": {
    kinds: ["week"],
    why: "one line of an intake's register saved as having come: the person's place is read again inside the save and asked whether they are due at this group's session that week (isDueAt, the one rule), so a visit arranged elsewhere, or one here called off, since the register's rows were read is not met by a line here",
  },
  "lib/courses/registerAccess.ts": {
    kinds: ["week", "own"],
    why: "who is a row of a group's register in a week (isDueAt, the one rule: a visitor is a row of the host's for that week alone and not of their own), whose figures a register's change rebuilds (onRegisterOf); and the group a visitor belongs to that week, which their line on the host's register names, and the line on their own group's register for that week (visitsAt, made of ownGroupForWeek)",
  },
  "lib/courses/weekWork/readers.ts": {
    kinds: ["week", "own"],
    why: "the session somebody was due at each week (sessionSourceFor, a visit's host in its week), so Late and the reminders before a session; whether a person's week is one group's as its member (belongsTo, for anybody whose weeks differ, a visitor with no record of a move included, the group their place belonged to that week, never a visit's host), which a group's card and Remind ask; whether their work for a week is due at one group's session (dueWith, the session's group that week), which the reminders before a session ask; and the copy of a week a person reads (copyGroupOf, made of copyGroupIdFor, for anybody whose weeks differ), which the earlier weeks of \"Week N is open\", the reminders and a group's card judge each person's week on",
  },
  "lib/courses/staffMove/plan.ts": {
    kinds: ["week", "own", "now"],
    why: "the week a staff move is from goes by the sessions of the groups the place BELONGS to (sessionsByWeekGroup of belonging(place)), never a visit's host; the weeks that stay name the group each week's session was in (groupForWeek), where they met; the group they leave is the group they are in now",
  },
  "lib/courses/takeOff/plan.ts": {
    kinds: ["week", "now"],
    why: "taking somebody off the run emails the facilitators of the group their seat is in now (`groupId`), once Publish had told them it; the week they come off its register is its first session whose register holds no saved mark for them, of the weeks whose session's group (groupForWeek) is that group, so a week spent in another group by a move or a visit is passed over",
  },
  "lib/courses/visit/removed.ts": {
    kinds: ["now"],
    why: "taking somebody off the run reads the visits on their place, each a week's session of its host, and tells the host's facilitators of one still to come; it asks nobody's group for a week, and every visit goes with the removal",
  },
  "lib/courses/toldWeek.ts": {
    kinds: ["own", "now"],
    why: "a seat's first week when it is first told its group, or when the board's own move places a told seat in a group: it reads the registers of the group the seat is in now (or is being placed in) for a mark that says they came or were excused; whether the place belongs to other groups in other weeks (hasGroupsByWeek) only leaves a seat with a record to the writer of that record, whose weeks are never raised here",
  },
  "lib/courses/staffMove/board.ts": {
    kinds: ["own", "now"],
    why: "whether a move on the board is made mid-term goes by whether a session of the groups the place BELONGS to has started (sessionsByWeekGroup of belonging(place)), never a visit's host; the week and the weeks that stay are the move page's own (`moveWeekFor`, `stayNamesFor`); the group they leave is the group they are in now",
  },
  "app/api/courses/groups/[groupId]/pace/route.ts": {
    kinds: ["now"],
    why: "a group's own pacing re-dates that group's sessions and resets the task mark of the people in it now; it reads nobody's mark",
  },
  "lib/applications/freedPlaces/groups.ts": {
    kinds: ["now"],
    why: "who holds a seat in a group now, for places given back: a count of the group as it is, never a week of anybody's",
  },
  // ADDED (December 2026): a group answer's reminder is refused once the group has no session left.
  "lib/applications/intakes/decide/groupRemind.ts": {
    kinds: ["now"],
    why: "a reminder of somebody's group answer is about the group their place names now (the group Send groups asked them to accept); it resolves that group's sessions only to refuse a reminder once none is left, and reads no week's mark, due session or register",
  },
  "lib/courses/allocationPublish.ts": {
    kinds: ["week", "now"],
    why: "Publish tells people the group they are in now, and its facilitators who is in it now; \"You’ve moved\" names the next session of that group they are due at (`groupForWeek`), so a move made mid-term on the board never names a week still spent in the old group, nor a week visiting another group",
  },
  "lib/courses/coursework/questionLoad.ts": {
    kinds: ["own", "now"],
    why: "the page of one question lists the people whose place names the group now (who reads whose work is the group they are in now); a week somebody did with another group they belonged to (copyGroupIdFor) on another week document carries none of their answer, states or deadline; a visitor is never one of the host's rows, being in another group now",
  },
  "lib/courses/personPage/load.ts": {
    kinds: ["week", "own"],
    why: "a person's page reads their attendance off the one record (buildRunAttendance), each week's line dated by the session they were due at that week (groupForWeek: the host's for a visit's week, its mark the host's register's); a facilitator's cut keeps the attendance of the weeks whose session was that facilitator's group's, and the coursework of the weeks the person belonged to it (ownGroupForWeek: a visitor's week stays their own group's, whose facilitators give its feedback), and is opened only by a facilitator of the group they are in now; a week of a one-week visit that stands to a session still happening (visitInWeek, the host's session by groupForWeek) is named on the week's line, counted among visits, and kept on the cut of the group they belong to that week (ownGroupForWeek)",
  },
  "lib/courses/coursework/readingLoad.ts": {
    kinds: ["own", "now"],
    why: "who may be read behind a group's door is the people whose place names it now (who reads whose work is the group they are in now) and, for one week, a visitor to the group's session (the host's reading); each week is read on the copy of the group their place belonged to that week (readsGroupIdFor, made of ownGroupForWeek), never a visit's host, and a written answer's own deadline is dated on that group's calendar",
  },
  "lib/courses/excused/page.ts": {
    kinds: ["week"],
    why: "one request to be excused: whether Approve is offered for a week asks whether the person's session that week was the request's group's (stillBelongs with the week), as the approve route decides, so a request about a visit's week is decided on the host's register; with nothing waiting, the group they are in now",
  },
  "lib/courses/finishing/whoFinished.ts": {
    kinds: ["own", "now"],
    why: "who finished counts written answers over the weeks the group somebody is in now teaches, each week against the copy they read that week (copyGroupIdFor: the group they belonged to, never a visit's host), reading the copies of every group their record names (groupsOfWeeks of belonging(place)); their attendance is their row of the grid, which reads each week's session's group",
  },
  "lib/courses/groupChange/facts.ts": {
    kinds: ["week", "now"],
    why: "who a change is told to: a change to ONE session tells the people whose session that week is the group's (toldFacts handed the week, through updateEmailAudience), a visitor to it included and a member of it visiting elsewhere not; a change to the group's regular time, from a week onwards, tells the people in it now",
  },
  "lib/courses/groupPage/load.ts": {
    kinds: ["week", "own", "now"],
    why: "a group's page lists the people in it now, whose work its facilitators read (who reads whose work is the group they are in now); for one week, This week's work and Remind are those of them whose place belonged to the group that week (ownGroupForWeek), a session's people, words said and counts those whose session it is that week (inGroupForWeek: a member visiting elsewhere is listed as away and not counted, a visitor in is listed, counted and read for that week alone), and somebody moved in from a later week is listed as joining",
  },
  "lib/courses/pitching/load.ts": {
    kinds: ["now"],
    why: "pitching week is worked in the group somebody is in now, with its people, and reads no mark",
  },
  "lib/courses/timeAnswer/seat.ts": {
    kinds: ["now"],
    why: "the answer to \"can you make this time?\" is about the group they are in now, and is shown only while it is",
  },
  "lib/courses/timeAnswer/someWeeks.ts": {
    kinds: ["now"],
    why: "reading a \"no\" as \"most weeks, not all\" is about the group they are in now, as the answer it changes is",
  },
  "lib/courses/weekWork/own.ts": {
    kinds: ["week", "own"],
    why: "the copy of a week somebody works in is the group their place belonged to that week, whether or not it still meets (copyGroupIdFor), never a visit's host; the session they were due at comes from sessionSourceFor, the session's group that week, a visit's host included",
  },
  "lib/courses/writtenAnswers/reviewPage.ts": {
    kinds: ["own", "now"],
    why: "This week's work's Written answer column lists the people whose place names the group now (who reads whose work is the group they are in now); each one's own deadline is dated on the calendar of the group whose copy of that week they read (copyGroupIdFor, never a visit's host), and the session they were due at comes from the week states, which ask the session's group",
  },
  "lib/firestore/accountDeletion.ts": {
    kinds: ["now"],
    why: "deleting an account gives back the seat counted in the group they are in now, and clears their marks on every register of the run by run, whichever group, a visit's host included",
  },
  "lib/firestore/courseDeletion.ts": {
    kinds: ["now"],
    why: "destroying a run deletes every place, register and export of it, whichever group, and reads no week of anybody's",
  },
  "lib/surveys/personFacts.ts": {
    kinds: ["now"],
    why: "the facts about a person a survey's reader is shown name the group they are in now",
  },
  "app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route.ts": {
    kinds: ["week", "own"],
    why: "a pick stays open until the session they were due at that week starts, the session's group's, a visit's host included (sessionsByWeekGroup); the copy of the week it is read on is the group their place belonged to that week (copyGroupIdFor)",
  },
  "lib/courses/calendarFeed.ts": {
    kinds: ["week"],
    why: "the calendar somebody subscribes to holds each week's session from that week's session's group, a visit's host for its week, past and future; the dialog's line counts the group they are in now",
  },
  "lib/courses/weekRooms/load.ts": {
    kinds: ["week"],
    why: "the week's rooms count away and online on a session's register only for the people due at that session (isDueAt, the one rule), so a line left by somebody since moved is not counted, a visitor to that session is, and somebody away on a visit is not counted on their own group's",
  },
  "lib/courses/sessionChange/roomWrite.ts": {
    kinds: ["week"],
    why: "a room-only change of one week tells the people whose session it is that week (`updateEmailAudience` with the week, groupForWeek), as a one-week move's notice does: a visitor to the host is told of the host's room, somebody away on a visit is not told about their own group's",
  },
  "lib/courses/cantMakeIt/seat.ts": {
    kinds: ["week"],
    why: "Can't make it goes on the register of the group a session's week was spent in, a visit's host for its week, and the ticket's next session is the one they are due at (a visit's host's in its week)",
  },
  "lib/courses/excused/decide.ts": {
    kinds: ["week"],
    why: "a request to be excused about a week belongs to that week's session's group, so one about a visit's week is decided on the host's register (and the visit stands), and one asked before a move about a week that stays with the old group on that group's",
  },
  "lib/courses/excused/own.ts": {
    kinds: ["week", "own"],
    why: "somebody's own excused weeks list each session, and its outcome, off the register of that week's session's group, the host's for a visit's week; a session of a week whose group is not the one they are in now is asked about only when it is a visit's (visitInWeek, never a group they belong to that week), of the host",
  },
  "lib/courses/joiningOnline/seat.ts": {
    kinds: ["week"],
    why:
      "Joining online is said on the register of that week's session's group, the host's for a visit's week, whose facilitators are the ones told; " +
      "for a week the four choices ask about, the session they are due at that week, the host's in a week they swapped, by the card's own pairing (dueSessionInWeek, dueSessionOf), whose register their line is on",
  },
  "lib/courses/predictions/taker.ts": {
    kinds: ["week", "own"],
    why: "a sealed prediction's card opens after the session they were due at in the week before it, that week's session's group, a visit's host included; the copy of a week is the group their place belonged to that week (copyGroupIdFor)",
  },
  "lib/courses/regularTime/apply.ts": {
    kinds: ["week"],
    why: "a new regular time takes back the Most weeks, not all ticks of the people in the group now only for the weeks whose session is that group's for them, so never a line on a week they spend at another group's session",
  },
  "lib/courses/nextWeekEmail.ts": {
    kinds: ["week", "own"],
    why: "the group's Week N is open email about one session reaches the people whose session that week is the group's (a visitor in included) and the people who belong to it that week while visiting another group (belongingToo); a person's email of a week is claimed once across the run's groups (a marker per person and week), and a claim stops another group's send only where a visit is involved, so somebody on a visit is sent it by whichever of the two sends reaches them first and never two (a person moved between two groups' sends still gets both, as before); a send that reaches a visitor while the visit stands is about the session they go to, the host's while it still meets, and a visit arranged after their own group's send leaves the email they already had, about their own session; its words about the week are read from the copy of the group their place belongs to that week (copyGroupIdFor), never the host's; a visitor whose copy is not published when a send goes is left out of it and of the register's count, and gets the next send that reaches them once it is, or none if no send comes later"
  },
  "lib/courses/pushEmail.ts": {
    kinds: ["week"],
    why: "what a register's button says it emails counts the people whose session that week is the group's, as the email's own audience does",
  },
  "lib/scheduler/jobs/weekReminders.ts": {
    kinds: ["week", "own"],
    why: "the reminders before a session reach the people whose session that week is its group's, a visitor in included, through the notice audience asked for the week; they remind each about a week the session covers only when their work for that week is due at this group's session (dueWith, the session's group that week: a visitor about the visit's week alone), and judge it on the copy of the group their place belongs to that week (copyGroupOf), never the host's. Who is not coming is read off this session's register and this group's requests, so a visitor's off the host's, where their own word and a request about the visit are, and an excusal at home never stops the host's reminder. The facilitators named are this session's group's, the host's for a visitor. The run's people are every told place, read once. The certificate sentence reads each week's session's group and its registers (differsByWeek, as the programme page does, a visit's week off the host's register). Whether the page shows the session's card asks the visit of the session's week (visitInWeek, groupForWeek) and the group the place belongs to that week (ownGroupForWeek), which must still meet for the visit's card to be drawn"},
  "app/api/courses/groups/[groupId]/session/change/route.ts": {
    kinds: ["week"],
    why: "changing ONE session (moved, online, off, put right): the notice and the count on its button reach the people whose session that week is the group's, a visitor in included (updateEmailAudience and toldFacts handed the week)",
  },
  "app/api/courses/groups/[groupId]/attendance/cover/route.ts": {
    kinds: ["week"],
    why: "the optional notice that somebody else is running one session reaches the people whose session that week is the group's, a visitor in included (updateEmailAudience handed the week)",
  },
  "lib/courses/registerCorrection/column.ts": {
    kinds: ["week"],
    why: "a corrected column's tell (a session that did not happen, held online, moved or cleared) reaches the people whose session that week is the group's (updateEmailAudience and toldFacts handed the week); its rows are the register's, read for the week",
  },
  "lib/courses/excused/ask.ts": {
    kinds: ["week", "own"],
    why: "asking to be excused: the person takes part in the group for a week of theirs (takesPartInWeek), and each session asked about is held to its own week's session's group, so a visit's week is asked of the host and somebody moved asks the group they were in that week; whether a week is a visit's (visitInWeek) decides that the request records it was asked about a visit, and that requests about that week pair with a session by group as well as key (weeksAbout)",
  },
  "lib/courses/meetingLink/audience.ts": {
    kinds: ["week", "now"],
    why: "who sees a session's meeting link reads the group a seat is in now for the group's link, and, for one session's key, the person whose session that week is the group's: a visitor sees the host's link for that week alone (groupForWeek), never its standing link; the run overview hands a visitor their own group's card for the sessions they are due at there, and the host's session of the visit's week on the visiting card",
  },
  "lib/courses/dueAt/rule.ts": {
    kinds: ["week", "own"],
    why: "the one rule: the session a place is due at in a week (dueSessionOf, made of ownGroupForWeek and visitInWeek), every session it was due at (dueSessionsOf), whether it is a row of a group's register (onRegisterOf, isDueAt), whether it moved into its group (movedInBy, of belonging(place)), and its visits as one group's register sees them (visitsAt)",
  },
  "lib/courses/dueAt/roster.ts": {
    kinds: ["week", "own"],
    why: "a session's roster from the one rule: everybody due at it, and underneath the group's own people that week (ownGroupOf) due at another group's session; places left at it are the group's places less the people due there",
  },
  "lib/courses/dueAt/line.ts": {
    kinds: ["week"],
    why: "the one line a person has for a week, read off the register of the session they were due at that week (dueSessionOf, dueSessionsOf), a one-week visit's host for its week",
  },
  "lib/courses/groupsByWeek.ts": {
    kinds: ["week", "own"],
    why: "the helpers made of the one question: stretches, a register's rows for a week, and the sessions somebody was due at across their groups, a visit's host included; and the place as the groups it belongs to (belonging) and the visits that stand once those change",
  },
  "lib/courses/facilitatorWeek/readers.ts": {
    kinds: ["own", "now"],
    why: "the facilitator's detailed This week's work: a visitor from another group at this week's session is a row to read, never counted, each part's reflection judged on the copy of the group their place belongs to that week (copyGroupIdFor, with the group they are in now for a week in it), never the host's; everybody else as the group's own rows always were",
  },
  "lib/courses/groupWeekWork/load.ts": {
    kinds: ["own", "now"],
    why: "a week's card (its rows, counts and button) and Remind are the people in the group now whose place belonged to the group in that week (belongs, through RunWeekStates.belongsTo): who reads whose work is the group they are in now, and a week somebody spent in another group they belonged to is not this group's to count or chase; a visitor in is never chased by the host's Remind, and their row is judged on the copy of the group they belong to (copyGroupOf), never the host's",
  },
  "lib/courses/programmeOverview.ts": {
    kinds: ["now", "own"],
    why: "a leaver no register marked is named under the group their place names, the one they were in when they left; every attendance row and figure is the Attendance tab's, which reads each week's session's group (a visitor counted on the host's row that week and once in the whole week), and a session's own count of who came is the people on that session's register, so a visitor's row, listed under their own group, is counted on the host's session for the visit's week (visitInWeek) and on no other; the week's work is counted under the group each place belongs to that week (ownGroupForWeek), as its group page counts it, so a visitor's work stays their own group's",
  },
  "lib/courses/visit/hostOff.ts": {
    kinds: ["own"],
    why: "a session called off ends the visits to it (visitInWeek, the visit itself, never the session's group) whose person's own group's session that week (ownGroupForWeek) is still to come, telling them and their own group's facilitators; a visit whose own session has started stands",
  },
  "app/api/courses/runs/[runId]/updates/route.ts": {
    kinds: ["week"],
    why: "an update about one week's session goes to the people whose session it is that week (`updateEmailAudience` with the week, groupForWeek): a visitor to the host is told, somebody away on a visit is not told about their own group's session",
  },
  "lib/search/load.ts": {
    kinds: ["now"],
    why: "search says the group somebody is in now: an admin's line reads the group their place names, and a facilitator's list is the group page's own rows (listGroups), which reads each week's group as the page does",
  },
  "lib/applications/intakes/home/load.ts": {
    kinds: ["now"],
    why: "an intake's home counts the people in each group now, for its lead and admins while groups are being made, off the group each active seat names; This week's rows and registers come from the Attendance tab's own reading (listGroups), which says each week's group itself",
  },
  // ADDED: the admins' list of people suggested for the committee.
  "lib/courses/facilitatorNotes/committee.ts": {
    kinds: ["week", "own"],
    why: "the admins' list of people suggested for the committee says a note is about a visitor when, by the one rule, the person was due that week at the report's group's session on a one-week visit (dueSessionOf), and names the group they belong to that week (ownGroupOf) as \"Visiting from\" it; the row itself sits under the report's group, and it is an admin's alone",
  },
  "lib/applications/intakes/everybody/load.ts": {
    kinds: ["now"],
    why: "everybody on a course says the group each place is in now, the group its seat names, and the group a facilitator runs now; a session given to somebody is named by its own register's group and week as the register holds them, never worked out from a place",
  },
  "lib/courses/fourChoices/model.ts": {
    kinds: ["week", "own"],
    why: "a participant's four choices: which week the card is about, from the session they are due at each week (dueSessionOf, a swap's host included) and their own group's session that week (ownGroupOf), both asked of the one rule; the one pairing of a week with the session they are due at (dueSessionInWeek), which the card and Joining online for a week asked both ask",
  },
  "lib/courses/fourChoices/load.ts": {
    kinds: ["week", "own"],
    why: "the card's four choices for a week: whether they are due at a host that week (dueSessionOf) and their own group's session, register and facilitators (ownGroupOf), both asked of the one rule; places left at each session ask the rule through the visit's count",
  },
  "lib/courses/fourChoices/swap.ts": {
    kinds: ["week", "own"],
    why: "the person's own swap, a writer of a one-week visit: the two registers of the week as written, the host's (groupForWeek) and their own group's (ownGroupForWeek), as the staff visit's save names them",
  },
  "lib/courses/coursework/gridLoad.ts": {
    kinds: ["week", "own", "now"],
    why: "an intake's Coursework grid lists each person under the group their place names now (who reads whose work is the group they are in now); each week is read on the copy of the group their place belonged to that week (readsGroupIdFor, made of ownGroupForWeek), and its Late told against the session they were due at that week (sessionSourceFor, the host's for a visit's week), as the reading views and the read marks' route tell it; the reading list's week is the last session of every live group, of no person",
  },
  "lib/courses/askAgain/own.ts": {
    kinds: ["own"],
    why: "the person's own card for a piece asked for again reads the copy of that week they worked in (copyGroupIdFor, the group their place belonged to that week), as their own saves do; the session they were due at comes through ownSessionSource",
  },
  "lib/courses/certificateRule/read.ts": {
    kinds: ["week", "now"],
    why: "where people stand against an intake's certificate rule, a reader that asks the rule and never reads a place's visits or record of groups by week itself: each person's sessions are their lines (linesOf), at the session they were due at each week wherever it was, and each piece's Late is told against that session (sessionSourceFor); who is counted is every place taking part in a group it names now",
  },
  "lib/courses/sessionsTab/build.ts": {
    kinds: ["week", "now"],
    why: "an intake's Sessions tab, a reader that asks the rule and never reads a place's visits or record of groups by week itself: who is due at each group's session each week is peopleDueAt, whether it is full placesLeft, and each person's week, and whether they came, is their one line that week (weekLineOf), at the session they were due at wherever it was; the person list's Group column, and whether a group has anybody placed, is the group their place names now",
  },
  "lib/courses/fourChoices/yourSessions.ts": {
    kinds: ["week"],
    why: "Your sessions, one row a week: each week's line on the register of the session the person was due at (dueSessionsOf, then linesOf, a swap's host included), its group and room the due session's",
  },
  "lib/courses/coursework/byQuestionLoad.ts": {
    kinds: ["week", "own", "now"],
    why: "reading by question lists the people whose place names a group it reads now (who reads whose work is the group they are in now), reads each one's piece on the copy of the week they worked in (copyGroupIdFor), and dates it by the session they were due at that week (the session's group)",
  },
};

describe("the tree: every reader of a week's group says which group it means", () => {
  const files = [...walkSource(SRC)].map((file) => [inSrc(file), stripSource(readFileSync(file, "utf8"), { keepStrings: true })]);

  test("every file that reads a place's group beside a week's mark, due session or register rows, or asks the session's group for a week, is listed, and every entry is such a file", () => {
    const found = files
      .filter(
        ([file, code]) =>
          file !== "lib/firestore/courseEnrolments.ts" &&
          ((WEEK_READER.test(code) &&
            ((HANDLES_PLACES.test(code) && READS_GROUP_ID.test(code)) || READS_PLACE_GROUP.test(code) || READS_GROUP_PEOPLE.test(code))) ||
            asksSession(file, code)),
      )
      .map(([file]) => file)
      .sort();
    const listed = Object.keys(READERS).sort();
    assert.deepEqual(
      { missing: found.filter((file) => !listed.includes(file)), extra: listed.filter((file) => !found.includes(file)) },
      { missing: [], extra: [] },
      "A reader of a week reads a place's group, or asks the session's group, and is not listed (missing), or an entry is no such file (extra): say which group it means.",
    );
    assert.deepEqual(found, listed);
  });

  test("a helper counts as asked only where it is called: `belongsTo` never as a bare word, and a helper handed the place as it belongs is the group it belongs to", () => {
    assert.equal(ASKS_WEEK.test("const belongsTo = true;"), false);
    assert.equal(ASKS_WEEK.test("type T = { belongsTo: boolean };"), false);
    assert.equal(ASKS_WEEK.test("belongs: (uid) => states.belongsTo(uid, group.id, weekNumber),"), true);
    assert.equal(ASKS_WEEK.test("const copy = readsGroupIdFor;"), false);
    assert.equal(ASKS_WEEK.test("readsGroupIdFor(person, n)"), true);
    assert.equal(ASKS_SESSION.test("import { groupForWeek } from 'x';"), false);
    assert.equal(ASKS_SESSION.test("groupForWeek(place, 3)"), true);
    assert.equal(ASKS_SESSION.test("sessionsByWeekGroup(belonging(place), sessionsOf)"), false);
    assert.equal(ASKS_OWN.test("sessionsByWeekGroup(belonging(place), sessionsOf)"), true);
    assert.equal(ASKS_SESSION.test("sessionsByWeekGroup(place, sessionsOf)"), true);
    assert.equal(ASKS_OWN.test("ownGroupForWeek(place, 3)"), true);
    assert.equal(ASKS_SESSION.test("ownGroupForWeek(place, 3)"), false);
    // The week states' `dueWith` is the session's group (a visit's host), never the group they belong to.
    assert.equal(ASKS_SESSION.test("belongs: (weekNumber) => weekStates.dueWith(person.uid, group.id, weekNumber),"), true);
    assert.equal(ASKS_OWN.test("belongs: (weekNumber) => weekStates.dueWith(person.uid, group.id, weekNumber),"), false);
    assert.equal(ASKS_SESSION.test("type T = { dueWith: (uid: string) => boolean };"), false);
    // The one rule's calls count where the module is imported, and nowhere else.
    const imported = 'import { isDueAt } from "@/lib/courses/dueAt/rule";\n';
    assert.equal(asksSession("lib/x.ts", `${imported}isDueAt(seat, { groupId, weekNumber })`), true);
    assert.equal(asksSession("lib/x.ts", "isDueAt(seat, { groupId, weekNumber })"), false);
    assert.equal(asksSession("lib/x.ts", "function dueSessionOf(source, weekNumber) {}"), false);
    assert.equal(asksOwn("lib/x.ts", `${imported}visitsAt(seat, group.id)`), true);
    assert.equal(asksOwn("lib/courses/dueAt/roster.ts", "ownGroupOf(place, week)"), true);
    assert.equal(asksSession("lib/x.ts", 'import { placesLeft } from "./dueAt/roster";\nplacesLeft(group, places, 2)'), true);
  });

  test("each entry asks what it says it means, and nothing it does not: the session's group (`week`), the group they belong to (`own`); every reason is written down", () => {
    for (const [file, code] of files) {
      const entry = READERS[file];
      if (!entry) continue;
      assert.ok(Array.isArray(entry.kinds) && entry.kinds.length > 0, `${file}: say which group it means`);
      for (const kind of entry.kinds) assert.ok(["week", "own", "now"].includes(kind), `${file}: unknown kind ${kind}`);
      assert.equal(new Set(entry.kinds).size, entry.kinds.length, `${file}: a kind listed twice`);
      assert.ok(entry.why.length >= 40, `${file} needs its reason written down`);
      assert.equal(asksSession(file, code), entry.kinds.includes("week"), `${file}: listed ${entry.kinds.includes("week") ? "as" : "not as"} reading the session's group, and it ${asksSession(file, code) ? "asks" : "never asks"} it`);
      assert.equal(asksOwn(file, code), entry.kinds.includes("own"), `${file}: listed ${entry.kinds.includes("own") ? "as" : "not as"} reading the group they belong to, and it ${asksOwn(file, code) ? "asks" : "never asks"} it`);
    }
  });

  test("the one function is defined once, and only the writer writes the record", () => {
    const defining = files.filter(([, code]) => /export function groupForWeek\(/.test(code)).map(([file]) => file);
    assert.deepEqual(defining, ["lib/firestore/courseEnrolments.ts"]);
  });

  // CHANGED ON PURPOSE (asking for a different group): a third caller, the move to a group somebody asked for, behind its one route.
  test("three things call the writer: the staff move's save, a move made mid-term on the board, and a move to a group somebody asked for, each behind its one route (the save also behind an admin's approval of the person's own request, itself behind one route); no page, no job, nothing else", () => {
    const calling = files
      .filter(([file, code]) => file !== "lib/courses/moveFromWeek.ts" && /\bmoveFromWeek\s*(?:<[^>]*>)?\s*\(/.test(code))
      .map(([file]) => file)
      .sort();
    assert.deepEqual(calling, ["lib/applications/intakes/decide/groupAsks.ts", "lib/courses/staffMove/board.ts", "lib/courses/staffMove/save.ts"]);
    // The move to a group somebody asked for is reached from its one route alone.
    const deciding = files
      .filter(([file, code]) => file !== "lib/applications/intakes/decide/groupAsks.ts" && /\bdecideGroupAsk\s*\(/.test(code))
      .map(([file]) => file);
    assert.deepEqual(deciding, ["app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/different-group/route.ts"]);
    // And each save is reached from one route alone.
    const reaching = files
      .filter(([file, code]) => file !== "lib/courses/staffMove/save.ts" && /\bsaveMove\s*\(/.test(code))
      .map(([file]) => file)
      .sort();
    assert.deepEqual(reaching, ["app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/move/route.ts", "lib/courses/moveRequest/decide.ts"]);
    // The approval that calls it is reached from its one route alone (the
    // browser's press of the same name only posts to that route).
    const approving = files
      .filter(([file, code]) => file !== "lib/courses/moveRequest/decide.ts" && /import\s*\{[^}]*\bapproveMoveRequest\b[^}]*\}\s*from\s*"@\/lib\/courses\/moveRequest\/decide"/.test(code))
      .map(([file]) => file);
    assert.deepEqual(approving, ["app/api/courses/requests/[requestId]/move/approve/route.ts"]);
    const boardReaching = files
      .filter(([file, code]) => file !== "lib/courses/staffMove/board.ts" && /\bsaveBoardMove\s*\(/.test(code))
      .map(([file]) => file);
    assert.deepEqual(boardReaching, ["app/api/courses/runs/[runId]/allocate/route.ts"]);
  });
});

// ===========================================================================
// Who is due where: one rule in one place
// ===========================================================================

/**
 * THE ONE RULE'S HOME: the module (`lib/courses/dueAt/`), the record itself
 * with its normaliser and its two readers (`groupForWeek`, `ownGroupForWeek`
 * in `lib/firestore/courseEnrolments.ts`), and the helpers made of them
 * (`lib/courses/groupsByWeek.ts`), which the module is built on.
 */
const RULE_HOME = /^lib\/courses\/dueAt\/|^lib\/firestore\/courseEnrolments\.ts$|^lib\/courses\/groupsByWeek\.ts$/;
/**
 * A read of a place's record: a `visits` or `groupsByWeek` property, read
 * with a dot, destructured (`const { visits } = place`), or with brackets
 * (`place["visits"]`, matched on the code with its strings kept).
 */
const READS_RECORD = /\??\.\s*(?:visits|groupsByWeek)\b|\{[^{}]*\b(?:visits|groupsByWeek)\b[^{}]*\}\s*=(?![=>])/;
const READS_RECORD_BRACKETED = /\[\s*["'](?:visits|groupsByWeek)["']\s*\]/;

/**
 * Every file outside the rule's home whose code reads a property named
 * `visits` or `groupsByWeek`, and what for:
 *
 *  - `writes`: a writer of a visit or a move (or the removal or leaving that
 *    takes them away with the place), reading the record to rewrite it;
 *  - `not-a-place`: the property is not a place's record (a route's answer, a
 *    request kind, a removal's plan, a count);
 *  - `elsewhere`: reads a place's record for something that is not a
 *    register, a count or places (a card's words, the copy of a week somebody
 *    works in, whether a request still stands, whether a plan may change);
 *  - `later`: still reads a place's record itself to decide a register, a
 *    count or places, and moves in a later step.
 *
 * A reader of the record that is not listed fails, and so does an entry that
 * no longer reads it: the list is checked in both directions.
 */
const RECORD_READERS = {
  "app/(app)/dashboard/HomeProgramme.tsx": { kind: "not-a-place", why: "the visits on the overview route's answer, which the route worked out; Home draws the visiting card from them" },
  "features/courses/nextSession/NextSessionCards.tsx": { kind: "not-a-place", why: "the visits on the overview route's answer, which the cards of a person's next session are drawn from" },
  "app/(app)/dashboard/page.tsx": { kind: "not-a-place", why: "how many requests to go to another session are waiting, a count of requests and not of anybody's place" },
  "features/courses/requests/RequestsList.tsx": { kind: "not-a-place", why: "the request kind named visits on the Requests page, not a place's record" },
  "lib/courses/requests/kinds.ts": { kind: "not-a-place", why: "the request kinds, one of them named visits, not a place's record" },
  "lib/courses/registerCorrection/pageWords.ts": { kind: "not-a-place", why: "a count of visits ended by a corrected column, for its words, not a place's record" },
  "lib/courses/takeOff/send.ts": { kind: "not-a-place", why: "the removal plan's visits that end, each with whom to email, as the plan worked them out" },
  "lib/courses/takeOff/plan.ts": { kind: "not-a-place", why: "the visits a removal ends, as the removal's own plan of them worked them out, with whom each tells" },
  "lib/courses/takeOff/words.ts": { kind: "not-a-place", why: "the removal's facts about the visits that end, for the sentence that says so" },
  "lib/courses/takeOff/intakeWords.ts": { kind: "not-a-place", why: "an intake's take-off question: the removal's facts about the visits that end, for the sentence on who is told" },
  "lib/courses/personPage/load.ts": { kind: "not-a-place", why: "the visits on the person's attendance as the Attendance tab worked it out (a map by week), never the place's record" },
  "app/api/courses/runs/[runId]/allocate/route.ts": { kind: "writes", why: "a move on the allocation board writes the place's group, deletes a record of groups by week on a plain move, and keeps the visits that still stand" },
  "app/api/courses/runs/[runId]/enrol/route.ts": { kind: "writes", why: "placing somebody on an open run writes their group, deletes any record of groups by week and keeps the visits that still stand" },
  "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts": { kind: "writes", why: "taking somebody off the run ends their visits with the place: it reads them to take their words off the hosts' registers and to keep them as the visits they had when removed" },
  "lib/courses/leaveRun.ts": { kind: "writes", why: "leaving the run takes a person's own words off the registers of the sessions their visits are to, read from the place as it is written" },
  "lib/courses/joiningOnline/gone.ts": { kind: "writes", why: "takes somebody's word that they are joining online off the hosts' registers of the visits a leaving or a removal hands it" },
  "lib/applications/intakes/apply/replyStore.ts": { kind: "writes", why: "a decline of the group somebody was asked to accept ends their seat as their own leave does: it hands the seat's visits, as stored, to the rule that takes their own words that they are joining online off the hosts' registers" },
  "lib/courses/groupFacilitators.ts": { kind: "writes", why: "making somebody a group's facilitator rewrites their place (its visits and record deleted), and first takes their words that they are joining online off the hosts' registers of the visits as stored" },
  "lib/courses/moveFromWeek.ts": { kind: "writes", why: "the one writer of a move from a week: it rewrites the record of groups by week and keeps the visits that still stand in the same write" },
  "lib/courses/registerCorrection/column.ts": { kind: "writes", why: "a corrected column that moves lines to another session ends a visit to it, writing the place without that week's visit" },
  "lib/courses/visit/save.ts": { kind: "writes", why: "the one writer of a one-week visit: arranging one adds it to the place's visits and calling it off takes it away" },
  "lib/courses/visit/hostOff.ts": { kind: "writes", why: "a host's session called off ends the visits to it, writing each place without that week's visit" },
  "lib/courses/visit/plan.ts": { kind: "writes", why: "the plan of a visit to be written or called off: the weeks a visit stands in and the visits behind the person, before the save writes it" },
  "lib/courses/visit/removed.ts": { kind: "writes", why: "taking somebody off the run tells the hosts of the visits still to come, which go with the removal" },
  "lib/courses/coursework/gather.ts": { kind: "elsewhere", why: "the copies of a week somebody's written work is on: the groups their record names, never a register" },
  "lib/courses/coursework/questionLoad.ts": { kind: "elsewhere", why: "whether a person's record of groups by week means a week's answer is on another group's copy, for the page of one question" },
  "lib/courses/writtenAnswers/reviewPage.ts": { kind: "elsewhere", why: "whether a person's record of groups by week means a week's written answer is on another group's copy, for its deadline" },
  "lib/courses/weekCopy.ts": { kind: "elsewhere", why: "the copy of a week somebody works in, the group their record says they belonged to that week" },
  "lib/courses/groupResolve.ts": { kind: "elsewhere", why: "the calendars of the groups a person's record names, read to date the weeks they spent in each" },
  "lib/courses/groupArchive/read.ts": { kind: "elsewhere", why: "whether a group may be archived: places whose visits are to it still hold a week in it" },
  "lib/applications/intakes/apply/groupAskStore.ts": { kind: "elsewhere", why: "an ask for a different group keeps the place's record of groups by week as it read when they asked, written on the ask and read nowhere for a week" },
  "lib/courses/moveRequest/standing.ts": { kind: "elsewhere", why: "whether a person's own request to change group for good still stands, read off the record a move leaves" },
  "lib/courses/staffMove/plan.ts": { kind: "elsewhere", why: "the visits still to come that a staff move names in its words, and the line label for them" },
  "lib/courses/visit/card.ts": { kind: "elsewhere", why: "the visitor's own cards: each visit they have, the group they stay in that week and their next session back" },
  "lib/courses/visit/reading.ts": { kind: "elsewhere", why: "the weeks somebody visited a group, so the host reads their work for those weeks alone" },
  "lib/courses/weekPlanEdit/facts.ts": { kind: "elsewhere", why: "whether any place carries a visit or a record of groups by week, which holds the run's plan of weeks still" },
  "lib/courses/groupPage/load.ts": { kind: "later", why: "a group's page finds its visitors in, and the groups their names come from, off each place's visits itself, which decides a session's people on the page; it moves in a later step, when the page reads a session's roster (rosterOf)" },
  "lib/courses/fourChoices/swap.ts": { kind: "writes", why: "the person's own swap, a writer of a one-week visit: it adds the visit to the place's visits as stored, in week order, as the staff visit's save does" },
};

/**
 * THE RECORD'S OWN HELPERS: the three readers of the record in
 * `lib/firestore/courseEnrolments.ts` and every function
 * `lib/courses/groupsByWeek.ts` exports but one (`isMoveWeek`, which checks a
 * number and reads no record). A file outside the rule's home that calls one
 * of them gives its own answer to who is due where, whatever the module says.
 */
const RECORD_HELPERS = [
  "groupForWeek",
  "ownGroupForWeek",
  "visitInWeek",
  "hasGroupsByWeek",
  "hasVisits",
  "differsByWeek",
  "belonging",
  "groupStretchesOf",
  "stretchesIn",
  "isRowForWeek",
  "inGroupForWeek",
  "everInGroup",
  "groupsOfWeeks",
  "sessionsByWeekGroup",
  "sessionsWithGroup",
  "recordAfterMove",
  "visitsAfterGroupChange",
];
const NOT_A_RECORD_HELPER = { isMoveWeek: "whether a value is a week a move can be made from: a number, not the record" };
/** A call of one of the helpers (a definition is not a call). */
const CALLS_RECORD_HELPER = new RegExp(`(?<!\\bfunction\\s+)\\b(?:${RECORD_HELPERS.join("|")})\\s*\\(`);

/**
 * Every file outside the rule's home that calls one of the record's helpers,
 * and what for:
 *
 *  - `later`: it decides a register, a count or places through them, and
 *    moves to the module in a later step (every one says so);
 *  - `elsewhere`: it asks them for something that is not a register, a count
 *    or places (who is told, what is due when, a card's words, the copy of a
 *    week, whether a request stands, a calendar);
 *  - `writes`: a writer of a visit or a move, or its plan.
 *
 * A new file that calls one of them fails until it is listed; an entry that
 * no longer calls one fails too.
 */
const HELPER_READERS = {
  // ── Decides a register, a count or places: moves in a later step ─────────
  "app/api/courses/groups/[groupId]/attendance/route.ts": { kind: "later", why: "a mark lands only on a row of that week's register (isRowForWeek over the row's weeks in the group); moves in a later step, with the register's new answers" },
  "features/courses/sessionRegister/model.ts": { kind: "later", why: "the register on an intake's course draws a row's line, and counts it among the lines to set, only in a week it is a row of that register (isRowForWeek over the GET's rows), as the grid does; moves in a later step, when the register's GET says who is due at each session" },
  "features/courses/AttendanceGrid.tsx": { kind: "later", why: "the register grid draws a row's cells, and counts them in its tallies, only in the weeks it is a row of that register (isRowForWeek); moves in a later step, with the register's new answers" },
  "lib/courses/registerAccess.ts": { kind: "later", why: "the whole register's rows (everInGroup, a line a privacy suite pins), each row's weeks in the group (stretchesIn, differsByWeek) and the rows of some weeks (isRowForWeek); a week's rows already ask the rule; the rest moves in a later step" },
  "lib/courses/attendanceMirror.ts": { kind: "later", why: "which other groups' registers the rollup's transaction reads is picked by differsByWeek and groupsOfWeeks before the rule chooses among them (dueSessionsOf); moves in a later step, when the module names the groups a place's weeks need" },
  "lib/courses/programmeAttendance.ts": { kind: "later", why: "the Attendance tab, the Overview and Who finished: whose weeks differ (differsByWeek) and every group a place's weeks name (groupsOfWeeks) decide which registers each row's cells and counts read; the tab counts a saved mark on an unfinished register, unlike the line; moves in a later step, with the certificate step's lasting record" },
  "lib/courses/programmeOverview.ts": { kind: "later", why: "the Overview counts a session's people from that session's register, a visitor once on the host's (visitInWeek), and the week's work under the group a place belongs to (ownGroupForWeek); moves in a later step, with the certificate step's lasting record" },
  "lib/courses/finishing/whoFinished.ts": { kind: "later", why: "Who finished counts written answers over the copies of every group a place's record names (hasGroupsByWeek, groupsOfWeeks of belonging(place)) beside the tab's attendance row; moves in a later step, with the certificate step" },
  "lib/courses/finishing/needs.ts": { kind: "later", why: "what a certificate needs counts the sessions somebody was due at (sessionsByWeekGroup, differsByWeek); moves in a later step, with the certificate rule" },
  "lib/courses/finishing/record.ts": { kind: "later", why: "a member's own finished record reads the registers of every group their weeks name (groupsOfWeeks) to count what they came to; moves in a later step, with the certificate step" },
  "app/api/courses/runs/[runId]/overview/route.ts": { kind: "later", why: "their own attendance off the registers of the sessions they were due at (sessionsWithGroup), what a certificate needs, and the cards of their next sessions (differsByWeek, hasVisits, hasGroupsByWeek, inGroupForWeek, sessionsByWeekGroup, groupsOfWeeks); moves in a later step, with the certificate step and a participant's own choices" },
  "lib/courses/personPage/load.ts": { kind: "later", why: "a person's page: which weeks' lines a facilitator's cut keeps (ownGroupForWeek), a visit's week named and counted among visits (visitInWeek), and whose copy of a week is read (hasGroupsByWeek); the register a week reads already asks the rule; moves in a later step, with the person's panel" },
  "lib/courses/groupPage/load.ts": { kind: "later", why: "a group's page names its visitors in and their own groups (visitInWeek, ownGroupForWeek) beside the session's people, who already ask the rule; moves in a later step, when the page reads a session's roster" },
  "lib/courses/facilitatorGroup.ts": { kind: "later", why: "the facilitator's page counts the visitors at each week's session (visitInWeek) and names a visitor's own group (ownGroupForWeek); who is expected already asks the rule; moves in a later step, when the page reads a session's roster" },
  "lib/courses/excused/own.ts": { kind: "later", why: "somebody's own excused weeks read each week's mark off the register of that week's session's group (sessionsWithGroup, differsByWeek, groupsOfWeeks, visitInWeek), what each week counts as to them; moves in a later step, with a participant's own choices" },
  "lib/courses/cantMakeIt/seat.ts": { kind: "later", why: "with no week, whether somebody takes part in the group at all (everInGroup), and the ticket's next session (sessionsWithGroup, differsByWeek), which decide the register a word lands on; a week's register already asks the rule; moves in a later step, with a participant's own choices" },
  "lib/courses/joiningOnline/seat.ts": { kind: "later", why: "with no week, whether somebody takes part in the group at all (everInGroup), which decides the register their word lands on; a week's register already asks the rule; moves in a later step, with a participant's own choices" },
  "lib/courses/weekWork/readers.ts": { kind: "later", why: "the session somebody was due at each week (sessionSourceFor: groupForWeek, sessionsByWeekGroup, differsByWeek), which Late and on time count from, and the group a place belongs to (ownGroupForWeek); moves in a later step, with the lasting record's work on time and late" },
  // ── Something else ────────────────────────────────────────────────────────
  "app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route.ts": { kind: "elsewhere", why: "a pick stays open until the session they were due at that week starts (sessionsByWeekGroup): when something closes, not a register, a count or places" },
  "lib/courses/predictions/taker.ts": { kind: "elsewhere", why: "a sealed prediction opens after the session they were due at the week before (sessionsByWeekGroup): when something opens, not a register, a count or places" },
  "app/api/courses/me/route.ts": { kind: "elsewhere", why: "which groups to read for somebody's This week on each of their courses (differsByWeek, groupsOfWeeks): the groups their weeks were spent in, so the sessions they are due at are read whole; a week, not a register, a count or places" },
  "lib/courses/calendarFeed.ts": { kind: "elsewhere", why: "the calendar somebody subscribes to holds each week's session of the group their weeks were spent in (groupStretchesOf): a calendar" },
  "lib/courses/allocationPublish.ts": { kind: "elsewhere", why: "\"You've moved\" names the next session of the new group they are due at (groupForWeek): an email's words" },
  "lib/courses/meetingLink/audience.ts": { kind: "elsewhere", why: "who sees a session's meeting link: a visitor sees the host's for that week alone (groupForWeek)" },
  "lib/courses/termRoomsEmail/model.ts": { kind: "elsewhere", why: "a group's rooms for the rest of term list the sessions of the weeks somebody is due at the group's session (groupForWeek): an email's lines" },
  "lib/email/courseFacilitatorEmails.ts": { kind: "elsewhere", why: "who a group's notice about one session reaches (groupForWeek, ownGroupForWeek): who is told" },
  "lib/scheduler/jobs/weekReminders.ts": { kind: "elsewhere", why: "who the reminders before a session reach and what they say (visitInWeek, groupForWeek, ownGroupForWeek, differsByWeek, sessionsWithGroup, groupsOfWeeks): who is reminded" },
  "lib/courses/nextWeekEmail.ts": { kind: "elsewhere", why: "who the group's Week N is open email reaches, a visitor in and a member visiting elsewhere (differsByWeek, visitInWeek): who is told" },
  "lib/courses/regularTime/apply.ts": { kind: "elsewhere", why: "a new regular time takes back ticks only for the weeks whose session is the group's for them (inGroupForWeek): a person's own answers, not a register" },
  "lib/courses/excused/ask.ts": { kind: "elsewhere", why: "whether a week asked to be excused from is a visit's (visitInWeek), which the request records" },
  "lib/courses/excused/standing.ts": { kind: "elsewhere", why: "whether a request to be excused about a visit's week still stands (visitInWeek)" },
  "lib/courses/groupArchive/plan.ts": { kind: "elsewhere", why: "whether a group may be archived: a week still to come that a place belongs to it, or visits it (ownGroupForWeek, visitInWeek)" },
  "lib/courses/coursework/gather.ts": { kind: "elsewhere", why: "the copies of a week somebody's written work is on (hasGroupsByWeek)" },
  "lib/courses/weekCopy.ts": { kind: "elsewhere", why: "the copy of a week somebody works in, the group they belonged to that week (ownGroupForWeek)" },
  "lib/courses/leftView.ts": { kind: "elsewhere", why: "the weeks a person who left reads, off the copies of the groups their record names (hasGroupsByWeek)" },
  "lib/courses/staffMove/joins.ts": { kind: "elsewhere", why: "who is joining a group from a later week, for the facilitator's page (groupStretchesOf of belonging(place)): a line of words" },
  "lib/courses/visit/card.ts": { kind: "elsewhere", why: "the visitor's own cards: the group they stay in that week and their next session back (ownGroupForWeek, sessionsWithGroup)" },
  "lib/courses/visit/reading.ts": { kind: "elsewhere", why: "the weeks somebody visited a group, so the host reads their work for those weeks alone (visitInWeek)" },
  "lib/courses/visitRequest/own.ts": { kind: "elsewhere", why: "the week a person may ask to go to another session in, none while a visit stands (visitInWeek)" },
  "lib/courses/visitRequest/standing.ts": { kind: "elsewhere", why: "whether a person's own request to go to another session still waits (ownGroupForWeek)" },
  // ── Writers of a visit or a move, and their plans ────────────────────────
  "app/api/courses/runs/[runId]/allocate/route.ts": { kind: "writes", why: "a move on the allocation board keeps the visits that still stand (visitsAfterGroupChange) in the write that moves the place" },
  "app/api/courses/runs/[runId]/enrol/route.ts": { kind: "writes", why: "placing somebody on an open run keeps the visits that still stand (visitsAfterGroupChange) in the write that places them" },
  "lib/courses/moveFromWeek.ts": { kind: "writes", why: "the one writer of a move from a week: the record it leaves (recordAfterMove) and the visits that still stand (visitsAfterGroupChange)" },
  "lib/courses/staffMove/plan.ts": { kind: "writes", why: "the plan of a staff move: the week it is from and the weeks that stay (sessionsWithGroup, sessionsByWeekGroup of belonging(place), groupForWeek)" },
  "lib/courses/toldWeek.ts": { kind: "elsewhere", why: "whether a told seat the board's own move places has a record of groups by week (hasGroupsByWeek): one that has is moved from a week by the record's writer and its first week is not raised here" },
  "lib/courses/staffMove/board.ts": { kind: "writes", why: "whether a move on the board is made mid-term, and the record it leaves (hasGroupsByWeek, sessionsByWeekGroup of belonging(place))" },
  "lib/courses/visit/plan.ts": { kind: "writes", why: "the plan of a visit to be written or called off: the weeks offered, the host, the next session back (sessionsWithGroup, belonging, ownGroupForWeek, visitInWeek); places left already ask the rule" },
  "lib/courses/visit/save.ts": { kind: "writes", why: "the one writer of a one-week visit: the two registers of the week as written (groupForWeek, ownGroupForWeek)" },
  "lib/courses/visit/hostOff.ts": { kind: "writes", why: "a host's session called off ends the visits to it whose own session is still to come (visitInWeek, ownGroupForWeek)" },
  "lib/courses/fourChoices/swap.ts": { kind: "writes", why: "the person's own swap, a writer of a one-week visit: the two registers of the week as written (groupForWeek, ownGroupForWeek)" },
  "lib/courses/fourChoices/load.ts": { kind: "elsewhere", why: "whether a week's visit is the person's own press or one staff arranged, for the card's words (visitInWeek's arrangedByUid); who is due where is the rule's (dueSessionOf)" },
};

describe("who is due where: one rule in one place", () => {
  const files = [...walkSource(SRC)].map((file) => [inSrc(file), stripSource(readFileSync(file, "utf8"), { keepStrings: false })]);
  const kept = new Map([...walkSource(SRC)].map((file) => [inSrc(file), stripSource(readFileSync(file, "utf8"), { keepStrings: true })]));
  const readsRecord = (file, code) => READS_RECORD.test(code) || READS_RECORD_BRACKETED.test(kept.get(file) ?? "");

  test("no file outside the rule's home reads a place's visits or record of groups by week unlisted, and every entry still reads one", () => {
    const found = files
      .filter(([file, code]) => !RULE_HOME.test(file) && readsRecord(file, code))
      .map(([file]) => file)
      .sort();
    const listed = Object.keys(RECORD_READERS).sort();
    assert.deepEqual(
      { missing: found.filter((file) => !listed.includes(file)), extra: listed.filter((file) => !found.includes(file)) },
      { missing: [], extra: [] },
      "A file reads a place's visits or groupsByWeek itself (missing): ask the one rule in lib/courses/dueAt/ instead, or say what it reads them for; or an entry no longer reads them (extra): take it off.",
    );
  });

  test("no file outside the rule's home calls the record's own helpers unlisted, and every entry still calls one", () => {
    const found = files
      .filter(([file, code]) => !RULE_HOME.test(file) && CALLS_RECORD_HELPER.test(code))
      .map(([file]) => file)
      .sort();
    const listed = Object.keys(HELPER_READERS).sort();
    assert.deepEqual(
      { missing: found.filter((file) => !listed.includes(file)), extra: listed.filter((file) => !found.includes(file)) },
      { missing: [], extra: [] },
      "A file gives its own answer to who is due where through the record's helpers (missing): ask the one rule in lib/courses/dueAt/ instead, or say what it asks them for; or an entry no longer calls one (extra): take it off.",
    );
    for (const [file, entry] of Object.entries(HELPER_READERS)) {
      assert.ok(["later", "elsewhere", "writes"].includes(entry.kind), `${file}: unknown kind ${entry.kind}`);
      assert.ok(entry.why.length >= 40, `${file} needs its reason written down`);
      assert.equal(/moves in a later step/.test(entry.why), entry.kind === "later", `${file}: a reader that decides a register, a count or places says it moves in a later step, and nothing else says so`);
    }
  });

  test("the record's helpers are every function its home exports that reads the record", () => {
    const exported = (file) => [...readFileSync(join(SRC, file), "utf8").matchAll(/export function (\w+)\(/g)].map((match) => match[1]);
    const byWeek = exported("lib/courses/groupsByWeek.ts");
    assert.deepEqual([...byWeek].sort(), [...RECORD_HELPERS.filter((name) => byWeek.includes(name)), ...Object.keys(NOT_A_RECORD_HELPER)].sort());
    assert.deepEqual(
      RECORD_HELPERS.filter((name) => !byWeek.includes(name)),
      ["groupForWeek", "ownGroupForWeek", "visitInWeek"],
    );
    for (const name of ["groupForWeek", "ownGroupForWeek", "visitInWeek"]) assert.ok(exported("lib/firestore/courseEnrolments.ts").includes(name), name);
  });

  test("the patterns: a record read by a dot, destructured or with brackets, and a helper's call but not its definition", () => {
    assert.equal(READS_RECORD.test("const hosts = place.visits ?? [];"), true);
    assert.equal(READS_RECORD.test("seat?.groupsByWeek"), true);
    assert.equal(READS_RECORD.test("const { visits } = place;"), true);
    assert.equal(READS_RECORD.test("const { groupId, groupsByWeek } = seat;"), true);
    assert.equal(READS_RECORD.test("({ visits }) => visits.length"), false);
    assert.equal(READS_RECORD.test("const visits = [];"), false);
    assert.equal(READS_RECORD_BRACKETED.test('const hosts = place["visits"];'), true);
    assert.equal(READS_RECORD_BRACKETED.test("seat['groupsByWeek']"), true);
    assert.equal(CALLS_RECORD_HELPER.test("if (groupForWeek(seat, week) === groupId) count += 1;"), true);
    assert.equal(CALLS_RECORD_HELPER.test("export function groupForWeek(place, weekNumber) {"), false);
    assert.equal(CALLS_RECORD_HELPER.test("ownGroupForWeek(place, 3)"), true);
    assert.equal(CALLS_RECORD_HELPER.test("import { groupForWeek } from 'x';"), false);
  });

  test("every entry says what it reads them for, and one that still decides a register, a count or places moves in a later step", () => {
    for (const [file, entry] of Object.entries(RECORD_READERS)) {
      assert.ok(["writes", "not-a-place", "elsewhere", "later"].includes(entry.kind), `${file}: unknown kind ${entry.kind}`);
      assert.ok(entry.why.length >= 40, `${file} needs its reason written down`);
      if (entry.kind === "later") assert.match(entry.why, /moves in a later step/, `${file}: say when it moves`);
    }
  });

  test("the rule's home is where the record is read: the module reads a place's visits itself", () => {
    const home = files.filter(([file, code]) => RULE_HOME.test(file) && readsRecord(file, code)).map(([file]) => file).sort();
    assert.deepEqual(home, ["lib/courses/dueAt/rule.ts", "lib/courses/groupsByWeek.ts", "lib/firestore/courseEnrolments.ts"]);
  });

  test("the module is pure: no server-only, no Admin SDK, no reads or writes, no clock", () => {
    const moduleFiles = files.filter(([file]) => /^lib\/courses\/dueAt\//.test(file));
    assert.deepEqual(moduleFiles.map(([file]) => file).sort(), ["lib/courses/dueAt/line.ts", "lib/courses/dueAt/noSession.ts", "lib/courses/dueAt/roster.ts", "lib/courses/dueAt/rule.ts"]);
    for (const [file, code] of moduleFiles) {
      assert.doesNotMatch(code, /server-only|firebase-admin|firebase\/firestore|\.collection\(|\.getAll\(|\.get\(\)|runTransaction|new Date\(\)|Date\.now\(/, `${file} reads, writes or reads the clock`);
    }
  });

  test("the register's roster, the rollup and places left ask the module", () => {
    const code = Object.fromEntries(files);
    assert.match(code["lib/courses/registerAccess.ts"], /!isDueAt\(e, \{ groupId, weekNumber: forWeek \}\)/, "a week's rows are the people due at that session");
    assert.match(code["lib/courses/registerAccess.ts"], /!onRegisterOf\(e, groupId, null\)/, "whose figures a register's change rebuilds");
    assert.match(code["lib/courses/registerAccess.ts"], /visitsAt\(e, groupId\)/, "who is visiting from, and away at");
    assert.match(code["lib/courses/attendanceMirror.ts"], /dueSessionsOf\(/, "the rollup reads the registers of the sessions they were due at");
    assert.match(code["lib/courses/attendanceRollup.ts"], /lineOfRegister\(register, input\.joinedWeekNumber\)/, "each register is read as the one line it holds");
    assert.match(code["lib/courses/attendanceRollup.ts"], /rollupOfLines\(/);
    assert.match(code["lib/courses/visit/places.ts"], /placesLeft\(group, places, weekNumber\)/, "places left at a session");
  });
});

/**
 * THE MARK OF A WEEK WITH NO SESSION (`sessions: "none"` on a plan's week) is
 * read by one helper, `weekHasSession` in `lib/courses/dueAt/noSession.ts`,
 * and `resolveSessions` skips such a week through it. Every other file that
 * compares a `sessions` value with "none" is a writer that keeps the mark, or
 * reads an intake's timeline (a phase's sessions), never the run's plan.
 */
const NONE_MARK = /\bsessions\s*[!=]==\s*["']none["']|["']none["']\s*[!=]==\s*[\w.?]*\bsessions\b/;
const NONE_MARK_FILES = {
  "lib/courses/dueAt/noSession.ts": "the one reader of a plan week's mark: whether the week has a session",
  "lib/courses/weekPlanEdit/model.ts": "the Weeks tab's steps keep a week's mark through a move, an insert and a removal",
  "lib/courses/weekPlanEdit/fromTimeline.ts": "writes the run's plan marks from an intake's timeline, and compares two plans' marks to see what changes",
  "lib/applications/intakes/model.ts": "whether a phase of an intake's timeline has sessions, a timeline's mark and not the run's plan",
  "lib/applications/intakes/normalise.ts": "reads a stored phase's mark on an intake's timeline",
  "lib/applications/intakes/setUp/model.ts": "a phase of an intake's timeline as the Dates step shows it",
  "lib/applications/intakes/write.ts": "keeps a phase's mark when an intake's timeline is saved",
};

describe("a week with no session: one helper reads the mark", () => {
  test("every file that compares a sessions value with none is listed, and every entry does", () => {
    const found = [...walkSource(SRC)]
      .filter((file) => NONE_MARK.test(stripSource(readFileSync(file, "utf8"), { keepStrings: true })))
      .map(inSrc)
      .sort();
    assert.deepEqual(found, Object.keys(NONE_MARK_FILES).sort());
  });

  test("resolveSessions asks the helper", () => {
    const sessions = stripSource(readFileSync(join(SRC, "lib/courses/sessions.ts"), "utf8"), { keepStrings: true });
    assert.match(sessions, /if \(!weekHasSession\(entry\)\) return;/);
  });
});

// ===========================================================================
// The session they were due at, and Late
// ===========================================================================

describe("the session they were due at, and Late", () => {
  const dueWeeks = (uid) => {
    const source = sessionSourceFor(runOf(), groupsOf(), uid, seatOf(uid));
    return [1, 2, 3, 4].map((week) => london(weekDueOf(source, week).at));
  };

  test("with a record: weeks 1 and 2 at Group B's Tuesday sessions, weeks 3 and 4 at Group A's Mondays", () => {
    moveChloe(true);
    assert.deepEqual(dueWeeks("chloe"), ["Tue 20 Oct 18:00", "Tue 27 Oct 18:00", "Mon 2 Nov 18:00", "Mon 9 Nov 18:00"]);
  });

  test("with no record: every week at the group she is in now, as before", () => {
    moveChloe(false);
    assert.deepEqual(dueWeeks("chloe"), ["Mon 19 Oct 18:00", "Mon 26 Oct 18:00", "Mon 2 Nov 18:00", "Mon 9 Nov 18:00"]);
    assert.deepEqual(dueWeeks("amara"), ["Tue 20 Oct 18:00", "Tue 27 Oct 18:00", "Tue 3 Nov 18:00", "Tue 10 Nov 18:00"]);
  });

  test("Late is told against that session: week 2 sent on Monday evening is on time for Group B's Tuesday", async () => {
    const sent = new Date("2026-10-26T20:00:00Z");
    moveChloe(true);
    const withRecord = await loadRunWeekStates(world.db, { run: runOf(), liveGroups: groupsOf(), now: new Date("2026-11-01T12:00:00Z") });
    assert.equal(lateBy(sent, withRecord.dueOf("chloe", 2)), null);
    reset(seedWorld());
    moveChloe(false);
    const without = await loadRunWeekStates(world.db, { run: runOf(), liveGroups: groupsOf(), now: new Date("2026-11-01T12:00:00Z") });
    assert.equal(lateBy(sent, without.dueOf("chloe", 2)), 2 * 3_600_000, "two hours after Group A's Monday session");
  });

  test("a week spent in a group that no longer meets has no session to be due at", () => {
    moveChloe(true);
    const liveOnlyA = groupsOf().filter((group) => group.id === GROUP.a);
    const source = sessionSourceFor(runOf(), liveOnlyA, "chloe", seatOf("chloe"));
    assert.deepEqual(
      [1, 2, 3].map((week) => weekDueOf(source, week)),
      [{ at: null, by: "undated" }, { at: null, by: "undated" }, weekDueOf(source, 3)],
    );
    assert.equal(london(weekDueOf(source, 3).at), "Mon 2 Nov 18:00");
  });
});

// ===========================================================================
// Their mark for a week
// ===========================================================================

describe("their mark for a week: one record across the groups they were in", () => {
  test("their own attendance: weeks 1 and 2 off Group B's registers, week 3 off Group A's", async () => {
    threeWeeks();
    moveChloe(true);
    assert.deepEqual(await ownSessions("chloe"), ["w01 excused", "w02 present", "w03 late"]);
  });

  test("their own attendance with no record: Group A's registers for every week, as before", async () => {
    threeWeeks();
    moveChloe(false);
    assert.deepEqual(await ownSessions("chloe"), ["w01 not marked", "w02 not marked", "w03 late"]);
    assert.deepEqual(await ownSessions("amara"), ["w01 present", "w02 present", "w03 present"]);
  });

  test("the Attendance tab: one row under Group A, each week from the right register, and each group's figure from its own register", async () => {
    threeWeeks();
    moveChloe(true);
    const { group, row, model } = await tabRow("chloe");
    assert.equal(group, GROUP.a, "one row, under the group she is in now");
    assert.equal(model.groups.find((each) => each.id === GROUP.b).people.some((person) => person.uid === "chloe"), false);
    assert.deepEqual(marksOf(row), ["excused", "present", "late", "not-yet"]);
    assert.equal(row.came, 2);
    assert.equal(row.of, 3);
    assert.equal(row.groupHeld, 3);
    // Group B's register in weeks 1 and 2 holds her mark, Group A's does not.
    assert.equal(totalOf(model, GROUP.b, 1), "2 of 3");
    assert.equal(totalOf(model, GROUP.b, 2), "3 of 3");
    assert.equal(totalOf(model, GROUP.b, 3), "2 of 2");
    assert.equal(totalOf(model, GROUP.a, 1), "1 of 1");
    assert.equal(totalOf(model, GROUP.a, 3), "2 of 2");
    const week1 = model.totals.find((each) => each.weekNumber === 1);
    assert.equal(`${week1.came} of ${week1.of}`, "3 of 4", "every mark counted once, across the groups");
  });

  test("the Attendance tab with no record: her row reads Group A's registers for every week, as before", async () => {
    threeWeeks();
    moveChloe(false);
    const { group, row, model } = await tabRow("chloe");
    assert.equal(group, GROUP.a);
    assert.deepEqual(marksOf(row), ["not-yet", "not-yet", "late", "not-yet"]);
    assert.equal(row.came, 1);
    assert.equal(row.of, 1);
    assert.equal(totalOf(model, GROUP.b, 1), "2 of 2");
    assert.equal(totalOf(model, GROUP.a, 3), "2 of 2");
  });

  test("a group's session finished before she was in it is never an absence of hers", async () => {
    threeWeeks();
    moveChloe(true);
    const { row } = await tabRow("chloe");
    assert.equal(row.cells.filter((cell) => cell.mark === "absent").length, 0);
    assert.equal(row.absentInARow, 0);
  });

  test("who finished counts the same row: came and the sessions held while she was in each group", async () => {
    threeWeeks();
    moveChloe(true);
    const records = await readRunRecords(world.db, RUN);
    const listed = listGroups(records, { isAdmin: true }, NOW, weeksOf(records));
    const row = listed.flatMap((entry) => entry.people).find((person) => person.enrolment.uid === "chloe").row;
    assert.equal(suggestedBy({ atLeast: 2 }, row), true);
    assert.equal(suggestedBy({ atLeast: 3 }, row), false);
    reset(seedWorld());
    threeWeeks();
    moveChloe(false);
    const without = listGroups(await readRunRecords(world.db, RUN), { isAdmin: true }, NOW, weeksOf(await readRunRecords(world.db, RUN)))
      .flatMap((entry) => entry.people)
      .find((person) => person.enrolment.uid === "chloe").row;
    assert.equal(without.came, 1, "with no record, Group A's registers alone, as before");
    assert.equal(suggestedBy({ atLeast: 2 }, without), false);
  });

  test("what a certificate needs counts each week's group's sessions, and says no \"of your group's\" for a mover", () => {
    moveChloe(true);
    const needs = (atLeast, registers) =>
      certificateNeedsFor({
        rule: { atLeast },
        run: runOf(),
        group: groupsOf().find((group) => group.id === GROUP.a),
        enrolment: seatOf("chloe"),
        facilitates: false,
        incubator: false,
        liveGroups: groupsOf(),
        registers,
      });
    assert.equal(needs(4), "To get your certificate you need to come to at least 4 sessions. A session you’re excused from doesn’t count as coming.");
    assert.match(needs(9), /at least 6 sessions/, "six weeks, two groups' sessions");
    // Week 2 was Group B's, and its register says it did not happen (the old switch).
    const notHeldWeek2 = new Map([["w02", { runId: RUN, groupId: GROUP.b, weekNumber: 2, held: false, records: {} }]]);
    assert.match(needs(9, notHeldWeek2), /at least 5 sessions/);
    reset(seedWorld());
    moveChloe(false);
    assert.equal(needs(4), "To get your certificate you need to come to at least 4 of your group’s 6 sessions. A session you’re excused from doesn’t count as coming.");
  });
});

// ===========================================================================
// The live case
// ===========================================================================

describe("the live case: moved with no record, marked in two groups' registers for one week", () => {
  /**
   * Somebody moved before the record existed: excused on their first group's
   * finished week 1, and present, corrected to late, on the group they are in
   * now. Their record reads the group they are in now, only: never the old
   * group's "excused" over the new group's mark.
   */
  function liveCase() {
    finished(GROUP.b, 1, { amara: "present", chloe: "excused", farah: "present" });
    finished(GROUP.a, 1, { ana: "present", chloe: "late" });
    moveChloe(false);
  }

  test("their own attendance reads the group they are in now: late", async () => {
    liveCase();
    assert.deepEqual(await ownSessions("chloe"), ["w01 late"]);
  });

  test("their Attendance tab row reads late, under the group they are in now, and Group B's figure leaves them out", async () => {
    liveCase();
    const { group, row, model } = await tabRow("chloe");
    assert.equal(group, GROUP.a);
    assert.equal(row.cells[0].mark, "late");
    assert.equal(row.came, 1);
    assert.equal(totalOf(model, GROUP.b, 1), "2 of 2");
    assert.equal(totalOf(model, GROUP.a, 1), "2 of 2");
  });
});

// ===========================================================================
// The rollup on their place
// ===========================================================================

describe("the rollup: rebuilt from each week's group's registers, and agreeing with the tab", () => {
  /** Weeks 1 and 2 finished in both groups; Group A's week 3 taken, not finished. */
  function beforeWeek3Push() {
    finished(GROUP.b, 1, { amara: "present", chloe: "excused", farah: "present" });
    finished(GROUP.b, 2, { amara: "present", chloe: "present", farah: "late" });
    finished(GROUP.a, 1, { ana: "present" });
    finished(GROUP.a, 2, { ana: "present" });
    world.db.seed(registerPath(GROUP.a, 3), { runId: RUN, groupId: GROUP.a, weekNumber: 3, occurrence: 1, records: { ana: "present", chloe: "late" }, held: true });
  }
  const rollupOf = (uid) => {
    const { sessionsHeld, attendedInFull, late, leftEarly, absent, excused } = read(`courseEnrolments/${RUN}__${uid}`).attendance;
    return { sessionsHeld, attendedInFull, late, leftEarly, absent, excused };
  };
  const pushed = async (who, groupId, weekNumber) => {
    const answer = await call(who, push.POST, { groupId }, { body: { weekNumber } });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
  };

  test("with a record: Group A's push counts her weeks 1 and 2 as Group B marked them, never as absences", async () => {
    beforeWeek3Push();
    moveChloe(true);
    await pushed("amelia", GROUP.a, 3);
    assert.deepEqual(rollupOf("chloe"), { sessionsHeld: 3, attendedInFull: 1, late: 1, leftEarly: 0, absent: 0, excused: 1 });
    assert.equal(read(`courseEnrolments/${RUN}__chloe`).attendance.lastPushedSessionKey, "w03");
    assert.deepEqual(rollupOf("ana"), { sessionsHeld: 3, attendedInFull: 3, late: 0, leftEarly: 0, absent: 0, excused: 0 });
  });

  test("with a record: the rollup and the Attendance tab agree", async () => {
    beforeWeek3Push();
    moveChloe(true);
    await pushed("amelia", GROUP.a, 3);
    const { row } = await tabRow("chloe");
    const rollup = rollupOf("chloe");
    assert.equal(row.came, rollup.attendedInFull + rollup.late + rollup.leftEarly);
    assert.equal(row.of, rollup.sessionsHeld);
    assert.equal(row.groupHeld, rollup.sessionsHeld);
  });

  test("with a record: a correction of her old group's register reaches her figures", async () => {
    beforeWeek3Push();
    moveChloe(true);
    await pushed("amelia", GROUP.a, 3);
    const corrected = await call("zach", register.PATCH, { groupId: GROUP.b }, {
      body: { weekNumber: 2, marks: [{ uid: "chloe", status: "left-early" }], reason: "She left at half past seven, as the session note says." },
    });
    assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
    assert.deepEqual(rollupOf("chloe"), { sessionsHeld: 3, attendedInFull: 0, late: 1, leftEarly: 1, absent: 0, excused: 1 });
  });

  test("with no record: Group A's push counts Group A's finished weeks 1 and 2 as absences, exactly as before", async () => {
    beforeWeek3Push();
    moveChloe(false);
    await pushed("amelia", GROUP.a, 3);
    assert.deepEqual(rollupOf("chloe"), { sessionsHeld: 3, attendedInFull: 0, late: 1, leftEarly: 0, absent: 2, excused: 0 });
  });

  test("the live case: the rollup reads the group they are in now, never the old group's excused", async () => {
    finished(GROUP.b, 1, { amara: "present", chloe: "excused", farah: "present" });
    world.db.seed(registerPath(GROUP.a, 1), { runId: RUN, groupId: GROUP.a, weekNumber: 1, occurrence: 1, records: { ana: "present", chloe: "late" }, held: true });
    moveChloe(false);
    await pushed("amelia", GROUP.a, 1);
    assert.deepEqual(rollupOf("chloe"), { sessionsHeld: 1, attendedInFull: 0, late: 1, leftEarly: 0, absent: 0, excused: 0 });
    // A later push of the old group does not touch them: they are none of its people.
    finished(GROUP.b, 2, { amara: "present", farah: "present" });
    world.db.seed(registerPath(GROUP.b, 3), { runId: RUN, groupId: GROUP.b, weekNumber: 3, occurrence: 1, records: { amara: "present", farah: "present" }, held: true });
    await pushed("rahul", GROUP.b, 3);
    assert.deepEqual(rollupOf("chloe"), { sessionsHeld: 1, attendedInFull: 0, late: 1, leftEarly: 0, absent: 0, excused: 0 });
  });
});

// ===========================================================================
// Which register a week's line is on
// ===========================================================================

describe("which register a week's line is on: a group's rows for a session, before and after the move", () => {
  const rowsOf = async (groupId, week = null) =>
    (await loadRegisterMembers(world.db, RUN, groupId, { isAdmin: false }, week)).members.map((row) => row.uid).sort();
  const mark = (who, groupId, weekNumber, uid, status = "present") =>
    call(who, register.POST, { groupId }, { body: { weekNumber, marks: [{ uid, status }] } });

  test("with a record: a row of Group B's register for weeks 1 and 2, of Group A's from week 3", async () => {
    moveChloe(true);
    assert.deepEqual(await rowsOf(GROUP.b, 2), ["amara", "chloe", "farah"]);
    assert.deepEqual(await rowsOf(GROUP.b, 3), ["amara", "farah"]);
    assert.deepEqual(await rowsOf(GROUP.a, 2), ["ana"]);
    assert.deepEqual(await rowsOf(GROUP.a, 3), ["ana", "chloe"]);
    assert.deepEqual((await loadToldRegisterMembers(world.db, RUN, GROUP.b, 3)).members.map((row) => row.uid).sort(), ["amara", "farah"]);
    // The whole register (every week) carries her weeks in it.
    const b = (await loadRegisterMembers(world.db, RUN, GROUP.b, { isAdmin: false })).members.find((row) => row.uid === "chloe");
    assert.deepEqual(b.inGroupWeeks, [{ fromWeek: 1, untilWeek: 3 }]);
    assert.equal(b.joinedWeekNumber, 1);
    const a = (await loadRegisterMembers(world.db, RUN, GROUP.a, { isAdmin: false })).members.find((row) => row.uid === "chloe");
    assert.deepEqual(a.inGroupWeeks, [{ fromWeek: 3, untilWeek: null }]);
    assert.equal(a.joinedWeekNumber, 3);
  });

  test("with a record: a mark lands only on the register of the group she was in that week", async () => {
    moveChloe(true);
    assert.equal((await mark("rahul", GROUP.b, 2, "chloe")).status, 200);
    const refused = await mark("rahul", GROUP.b, 3, "chloe");
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /wasn.t in this group in week 3/);
    const before = await mark("amelia", GROUP.a, 2, "chloe");
    assert.equal(before.status, 400);
    assert.match(before.body.error, /hadn.t joined the group in week 2/);
    assert.equal((await mark("amelia", GROUP.a, 3, "chloe")).status, 200);
  });

  test("with a record: the register's page reads her row from each group's register", async () => {
    moveChloe(true);
    const b = await call("rahul", register.GET, { groupId: GROUP.b });
    assert.equal(b.status, 200, JSON.stringify(b.body).slice(0, 300));
    const row = b.body.members.find((member) => member.uid === "chloe");
    assert.deepEqual(row.inGroupWeeks, [{ fromWeek: 1, untilWeek: 3 }]);
  });

  test("with no record: the rows are the people in the group now, every week, and carry nothing new", async () => {
    moveChloe(false);
    assert.deepEqual(await rowsOf(GROUP.b, 2), ["amara", "farah"]);
    assert.deepEqual(await rowsOf(GROUP.a, 2), ["ana", "chloe"]);
    assert.deepEqual(await rowsOf(GROUP.a), ["ana", "chloe"]);
    const b = await call("rahul", register.GET, { groupId: GROUP.b });
    const a = await call("amelia", register.GET, { groupId: GROUP.a });
    for (const answer of [a, b]) {
      assert.equal(answer.status, 200);
      for (const member of answer.body.members) assert.deepEqual(Object.keys(member).sort(), ["displayName", "joinedWeekNumber", "uid"]);
    }
    assert.equal((await mark("rahul", GROUP.b, 2, "chloe")).status, 400, "not on Group B's register at all");
    assert.equal((await mark("amelia", GROUP.a, 2, "chloe")).status, 200);
  });

  test("the live case: Group B's register shows no row and no mark of theirs; Group A's has their row", async () => {
    finished(GROUP.b, 1, { amara: "present", chloe: "excused", farah: "present" });
    finished(GROUP.a, 1, { ana: "present", chloe: "late" });
    moveChloe(false);
    const b = await call("rahul", register.GET, { groupId: GROUP.b });
    assert.equal(b.body.members.some((member) => member.uid === "chloe"), false);
    assert.equal(b.body.records.w01?.chloe, undefined);
    const a = await call("amelia", register.GET, { groupId: GROUP.a });
    assert.equal(a.body.records.w01.chloe, "late");
  });
});

// ===========================================================================
// A one-week visit: who finished and what a certificate needs
// ===========================================================================

describe("a one-week visit: who finished counts the host's mark for that week, and a certificate counts the session she went to", () => {
  /** Chloe stays in Group B; week 3 she went to Group A's session, and Group A marked her late. */
  const visitA3 = () => world.db.poke(CHLOE, { visits: [{ weekNumber: 3, groupId: GROUP.a, arrangedByUid: "zach", arrangedAt: NOW }] });
  const row = async () =>
    listGroups(await readRunRecords(world.db, RUN), { isAdmin: true }, NOW, weeksOf(await readRunRecords(world.db, RUN)))
      .flatMap((entry) => entry.people)
      .find((person) => person.enrolment.uid === "chloe").row;

  test("who finished: weeks 1 and 2 off Group B's registers, week 3 off Group A's: came twice", async () => {
    threeWeeks();
    visitA3();
    const visited = await row();
    assert.equal(visited.came, 2);
    assert.equal(suggestedBy({ atLeast: 2 }, visited), true);
    reset(seedWorld());
    threeWeeks();
    const without = await row();
    assert.equal(without.came, 1, "with no visit, Group B's registers alone, where week 3 has no mark of hers");
    assert.equal(suggestedBy({ atLeast: 2 }, without), false);
  });

  test("what a certificate needs counts six sessions, each week's session's group's; with a visit it is the sentence a moved person is shown", () => {
    const needs = () =>
      certificateNeedsFor({
        rule: { atLeast: 4 },
        run: runOf(),
        group: groupsOf().find((group) => group.id === GROUP.b),
        enrolment: seatOf("chloe"),
        facilitates: false,
        incubator: false,
        liveGroups: groupsOf(),
        registers: new Map(),
      });
    const without = needs();
    visitA3();
    // With no visit, the sentence as ever; with one, the existing sentence a
    // moved person is shown, which names no group, since her sessions are two
    // groups'.
    assert.equal(without, "To get your certificate you need to come to at least 4 of your group’s 6 sessions. A session you’re excused from doesn’t count as coming.");
    assert.equal(needs(), "To get your certificate you need to come to at least 4 sessions. A session you’re excused from doesn’t count as coming.");
  });
});

// ===========================================================================
// ADDED: who deletes a place's record of groups by week, and who writes a
// seat's first week
// ===========================================================================

/**
 * A write that deletes a place's record of groups by week: the field given
 * `FieldValue.delete()`, directly or as the other side of a `??`.
 */
const DELETES_RECORD = /\bgroupsByWeek\s*(?::|=(?!=))[^,;\n]*FieldValue\.delete\(\)/;

/**
 * EVERY FILE THAT DELETES A PLACE'S RECORD OF GROUPS BY WEEK, and why it may.
 * Once a register holds a line for somebody, the record is what keeps that
 * week on that register; a deleter is allowed only where no week met can be
 * lost by it:
 *
 *  - `the-writer`: the one writer of the record, deleting it only when the
 *    place is in one group for every week;
 *  - `before-the-weeks-met`: a move made for every week only of a place that
 *    has met nobody yet, the move of one that has met going through the
 *    writer from a week;
 *  - `open-run`: a course that takes sign-ups from a session picker, which no
 *    intake's course is;
 *  - `leaving`: the place leaves every group, with no week to come;
 *  - `facilitator-seat`: a facilitator's own seat, placed in the group they
 *    facilitate from no group.
 *
 * A new deleter fails until it is listed; an entry that no longer deletes
 * fails too.
 */
const RECORD_DELETERS = {
  "lib/courses/moveFromWeek.ts": {
    kind: "the-writer",
    why: "the one writer of the record deletes it in the move's own write only when the move leaves the place in one group for every week (a move from week 1, or back over every week it changed)",
  },
  "app/api/courses/runs/[runId]/allocate/route.ts": {
    kind: "before-the-weeks-met",
    why: "the board's own write is for every week only for a place nobody has told, one whose own group has not met (no session of it started and held), or one put back after leaving; a told place that has met, or that has a record, is moved from a week by the writer (saveBoardMove) on every run",
  },
  "app/api/courses/runs/[runId]/enrol/route.ts": {
    kind: "open-run",
    why: "somebody changing the session of a seat they took for themselves, which happens only on a course that takes sign-ups from a session picker; an intake's course is made to take people by placement, and the hand-over refuses a run that takes sign-ups",
  },
  "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts": {
    kind: "leaving",
    why: "taking somebody off the run takes the place out of every group: a leaver has no later weeks, and a record ending in a group would disagree with the place",
  },
  "lib/courses/groupFacilitators.ts": {
    kind: "facilitator-seat",
    why: "a facilitator's own seat, in no group, placed in the group they facilitate: a place in no group keeps no record, and a facilitator's seat is not a participant's line",
  },
};

/**
 * A WRITE OF A SEAT'S FIRST WEEK, any way it can be written in code (strings
 * kept, comments gone): `joinedWeekNumber` as an object's key, bare or quoted,
 * whatever its value; an assignment to it, by a dot or a quoted bracket; or a
 * first placement through its one writer. A type's member or a parameter's
 * type (`joinedWeekNumber: number`, `joinedWeekNumber?:`) and the branch of a
 * `? :` are not writes. CHANGED ON PURPOSE: it once recognised a write only by
 * the first words of its value, so a writer of `joinedWeekNumber: calendarWeek`
 * or of `Math.max(...)` went unseen; now every key and assignment is found,
 * and the copies and read models that carry the field without storing a seat's
 * week are listed as `not-a-seat`.
 */
const WRITES_FIRST_WEEK =
  /(?<![\w$.])(?<!\?\s*)["'`]?joinedWeekNumber["'`]?\s*:(?!\s*number\b)|\.joinedWeekNumber\s*=(?!=)|\[\s*["'`]joinedWeekNumber["'`]\s*\]\s*=(?!=)|\bwriteFirstPlacement\s*\(/;
/** Asking the intake's rule for a first week. */
const ASKS_INTAKE_WEEK = /\b(?:joinedWeekOnIntake|firstWeekFor)\s*\(/;

/**
 * EVERY WRITER OF A SEAT'S FIRST WEEK, and which rule it asks:
 *
 *  - `intake`: a placer of a seat on an intake's course, or the told stamp
 *    of one; it asks the intake's rule (`joinedWeekOnIntake`, or
 *    `firstWeekFor` where the run may be either);
 *  - `the-placement-writer`: the one writer of a first placement, writing the
 *    week its caller hands in;
 *  - `open-run`, `facilitator-seat`, `admin`: the group's calendar as
 *    before, or an admin's choice;
 *  - `not-a-seat`: no seat's week is stored by it: a seat drawn and never
 *    stored, the normaliser that reads the stored field, or a copy of a week
 *    already read into an answer, a register's rows or a rollup's input.
 *
 * Both directions: a new writer fails until it is listed, an entry that no
 * longer writes one fails, and every `intake` entry asks the rule while no
 * other entry does.
 */
const FIRST_WEEK_WRITERS = {
  "app/api/courses/runs/[runId]/allocate/route.ts": { kind: "intake", why: "the board's first placement and a facilitator's row turned into a place ask firstWeekFor: the intake's first week on a run an intake names, the group's calendar on any other" },
  "lib/applications/intakes/byHand/add.ts": { kind: "intake", why: "a place given by hand with a group chosen, always on an intake's course, starts at joinedWeekOnIntake of the moment it is given" },
  "lib/applications/intakes/apply/groupAskStore.ts": { kind: "intake", why: "a person's own yes to a place that named a group, placed and told at once, starts at joinedWeekOnIntake of that moment" },
  "lib/courses/toldWeek.ts": { kind: "intake", why: "Send groups' first telling of a seat on an intake's course starts it at joinedWeekOnIntake of the telling, when that is later" },
  "lib/courses/firstPlacement.ts": { kind: "the-placement-writer", why: "the one writer of a first placement writes the first week its caller hands in, and the group's calendar week when it is handed none" },
  "app/api/courses/runs/[runId]/enrol/route.ts": { kind: "open-run", why: "a seat somebody takes for themselves from a session picker, which no intake's course offers: the group's calendar week, as before" },
  // CHANGED ON PURPOSE: a facilitator who holds a place has a learner's seat, counted on the group's registers, so the
  // two that give one its seat ask the intake's rule, as the board does for the same person reached the other way round.
  "app/api/courses/groups/[groupId]/facilitators/route.ts": { kind: "intake", why: "a facilitator who holds a place, given their seat in the group they facilitate, starts at firstWeekFor: the intake's first week on a run an intake names (the intake read once for the route), the group's calendar on any other" },
  "lib/courses/facilitatorAsks/answer.ts": { kind: "intake", why: "a yes to an ask to facilitate that gives a fellow their seat in that group starts it at firstWeekFor: the intake's first week on a run an intake names, read only for a seat it makes, the group's calendar on any other" },
  "lib/courses/groupFacilitators.ts": { kind: "facilitator-seat", why: "writes the seat of a facilitator who holds a place with the week its caller worked out (the intake's rule, by both callers), and a facilitator's own row from week 1, which scopes nothing" },
  "lib/courses/joinedWeek.ts": { kind: "admin", why: "an admin's In the group since week N: any week the group's calendar has reached, or the week the seat already says, whatever a placer wrote" },
  "lib/courses/seeItAs/payload.ts": { kind: "not-a-seat", why: "a seat drawn for seeing a page as somebody else, from week 1, never stored" },
  // ADDED with the wider pattern: the copies and read models, none a writer of a seat's week.
  "lib/firestore/courseEnrolments.ts": { kind: "not-a-seat", why: "the seat's normaliser reads the stored week into the seat's type (week 1 when it is not a number); it writes nothing" },
  "app/api/courses/runs/[runId]/overview/route.ts": { kind: "not-a-seat", why: "copies the caller's own seat's week, already read, into the overview's answer; it stores nothing" },
  "lib/courses/registerAccess.ts": { kind: "not-a-seat", why: "a register's rows carry each seat's week as read (or, for a row of some weeks, its first week in the group), for the register to count from; it stores no seat" },
  "lib/courses/attendanceMirror.ts": { kind: "not-a-seat", why: "hands each member's week, as read, to the rollup's arithmetic (recomputeRollup); the rollup it writes holds figures, never the seat's week" },
  "lib/courses/visit/save.ts": { kind: "not-a-seat", why: "hands the visitor's week, as read, to the rollup's plan after a visit is saved; it writes the visit and the figures, never the seat's week" },
};

/**
 * The files under `root` that write a seat's first week by the pattern, each by
 * its path under `root`: read with their strings kept, so a quoted key counts.
 * The rule's own module defines the rule and is never a writer; the writer of a
 * first placement is found by its own key, its definition taken out.
 */
function firstWeekWritersIn(root) {
  return [...walkSource(root)]
    .map((file) => [relative(root, file).split(sep).join("/"), stripSource(readFileSync(file, "utf8"), { keepStrings: true })])
    .filter(([file, code]) => file !== "lib/courses/joinedWeekOnIntake.ts" && WRITES_FIRST_WEEK.test(code.replace(/export function writeFirstPlacement\s*\(/g, "")))
    .map(([file]) => file)
    .sort();
}

describe("who deletes a place's record of groups by week, and who writes a seat's first week", () => {
  const files = [...walkSource(SRC)].map((file) => [inSrc(file), stripSource(readFileSync(file, "utf8"), { keepStrings: false })]);

  test("every file that deletes a place's record of groups by week is listed with why, and every entry still deletes it", () => {
    const deleting = files.filter(([, code]) => DELETES_RECORD.test(code)).map(([file]) => file).sort();
    assert.deepEqual(deleting, Object.keys(RECORD_DELETERS).sort(), "A file deletes a place's record of groups by week: say why no week met is lost by it.");
    for (const [file, entry] of Object.entries(RECORD_DELETERS)) {
      assert.ok(["the-writer", "before-the-weeks-met", "open-run", "leaving", "facilitator-seat"].includes(entry.kind), `${file}: unknown kind ${entry.kind}`);
      assert.ok(entry.why.length >= 40, `${file} needs its reason written down`);
    }
  });

  test("the board deletes the record only on its own move, after a told place that has met is sent to the writer", () => {
    const code = files.find(([file]) => file === "app/api/courses/runs/[runId]/allocate/route.ts")[1];
    const toWriter = code.indexOf("midTermByUid.get(uid) === true");
    const deletes = code.search(DELETES_RECORD);
    assert.ok(toWriter > 0 && deletes > toWriter, "the move made mid-term is decided before the board's own write");
    assert.match(code, /if \(movesMidTerm\) chunkMidTerm\.push\(placement\);/);
    assert.match(code, /saveBoardMove\(db, \{/);
  });

  test("the patterns: a deletion written either way, and a first week worked out but not one copied", () => {
    assert.match("patch.groupsByWeek = FieldValue.delete();", DELETES_RECORD);
    assert.match("groupsByWeek: record ?? FieldValue.delete(),", DELETES_RECORD);
    assert.doesNotMatch("groupsByWeek: record,", DELETES_RECORD);
    assert.match("joinedWeekNumber: joinedWeekFor(run, group),", WRITES_FIRST_WEEK);
    assert.match("patch.joinedWeekNumber = await firstWeekFor(run, group, now, ask);", WRITES_FIRST_WEEK);
    assert.match("writeFirstPlacement(tx, ref, run, uid, group);", WRITES_FIRST_WEEK);
    // Any value, any way of writing the key or the assignment.
    assert.match("{ joinedWeekNumber: calendarWeek }", WRITES_FIRST_WEEK);
    assert.match("patch.joinedWeekNumber = Math.max(seat.joinedWeekNumber, week);", WRITES_FIRST_WEEK);
    assert.match('{ "joinedWeekNumber": 2 }', WRITES_FIRST_WEEK);
    assert.match("{ 'joinedWeekNumber':\n  later }", WRITES_FIRST_WEEK);
    assert.match('patch["joinedWeekNumber"] = later;', WRITES_FIRST_WEEK);
    // CHANGED ON PURPOSE: a copy is found too, and is listed as `not-a-seat` where it is one.
    assert.match("joinedWeekNumber: e.joinedWeekNumber,", WRITES_FIRST_WEEK);
    // Not writes: a type, a parameter's type, an optional member, a comparison, the branch of a `? :`.
    assert.doesNotMatch("joinedWeekNumber > 1 ? joinedWeekNumber : 1", WRITES_FIRST_WEEK);
    assert.doesNotMatch("type Row = { joinedWeekNumber: number };", WRITES_FIRST_WEEK);
    assert.doesNotMatch("function floor(joinedWeekNumber: number) {}", WRITES_FIRST_WEEK);
    assert.doesNotMatch("type Place = { joinedWeekNumber?: number };", WRITES_FIRST_WEEK);
    assert.doesNotMatch("if (seat.joinedWeekNumber === 1) return;", WRITES_FIRST_WEEK);
    assert.doesNotMatch("const later = seat.joinedWeekNumber <= week;", WRITES_FIRST_WEEK);
  });

  test("every writer of a seat's first week is listed, and each placer on an intake's course asks the intake's rule while no other does", () => {
    const writing = firstWeekWritersIn(SRC);
    assert.deepEqual(writing, Object.keys(FIRST_WEEK_WRITERS).sort(), "A file writes a seat's first week: say which rule it asks.");
    for (const [file, code] of files) {
      const entry = FIRST_WEEK_WRITERS[file];
      if (!entry) continue;
      assert.ok(["intake", "the-placement-writer", "open-run", "facilitator-seat", "admin", "not-a-seat"].includes(entry.kind), `${file}: unknown kind ${entry.kind}`);
      assert.ok(entry.why.length >= 40, `${file} needs its reason written down`);
      assert.equal(ASKS_INTAKE_WEEK.test(code), entry.kind === "intake", `${file}: listed as ${entry.kind}, and it ${ASKS_INTAKE_WEEK.test(code) ? "asks" : "never asks"} the intake's rule`);
    }
  });

  test("red: a writer of a seat's first week written any way is found, in a tree of files the test writes, and a type or a read is not", (t) => {
    const root = mkdtempSync(join(tmpdir(), "first-week-writers-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const files = {
      "lib/courses/keyed.ts": "export const seat = (calendarWeek: number) => ({ joinedWeekNumber: calendarWeek });\n",
      "lib/courses/assigned.ts": "export function raise(patch: { joinedWeekNumber?: number }, a: number, b: number) {\n  patch.joinedWeekNumber = Math.max(a, b);\n}\n",
      "lib/courses/quoted.ts": 'export const patch = { "joinedWeekNumber":\n  2 };\n',
      "lib/courses/bracketed.ts": 'export function set(patch: Record<string, number>, later: number) {\n  patch["joinedWeekNumber"] = later;\n}\n',
      "lib/courses/typeOnly.ts": "export type Row = { uid: string; joinedWeekNumber: number };\nexport const floor = (joinedWeekNumber: number) => (joinedWeekNumber > 1 ? joinedWeekNumber : 1);\n",
      "lib/courses/reads.ts": "// joinedWeekNumber: 3 in a comment writes nothing\nexport const due = (seat: { joinedWeekNumber: number }, week: number) => seat.joinedWeekNumber <= week;\n",
    };
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text);
    }
    assert.deepEqual(firstWeekWritersIn(root), ["lib/courses/assigned.ts", "lib/courses/bracketed.ts", "lib/courses/keyed.ts", "lib/courses/quoted.ts"]);
  });

  test("the intake's rule is defined once, and a first placement on an intake's course hands the writer its week", () => {
    const defining = files.filter(([, code]) => /export function joinedWeekOnIntake\(|export async function firstWeekFor\(/.test(code)).map(([file]) => file);
    assert.deepEqual(defining, ["lib/courses/joinedWeekOnIntake.ts"]);
    for (const file of ["app/api/courses/runs/[runId]/allocate/route.ts", "lib/applications/intakes/byHand/add.ts", "lib/applications/intakes/apply/groupAskStore.ts"]) {
      const code = files.find(([each]) => each === file)[1];
      const calls = [...code.matchAll(/\bwriteFirstPlacement\s*\(([\s\S]*?)\);/g)].map((match) => match[1]);
      assert.ok(calls.length > 0, `${file} makes a first placement`);
      for (const args of calls) assert.match(args, /firstWeek\b|joinedWeekOnIntake\(/, `${file}: a first placement on an intake's course with no first week handed in`);
    }
  });

  test("Send groups asks the told week for a first telling on an intake's run alone, and writes it in the stamp's own write", () => {
    const telling = files.filter(([file, code]) => file !== "lib/courses/toldWeek.ts" && /\bweekWhenTold\s*\(/.test(code)).map(([file]) => file);
    assert.deepEqual(telling, ["app/api/courses/runs/[runId]/allocation/publish/route.ts"]);
    const code = stripSource(readFileSync(join(SRC, telling[0]), "utf8"), { keepStrings: true });
    assert.match(code, /letter\.kind === "allocated" && intake\s*\?\s*await weekWhenTold\(db, run, who\.uid, who\.groupId, new Date\(\)\)/);
    assert.match(code, /\.\.\.\(toldWeek \?\? \{\}\),\s*updatedAt: FieldValue\.serverTimestamp\(\),\s*\}\);\s*toldNow\.add\(who\.uid\);/);
  });
});
