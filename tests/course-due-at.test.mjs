/**
 * Who is due where, as one rule in one place (`src/lib/courses/dueAt/`): the
 * session a place is due at in a week, a session's roster, places left at
 * it, the one line a person has for a week and what it counts as, and a week
 * with no session.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Each of the rule's eight points has its own cases below, each answered from
 * the records a place already keeps (`groupId`, `groupsByWeek`, `visits`,
 * `joinedWeekNumber`) and the registers. Then the table of what a line counts
 * as, row by row; places left with a visit in, a visit out, a move from a
 * week and a full group; and a week with no session.
 *
 * The world: a run of six weeks from Monday 5 October 2026, three groups
 * (A on Mondays, B on Tuesdays, C on Wednesdays, each at 6pm). Nothing here
 * is a real person or group.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader();
const { normalizeCourseEnrolment } = await loadTs("lib/firestore/courseEnrolments.ts");
const { normalizeCourseRun } = await loadTs("lib/firestore/courses.ts");
const { normalizeCourseGroup } = await loadTs("lib/firestore/courseGroups.ts");
const { resolveSessions } = await loadTs("lib/courses/sessions.ts");
const { weekHasSession } = await loadTs("lib/courses/dueAt/noSession.ts");
const rule = await loadTs("lib/courses/dueAt/rule.ts");
const roster = await loadTs("lib/courses/dueAt/roster.ts");
const line = await loadTs("lib/courses/dueAt/line.ts");
const { dueSessionOf, dueSessionsOf, isDueAt, visitsAt } = rule;
const { rosterOf, placesLeft, peopleDueAt } = roster;
const { weekLineOf, linesOf, lineOfRegister, rollupOfLines } = line;

const RUN = "run-x";
const A = "group-a";
const B = "group-b";
const C = "group-c";

function plan(weeks = 6, marks = {}) {
  return Array.from({ length: weeks }, (_, i) => ({
    kind: "week",
    weekNumber: i + 1,
    weekId: `w0${i + 1}`,
    ...(marks[i + 1] ? { sessions: marks[i + 1] } : {}),
  }));
}

function runOf(weekPlan = plan()) {
  return normalizeCourseRun(RUN, {
    courseId: "course-x",
    courseTitle: "A course",
    label: "A term",
    status: "running",
    enrolMode: "admissions",
    startDate: "2026-10-05",
    weekPlan,
    archived: false,
  });
}

function groupOf(id, weekday, capacity = 4) {
  return normalizeCourseGroup(id, {
    runId: RUN,
    courseId: "course-x",
    name: id,
    facilitatorUids: [],
    capacity,
    memberCount: 0,
    archived: false,
    session: { weekday, startTimeLocal: "18:00", durationMinutes: 120, location: "", meetingUrl: null, notes: "" },
    sessionOverrides: {},
    sessionModes: {},
  });
}

const GROUPS = { [A]: groupOf(A, 1), [B]: groupOf(B, 2), [C]: groupOf(C, 3) };
const SESSIONS = Object.fromEntries(Object.values(GROUPS).map((group) => [group.id, resolveSessions(runOf(), group)]));
const sessionsOf = (groupId) => SESSIONS[groupId] ?? null;

/** A place as the normaliser reads it from stored data. */
function place(uid, data) {
  return normalizeCourseEnrolment(`${RUN}__${uid}`, {
    runId: RUN,
    uid,
    status: "active",
    role: "learner",
    joinedWeekNumber: 1,
    ...data,
  });
}

/** Registers by `${groupId} ${sessionKey}`: `{ held, pushedAt, records, online }`. */
function readsOf(registers) {
  return {
    sessionsOf,
    registerOf: (groupId, session) => {
      const doc = registers[`${groupId} ${session.sessionKey}`];
      if (!doc) return null;
      return { held: doc.held !== false, pushedAt: doc.pushedAt ?? null, status: doc.records?.[doc.uid] ?? null, online: doc.online?.[doc.uid] === true };
    },
  };
}

/** One person's reads: the register's own fields for that person. */
function readsFor(uid, registers) {
  const own = Object.fromEntries(Object.entries(registers).map(([key, doc]) => [key, { ...doc, uid }]));
  return readsOf(own);
}

const FINISHED = new Date("2026-10-06T20:00:00Z");
const finished = (records, extra = {}) => ({ held: true, pushedAt: FINISHED, records, ...extra });

