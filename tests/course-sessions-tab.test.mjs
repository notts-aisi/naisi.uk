/**
 * AN INTAKE'S SESSIONS TAB: every session by group and by person, counted by
 * the one rule of who is due where (`src/lib/courses/sessionsTab/`), and the
 * bar that draws it in Attendance's place on an intake alone.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *
 *  1. THE MODEL, over a run made here (four groups, six weeks of which weeks 4
 *     and 5 have no session, the clock on its third week's Wednesday
 *     morning): a finished register, one not finished, one not opened at all,
 *     a session tonight and one tomorrow, one later this week, weeks to come,
 *     two project weeks drawn as one column, a one-week visit this week, a
 *     move from a week, a late joiner, a session that did not happen, a
 *     full group, weeks spent in groups archived since, and a group restored
 *     after a week passed, which owes no register for it. Every count is the line's (`weekLineOf`): a register not
 *     finished counts nothing, and a person counts once a week at the session
 *     they were due at. Who is counted is who the loader says the register
 *     lists for the reader; somebody who left is nobody's row.
 *  2. THE WORDS, for the states the run above does not reach: today, one
 *     project week, none, a slot with no length.
 *  3. THE BAR: an intake's has Sessions and never Attendance; a combined
 *     form's has Attendance and never Sessions.
 *  4. THE PAGE, in the shared intake world, as an admin, the intake's lead
 *     (who is not counted somebody not told their group, as the register lists
 *     them, and is told that somebody placed is not on the register yet),
 *     the lead of the term's other intake, its reviewer, a facilitator and a
 *     member; Attendance's address forwards the intake's lead and admins
 *     here, and this address forwards a combined form's to its Attendance,
 *     which is drawn as before.
 *  5. THE GUARD: the loader asks the rule and never reads a place's visits
 *     or its record of groups by week itself.
 *
 * Every person, group and date here is made up.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { intakeHubSeed, findElements, AGI, INTAKE, INTAKE_PATH, PROGRAMME_PATH, ROUND, SPRING, TERM, THURSDAYS, TUESDAYS } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Wed 17 Feb 2027, 10am in London: the shared intake world's Spring run in its second week. */
