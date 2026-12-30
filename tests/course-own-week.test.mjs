/**
 * "THIS WEEK" FOLLOWS A PERSON'S OWN SESSIONS on a course of a term whose
 * courses each take their own applications: the week of their next session
 * that has not ended (`ownCurrentWeek`, `src/lib/courses/ownWeek.ts`), asked
 * by the overview (the course page, the week and progress pages), by
 * `GET /api/courses/me` (the menu's This week, Home, My programmes) and by
 * "See it as". Everybody with no session of their own, and everybody on a
 * combined form's course, is answered the calendar exactly as before.
 *
 * The world is Spring 2027 as the intake suites have it: the run starts Mon
 * 8 Feb 2027, Spring Tuesdays (Fern facilitates, Mo is told it) and Spring
 * Thursdays (Kai) meet at 6pm for two hours. London is on GMT all term, so a
 * London wall clock is the UTC one here. No test reads the real clock: each
 * sets its own `now`.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { RUN, SPRING, THURSDAYS, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const at = (iso) => new Date(iso);
mock.timers.enable({ apis: ["Date"], now: at("2027-02-17T09:00:00Z") });

const w = await makeWeeksTabWorld("__ownWeek");
const { world, call, courseRoute, loadTs } = w;
const overviewRoute = await courseRoute("runs", "[runId]", "overview");
const meRoute = await courseRoute("me");
const { ownCurrentWeek } = await loadTs(join("lib", "courses", "ownWeek.ts"));
const { currentWeekFor } = await loadTs(join("lib", "courses", "weekPlan.ts"));
const { resolveSessions } = await loadTs(join("lib", "courses", "sessions.ts"));
const { normalizeCourseGroup } = await loadTs(join("lib", "firestore", "courseGroups.ts"));
const { learningCoursesOf } = await loadTs(join("lib", "courses", "learningMenu.ts"));
const { WEEK_OPEN_DAYS_BEFORE, weekEmailSendAt } = await loadTs(join("lib", "courses", "weekEmails", "model.ts"));
const { readSeeAsRun } = await loadTs(join("lib", "courses", "seeItAs", "run.ts"));
const { seeAsPayload } = await loadTs(join("lib", "courses", "seeItAs", "payload.ts"));

const PLAN = [1, 2, 3, 4].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` }));
const START = "2027-02-08";

function seed(change = (s) => s) {
  const s = intakeHubSeed();
  s[`courseRuns/${SPRING}`] = { ...s[`courseRuns/${SPRING}`], status: "running", groupsGoOutOn: "2027-02-01", weekPlan: PLAN };
  // Fern's seat as a facilitator, as appointing a group's facilitator writes one: no group of its own.
  s[`courseEnrolments/${SPRING}__fern`] = {
    runId: SPRING,
    uid: "fern",
    groupId: null,
    status: "active",
    role: "facilitator",
    applicationId: null,
    joinedWeekNumber: 1,
    createdAt: at("2027-02-01T18:00:00Z"),
    updatedAt: at("2027-02-01T18:00:00Z"),
  };
  w.reset(change(s));
}

beforeEach(() => seed());

async function overviewAt(who, now, runId = SPRING) {
  mock.timers.setTime(now.getTime());
  const answer = await call(who, overviewRoute.GET, { runId }, { course: true });
  assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
  return answer.body;
}
async function rowAt(who, now, runId = SPRING) {
  mock.timers.setTime(now.getTime());
  const answer = await call(who, meRoute.GET, {}, { course: true });
  assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
  return { row: answer.body.runs.find((each) => each.runId === runId) ?? null, runs: answer.body.runs };
}
const calendarAt = (now, plan = PLAN, startDate = START) => currentWeekFor({ startDate, weekPlan: plan }, now);
const weekOf = (current) => (current ? (current.phase === "running" ? (current.weekNumber ?? current.breakLabel) : current.phase) : null);

/** A group as the server normalises it, meeting on `weekday` at 6pm for `minutes`. */
const groupMeeting = (id, weekday, minutes = 120) =>
  normalizeCourseGroup(id, { runId: SPRING, name: id, facilitatorUids: [], session: { weekday, startTimeLocal: "18:00", durationMinutes: minutes, location: "", meetingUrl: null, notes: "" } });