// ===========================================================================
// The eight points
// ===========================================================================

describe("1. each week every participant is due at one session", () => {
  test("their own group's, every week, with no record and no visit", () => {
    const p = place("p1", { groupId: A });
    for (const week of [1, 2, 3, 6]) assert.deepEqual(dueSessionOf(p, week), { groupId: A, weekNumber: week, how: "own" });
  });

  test("the host's in a week they go to another group's session, and their own group's every other week", () => {
    const p = place("p1", { groupId: A, visits: [{ weekNumber: 3, groupId: B, arrangedByUid: "staff", arrangedAt: null }] });
    assert.deepEqual(dueSessionOf(p, 3), { groupId: B, weekNumber: 3, how: "visiting" });
    assert.equal(dueSessionOf(p, 2).groupId, A);
    assert.equal(dueSessionOf(p, 4).groupId, A);
  });

  test("somebody who said they will miss the week stays due at their own session, where their line is set", () => {
    const p = place("p1", { groupId: A });
    const registers = { [`${A} w02`]: finished({ p1: "excused" }, { excusedInAdvance: { p1: FINISHED } }) };
    assert.equal(dueSessionOf(p, 2).groupId, A);
    assert.equal(weekLineOf(p, 2, readsFor("p1", registers)).kind, "missed");
    assert.equal(weekLineOf(p, 2, readsFor("p1", registers)).status, "excused");
  });

  test("a place in no group is due nowhere", () => {
    assert.equal(dueSessionOf(place("p1", { groupId: null }), 1), null);
  });

  test("the answer does not depend on the clock: the same before and after the session starts", () => {
    const p = place("p1", { groupId: A, visits: [{ weekNumber: 2, groupId: B, arrangedByUid: "staff", arrangedAt: null }] });
    mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-12T12:00:00Z") });
    const before = [dueSessionOf(p, 2), rosterOf([p], { groupId: B, weekNumber: 2 })];
    mock.timers.setTime(new Date("2026-10-13T19:00:00Z").getTime());
    const after = [dueSessionOf(p, 2), rosterOf([p], { groupId: B, weekNumber: 2 })];
    mock.timers.reset();
    assert.deepEqual(after, before);
  });
});

describe("2. a session's roster: everybody due at it, and underneath its own people due elsewhere", () => {
  const home = place("h1", { groupId: B });
  const swappedIn = place("v1", { groupId: A, visits: [{ weekNumber: 3, groupId: B, arrangedByUid: "staff", arrangedAt: null }] });
  const swappedAway = place("h2", { groupId: B, visits: [{ weekNumber: 3, groupId: C, arrangedByUid: "staff", arrangedAt: null }] });
  const movedIn = place("m1", { groupId: B, groupsByWeek: [{ groupId: A, fromWeek: 1 }, { groupId: B, fromWeek: 3 }] });
  const movedOut = place("m2", { groupId: C, groupsByWeek: [{ groupId: B, fromWeek: 1 }, { groupId: C, fromWeek: 3 }] });
  const all = [home, swappedIn, swappedAway, movedIn, movedOut];

  test("week 3 of Group B: its own people, the person swapping in, the person who moved in from week 3; the person away underneath with where", () => {
    assert.deepEqual(rosterOf(all, { groupId: B, weekNumber: 3 }), {
      due: [
        { uid: "h1", how: "own" },
        { uid: "v1", how: "visiting" },
        { uid: "m1", how: "moved-in" },
      ],
      away: [{ uid: "h2", atGroupId: C }],
    });
  });

  test("week 2 of Group B: the person who moved out from week 3 is still due there, the mover in not yet", () => {
    assert.deepEqual(rosterOf(all, { groupId: B, weekNumber: 2 }).due.map((each) => each.uid).sort(), ["h1", "h2", "m2"]);
  });

  test("somebody not yet joined, or no longer active, is on no roster", () => {
    const late = place("l1", { groupId: B, joinedWeekNumber: 4 });
    const left = place("w1", { groupId: B, status: "withdrawn" });
    assert.deepEqual(peopleDueAt([late, left], { groupId: B, weekNumber: 3 }), []);
    assert.deepEqual(peopleDueAt([late, left], { groupId: B, weekNumber: 4 }), ["l1"]);
  });

  test("the visits a register sees: coming in from another group, and away at another group's session", () => {
    assert.deepEqual(visitsAt(swappedIn, B), { into: [{ weekNumber: 3, fromGroupId: A }], away: [] });
    assert.deepEqual(visitsAt(swappedAway, B), { into: [], away: [{ weekNumber: 3, atGroupId: C }] });
    assert.deepEqual(visitsAt(home, B), { into: [], away: [] });
  });
});

