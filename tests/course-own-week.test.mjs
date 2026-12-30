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
 * London wall clock is the UTC one here (the test on the days the clocks
 * change says so where it does). No test reads the real clock: each sets its
 * own `now`.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { RUN, SPRING, THURSDAYS, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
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
const { groupAnswerAsked, normalizeCourseEnrolment } = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const WeekPage = (await loadTs(join("app", "(app)", "learn", "[runId]", "weeks", "[n]", "page.tsx"))).default;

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

/** A group as the server normalises it, meeting on `weekday` at `time` for `minutes`. */
const groupMeeting = (id, weekday, minutes = 120, time = "18:00") =>
  normalizeCourseGroup(id, { runId: SPRING, name: id, facilitatorUids: [], session: { weekday, startTimeLocal: time, durationMinutes: minutes, location: "", meetingUrl: null, notes: "" } });
const sessionsOf = (group, plan = PLAN, startDate = START) => resolveSessions({ id: SPRING, startDate, weekPlan: plan }, group);
const own = (now, lists, { plan = PLAN, perCourse = true, startDate = START } = {}) =>
  ownCurrentWeek({ calendar: calendarAt(now, plan, startDate), plan: { startDate, weekPlan: plan }, perCourse, sessionLists: lists, now });

/** A plan with a reading week after week 2, as a term's plan holds one. */
const READING_WEEK_PLAN = [
  { kind: "week", weekNumber: 1, weekId: "w01" },
  { kind: "week", weekNumber: 2, weekId: "w02" },
  { kind: "break", label: "Reading week" },
  { kind: "week", weekNumber: 3, weekId: "w03" },
  { kind: "week", weekNumber: 4, weekId: "w04" },
];

/** A plan with a week with no session (a project week) in its middle, as an intake's dates mark one. */
const PROJECT_WEEK_PLAN = [
  { kind: "week", weekNumber: 1, weekId: "w01" },
  { kind: "week", weekNumber: 2, weekId: "w02" },
  { kind: "week", weekNumber: 3, weekId: "w03", sessions: "none" },
  { kind: "week", weekNumber: 4, weekId: "w04" },
];

/**
 * `work` while reads of the terms fail, as a store that cannot be reached would: `which` is "per-course" (only the
 * per-course terms' read fails) or "all" (the combined forms' read fails as well). Every other read answers.
 */
async function withTermsUnread(which, work) {
  const view = world.courseDb;
  const ownCollection = view.collection;
  const failing = (query) =>
    new Proxy(query, { get: (target, key) => (key === "get" ? () => Promise.reject(new Error("the terms could not be read")) : Reflect.get(target, key)) });
  view.collection = (path) => {
    const collection = ownCollection.call(view, path);
    if (path !== "admissionRounds") return collection;
    return new Proxy(collection, {
      get: (target, key) =>
        key === "where"
          ? (field, op, value) => {
              const query = target.where(field, op, value);
              return field === "formVersion" && (which === "all" || value === 3) ? failing(query) : query;
            }
          : Reflect.get(target, key),
    });
  };
  try {
    return await work();
  } finally {
    view.collection = ownCollection;
  }
}

/** Mo's seat as stored, with `change` laid over it. */
const moSeat = (s, change) => {
  s[`courseEnrolments/${SPRING}__mo`] = { ...s[`courseEnrolments/${SPRING}__mo`], ...change };
  return s;
};

/** Mo's This week through the course page and through the list of their own courses (Home, the menu), at `now`. */
async function moWeekAt(now) {
  const page = weekOf((await overviewAt("mo", now)).currentWeek);
  const list = weekOf((await rowAt("mo", now)).row.currentWeek);
  assert.equal(page, list, `the course page and Home agree, ${now.toISOString()}`);
  return page;
}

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
      ["2027-03-02T20:00:00Z", 4], // every session of theirs has ended: the calendar's own answer, its last week
      ["2027-03-07T23:59:00Z", 4], // to the end of its slot,
      ["2027-03-08T00:00:00Z", "after"], // and then the calendar's answer after the last week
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

  test("a session with no length ends at the end of its London day; one called off ends when it would have", () => {
    const noLength = sessionsOf(groupMeeting("tue", 2, 0));
    assert.equal(weekOf(own(at("2027-02-16T18:00:00Z"), [noLength])), 2, "it has begun: they are in the room");
    assert.equal(weekOf(own(at("2027-02-16T23:59:00Z"), [noLength])), 2);
    assert.equal(weekOf(own(at("2027-02-17T00:00:00Z"), [noLength])), 3);
    const calledOff = tuesdays.map((session) => (session.weekNumber === 2 ? { ...session, cancelled: true } : session));
    assert.equal(weekOf(own(at("2027-02-16T19:00:00Z"), [calledOff])), 2);
    assert.equal(weekOf(own(at("2027-02-16T20:00:00Z"), [calledOff])), 3);
  });

  test("a facilitator of two groups: a week ends once both have met", () => {
    const thursdays = sessionsOf(groupMeeting("thu", 4));
    assert.equal(weekOf(own(at("2027-02-17T09:00:00Z"), [tuesdays, thursdays])), 2);
    assert.equal(weekOf(own(at("2027-02-18T20:00:00Z"), [tuesdays, thursdays])), 3);
  });

  test("a session with no length, on the two days the clocks change: its week ends at midnight London, not UTC", () => {
    // Weeks start on a Wednesday, so the Sunday each change falls on is inside a slot, never at its end.
    for (const [startDate, sunday, last, first] of [
      // Sun 28 Mar 2027: the clocks go forward at 1am, so midnight London after it is 11pm UTC.
      ["2027-03-24", "2027-03-28", "2027-03-28T22:59:00Z", "2027-03-28T23:00:00Z"],
      // Sun 31 Oct 2027: the clocks go back at 2am, so midnight London after it is midnight UTC.
      ["2027-10-27", "2027-10-31", "2027-10-31T23:59:00Z", "2027-11-01T00:00:00Z"],
    ]) {
      const sundays = sessionsOf(groupMeeting("sun", 0, 0, "10:00"), PLAN, startDate);
      assert.equal(sundays[0].dateKey, sunday);
      assert.equal(weekOf(own(at(last), [sundays], { startDate })), 1, `23:59 London on ${sunday}`);
      assert.equal(weekOf(own(at(first), [sundays], { startDate })), 2, `00:00 London after ${sunday}`);
      assert.equal(weekOf(calendarAt(at(first), PLAN, startDate)), 1, "the calendar is still on week 1");
    }
  });

  test("a break is passed over; a week with no session after it is This week from the end of the session before, to the end of its slot", () => {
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
      ["2027-02-16T20:00:00Z", 3], // week 2's session has ended: the break is passed over, the week with no session is next
      ["2027-02-22T12:00:00Z", 3], // in the reading week
      ["2027-03-01T00:00:00Z", 3], // in the week with no session, by the calendar too
      ["2027-03-07T23:59:00Z", 3],
      ["2027-03-08T00:00:00Z", 4], // the calendar has passed it: their next session's week
      ["2027-03-09T19:59:00Z", 4], // week 4's session is on
      ["2027-03-09T20:00:00Z", 4], // every session of theirs has ended: the calendar's own answer
      ["2027-03-15T00:00:00Z", "after"],
    ];
    for (const [iso, expected] of table) assert.equal(weekOf(own(at(iso), lists, { plan })), expected, iso);
    // The calendar still has the break and the week with no session in their places.
    assert.equal(weekOf(calendarAt(at("2027-02-22T12:00:00Z"), plan)), "Reading week");
    assert.equal(weekOf(calendarAt(at("2027-03-01T12:00:00Z"), plan)), 3);
  });

  test("a week with no session in the middle of the plan: This week from the end of the session before it until its slot ends, then the next", () => {
    const lists = [sessionsOf(groupMeeting("tue", 2), PROJECT_WEEK_PLAN)];
    const table = [
      ["2027-02-16T19:59:00Z", 2],
      ["2027-02-16T20:00:00Z", 3], // week 2's session has ended: the week with no session, before its slot begins
      ["2027-02-21T23:59:00Z", 3],
      ["2027-02-22T00:00:00Z", 3], // its slot, by the calendar too
      ["2027-02-28T23:59:00Z", 3],
      ["2027-03-01T00:00:00Z", 4], // the calendar has passed it: their next session's week
      ["2027-03-02T19:59:00Z", 4],
      ["2027-03-02T20:00:00Z", 4], // every session of theirs has ended: the calendar's own answer
      ["2027-03-08T00:00:00Z", "after"],
    ];
    for (const [iso, expected] of table) assert.equal(weekOf(own(at(iso), lists, { plan: PROJECT_WEEK_PLAN })), expected, iso);
    // Before its slot it is the calendar's own answer for that slot; inside it, the calendar's answer as it is.
    assert.deepEqual(own(at("2027-02-17T09:00:00Z"), lists, { plan: PROJECT_WEEK_PLAN }), calendarAt(at("2027-02-22T12:00:00Z"), PROJECT_WEEK_PLAN));
    const inside = at("2027-02-24T12:00:00Z");
    assert.deepEqual(own(inside, lists, { plan: PROJECT_WEEK_PLAN }), calendarAt(inside, PROJECT_WEEK_PLAN));
  });

  test("a week with no session at the end of the plan: after their last session, the calendar's answer, so it is This week for its slot", () => {
    const plan = [
      { kind: "week", weekNumber: 1, weekId: "w01" },
      { kind: "week", weekNumber: 2, weekId: "w02" },
      { kind: "week", weekNumber: 3, weekId: "w03" },
      { kind: "week", weekNumber: 4, weekId: "w04", sessions: "none" },
    ];
    const lists = [sessionsOf(groupMeeting("tue", 2), plan)];
    for (const [iso, expected] of [
      ["2027-02-23T19:59:00Z", 3],
      ["2027-02-23T20:00:00Z", 3], // their last session has ended: the calendar's week 3, to the end of its slot
      ["2027-02-28T23:59:00Z", 3],
      ["2027-03-01T00:00:00Z", 4], // the week with no session, by the calendar
      ["2027-03-07T23:59:00Z", 4],
      ["2027-03-08T00:00:00Z", "after"],
    ]) {
      const now = at(iso);
      assert.equal(weekOf(own(now, lists, { plan })), expected, iso);
      if (now >= at("2027-02-23T20:00:00Z")) assert.deepEqual(own(now, lists, { plan }), calendarAt(now, plan), `the calendar's own, ${iso}`);
    }
  });

  test("a reading week: from the end of the week 2 session to the end of the week 3 session, This week is week 3", () => {
    const lists = [sessionsOf(groupMeeting("tue", 2), READING_WEEK_PLAN)];
    for (const [iso, expected] of [
      ["2027-02-16T19:59:00Z", 2],
      ["2027-02-16T20:00:00Z", 3],
      ["2027-02-21T23:59:00Z", 3],
      ["2027-02-22T00:00:00Z", 3], // the reading week begins, by the calendar
      ["2027-02-28T23:59:00Z", 3],
      ["2027-03-02T19:59:00Z", 3],
      ["2027-03-02T20:00:00Z", 4],
    ]) {
      assert.equal(weekOf(own(at(iso), lists, { plan: READING_WEEK_PLAN })), expected, iso);
    }
  });

  test("a group with two sessions a week: the week ends once the second has", () => {
    // Not stored today (a group holds one session a week); the rule reads every session it is handed.
    const twice = { ...groupMeeting("mon-thu", 1), extraSession: { weekday: 4, startTimeLocal: "18:00", durationMinutes: 120, location: "", meetingUrl: null, notes: "" } };
    const lists = [sessionsOf(twice)];
    assert.equal(weekOf(own(at("2027-02-15T20:00:00Z"), lists)), 2, "Monday's has ended, Thursday's has not");
    assert.equal(weekOf(own(at("2027-02-18T20:00:00Z"), lists)), 3);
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

  test("across a reading week, Spring Tuesdays: week 3 from the end of the week 2 session to the end of the week 3 session, and the week 3 email agrees", async () => {
    seed((s) => {
      s[`courseRuns/${SPRING}`] = { ...s[`courseRuns/${SPRING}`], weekPlan: READING_WEEK_PLAN };
      return s;
    });
    // The week 3 session, as the group holds it, and its email: sent inside the reading week.
    const week3 = sessionsOf(groupMeeting("tue", 2), READING_WEEK_PLAN).find((each) => each.weekNumber === 3);
    const sent = weekEmailSendAt(week3.dateKey, WEEK_OPEN_DAYS_BEFORE);
    assert.equal(weekOf(calendarAt(sent, READING_WEEK_PLAN)), "Reading week", "the email goes in the reading week");
    for (const [now, expected] of [
      [at("2027-02-16T19:59:00Z"), 2],
      [at("2027-02-16T20:00:00Z"), 3],
      [at("2027-02-22T12:00:00Z"), 3],
      [sent, 3],
      [at("2027-02-28T23:59:00Z"), 3],
      [at("2027-03-02T19:59:00Z"), 3],
      [at("2027-03-02T20:00:00Z"), 4],
    ]) {
      assert.equal(await moWeekAt(now), expected, now.toISOString());
    }
    // The menu's This week is week 3 in the reading week, and the plan still holds the break.
    const { runs } = await rowAt("mo", sent);
    assert.deepEqual(learningCoursesOf(runs).map((course) => [course.runId, course.week]), [[SPRING, 3]]);
    const body = await overviewAt("mo", sent);
    assert.deepEqual(body.run.weekPlan.map((entry) => (entry.kind === "break" ? entry.label : entry.weekNumber)), [1, 2, "Reading week", 3, 4]);
  });

  test("across a week with no session, Spring Tuesdays: that week from the end of the week 2 session to the end of its slot, then week 4", async () => {
    seed((s) => {
      s[`courseRuns/${SPRING}`] = { ...s[`courseRuns/${SPRING}`], weekPlan: PROJECT_WEEK_PLAN };
      return s;
    });
    for (const [now, expected] of [
      [at("2027-02-16T19:59:00Z"), 2],
      [at("2027-02-16T20:00:00Z"), 3],
      [at("2027-02-17T09:00:00Z"), 3],
      [at("2027-02-22T12:00:00Z"), 3],
      [at("2027-02-28T23:59:00Z"), 3],
      [at("2027-03-01T00:00:00Z"), 4],
      [at("2027-03-02T20:00:00Z"), 4],
    ]) {
      assert.equal(await moWeekAt(now), expected, now.toISOString());
    }
    // The menu's This week is the way in to it during its week: the weeks list has no row for a week with no session.
    const inside = at("2027-02-24T12:00:00Z");
    const { runs } = await rowAt("mo", inside);
    assert.deepEqual(learningCoursesOf(runs).map((course) => [course.runId, course.week]), [[SPRING, 3]]);
    const body = await overviewAt("mo", inside);
    assert.deepEqual(body.weekSchedule.map((week) => week.weekNumber), [1, 2, 4]);
    // Where they differ, held as the owner is told: the week 4 email goes inside the week with no session, while the
    // site says that week until its slot ends (Wed 9am to Mon midnight for a Tuesday group).
    const week4 = sessionsOf(groupMeeting("tue", 2), PROJECT_WEEK_PLAN).find((each) => each.weekNumber === 4);
    const sent = weekEmailSendAt(week4.dateKey, WEEK_OPEN_DAYS_BEFORE);
    assert.equal(sent.toISOString(), "2027-02-24T09:00:00.000Z");
    assert.equal(await moWeekAt(sent), 3, "the email says week 4; the site says week 3 until Mon 1 Mar");
  });

  test("where they still differ, held as the owner is told: a group with two sessions a week", () => {
    // Not stored today (a group holds one session a week). The email for each session goes six days before it, so
    // next week's Monday email goes on Tuesday at 9am, while this week's Thursday session is still to come.
    const twice = { ...groupMeeting("mon-thu", 1), extraSession: { weekday: 4, startTimeLocal: "18:00", durationMinutes: 120, location: "", meetingUrl: null, notes: "" } };
    const sessions = sessionsOf(twice);
    const monday3 = sessions.find((each) => each.weekNumber === 3 && each.occurrence === 1);
    const sent = weekEmailSendAt(monday3.dateKey, WEEK_OPEN_DAYS_BEFORE);
    assert.equal(sent.toISOString(), "2027-02-16T09:00:00.000Z");
    assert.equal(weekOf(own(sent, [sessions])), 2, "the email says week 3; the site says week 2 until Thursday's session ends");
    assert.equal(weekOf(own(at("2027-02-18T20:00:00Z"), [sessions])), 3);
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
      [at("2027-03-03T12:00:00Z"), 4], // after their last session: the calendar's last week, to its end
      [at("2027-03-08T12:00:00Z"), "after"],
    ]) {
      const body = await overviewAt("mo", now);
      assert.equal(weekOf(body.currentWeek), expected, now.toISOString());
      const { row } = await rowAt("mo", now);
      assert.equal(weekOf(row.currentWeek), expected, `me, ${now.toISOString()}`);
    }
  });

  test("the first group to meet in the last week: the course does not end for them before it ends by the calendar", async () => {
    // Spring Tuesdays meets on Tue 2 Mar, Spring Thursdays on Thu 4 Mar; the last week's slot ends on Sun 7 Mar.
    seed((s) => {
      s[`courseFinishing/${SPRING}__mo`] = { kind: "person", runId: SPRING, uid: "mo", finished: true, byUid: "tess", at: at("2027-02-20T10:00:00Z") };
      return s;
    });
    for (const [label, now] of [
      ["before their last session", at("2027-03-02T12:00:00Z")],
      ["after it, before the last group's", at("2027-03-03T12:00:00Z")],
      ["after the last group's", at("2027-03-05T12:00:00Z")],
    ]) {
      const body = await overviewAt("mo", now);
      assert.equal(weekOf(body.currentWeek), 4, `the course page, ${label}`);
      assert.equal(weekOf(body.group.calendar.currentWeek), 4, `their group's card, ${label}`);
      const { row, runs } = await rowAt("mo", now);
      assert.equal(weekOf(row.currentWeek), 4, `Home, ${label}`);
      assert.equal(row.finished, false, `Home asks who finished only once the course is over for them, ${label}`);
      assert.deepEqual(learningCoursesOf(runs).map((course) => [course.runId, course.week]), [[SPRING, 4]], `the menu, ${label}`);
    }
    assert.equal((await overviewAt("mo", at("2027-03-03T12:00:00Z"))).finished, false, "the run is not over while Thursdays has still to meet");
    // Once the calendar's last week has ended: "after", and they finished, through both routes, as before this rule.
    const over = at("2027-03-08T12:00:00Z");
    const body = await overviewAt("mo", over);
    assert.deepEqual([weekOf(body.currentWeek), body.finished], ["after", true]);
    const { row, runs } = await rowAt("mo", over);
    assert.deepEqual([weekOf(row.currentWeek), row.finished], ["after", true]);
    assert.deepEqual(learningCoursesOf(runs), [], "the course leaves the menu");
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

  test("two facilitators of one group, one of whom holds another: that group's panel keeps its calendar for both", async () => {
    seed((s) => {
      s[`courseGroups/${TUESDAYS}`] = { ...s[`courseGroups/${TUESDAYS}`], facilitatorUids: ["fern", "kai"] };
      return s;
    });
    const calendarWeek = calendarAt(wednesday);
    const fern = await overviewAt("fern", wednesday);
    const kai = await overviewAt("kai", wednesday);
    // Their own This week follows their own sessions: Fern's group has met, Kai's Thursdays has not.
    assert.equal(weekOf(fern.currentWeek), 3);
    assert.equal(weekOf(kai.currentWeek), 2);
    // The Tuesday panel ("Week N of M", "This group has finished", the materials link) is the group's, for both.
    const tuesdaysOf = (body) => body.groups.find((each) => each.id === TUESDAYS);
    assert.deepEqual(fern.group.calendar.currentWeek, calendarWeek, "a facilitator of one group");
    assert.deepEqual(tuesdaysOf(fern).calendar.currentWeek, calendarWeek);
    assert.deepEqual(tuesdaysOf(kai).calendar.currentWeek, calendarWeek, "a facilitator of two");
    assert.deepEqual(tuesdaysOf(fern).calendar, tuesdaysOf(kai).calendar);
    // A member of the group still has their own week on their own group's card.
    assert.equal(weekOf((await overviewAt("mo", wednesday)).group.calendar.currentWeek), 3);
  });

  test("somebody with no session of their own: a place and no group, the course's lead, an admin", async () => {
    for (const who of ["pia", "tess", "zach"]) {
      const body = await overviewAt(who, wednesday);
      assert.deepEqual(body.currentWeek, calendarAt(wednesday), who);
    }
    const { row } = await rowAt("pia", wednesday);
    assert.equal(weekOf(row.currentWeek), 2);
  });

  test("somebody asked to accept their group and not answered yet: their weeks open as anybody's with a place, and This week follows their group's sessions", async () => {
    // Mo, told Spring Tuesdays by Send groups and asked to accept it by Sat 20 Feb, not answered: a place and a seat.
    seed((s) => {
      moSeat(s, { groupReplyBy: "2027-02-20", toldGroupId: TUESDAYS });
      s[`courseRuns/${SPRING}/weeks/w01`] = { ...syntheticWeekDoc({ weekNumber: 1 }), title: "Spring week one", published: true, ready: true };
      s[`courseRuns/${SPRING}/weeks/w02`] = { ...syntheticWeekDoc({ weekNumber: 2 }), title: "Spring week two", published: true };
      s[`courseRuns/${SPRING}/weeks/w03`] = { ...syntheticWeekDoc({ weekNumber: 3 }), title: "Spring week three", published: true, ready: true };
      return s;
    });
    assert.equal(groupAnswerAsked(normalizeCourseEnrolment(`${SPRING}__mo`, world.db.read(`courseEnrolments/${SPRING}__mo`))), true, "Mo is asked");
    // This week: their group's week 2 session ends at 8pm on Tue 16 Feb, and from then on it is week 3, while the
    // calendar still says week 2.
    assert.equal(weekOf(calendarAt(sessionOver)), 2);
    assert.equal(await moWeekAt(sessionOn), 2);
    assert.equal(await moWeekAt(sessionOver), 3);
    // Their weeks: a week marked ready opens and one only published does not, as for anybody holding a place.
    const body = await overviewAt("mo", sessionOver);
    assert.deepEqual(body.weekSchedule.map((week) => [week.weekNumber, week.open]), [[1, true], [2, false], [3, true], [4, false]]);
    for (const n of ["1", "3"]) assert.equal((await w.draw("mo", WeekPage, { runId: SPRING, n })).element?.type.name, "WeekView", `week ${n}`);
    const shut = await w.draw("mo", WeekPage, { runId: SPRING, n: "2" });
    assert.ok(shut.text.includes("Week 2 isn’t up yet."), shut.text);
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

  test("a facilitator on a combined form's course: the calendar, whatever the day, and with the terms unread", async () => {
    // Rahul facilitates Group B (Tuesdays) on Autumn's run: a session of their own, so the terms are read, and a
    // combined form names the run, so the answer is the calendar's. Their seat as a facilitator, as Fern's is above,
    // so the run is on the list of their own courses.
    seed((s) => {
      s[`courseEnrolments/${RUN.agi}__rahul`] = { ...s[`courseEnrolments/${SPRING}__fern`], runId: RUN.agi, uid: "rahul" };
      return s;
    });
    const first = await overviewAt("rahul", at("2026-11-09T21:00:00Z"), RUN.agi);
    const plan = first.run.weekPlan;
    const start = first.run.startDate;
    for (let day = 0; day < 7; day += 1) {
      const now = at(`2026-11-${String(9 + day).padStart(2, "0")}T21:00:00Z`);
      assert.deepEqual((await overviewAt("rahul", now, RUN.agi)).currentWeek, calendarAt(now, plan, start), now.toISOString());
      assert.equal(weekOf((await rowAt("rahul", now, RUN.agi)).row.currentWeek), weekOf(calendarAt(now, plan, start)));
    }
    const tuesdayEvening = at("2026-11-17T21:00:00Z");
    for (const which of ["per-course", "all"]) {
      await withTermsUnread(which, async () => {
        assert.deepEqual((await overviewAt("rahul", tuesdayEvening, RUN.agi)).currentWeek, calendarAt(tuesdayEvening, plan, start), which);
        assert.equal(weekOf((await rowAt("rahul", tuesdayEvening, RUN.agi)).row.currentWeek), weekOf(calendarAt(tuesdayEvening, plan, start)), which);
      });
    }
  });

  test("the terms unread: This week stays on the calendar, through both routes, for a member and a facilitator", async () => {
    for (const which of ["per-course", "all"]) {
      await withTermsUnread(which, async () => {
        assert.equal(weekOf((await rowAt("mo", wednesday)).row.currentWeek), 2, `Home, ${which}`);
        assert.equal(weekOf((await overviewAt("fern", wednesday)).currentWeek), 2, `a facilitator's course page, ${which}`);
        assert.equal(weekOf((await rowAt("fern", wednesday)).row.currentWeek), 2, `a facilitator's Home, ${which}`);
      });
    }
    // A member's course page: the open rule still fails closed (only a week marked ready opens), and This week is the calendar's.
    seed((s) => {
      s[`courseRuns/${SPRING}/weeks/w01`] = { ...syntheticWeekDoc({ weekNumber: 1 }), published: true, ready: true };
      s[`courseRuns/${SPRING}/weeks/w02`] = { ...syntheticWeekDoc({ weekNumber: 2 }), published: true };
      return s;
    });
    await withTermsUnread("per-course", async () => {
      const body = await overviewAt("mo", wednesday);
      assert.equal(weekOf(body.currentWeek), 2);
      const openOf = (n) => body.weekSchedule.find((week) => week.weekNumber === n)?.open;
      assert.equal(openOf(1), true, "a week marked ready opens");
      assert.equal(openOf(2), false, "a week published and not marked ready stays shut, as on a course of a per-course term");
    });
    // Read again, the rule is back.
    assert.equal(weekOf((await overviewAt("mo", wednesday)).currentWeek), 3);
  });

  test("a one-week visit to a group meeting later in the week: This week stays until the session they go to ends", async () => {
    seed((s) => moSeat(s, { visits: [{ weekNumber: 2, groupId: THURSDAYS, arrangedByUid: "tess", arrangedAt: at("2027-02-10T12:00:00Z") }] }));
    for (const [now, expected] of [
      [sessionOver, 2], // their own group's week 2 session has ended; they go to Thursdays' this week
      [wednesday, 2],
      [at("2027-02-18T19:59:00Z"), 2],
      [at("2027-02-18T20:00:00Z"), 3],
    ]) {
      assert.equal(await moWeekAt(now), expected, now.toISOString());
    }
  });

  test("a group paced a week behind the run: This week is on the group's own calendar", async () => {
    seed((s) => {
      s[`courseGroups/${TUESDAYS}`] = { ...s[`courseGroups/${TUESDAYS}`], paceStartDate: "2027-02-15" };
      return s;
    });
    for (const [now, expected] of [
      [at("2027-02-15T12:00:00Z"), 1],
      [sessionOver, 2], // their week 1 session, on the group's calendar, has ended
      [wednesday, 2],
      [at("2027-02-23T19:59:00Z"), 2],
      [at("2027-02-23T20:00:00Z"), 3],
    ]) {
      assert.equal(await moWeekAt(now), expected, now.toISOString());
    }
    assert.equal(weekOf(calendarAt(wednesday, PLAN, "2027-02-15")), 1, "the group's calendar is on week 1");
  });

  test("a session moved by \"Change a session\": the week ends when the moved session does", async () => {
    // Week 2's session moved from Tuesday to Thursday, for that week only.
    seed((s) => {
      s[`courseGroups/${TUESDAYS}`] = { ...s[`courseGroups/${TUESDAYS}`], sessionOverrides: { w02: { weekday: 4 } } };
      return s;
    });
    for (const [now, expected] of [
      [sessionOver, 2],
      [wednesday, 2],
      [at("2027-02-18T19:59:00Z"), 2],
      [at("2027-02-18T20:00:00Z"), 3],
      [at("2027-02-23T20:00:00Z"), 4], // week 3's session is on its own day again
    ]) {
      assert.equal(await moWeekAt(now), expected, now.toISOString());
    }
  });

  test("a seat whose group id is not one (it holds a \"/\"): the list of their courses answers, the row with no group, on the calendar", async () => {
    seed((s) => moSeat(s, { groupId: "agi-spring-2027/tuesdays" }));
    const { row } = await rowAt("mo", wednesday);
    assert.ok(row, "the row is listed");
    assert.equal(row.groupName, null);
    assert.equal(weekOf(row.currentWeek), 2, "no group read, so no session of their own: the calendar");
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
    // The facilitator's panel of the group keeps the group's calendar, as the route's does.
    assert.deepEqual(drawn.facilitator.group.calendar.currentWeek, fern.group.calendar.currentWeek);
    assert.deepEqual(drawn.facilitator.group.calendar.currentWeek, calendarAt(wednesday));
  });

  test("See it as with the terms unread: the calendar's week, as the member and the facilitator read it, and the open rule still fails closed", async () => {
    world.course = true;
    let drawn;
    let run;
    try {
      mock.timers.setTime(wednesday.getTime());
      drawn = await withTermsUnread("per-course", async () => {
        run = await readSeeAsRun(world.courseDb, SPRING);
        const group = run.groups.find((each) => each.id === TUESDAYS);
        return {
          participant: await seeAsPayload(world.courseDb, run, "participant", group, null, wednesday),
          facilitator: await seeAsPayload(world.courseDb, run, "facilitator", group, null, wednesday),
        };
      });
    } finally {
      world.course = false;
    }
    assert.deepEqual([run.perCourse, run.namedForCertain], [true, false], "a week opens once marked ready; This week is the calendar's");
    const [mo, fern] = await withTermsUnread("per-course", async () => [await overviewAt("mo", wednesday), await overviewAt("fern", wednesday)]);
    assert.equal(weekOf(mo.currentWeek), 2);
    assert.deepEqual(drawn.participant.currentWeek, mo.currentWeek);
    assert.deepEqual(drawn.participant.group.calendar.currentWeek, mo.group.calendar.currentWeek);
    assert.deepEqual(drawn.facilitator.currentWeek, fern.currentWeek);
    assert.deepEqual(drawn.participant.currentWeek, calendarAt(wednesday));
  });
});
