/**
 * The first week of somebody placed on an intake's course
 * (`src/lib/courses/joinedWeekOnIntake.ts`): the first week whose session in
 * their group had not started when they were placed or told, whichever is
 * later, beside the week the group's calendar is in (`joinedWeekFor`), which
 * every other run keeps.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 * Pure: every moment is handed in, so nothing here reads the clock.
 *
 * The run: four taught weeks from Mon 1 Mar 2027; the group meets on
 * Thursdays at 7pm for 90 minutes (London is on GMT until 28 Mar 2027, so
 * 7pm is 19:00 UTC): week 1 on Thu 4 Mar, week 2 on Thu 11 Mar, week 3 on
 * Thu 18 Mar, week 4 on Thu 25 Mar.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const { normalizeCourseRun } = await loadTs("lib/firestore/courses.ts");
const { normalizeCourseGroup } = await loadTs("lib/firestore/courseGroups.ts");
const { joinedWeekFor } = await loadTs("lib/courses/groupResolve.ts");
const { joinedWeekOnIntake, firstWeekFor } = await loadTs("lib/courses/joinedWeekOnIntake.ts");

const plan = (weeks) => weeks.map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` }));

function runOf(over = {}) {
  return normalizeCourseRun("run-q", {
    courseId: "course-q",
    courseTitle: "A course",
    label: "A term",
    status: "running",
    enrolMode: "admissions",
    startDate: "2027-03-01",
    weekPlan: plan([1, 2, 3, 4]),
    archived: false,
    ...over,
  });
}

function groupOf(over = {}) {
  return normalizeCourseGroup("group-q", {
    runId: "run-q",
    courseId: "course-q",
    name: "Thursday group",
    facilitatorUids: [],
    capacity: 10,
    memberCount: 0,
    archived: false,
    session: { weekday: 4, startTimeLocal: "19:00", durationMinutes: 90, location: "", meetingUrl: null, notes: "" },
    ...over,
  });
}

const at = (iso) => new Date(iso);

describe("the first week on an intake's course, on a pinned clock", () => {
  const run = runOf();
  const group = groupOf();

  test("placed before the group's first session: week 1", () => {
    assert.equal(joinedWeekOnIntake(run, group, at("2027-02-20T12:00:00Z")), 1);
    assert.equal(joinedWeekOnIntake(run, group, at("2027-03-04T18:59:00Z")), 1, "a minute before it starts");
  });

  test("placed on the day before week 2's session: week 2, as the group's calendar says", () => {
    const when = at("2027-03-10T12:00:00Z");
    assert.equal(joinedWeekOnIntake(run, group, when), 2);
    assert.equal(joinedWeekFor(run, group, when), 2);
  });

  test("placed on the day after week 2's session: week 3, where the group's calendar says week 2", () => {
    const when = at("2027-03-12T12:00:00Z");
    assert.equal(joinedWeekOnIntake(run, group, when), 3);
    assert.equal(joinedWeekFor(run, group, when), 2, "the calendar's week, which counted them absent for week 2's session");
  });

  test("on the session's own day: before it starts, that week; once it has started, the next", () => {
    assert.equal(joinedWeekOnIntake(run, group, at("2027-03-11T12:00:00Z")), 2);
    assert.equal(joinedWeekOnIntake(run, group, at("2027-03-11T19:30:00Z")), 3, "a session in progress has started");
  });

  test("told later than placed: the later moment decides", () => {
    const placed = joinedWeekOnIntake(run, group, at("2027-03-10T12:00:00Z"));
    const told = joinedWeekOnIntake(run, group, at("2027-03-12T12:00:00Z"));
    assert.deepEqual([placed, told, Math.max(placed, told)], [2, 3, 3]);
  });

  test("a session called off never starts: the week stays one to come, and the calendar's week decides", () => {
    const calledOff = { ...group, sessionChanges: { w02: { kind: "cancelled", dateKey: "2027-03-11" } } };
    assert.equal(joinedWeekOnIntake(run, calledOff, at("2027-03-12T12:00:00Z")), 2);
  });

  test("a week with no session: the week after the last session that started, though it holds none", () => {
    const projectWeek = runOf();
    projectWeek.weekPlan = [...plan([1]), { kind: "week", weekNumber: 2, weekId: "w02", sessions: "none" }, ...plan([3, 4])];
    assert.equal(joinedWeekOnIntake(projectWeek, group, at("2027-03-05T12:00:00Z")), 2);
    assert.equal(joinedWeekOnIntake(projectWeek, group, at("2027-03-12T12:00:00Z")), 2, "week 2 has no session to have started");
    assert.equal(joinedWeekOnIntake(projectWeek, group, at("2027-03-19T12:00:00Z")), 4);
  });

  test("never past the last taught week: placed after the last session, the last week, as the calendar says", () => {
    const when = at("2027-03-26T12:00:00Z");
    assert.equal(joinedWeekOnIntake(run, group, when), 4);
    assert.equal(joinedWeekFor(run, group, when), 4);
  });

  test("a group on its own calendar is read on it", () => {
    const later = groupOf({ paceStartDate: "2027-03-08" });
    assert.equal(joinedWeekOnIntake(run, later, at("2027-03-12T12:00:00Z")), 2, "its week 1 met on Thu 11 Mar");
    assert.equal(joinedWeekFor(run, later, at("2027-03-12T12:00:00Z")), 1);
  });

  test("a group with no time set: the calendar's week, as before", () => {
    const untimed = groupOf({ session: { weekday: -1, startTimeLocal: "", durationMinutes: 0, location: "", meetingUrl: null, notes: "" } });
    const when = at("2027-03-12T12:00:00Z");
    assert.equal(joinedWeekOnIntake(run, untimed, when), joinedWeekFor(run, untimed, when));
  });
});

describe("the week a placer writes, on a run that may be an intake's", () => {
  const run = runOf();
  const group = groupOf();

  test("when the two answers agree, the intake is never asked", async () => {
    let asked = 0;
    const week = await firstWeekFor(run, group, at("2027-03-10T12:00:00Z"), async () => {
      asked += 1;
      return true;
    });
    assert.deepEqual([week, asked], [2, 0]);
  });

  test("when they differ: the intake's answer on an intake's run, the calendar's on any other", async () => {
    const when = at("2027-03-12T12:00:00Z");
    assert.equal(await firstWeekFor(run, group, when, async () => true), 3);
    assert.equal(await firstWeekFor(run, group, when, async () => false), 2);
  });
});