describe("3. one line a week, written at the session they were due at", () => {
  test("the line is read off the due session's register alone: a mark left on another group's register that week is read by nobody", () => {
    const p = place("p1", { groupId: A, visits: [{ weekNumber: 2, groupId: B, arrangedByUid: "staff", arrangedAt: null }] });
    const registers = {
      [`${A} w02`]: finished({ p1: "absent" }),
      [`${B} w02`]: finished({ p1: "late" }),
    };
    const week2 = weekLineOf(p, 2, readsFor("p1", registers));
    assert.equal(week2.groupId, B);
    assert.equal(week2.kind, "in-room");
    assert.equal(week2.status, "late");
  });

  test("online counts as online, wherever it happened", () => {
    const p = place("p1", { groupId: A });
    const registers = { [`${A} w01`]: finished({ p1: "present" }, { online: { p1: true } }) };
    assert.equal(weekLineOf(p, 1, readsFor("p1", registers)).kind, "online");
  });

  test("every session they were due at, in the schedule's order, one line each", () => {
    const p = place("p1", { groupId: A, visits: [{ weekNumber: 4, groupId: C, arrangedByUid: "staff", arrangedAt: null }] });
    const lines = linesOf(p, readsFor("p1", {}));
    assert.deepEqual(lines.map((each) => `${each.weekNumber} ${each.groupId}`), ["1 group-a", "2 group-a", "3 group-a", "4 group-c", "5 group-a", "6 group-a"]);
  });
});

describe("4. somebody who turned up: a visit written for the week puts them on the host's roster", () => {
  test("whenever the visit was written, the host's session is the one they are due at that week", () => {
    const p = place("p1", { groupId: A, visits: [{ weekNumber: 2, groupId: B, arrangedByUid: "a-facilitator", arrangedAt: new Date("2026-10-13T19:00:00Z") }] });
    assert.equal(isDueAt(p, { groupId: B, weekNumber: 2 }), true);
    assert.equal(isDueAt(p, { groupId: A, weekNumber: 2 }), false);
  });
});

describe("5. a move changes the group from a week onwards; earlier weeks stay the old group's", () => {
  test("weeks before the move read the old group's registers, from the move the new group's", () => {
    const p = place("p1", { groupId: B, groupsByWeek: [{ groupId: A, fromWeek: 1 }, { groupId: B, fromWeek: 3 }] });
    const registers = {
      [`${A} w01`]: finished({ p1: "present" }),
      [`${A} w02`]: finished({ p1: "late" }),
      [`${B} w01`]: finished({}),
      [`${B} w03`]: finished({ p1: "left-early" }),
    };
    const reads = readsFor("p1", registers);
    assert.deepEqual([1, 2, 3].map((week) => `${weekLineOf(p, week, reads).groupId} ${weekLineOf(p, week, reads).status}`), ["group-a present", "group-a late", "group-b left-early"]);
  });

  test("a plain move (no record) reads the group they are in now for every week, as stored", () => {
    const p = place("p1", { groupId: B });
    const registers = { [`${A} w01`]: finished({ p1: "present" }), [`${B} w01`]: finished({}) };
    const week1 = weekLineOf(p, 1, readsFor("p1", registers));
    assert.equal(week1.groupId, B);
    assert.equal(week1.kind, "missed", "no line on a finished register of the group they are in now: read as stored");
  });
});

describe("6. after an absence: a visit to a later session that week makes it the week's session", () => {
  test("the first register keeps its line, which counts nowhere; the week follows the later session", () => {
    const p = place("p1", { groupId: A, visits: [{ weekNumber: 2, groupId: C, arrangedByUid: "p1", arrangedAt: null }] });
    const registers = { [`${A} w02`]: finished({ p1: "absent" }), [`${C} w02`]: finished({ p1: "present" }) };
    const week2 = weekLineOf(p, 2, readsFor("p1", registers));
    assert.equal(week2.groupId, C);
    assert.equal(week2.kind, "in-room");
    const rollup = rollupOfLines(linesOf(p, readsFor("p1", registers)), FINISHED);
    assert.equal(rollup.absent, 0);
    assert.equal(rollup.attendedInFull, 1);
  });
});