const sessionsOf = (group, plan = PLAN) => resolveSessions({ id: SPRING, startDate: START, weekPlan: plan }, group);
const own = (now, lists, { plan = PLAN, perCourse = true } = {}) =>
  ownCurrentWeek({ calendar: calendarAt(now, plan), plan: { startDate: START, weekPlan: plan }, perCourse, sessionLists: lists, now });

// ---------------------------------------------------------------------------
// 1. The one function
// ---------------------------------------------------------------------------

describe("1. the one function", () => {
  const tuesdays = sessionsOf(groupMeeting("tue", 2));

  test("a Tuesday group: week 2 until its week 2 session ends at 8pm, then week 3", () => {
    const table = [
      ["2027-02-07T12:00:00Z", "before"], // before the calendar starts: the calendar's answer stands
      ["2027-02-08T12:00:00Z", 1], // the run has started, the first session is tomorrow
      ["2027-02-09T19:59:00Z", 1], // week 1's session is on
      ["2027-02-09T20:00:00Z", 2], // it has ended, at its stored end
      ["2027-02-16T19:00:00Z", 2],
      ["2027-02-16T20:00:00Z", 3],
      ["2027-02-17T09:00:00Z", 3],
      ["2027-02-21T23:59:00Z", 3],
      ["2027-03-02T19:59:00Z", 4], // the last session is on
      ["2027-03-02T20:00:00Z", "after"], // every session has ended: the calendar's answer after the last week
      ["2027-03-10T12:00:00Z", "after"],
    ];
    for (const [iso, expected] of table) assert.equal(weekOf(own(at(iso), [tuesdays])), expected, iso);
    // The calendar's own answer for the same moments differs only between a session's end and the slot's.
    assert.equal(weekOf(calendarAt(at("2027-02-17T09:00:00Z"))), 2);
    assert.equal(weekOf(calendarAt(at("2027-03-02T20:00:00Z"))), 4);
  });

  test("the answer has the calendar's own shape, for the slot it names", () => {
    const answer = own(at("2027-02-17T09:00:00Z"), [tuesdays]);
    assert.deepEqual(answer, calendarAt(at("2027-02-22T12:00:00Z")));
    assert.equal(answer.slotStartKey, "2027-02-22");
    // Where the slot is the calendar's own, the calendar's answer comes back as it is.
    const monday = at("2027-02-15T12:00:00Z");
    assert.deepEqual(own(monday, [tuesdays]), calendarAt(monday));
  });

  test("nobody with a session of their own, a combined form's course, a draft or an undated group: the calendar", () => {
    const wednesday = at("2027-02-17T09:00:00Z");
    assert.deepEqual(own(wednesday, []), calendarAt(wednesday));
    assert.deepEqual(own(wednesday, [tuesdays], { perCourse: false }), calendarAt(wednesday));
    assert.equal(ownCurrentWeek({ calendar: null, plan: { startDate: START, weekPlan: PLAN }, perCourse: true, sessionLists: [tuesdays], now: wednesday }), null);
    const undated = resolveSessions({ id: SPRING, startDate: START, weekPlan: PLAN }, normalizeCourseGroup("x", { runId: SPRING, session: { weekday: -1, startTimeLocal: "", durationMinutes: 0 } }));
    assert.deepEqual(own(wednesday, [undated]), calendarAt(wednesday));
  });

  test("a session with no length has ended at its start; one called off ends when it would have", () => {
    const noLength = sessionsOf(groupMeeting("tue", 2, 0));
    assert.equal(weekOf(own(at("2027-02-16T17:59:00Z"), [noLength])), 2);
    assert.equal(weekOf(own(at("2027-02-16T18:00:00Z"), [noLength])), 3);
    const calledOff = tuesdays.map((session) => (session.weekNumber === 2 ? { ...session, cancelled: true } : session));
    assert.equal(weekOf(own(at("2027-02-16T19:00:00Z"), [calledOff])), 2);
    assert.equal(weekOf(own(at("2027-02-16T20:00:00Z"), [calledOff])), 3);
  });

  test("a facilitator of two groups: a week ends once both have met", () => {
    const thursdays = sessionsOf(groupMeeting("thu", 4));
    assert.equal(weekOf(own(at("2027-02-17T09:00:00Z"), [tuesdays, thursdays])), 2);
    assert.equal(weekOf(own(at("2027-02-18T20:00:00Z"), [tuesdays, thursdays])), 3);
  });

  test("a break and a week with no session end when the calendar's slot does, and never go back", () => {
    const plan = [
      { kind: "week", weekNumber: 1, weekId: "w01" },
      { kind: "week", weekNumber: 2, weekId: "w02" },
      { kind: "break", label: "Reading week" },
      { kind: "week", weekNumber: 3, weekId: "w03", sessions: "none" },
      { kind: "week", weekNumber: 4, weekId: "w04" },
    ];
    const lists = [sessionsOf(groupMeeting("tue", 2), plan)];
    const table = [
      ["2027-02-16T19:00:00Z", 2],
      ["2027-02-16T20:00:00Z", "Reading week"], // week 2's session has ended: what comes next in the plan is the break
      ["2027-02-22T12:00:00Z", "Reading week"],
      ["2027-02-28T23:59:00Z", "Reading week"],
      ["2027-03-01T00:00:00Z", 3], // the week with no session, for its whole slot
      ["2027-03-07T23:59:00Z", 3],
      ["2027-03-08T00:00:00Z", 4],
      ["2027-03-09T20:00:00Z", "after"],
    ];
    for (const [iso, expected] of table) assert.equal(weekOf(own(at(iso), lists, { plan })), expected, iso);
  });
});