const SPRING_NOW = new Date("2027-02-17T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: SPRING_NOW });
// One loader for the file: the shared intake world's, which the pure modules are read through too.
const w = await makeWeeksTabWorld("__sessionsTab");
const { loadTs } = w;
const { normalizeCourseEnrolment } = await loadTs("lib/firestore/courseEnrolments.ts");
const { normalizeCourseRun } = await loadTs("lib/firestore/courses.ts");
const { normalizeCourseGroup } = await loadTs("lib/firestore/courseGroups.ts");
const { normalizeCourseAttendance, attendanceDocId } = await loadTs("lib/firestore/courseAttendance.ts");
const sessionsTabBuild = await loadTs("lib/courses/sessionsTab/build.ts");
const { buildSessionsTab, sessionsColumns } = sessionsTabBuild;
const words = await loadTs("lib/courses/sessionsTab/words.ts");
const tabList = await loadTs("features/applications/editor/programmeTabList.ts");
const hubPages = await loadTs("lib/applications/intakes/hubPages.ts");

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

const RUN = "run-sessions-tab";
const BASE = "/admin/admissions/forms/term-x/programmes/intake-x";
/** Wed 21 Oct 2026, 10am in London: week 3, Oak met on Monday, Elm meets tonight, Ash tomorrow, Yew on Friday. */
const NOW = new Date("2026-10-21T09:00:00Z");
const PUSHED = new Date("2026-10-19T21:00:00Z");

function plan() {
  return [1, 2, 3, 4, 5, 6].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}`, ...(n === 4 || n === 5 ? { sessions: "none" } : {}) }));
}

const run = normalizeCourseRun(RUN, {
  courseId: "course-x",
  courseTitle: "A course",
  label: "A term",
  status: "running",
  enrolMode: "admissions",
  startDate: "2026-10-05",
  weekPlan: plan(),
  archived: false,
});

function groupOf(id, name, weekday, startTimeLocal, durationMinutes, capacity) {
  return normalizeCourseGroup(id, {
    runId: RUN,
    courseId: "course-x",
    name,
    facilitatorUids: [`fac-${id}`],
    capacity,
    memberCount: 0,
    archived: false,
    session: { weekday, startTimeLocal, durationMinutes, location: "", meetingUrl: null, notes: "" },
    sessionOverrides: {},
    sessionModes: {},
  });
}

const GROUPS = [
  groupOf("oak", "Oak", 1, "18:00", 120, 4),
  groupOf("elm", "Elm", 3, "18:30", 90, 4),
  groupOf("ash", "Ash", 4, "19:00", 60, 2),
  groupOf("yew", "Yew", 5, "13:00", 60, 5),
];

const TOLD = new Date("2026-10-01T10:00:00Z");
function place(uid, groupId, over = {}) {
  return normalizeCourseEnrolment(`${RUN}__${uid}`, {
    runId: RUN,
    courseId: "course-x",
    uid,
    groupId,
    status: "active",
    role: "learner",
    selfEnrolled: false,
    applicationId: null,
    joinedWeekNumber: 1,
    allocatedEmailAt: TOLD,
    attendance: {},
    createdAt: TOLD,
    updatedAt: TOLD,
    ...over,
  });
}

const PLACES = [
  place("p1", "oak"),
  place("p2", "oak"),
  // A late joiner, from week 2.
  place("p3", "oak", { joinedWeekNumber: 2 }),
  // Moved from Oak to Elm from week 2.
  place("p4", "elm", { groupsByWeek: [{ groupId: "oak", fromWeek: 1 }, { groupId: "elm", fromWeek: 2 }] }),
  place("p5", "elm"),
  place("p6", "ash"),
  place("p7", "ash"),
  // Goes to Ash's session this week, a one-week visit.
  place("p8", "yew", { visits: [{ weekNumber: 3, groupId: "ash", arrangedByUid: "p8", arrangedAt: TOLD }] }),
  place("p9", "yew"),
  // Placed and not told their group yet.
  place("p10", "yew", { allocatedEmailAt: null }),
  // Left the run.
  place("p11", "oak", { status: "withdrawn" }),
];

const NAMES = {
  p1: "Ada Quill",
  p2: "Bo Ruff",
  p3: "Cy Sand",
  p4: "Dee Tarn",
  p5: "Eli Vane",
  p6: "Fen Wold",
  p7: "Gil Yarr",
  p8: "Hal Zest",
  p9: "Isa Abel",
  p10: "Jo Bell",
  p11: "Kit Cole",
};
const ACCOUNTS = new Map(Object.entries(NAMES).map(([uid, name]) => [uid, { displayName: name, profile: { fullName: name, preferredName: name.split(" ")[0] } }]));

function register(groupId, weekNumber, { records = {}, online = {}, pushed = true, held = true } = {}) {
  const id = attendanceDocId(RUN, groupId, weekNumber, 1);
  return [id, normalizeCourseAttendance(id, { runId: RUN, groupId, weekNumber, occurrence: 1, records, online, held, pushedAt: pushed ? PUSHED : null })];
}

const REGISTERS = new Map([
  register("oak", 1, { records: { p1: "present", p2: "absent", p4: "present" } }),
  register("oak", 2, { records: { p1: "present", p2: "present", p3: "present" }, online: { p2: true } }),
  // Met on Monday; two lines set and nobody has finished it.
  register("oak", 3, { records: { p1: "present", p2: "excused" }, pushed: false }),
  register("elm", 1, { records: { p5: "present" } }),
  // Its register says it did not happen.
  register("elm", 2, { held: false }),
  register("ash", 1, { records: { p6: "present", p7: "present" } }),
  register("ash", 2, { records: { p6: "present", p7: "present" } }),
  register("yew", 1, { records: { p8: "present", p9: "present", p10: "present" } }),
  // Yew's week 2 register was never opened.
]);

const FACILITATORS = new Map(GROUPS.map((group) => [group.id, [`Host of ${group.name}`]]));

/**
 * Who the register lists for a reader, as the loader asks the register's own rule (`listGroups`) for it: every active
 * place for an admin, and for a lead every one told their group; and the groups it leaves somebody out of, not told
 * (never for an admin). (The rule itself is held on the real page below.)
 */
const ACTIVE = PLACES.filter((each) => each.status === "active").map((each) => each.uid);
const LEAD = { role: "member", shown: new Set(ACTIVE.filter((uid) => uid !== "p10")), notTold: new Set(["yew"]) };
const ADMIN = { role: "admin", shown: new Set(ACTIVE), notTold: new Set() };
const build = ({ role, shown, notTold }) =>
  buildSessionsTab(
    { run, groups: GROUPS, enrolments: PLACES, shown, notTold, registers: REGISTERS, accounts: ACCOUNTS, facilitators: FACILITATORS, base: BASE, viewer: { role }, thisWeek: 3 },
    NOW,
  );
const reg = (groupId, week) => `${BASE}/groups/${groupId}/register?session=w0${week}`;

// ---------------------------------------------------------------------------
// 1. The model
// ---------------------------------------------------------------------------

describe("1. the model, by the one rule", () => {
  test("the columns: every taught week, the current one marked now, weeks 4 and 5 one column of project weeks", () => {
    const model = build(LEAD);
    assert.deepEqual(model.columns.map((column) => column.head), ["Week 1", "Week 2", "Week 3 · now", "4 and 5", "Week 6"]);
    assert.deepEqual(model.projectWeeks, [4, 5]);
    assert.equal(model.thisWeek, 3);
    assert.equal(words.sessionsFootWords(model.projectWeeks), "Came counts in person and online. Weeks 4 and 5 are project weeks, with no sessions to take a register for.");
  });

  test("by session, as the lead reads it: each cell's words, and each opens that session's register", () => {
    const model = build(LEAD);
    const cells = Object.fromEntries(model.groups.map((group) => [group.id, group.cells.map((cell) => [cell.head, cell.detail])]));
    assert.deepEqual(cells.oak, [
      ["Finished", "2 of 3 came"],
      // The late joiner is due from week 2; the person moved to Elm from week 2 is not due here.
      ["Finished", "3 of 3 came"],
      ["Not finished", "2 of 3 set · Mon 19 Oct"],
      ["Project weeks", null],
      ["To come", null],
    ]);
    assert.deepEqual(cells.elm, [
      ["Finished", "1 of 1 came"],
      ["Not held", null],
      ["Tonight", "6:30pm · 2 due"],
      ["Project weeks", null],
      ["To come", null],
    ]);
    // Two places, its own two and the visitor due: full, which warns and blocks nothing.
    assert.deepEqual(cells.ash, [
      ["Finished", "2 of 2 came"],
      ["Finished", "2 of 2 came"],
      ["Tomorrow", "7pm · 3 due, full"],
      ["Project weeks", null],
      ["To come", null],
    ]);
    // The person not told is no row of the lead's register, so is not counted; the visitor is due at Ash this week.
    assert.deepEqual(cells.yew, [
      ["Finished", "2 of 2 came"],
      ["Not finished", "0 of 2 set · Fri 16 Oct"],
      ["Fri 23 Oct", "1pm · 1 due"],
      ["Project weeks", null],
      ["To come", null],
    ]);
    const oak = model.groups.find((group) => group.id === "oak");
    assert.deepEqual(oak.cells.map((cell) => cell.href), [reg("oak", 1), reg("oak", 2), reg("oak", 3), null, reg("oak", 6)]);
    assert.equal(oak.slot, "Mon, 6pm to 8pm");
    assert.equal(oak.facilitators, "Host of Oak");
    assert.equal(oak.placed, null);
  });

  test("an admin is counted everybody placed, told or not, as the register lists them", () => {
    const yew = build(ADMIN).groups.find((group) => group.id === "yew");
    assert.deepEqual(
      yew.cells.slice(0, 3).map((cell) => [cell.head, cell.detail]),
      [
        ["Finished", "3 of 3 came"],
        ["Not finished", "0 of 3 set · Fri 16 Oct"],
        ["Fri 23 Oct", "1pm · 2 due"],
      ],
    );
  });

  test("by person: one word a week wherever they went, so far and in person from the lines alone, swaps this week first, then by surname", () => {
    const model = build(LEAD);
    assert.deepEqual(model.people.map((row) => row.uid), ["p8", "p9", "p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
    const row = (uid) => model.people.find((each) => each.uid === uid);
    const wordsOf = (uid) => row(uid).weeks.map((week) => week.word);
    // A mark set on a register not finished counts nothing yet.
    assert.deepEqual(wordsOf("p1"), ["Here", "Here", "Not finished", "To come"]);
    assert.deepEqual([row("p1").soFar, row("p1").inPerson], ["2 of 2", 2]);
    // Told us beforehand, on a register not finished; online counts as came and not in person.
    assert.deepEqual(wordsOf("p2"), ["Not here", "Online", "Not coming", "To come"]);
    assert.deepEqual([row("p2").soFar, row("p2").inPerson], ["1 of 2", 0]);
    assert.deepEqual(wordsOf("p3"), ["Joined later", "Here", "Not finished", "To come"]);
    assert.equal(row("p3").soFar, "1 of 1");
    // Moved from Oak to Elm from week 2: week 1 off Oak's register, a session that did not happen counts for nobody.
    assert.deepEqual(wordsOf("p4"), ["Here", "Not held", "Tonight", "To come"]);
    assert.deepEqual([row("p4").group, row("p4").soFar], ["Elm", "1 of 1"]);
    assert.deepEqual(row("p4").weeks.slice(0, 3).map((week) => week.href), [reg("oak", 1), reg("elm", 2), reg("elm", 3)]);
    // Due at Ash's session this week: its word, and its register.
    assert.deepEqual(wordsOf("p8"), ["Here", "Not finished", "At Ash, Thu", "To come"]);
    assert.equal(row("p8").swap, true);
    assert.equal(row("p8").weeks[2].href, reg("ash", 3));
    assert.deepEqual(wordsOf("p9").slice(2, 3), ["Fri"]);
    assert.deepEqual(wordsOf("p6").slice(2, 3), ["Tomorrow"]);
    // Nobody who left is a row, for anybody.
    for (const viewer of [LEAD, ADMIN]) assert.ok(!build(viewer).people.some((each) => each.uid === "p11"));
    // The person not told is a row for an admin alone.
    assert.ok(!model.people.some((each) => each.uid === "p10"));
    assert.ok(build(ADMIN).people.some((each) => each.uid === "p10"));
    assert.deepEqual(model.groupChoices.map((group) => group.name), ["Oak", "Elm", "Ash", "Yew"]);
    // By person draws no column for project weeks: one word a week with a session, and its own heads.
    assert.deepEqual(sessionsTabBuild.personColumnsOf(model.columns).map((column) => column.head), ["Week 1", "Week 2", "Week 3 · now", "Week 6"]);
    for (const each of model.people) assert.equal(each.weeks.length, 4, each.uid);
  });

  test("a week spent in a group archived since reads as its finished register says, and counts; one it would not count still does not", () => {
    // Two groups archived since, each emptied by moves to Elm from week 3, as the archive route asks first.
    const archivedGroup = (id, name) => normalizeCourseGroup(id, { ...groupOf(id, name, 2, "17:00", 60, 4), runId: RUN, archived: true });
    const pine = archivedGroup("pine", "Pine");
    const cedar = archivedGroup("cedar", "Cedar");
    const moved = [
      place("p12", "elm", { groupsByWeek: [{ groupId: "pine", fromWeek: 1 }, { groupId: "elm", fromWeek: 3 }] }),
      place("p13", "elm", { groupsByWeek: [{ groupId: "cedar", fromWeek: 1 }, { groupId: "elm", fromWeek: 3 }] }),
    ];
    const registers = new Map([
      ...REGISTERS,
      register("pine", 1, { records: { p12: "present" } }),
      // Finished, and says the session did not happen: it counts for nobody.
      register("pine", 2, { held: false }),
      register("cedar", 1, { records: { p13: "absent" } }),
      // A mark set and the register never finished: nothing counts yet, and an archived group's never will.
      register("cedar", 2, { records: { p13: "present" }, pushed: false }),
    ]);
    const accounts = new Map([...ACCOUNTS, ["p12", { profile: { fullName: "Lu Moss" } }], ["p13", { profile: { fullName: "Ny Orme" } }]]);
    const model = buildSessionsTab(
      {
        run,
        groups: GROUPS,
        archivedGroups: [pine, cedar],
        enrolments: [...PLACES, ...moved],
        shown: new Set([...LEAD.shown, "p12", "p13"]),
        registers,
        accounts,
        facilitators: FACILITATORS,
        base: BASE,
        viewer: { role: LEAD.role },
        thisWeek: 3,
      },
      NOW,
    );
    const row = (uid) => model.people.find((each) => each.uid === uid);
    assert.deepEqual(row("p12").weeks.map((week) => week.word), ["Here", "No session", "Tonight", "To come"]);
    assert.deepEqual([row("p12").soFar, row("p12").inPerson], ["1 of 1", 1]);
    assert.deepEqual(row("p13").weeks.map((week) => week.word), ["Not here", "No session", "Tonight", "To come"]);
    assert.deepEqual([row("p13").soFar, row("p13").inPerson], ["0 of 1", 0]);
    // The register page refuses an archived group, so its weeks open nothing; Elm's week 3 opens Elm's.
    assert.deepEqual(row("p12").weeks.slice(0, 3).map((week) => week.href), [null, null, reg("elm", 3)]);
    // An archived group is never a row of By session.
    assert.deepEqual(model.groups.map((group) => group.id), ["oak", "elm", "ash", "yew"]);
    // Without the archived groups handed in, the same weeks would read "No session" and count nothing: the loader hands them.
    const without = buildSessionsTab(
      { run, groups: GROUPS, enrolments: [...PLACES, ...moved], shown: new Set([...LEAD.shown, "p12"]), registers, accounts, facilitators: FACILITATORS, base: BASE, viewer: { role: LEAD.role }, thisWeek: 3 },
      NOW,
    );
    assert.equal(without.people.find((each) => each.uid === "p12").soFar, "0 of 0");
    const load = readFileSync(join(REPO_ROOT, "src", "lib", "courses", "sessionsTab", "load.ts"), "utf8");
    assert.match(load, /archivedGroups: records\.archivedGroups \?\? \[\],/);
  });

  test("a group restored after its week 2 passed: that week owes nobody a register, so it is not held for the cell and for each person, and counts for nobody", () => {
    // Yew was archived over its week 2 and restored on the Monday of week 3; its week 2 has no register.
    const restored = GROUPS.map((group) => (group.id === "yew" ? { ...group, restoredAt: new Date("2026-10-19T09:00:00Z") } : group));
    const model = buildSessionsTab(
      { run, groups: restored, enrolments: PLACES, shown: LEAD.shown, notTold: LEAD.notTold, registers: REGISTERS, accounts: ACCOUNTS, facilitators: FACILITATORS, base: BASE, viewer: { role: LEAD.role }, thisWeek: 3 },
      NOW,
    );
    const yew = model.groups.find((group) => group.id === "yew");
    assert.deepEqual([yew.cells[1].head, yew.cells[1].detail, yew.cells[1].tone], ["Not held", null, "quiet"]);
    // Its week to come is as before, and it still opens its register.
    assert.deepEqual([yew.cells[2].head, yew.cells[2].href], ["Fri 23 Oct", reg("yew", 3)]);
    const row = (uid) => model.people.find((each) => each.uid === uid);
    assert.deepEqual(row("p9").weeks.map((week) => [week.word, week.tone]).slice(0, 2), [["Here", null], ["Not held", "quiet"]]);
    assert.equal(row("p9").soFar, "1 of 1");
    // A group never archived still says a register is not finished, with a warning.
    const oak = model.groups.find((group) => group.id === "oak");
    assert.deepEqual([oak.cells[2].head, oak.cells[2].tone], ["Not finished", "warn"]);
    assert.deepEqual(row("p1").weeks[2], { word: "Not finished", tone: "warn", href: reg("oak", 3) });
  });

  test("everything it hands on is plain data: no function, Date or Map reaches the person list", () => {
    const plain = (value) =>
      value === null || ["string", "number", "boolean"].includes(typeof value) || (Array.isArray(value) ? value.every(plain) : Object.getPrototypeOf(value) === Object.prototype && Object.values(value).every(plain));
    assert.ok(plain(build(LEAD)));
  });

  test("a group's head: nobody placed, people placed and none told, somebody not told; a run with no week with no session has no project column", () => {
    const empty = groupOf("fir", "Fir", 2, "18:00", 60, 4);
    const untold = groupOf("bay", "Bay", 2, "19:00", 60, 4);
    const model = buildSessionsTab(
      {
        run,
        groups: [...GROUPS, empty, untold],
        // Placed in Bay and not told yet; somebody who left Fir is no place in it.
        enrolments: [...PLACES, place("p14", "bay", { allocatedEmailAt: null }), place("p15", "fir", { status: "withdrawn" })],
        shown: LEAD.shown,
        notTold: new Set([...LEAD.notTold, "bay"]),
        registers: REGISTERS,
        accounts: ACCOUNTS,
        facilitators: FACILITATORS,
        base: BASE,
        viewer: { role: LEAD.role },
        thisWeek: 3,
      },
      NOW,
    );
    const placed = Object.fromEntries(model.groups.map((group) => [group.id, group.placed]));
    assert.deepEqual(placed, { oak: null, elm: null, ash: null, yew: "some-not-told", fir: "nobody", bay: "none-told" });
    // An admin is shown everybody placed, so is never told somebody is left out.
    assert.deepEqual(build(ADMIN).groups.map((group) => group.placed), [null, null, null, null]);
    assert.equal(words.placedWords("nobody"), "Nobody here yet.");
    assert.equal(words.placedWords("none-told"), "Nobody in this group has been told their group yet, so the register is empty until they are.");
    assert.equal(words.placedWords("some-not-told"), "Somebody placed in this group isn’t on the register yet: Send groups hasn’t told them their group.");
    assert.equal(words.placedWords(null), null);
    // The Attendance grid's own words, said the same on both pages, but for the name of the press that tells people:
    // Send groups on an intake, Publish on a combined form, which the grid keeps.
    const grid = readFileSync(join(REPO_ROOT, "src", "features", "applications", "groups", "ProgrammeAttendance.tsx"), "utf8");
    assert.ok(grid.includes(words.NOBODY_TOLD_YET), words.NOBODY_TOLD_YET);
    assert.equal(words.SOMEBODY_NOT_TOLD.split("Send groups").length, 2, "the press is named once");
    const onACombinedForm = words.SOMEBODY_NOT_TOLD.replace("Send groups", "Publish");
    assert.ok(grid.includes(onACombinedForm), onACombinedForm);
    const flat = normalizeCourseRun(RUN, { ...run, weekPlan: [1, 2, 3].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })) });
    assert.deepEqual(sessionsColumns(flat, GROUPS, 3).projectWeeks, []);
  });
});

// ---------------------------------------------------------------------------
// 2. The words
// ---------------------------------------------------------------------------

describe("2. the words", () => {
  test("a cell's words for every state, said in one place", () => {
    assert.deepEqual(words.cellWords({ state: "soon", when: "today", dateKey: "2026-10-21", startTimeLocal: "14:00", due: 5, full: false }), { head: "Today", detail: "2pm · 5 due" });
    assert.deepEqual(words.cellWords({ state: "not-finished", set: 1, due: 4, dateKey: "" }), { head: "Not finished", detail: "1 of 4 set" });
    assert.deepEqual(words.cellWords({ state: "no-session" }), { head: "No session", detail: null });
  });

  test("the foot for one project week and for none; a slot with no length; a group's short name", () => {
    assert.equal(words.sessionsFootWords([7]), "Came counts in person and online. Week 7 has no session.");
    assert.equal(words.sessionsFootWords([]), "Came counts in person and online.");
    assert.equal(words.sessionsFootWords([2, 5, 6]), "Came counts in person and online. Weeks 2, 5 and 6 are project weeks, with no sessions to take a register for.");
    assert.equal(words.noSessionHeadWords([7]), "Week 7");
    assert.equal(words.noSessionCellWords([7]), "Project week");
    assert.equal(words.groupSlotWords({ weekday: 2, startTimeLocal: "18:00", durationMinutes: 0 }), "Tue, 6pm");
    assert.equal(words.groupSlotWords({ weekday: -1, startTimeLocal: "", durationMinutes: 60 }), null);
    assert.equal(words.groupShortWords("Group Q"), "Q");
    assert.equal(words.groupShortWords("Riverside"), "Riverside");
    assert.equal(words.showingWords(20, 31), "Showing 20 of 31: swaps this week first, then by surname.");
    assert.equal(words.showAllWords(31), "Show all 31");
    assert.equal(words.waitingWords(2), "2 waiting for you");
  });
});

// ---------------------------------------------------------------------------
// 3. The bar
// ---------------------------------------------------------------------------

describe("3. the bar", () => {
  test("an intake's bar has Sessions and never Attendance; a combined form's has Attendance and never Sessions", () => {
    const intake = tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: true, groups: 3, weeks: 6 });
    assert.ok(intake.some((tab) => tab.segment === "sessions" && tab.label === "Sessions"));
    assert.ok(!intake.some((tab) => tab.segment === "attendance" || tab.label === "Attendance"));
    // Not before the groups go out, as every tab about running the weeks.
    assert.ok(!tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: false, groups: 3, weeks: 6 }).some((tab) => tab.segment === "sessions"));
    const combined = tabList.programmeTabs({ applications: 4, groups: 2, canEdit: true, groupsOpen: true });
    assert.ok(combined.some((tab) => tab.segment === "attendance" && tab.label === "Attendance"));
    assert.ok(!combined.some((tab) => tab.segment === "sessions" || tab.label === "Sessions"));
    assert.ok(hubPages.INTAKE_HUB_PAGES.has("sessions"));
  });
});

// ---------------------------------------------------------------------------
// 4. The page, as each reader
// ---------------------------------------------------------------------------

const SessionsPage = await w.tabsPage("sessions", "page.tsx");
const AttendancePage = await w.tabsPage("attendance", "page.tsx");
const PARAMS = { roundId: TERM, programmeId: INTAKE };

beforeEach(() => {
  mock.timers.setTime(SPRING_NOW.getTime());
  w.reset(intakeHubSeed());
  w.world.db.poke("users/nadia", { admissionsReviewer: true });
});

describe("4. the page, as each reader", () => {
  test("an admin and the intake's lead: the tab, worked out on the server; the lead is not counted somebody not told", async () => {
    for (const who of ["zach", "tess"]) {
      const drawn = await w.draw(who, SessionsPage, PARAMS);
      assert.equal(drawn.to, null, who);
      const [tab] = findElements(drawn.element, "SessionsTab");
      assert.ok(tab, `${who}: ${drawn.text.slice(0, 300)}`);
      assert.ok(drawn.text.includes("Every session"), who);
      assert.ok(drawn.html.includes(`href="${INTAKE_PATH}/groups/${encodeURIComponent(TUESDAYS)}/register?session=w01"`), `${who}: a cell does not open its register`);
      const uids = tab.props.model.people.map((row) => row.uid);
      // Keira is placed and not told: a row of an admin's register alone. Milo left; Noor was taken off.
      assert.equal(uids.includes("keira"), who === "zach", who);
      for (const gone of ["milo", "noor"]) assert.ok(!uids.includes(gone), `${who}: ${gone}`);
    }
    const person = await w.draw("tess", SessionsPage, PARAMS, { searchParams: { view: "person" } });
    assert.ok(person.text.includes("A person has one word a week, wherever they went."), person.text.slice(0, 300));
    // Its table's region is named by the view's own heading words, as By session's is.
    assert.ok(person.html.includes('aria-label="Every session, by person"'), person.html.slice(0, 600));
    const bySession = await w.draw("tess", SessionsPage, PARAMS);
    assert.ok(bySession.html.includes('aria-label="Every session, by session"'));
  });

  test("the intake's lead reads that somebody placed is not told yet, and when nobody in a group is, the intake's own sentence; an admin reads neither", async () => {
    const placedOn = async (who) => {
      const drawn = await w.draw(who, SessionsPage, PARAMS);
      const [tab] = findElements(drawn.element, "SessionsTab");
      assert.ok(tab, `${who}: ${drawn.text.slice(0, 300)}`);
      return { text: drawn.text, placed: tab.props.model.groups.map((group) => [group.id, group.placed]) };
    };
    // Keira is placed in Spring Tuesdays and not told; Mo and Gwen are told.
    const lead = await placedOn("tess");
    assert.deepEqual(lead.placed, [[TUESDAYS, "some-not-told"], [THURSDAYS, null]]);
    assert.ok(lead.text.includes("Somebody placed in this group isn’t on the register yet: Send groups hasn’t told them their group."), lead.text.slice(0, 600));
    assert.ok(!lead.text.includes("Nobody here yet."));
    const admin = await placedOn("zach");
    assert.deepEqual(admin.placed, [[TUESDAYS, null], [THURSDAYS, null]]);
    assert.ok(!admin.text.includes("isn’t on the register yet") && !admin.text.includes("been told their group yet"));
    // Nobody in Spring Tuesdays told: the intake's sentence, which never names Publish, and never "Nobody here yet.".
    for (const uid of ["mo", "gwen"]) w.world.db.poke(`courseEnrolments/${SPRING}__${uid}`, { allocatedEmailAt: null });
    const none = await placedOn("tess");
    assert.deepEqual(none.placed, [[TUESDAYS, "none-told"], [THURSDAYS, null]]);
    assert.ok(none.text.includes("Nobody in this group has been told their group yet, so the register is empty until they are."), none.text.slice(0, 600));
    assert.ok(!none.text.includes("Publish"), "an intake's page names Publish");
    assert.ok(!none.text.includes("Nobody here yet."));
  });

  test("a reviewer is sent back to Review; the lead of another course is shown no programme; a facilitator and a member are sent away by the tree", async () => {
    const reviewer = await w.draw("lloyd", SessionsPage, PARAMS);
    assert.match(reviewer.html, new RegExp(`href="${INTAKE_PATH}/review"[^>]*>Go to Review<`));
    assert.ok(!reviewer.text.includes("Every session"));
    const other = await w.draw("nadia", SessionsPage, PARAMS);
    assert.ok(other.text.includes("There is no programme here"), other.text.slice(0, 300));
    for (const who of ["fern", "mo"]) {
      const drawn = await w.draw(who, SessionsPage, PARAMS);
      assert.equal(drawn.to, "/dashboard", who);
    }
  });

  test("Attendance's address forwards an intake's lead and admins here; this address forwards a combined form's to its Attendance, drawn as before", async () => {
    for (const who of ["zach", "tess"]) {
      assert.equal((await w.draw(who, AttendancePage, PARAMS)).to, `${INTAKE_PATH}/sessions`, who);
    }
    // The intake's reviewer is answered by Attendance as before, not forwarded.
    assert.equal((await w.draw("lloyd", AttendancePage, PARAMS)).to, null);
    const autumn = { roundId: ROUND, programmeId: AGI };
    for (const who of ["zach", "claudia"]) {
      assert.equal((await w.draw(who, SessionsPage, autumn)).to, `${PROGRAMME_PATH}/attendance`, who);
      const drawn = await w.draw(who, AttendancePage, autumn);
      assert.equal(drawn.to, null, who);
      assert.equal(findElements(drawn.element, "ProgrammeAttendance").length, 1, who);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. The guard
// ---------------------------------------------------------------------------

describe("5. the loader asks the rule", () => {
  test("no file of the tab reads a place's visits or its record of groups by week itself", () => {
    for (const file of ["build.ts", "load.ts", "words.ts"]) {
      const code = readFileSync(join(REPO_ROOT, "src", "lib", "courses", "sessionsTab", file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      assert.doesNotMatch(code, /\.\s*(?:visits|groupsByWeek)\b/, file);
    }
    const build = readFileSync(join(REPO_ROOT, "src", "lib", "courses", "sessionsTab", "build.ts"), "utf8");
    for (const asked of ["weekLineOf(", "peopleDueAt(", "placesLeft("]) assert.ok(build.includes(asked), asked);
  });
});