describe("7. a session that did not happen counts against nobody", () => {
  test("held false on the register: not held, and counted nowhere", () => {
    const p = place("p1", { groupId: A });
    const registers = { [`${A} w01`]: finished({ p1: "absent" }, { held: false }) };
    assert.equal(weekLineOf(p, 1, readsFor("p1", registers)).kind, "not-held");
    assert.equal(rollupOfLines(linesOf(p, readsFor("p1", registers)), FINISHED).sessionsHeld, 0);
  });

  test("a session called off through Change a session: not held, register or none", () => {
    const p = place("p1", { groupId: A });
    const cancelled = { ...readsFor("p1", {}), sessionsOf: (id) => (sessionsOf(id) ?? []).map((session) => (session.weekNumber === 2 ? { ...session, cancelled: true } : session)) };
    assert.equal(weekLineOf(p, 2, cancelled).kind, "not-held");
    const withRegister = { ...readsFor("p1", { [`${A} w02`]: finished({ p1: "present" }) }), sessionsOf: cancelled.sessionsOf };
    assert.equal(weekLineOf(p, 2, withRegister).kind, "not-held");
  });
});

describe("8. places at a session: the group's places, less the people due there that week", () => {
  const group = (capacity) => ({ id: B, capacity });
  const own = [place("b1", { groupId: B }), place("b2", { groupId: B })];

  test("a visit in takes a place for its week alone", () => {
    const visitor = place("v1", { groupId: A, visits: [{ weekNumber: 2, groupId: B, arrangedByUid: "staff", arrangedAt: null }] });
    assert.equal(placesLeft(group(4), [...own, visitor], 2), 1);
    assert.equal(placesLeft(group(4), [...own, visitor], 3), 2);
  });

  test("a visit out gives a place back for its week alone", () => {
    const away = place("b3", { groupId: B, visits: [{ weekNumber: 2, groupId: C, arrangedByUid: "staff", arrangedAt: null }] });
    assert.equal(placesLeft(group(4), [...own, away], 2), 2);
    assert.equal(placesLeft(group(4), [...own, away], 3), 1);
  });

  test("a move from a week takes a place from that week on", () => {
    const mover = place("m1", { groupId: B, groupsByWeek: [{ groupId: A, fromWeek: 1 }, { groupId: B, fromWeek: 3 }] });
    assert.equal(placesLeft(group(4), [...own, mover], 2), 2);
    assert.equal(placesLeft(group(4), [...own, mover], 3), 1);
  });

  test("a full group has none left, an over-full one below none, and no limit is null", () => {
    assert.equal(placesLeft(group(2), own, 1), 0);
    assert.equal(placesLeft(group(1), own, 1), -1);
    assert.equal(placesLeft(group(null), own, 1), null);
  });
});

// ===========================================================================
// The table: the one line a person a week, and what it counts as
// ===========================================================================