// ---------------------------------------------------------------------------
// 2. The owner's Tuesday example, against the weekly email's own schedule
// ---------------------------------------------------------------------------

describe("2. at the moment the email says \"This week is week N\", the site says week N", () => {
  test("Spring Tuesdays: the week 3 email goes Wed 17 Feb at 9am, after the week 2 session ended; Mo's This week is week 3", async () => {
    const sent = weekEmailSendAt("2027-02-23", WEEK_OPEN_DAYS_BEFORE);
    assert.equal(sent.toISOString(), "2027-02-17T09:00:00.000Z");
    // By the calendar it is still week 2 then: what the site said before.
    assert.equal(weekOf(calendarAt(sent)), 2);
    const body = await overviewAt("mo", sent);
    assert.equal(weekOf(body.currentWeek), 3, "the course page");
    assert.equal(weekOf(body.group.calendar.currentWeek), 3, "the This week card, read off their own group's card");
    const { row, runs } = await rowAt("mo", sent);
    assert.equal(weekOf(row.currentWeek), 3, "Home's Week N of M");
    assert.deepEqual(learningCoursesOf(runs).map((course) => [course.runId, course.week]), [[SPRING, 3]], "the menu's This week");
  });

  test("every week's email, for a group meeting on each day of the week: the site's This week is the email's week", async () => {
    for (const weekday of [0, 1, 2, 3, 4, 5, 6]) {
      const sessions = sessionsOf(groupMeeting(`day${weekday}`, weekday));
      for (const session of sessions.filter((each) => each.weekNumber > 1)) {
        const sent = weekEmailSendAt(session.dateKey, WEEK_OPEN_DAYS_BEFORE);
        assert.equal(weekOf(own(sent, [sessions])), session.weekNumber, `weekday ${weekday}, week ${session.weekNumber}`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Every reader, as each kind of person
// ---------------------------------------------------------------------------

describe("3. the readers, person by person", () => {
  const wednesday = at("2027-02-17T09:00:00Z");
  const sessionOn = at("2027-02-16T19:00:00Z");
  const sessionOver = at("2027-02-16T20:00:00Z");

  test("a member of a group: before the first session, during a session and after it, between sessions, after the last", async () => {
    for (const [now, expected] of [
      [at("2027-02-07T12:00:00Z"), "before"],
      [at("2027-02-08T12:00:00Z"), 1],
      [sessionOn, 2],
      [sessionOver, 3],
      [wednesday, 3],
      [at("2027-03-03T12:00:00Z"), "after"],
    ]) {
      const body = await overviewAt("mo", now);
      assert.equal(weekOf(body.currentWeek), expected, now.toISOString());
      const { row } = await rowAt("mo", now);
      assert.equal(weekOf(row.currentWeek), expected, `me, ${now.toISOString()}`);
    }
  });

  test("the slot on their own group's card is the week of their next session", async () => {
    const body = await overviewAt("mo", wednesday);
    assert.equal(body.group.calendar.nextSession.weekNumber, 3);
    assert.equal(body.group.calendar.currentWeek.slotStartKey, "2027-02-22");
  });

  test("a facilitator of one group, and of two", async () => {
    assert.equal(weekOf((await overviewAt("fern", wednesday)).currentWeek), 3);
    assert.equal(weekOf((await rowAt("fern", wednesday)).row.currentWeek), 3);
    assert.equal(weekOf((await overviewAt("kai", wednesday)).currentWeek), 2, "Thursdays has not met in week 2 yet");
    seed((s) => {
      s[`courseGroups/${THURSDAYS}`] = { ...s[`courseGroups/${THURSDAYS}`], facilitatorUids: ["kai", "fern"] };
      return s;
    });
    assert.equal(weekOf((await overviewAt("fern", wednesday)).currentWeek), 2, "both groups: Thursdays still to meet");
    assert.equal(weekOf((await rowAt("fern", wednesday)).row.currentWeek), 2);
    assert.equal(weekOf((await overviewAt("fern", at("2027-02-18T20:00:00Z"))).currentWeek), 3);
  });

  test("somebody with no session of their own: a place and no group, the course's lead, an admin", async () => {
    for (const who of ["pia", "tess", "zach"]) {
      const body = await overviewAt(who, wednesday);
      assert.deepEqual(body.currentWeek, calendarAt(wednesday), who);
    }
    const { row } = await rowAt("pia", wednesday);
    assert.equal(weekOf(row.currentWeek), 2);
  });

  test("a combined form's course: the calendar, whatever the day", async () => {
    // Autumn's run, as Chloe (placed in Group B) reads it, at 9pm on every day of one week.
    const first = await overviewAt("chloe", at("2026-11-09T21:00:00Z"), RUN.agi);
    const plan = first.run.weekPlan;
    const start = first.run.startDate;
    for (let day = 0; day < 7; day += 1) {
      const now = at(`2026-11-${String(9 + day).padStart(2, "0")}T21:00:00Z`);
      const body = await overviewAt("chloe", now, RUN.agi);
      assert.deepEqual(body.currentWeek, calendarAt(now, plan, start), now.toISOString());
      const { row } = await rowAt("chloe", now, RUN.agi);
      assert.equal(weekOf(row.currentWeek), weekOf(calendarAt(now, plan, start)));
    }
  });

  test("See it as draws the same This week those people see", async () => {
    world.course = true;
    let drawn;
    try {
      mock.timers.setTime(wednesday.getTime());
      const run = await readSeeAsRun(world.courseDb, SPRING);
      const group = run.groups.find((each) => each.id === TUESDAYS);
      drawn = {
        participant: await seeAsPayload(world.courseDb, run, "participant", group, null, wednesday),
        facilitator: await seeAsPayload(world.courseDb, run, "facilitator", group, null, wednesday),
      };
    } finally {
      world.course = false;
    }
    const mo = await overviewAt("mo", wednesday);
    const fern = await overviewAt("fern", wednesday);
    assert.deepEqual(drawn.participant.currentWeek, mo.currentWeek);
    assert.deepEqual(drawn.participant.group.calendar.currentWeek, mo.group.calendar.currentWeek);
    assert.deepEqual(drawn.facilitator.currentWeek, fern.currentWeek);
    assert.equal(weekOf(drawn.participant.currentWeek), 3);
  });
});