describe("the table, row by row", () => {
  const reading = (over) => ({ sessionKey: "w02", weekNumber: 2, occurrence: 1, held: true, pushedAt: FINISHED, status: null, ...over });

  test("in the room: present, late or left early, not online", () => {
    for (const status of ["present", "late", "left-early"]) {
      assert.equal(lineOfRegister(reading({ status }), 1).kind, "in-room", status);
      assert.equal(lineOfRegister(reading({ status, online: false }), 1).kind, "in-room", status);
    }
  });

  test("online: the same, recorded online", () => {
    for (const status of ["present", "late", "left-early"]) assert.equal(lineOfRegister(reading({ status, online: true }), 1).kind, "online", status);
  });

  test("missed: absent, excused, or no line on a finished register of a session held; online beside a miss is no online", () => {
    for (const status of ["absent", "excused", null]) assert.equal(lineOfRegister(reading({ status }), 1).kind, "missed", String(status));
    assert.equal(lineOfRegister(reading({ status: "absent", online: true }), 1).kind, "missed");
  });

  test("not held: the register says the session did not happen", () => {
    assert.equal(lineOfRegister(reading({ held: false, status: "present" }), 1).kind, "not-held");
    assert.equal(lineOfRegister(reading({ held: false, pushedAt: null }), 1).kind, "not-held");
  });

  test("waiting: the register is not finished, or nobody has opened it", () => {
    assert.equal(lineOfRegister(reading({ pushedAt: null, status: "present" }), 1).kind, "waiting");
    const p = place("p1", { groupId: A });
    assert.equal(weekLineOf(p, 2, readsFor("p1", {})).kind, "waiting");
  });

  test("before they joined: nothing", () => {
    assert.equal(lineOfRegister(reading({ status: "present" }), 3).kind, "before-joined");
    const p = place("p1", { groupId: A, joinedWeekNumber: 3 });
    assert.equal(weekLineOf(p, 2, readsFor("p1", { [`${A} w02`]: finished({}) })).kind, "before-joined");
  });

  test("a week with no session: nothing (a group that no longer meets too)", () => {
    const p = place("p1", { groupId: A });
    assert.equal(weekLineOf(p, 7, readsFor("p1", {})).kind, "no-session");
    const gone = { ...readsFor("p1", {}), sessionsOf: () => null };
    assert.equal(weekLineOf(p, 2, gone).kind, "no-session");
  });

  test("the figures: only in the room, online and missed count, each kept by its mark", () => {
    const lines = [
      { kind: "in-room", status: "present", weekNumber: 1, occurrence: 1, sessionKey: "w01" },
      { kind: "online", status: "late", weekNumber: 2, occurrence: 1, sessionKey: "w02" },
      { kind: "missed", status: "excused", weekNumber: 3, occurrence: 1, sessionKey: "w03" },
      { kind: "missed", status: null, weekNumber: 4, occurrence: 1, sessionKey: "w04" },
      { kind: "not-held", status: "present", weekNumber: 5, occurrence: 1, sessionKey: "w05" },
      { kind: "waiting", status: "present", weekNumber: 6, occurrence: 1, sessionKey: "w06" },
      { kind: "before-joined", status: "present", weekNumber: 0, occurrence: 1, sessionKey: "w00" },
    ];
    const rollup = rollupOfLines(lines, FINISHED);
    assert.deepEqual(
      { ...rollup, lastComputedAt: null },
      { sessionsHeld: 4, attendedInFull: 1, late: 1, leftEarly: 0, absent: 1, excused: 1, online: 1, lastPushedSessionKey: "w04", lastComputedAt: null },
    );
  });
});

// ===========================================================================
// A week with no session
// ===========================================================================

describe("a week with no session", () => {
  test("one helper reads the mark: absent or anything else is a week with its session", () => {
    assert.equal(weekHasSession({ kind: "week", weekNumber: 1, weekId: "w01" }), true);
    assert.equal(weekHasSession({ kind: "week", weekNumber: 1, weekId: "w01", sessions: "none" }), false);
    assert.equal(weekHasSession({ sessions: "weekly" }), true);
  });

  test("resolveSessions skips it: no session, so no register; the weeks after keep their dates", () => {
    const marked = resolveSessions(runOf(plan(6, { 3: "none" })), GROUPS[A]);
    const plain = resolveSessions(runOf(plan(6)), GROUPS[A]);
    assert.deepEqual(marked.map((session) => session.weekNumber), [1, 2, 4, 5, 6]);
    assert.deepEqual(
      marked.map((session) => session.dateKey),
      plain.filter((session) => session.weekNumber !== 3).map((session) => session.dateKey),
    );
  });

  test("no line and nothing counted for anybody; places and rosters are unchanged for the weeks that meet", () => {
    const sessions = { [A]: resolveSessions(runOf(plan(6, { 3: "none" })), GROUPS[A]) };
    const p = place("p1", { groupId: A });
    const reads = { sessionsOf: (id) => sessions[id] ?? null, registerOf: () => ({ held: true, pushedAt: FINISHED, status: "present" }) };
    assert.equal(weekLineOf(p, 3, reads).kind, "no-session");
    const lines = linesOf(p, reads);
    assert.deepEqual(lines.map((each) => each.weekNumber), [1, 2, 4, 5, 6]);
    assert.equal(rollupOfLines(lines, FINISHED).sessionsHeld, 5);
    assert.deepEqual(dueSessionsOf(p, reads.sessionsOf).map((each) => each.session.weekNumber), [1, 2, 4, 5, 6]);
  });
});
