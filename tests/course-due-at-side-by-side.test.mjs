/**
 * Today's rollup and the one line a week, side by side, over every shape a
 * course's registers hold today.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What it proves
 *
 * The attendance figures on a place (`courseEnrolments.attendance`) are now
 * worked out by the one line a person has for a week
 * (`src/lib/courses/dueAt/line.ts`), read off the register of the session
 * they were due at (`src/lib/courses/dueAt/rule.ts`). This file holds that
 * every course stored today reads exactly as it did: what each person's
 * weeks count as, week by week, and the figures as a whole.
 *
 * TODAY'S READING is kept here as it stood before the line function, as the
 * reference: the rollup's arithmetic (`recomputeRollup`, restated below line
 * for line) over the facts the mirror built for one person (each session of
 * `sessionsWithGroup` for somebody whose weeks differ, every session of the
 * group they are in now for anybody else; a session with no register
 * skipped; a session called off read as not held). Three things are then
 * held to it, for every person in the fixture:
 *
 *  1. week by week, what the one line counts as (`weekLineOf`);
 *  2. the figures added up from every line (`linesOf`, `rollupOfLines`), and
 *     the rollup the mirror now hands the push (`recomputeRollup`);
 *  3. the rollup the mirror itself writes (`readMirrorPlan`), run against an
 *     in-memory store.
 *
 * ## The shapes
 *
 * A plain member with every mark; a one-week visit, marked by the host, with
 * a stale mark on their own register; a visit the host finished without
 * marking; a move from a week; a plain move (no record, earlier lines left on
 * the old group's registers); somebody who joined late; somebody placed after
 * week 1's session with week 1 as their joined week; a session that did not
 * happen and one called off; excused weeks; a register nobody finished; a
 * session nobody opened a register for; a finished register with no line for
 * somebody; a facilitator holding a place; somebody who left, somebody taken
 * off, somebody put back; two moves and a move back; a visit then a move.
 *
 * Two of these are read wrongly today, and the line reads the STORED records
 * exactly as today does; what is written from now on is another step's:
 * a plain move after marked weeks counts the new group's finished registers
 * of those weeks as absences, and somebody placed after week 1's session
 * with week 1 as their joined week is counted absent for it.
 *
 * ## The one figure that changes, on purpose
 *
 * The figures written INSIDE the save that arranges a visit were rebuilt from
 * the place as it was about to be written, with the new visit put last. When
 * a visit for an earlier week was arranged while a later one already stood,
 * today's reading went through the weeks out of order and read some of them
 * twice. The rule asks week by week and counts each week once, and the save
 * now puts its visits in week order before anything counts from them. The
 * last block below pins both numbers. Nothing stored is ever out of order
 * (the normaliser sorts a place's visits), so no figure worked out from a
 * stored place changes.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const { normalizeCourseEnrolment } = await loadTs("lib/firestore/courseEnrolments.ts");
const { normalizeCourseRun } = await loadTs("lib/firestore/courses.ts");
const { normalizeCourseGroup } = await loadTs("lib/firestore/courseGroups.ts");
const { attendanceDocId } = await loadTs("lib/firestore/courseAttendance.ts");
const { resolveSessions } = await loadTs("lib/courses/sessions.ts");
const { differsByWeek, sessionsWithGroup } = await loadTs("lib/courses/groupsByWeek.ts");
const { recomputeRollup } = await loadTs("lib/courses/attendanceRollup.ts");
const { readMirrorPlan } = await loadTs("lib/courses/attendanceMirror.ts");
const { weekLineOf, linesOf, rollupOfLines } = await loadTs("lib/courses/dueAt/line.ts");

const RUN = "run-x";
const A = "group-a";
const B = "group-b";
const C = "group-c";
const WEEKS = [1, 2, 3, 4, 5, 6];
const NOW = new Date("2026-12-01T12:00:00Z");
const PUSHED = new Date("2026-10-30T20:00:00Z");

// ===========================================================================
// Today's reading, as it stood before the line function
// ===========================================================================

const EMPTY = { sessionsHeld: 0, attendedInFull: 0, late: 0, leftEarly: 0, absent: 0, excused: 0, online: 0, lastPushedSessionKey: null, lastComputedAt: null };
const cameBy = (status) => status === "present" || status === "late" || status === "left-early";

/** The rollup's arithmetic as it stood (`recomputeRollup` before the line function), line for line. */
function todaysRecompute(registers, input) {
  const joined = Number.isFinite(input.joinedWeekNumber) ? Math.max(1, Math.floor(input.joinedWeekNumber)) : 1;
  const counted = registers
    .filter((r) => r.pushedAt !== null && r.held && r.weekNumber >= joined)
    .sort((a, b) => a.weekNumber - b.weekNumber || a.occurrence - b.occurrence);
  const rollup = { ...EMPTY, lastComputedAt: input.now };
  for (const register of counted) {
    rollup.sessionsHeld += 1;
    if (register.online === true && cameBy(register.status)) rollup.online += 1;
    switch (register.status) {
      case "present":
        rollup.attendedInFull += 1;
        break;
      case "late":
        rollup.late += 1;
        break;
      case "left-early":
        rollup.leftEarly += 1;
        break;
      case "excused":
        rollup.excused += 1;
        break;
      case "absent":
      default:
        rollup.absent += 1;
        break;
    }
  }
  const last = counted[counted.length - 1];
  rollup.lastPushedSessionKey = last ? last.sessionKey : null;
  return rollup;
}

/** The facts the mirror built for one person, as it stood: the sessions it read, and each register as it read it. */
function todaysFacts(place, world) {
  const weeks = differsByWeek(place)
    ? sessionsWithGroup(place, world.sessionsOf)
    : (world.sessionsOf(place.groupId) ?? []).map((session) => ({ groupId: place.groupId, session }));
  const facts = [];
  for (const { groupId, session } of weeks) {
    const stored = world.registers.get(attendanceDocId(RUN, groupId, session.weekNumber, session.occurrence));
    if (!stored) continue;
    facts.push({
      sessionKey: session.sessionKey,
      weekNumber: session.weekNumber,
      occurrence: session.occurrence,
      held: !session.cancelled && (stored.held ?? true),
      pushedAt: stored.pushedAt ?? null,
      status: stored.records[place.uid] ?? null,
      online: stored.online?.[place.uid] === true,
    });
  }
  return facts;
}

/** Which of the figures one session moves, or "nothing". */
function countedAs(rollup) {
  const moved = Object.entries(rollup).filter(([key, value]) => typeof value === "number" && value > 0 && key !== "sessionsHeld").map(([key]) => key);
  return rollup.sessionsHeld === 0 ? "nothing" : moved.sort().join("+");
}
const strip = (rollup) => ({ ...rollup, lastComputedAt: null });

// ===========================================================================
// The fixture
// ===========================================================================

function runOf() {
  return normalizeCourseRun(RUN, {
    courseId: "course-x",
    courseTitle: "A course",
    label: "A term",
    status: "running",
    enrolMode: "admissions",
    startDate: "2026-10-05",
    weekPlan: WEEKS.map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
    archived: false,
  });
}

const GROUP_DATA = {
  [A]: { weekday: 1, name: "Group A" },
  [B]: { weekday: 2, name: "Group B" },
  [C]: { weekday: 3, name: "Group C" },
};
const groupData = (id) => ({
  runId: RUN,
  courseId: "course-x",
  name: GROUP_DATA[id].name,
  facilitatorUids: [],
  capacity: 8,
  memberCount: 0,
  archived: false,
  session: { weekday: GROUP_DATA[id].weekday, startTimeLocal: "18:00", durationMinutes: 120, location: "", meetingUrl: null, notes: "" },
  sessionOverrides: {},
  sessionModes: {},
});

/** Group B's week 5 session was called off through Change a session. */
function sessionsFor(run, groupId) {
  const resolved = resolveSessions(run, normalizeCourseGroup(groupId, groupData(groupId)));
  return groupId === B ? resolved.map((session) => (session.weekNumber === 5 ? { ...session, cancelled: true } : session)) : resolved;
}

/** Each stored place, as the routes leave one. */
const PLACES = {
  // Every mark, online once, an excused week; Group A's week 2 did not happen and week 6 is not finished.
  plain: { groupId: A },
  // Week 3 at Group B's session, marked late there; a stale absent left on Group A's week 3.
  visited: { groupId: A, visits: [{ weekNumber: 3, groupId: B, arrangedByUid: "staff", arrangedAt: PUSHED }] },
  // Week 4 at Group B's session, which finished without marking them.
  visitUnmarked: { groupId: A, visits: [{ weekNumber: 4, groupId: B, arrangedByUid: "staff", arrangedAt: PUSHED }] },
  // Moved from Group A to Group B from week 3, with the record.
  movedFromWeek: { groupId: B, groupsByWeek: [{ groupId: A, fromWeek: 1 }, { groupId: B, fromWeek: 3 }] },
  // Moved from Group A to Group B with no record after weeks 1 and 2 were marked on Group A's.
  plainMove: { groupId: B },
  // Joined at week 3.
  lateJoiner: { groupId: A, joinedWeekNumber: 3 },
  // Placed after week 1's session, with week 1 as the joined week.
  placedAfterWeekOne: { groupId: C },
  // A facilitator who holds a place in Group C.
  facilitatorWithPlace: { groupId: C, role: "facilitator" },
  // Left after week 2.
  left: { groupId: A, status: "withdrawn" },
  // Taken off after week 3.
  takenOff: { groupId: B, status: "removed" },
  // Put back at week 4 after leaving.
  putBack: { groupId: A, joinedWeekNumber: 4 },
  // Group A, then Group B from week 3, then Group A again from week 5.
  movedAndBack: { groupId: A, groupsByWeek: [{ groupId: A, fromWeek: 1 }, { groupId: B, fromWeek: 3 }, { groupId: A, fromWeek: 5 }] },
  // Week 2 at Group B's session, then moved to Group C from week 4.
  visitThenMove: { groupId: C, groupsByWeek: [{ groupId: A, fromWeek: 1 }, { groupId: C, fromWeek: 4 }], visits: [{ weekNumber: 2, groupId: B, arrangedByUid: "staff", arrangedAt: PUSHED }] },
};

/** The registers, by group and week: `{ records, online?, held?, pushedAt? }`; a week left out has no register. */
const REGISTERS = {
  [A]: {
    1: { records: { plain: "present", visited: "present", visitUnmarked: "late", movedFromWeek: "present", plainMove: "excused", left: "present", putBack: "present", movedAndBack: "absent", visitThenMove: "present" } },
    2: { records: { plain: "absent", visited: "present", movedFromWeek: "late" }, held: false },
    3: { records: { plain: "late", visited: "absent", visitUnmarked: "present", lateJoiner: "present", putBack: "late" } },
    4: { records: { plain: "left-early", visitUnmarked: "absent", lateJoiner: "excused", putBack: "present" }, online: { plain: true, putBack: true } },
    5: { records: { plain: "excused", visited: "present", lateJoiner: "present", movedAndBack: "late", putBack: "absent" } },
    6: { records: { plain: "present", visited: "late", lateJoiner: "present" }, pushedAt: null },
  },
  [B]: {
    1: { records: { takenOff: "present" } },
    2: { records: { takenOff: "absent", visitThenMove: "late" }, online: { visitThenMove: true } },
    3: { records: { visited: "late", movedFromWeek: "present", takenOff: "present", movedAndBack: "present", plainMove: "present" } },
    4: { records: { movedFromWeek: "absent", movedAndBack: "left-early" } },
    5: { records: { movedFromWeek: "present" } },
  },
  [C]: {
    1: { records: { facilitatorWithPlace: "present" } },
    2: { records: { placedAfterWeekOne: "present", facilitatorWithPlace: "late" } },
    3: { records: { placedAfterWeekOne: "absent", facilitatorWithPlace: "present" }, online: { placedAfterWeekOne: true } },
    4: { records: { placedAfterWeekOne: "present", visitThenMove: "present" } },
    5: { records: { visitThenMove: "excused", placedAfterWeekOne: "present" }, pushedAt: null },
  },
};

function makeWorld() {
  const run = runOf();
  const sessions = new Map([A, B, C].map((id) => [id, sessionsFor(run, id)]));
  const registers = new Map();
  for (const [groupId, weeks] of Object.entries(REGISTERS)) {
    for (const [week, doc] of Object.entries(weeks)) {
      const weekNumber = Number(week);
      registers.set(attendanceDocId(RUN, groupId, weekNumber, 1), {
        runId: RUN,
        groupId,
        weekNumber,
        occurrence: 1,
        records: doc.records,
        online: doc.online ?? {},
        held: doc.held ?? true,
        pushedAt: doc.pushedAt === undefined ? PUSHED : doc.pushedAt,
      });
    }
  }
  const places = Object.fromEntries(
    Object.entries(PLACES).map(([uid, data]) => [
      uid,
      { uid, data: { runId: RUN, uid, status: "active", role: "learner", joinedWeekNumber: 1, ...data } },
    ]),
  );
  for (const each of Object.values(places)) each.place = normalizeCourseEnrolment(`${RUN}__${each.uid}`, each.data);
  return {
    run,
    registers,
    places,
    sessionsOf: (id) => sessions.get(id) ?? null,
    reads(uid) {
      return {
        sessionsOf: (id) => sessions.get(id) ?? null,
        registerOf: (groupId, session) => {
          const stored = registers.get(attendanceDocId(RUN, groupId, session.weekNumber, session.occurrence));
          return stored ? { held: stored.held, pushedAt: stored.pushedAt, status: stored.records[uid] ?? null, online: stored.online[uid] === true } : null;
        },
      };
    },
  };
}

/** An in-memory store the mirror reads in a transaction: addressed reads only. */
function memoryStore(world) {
  const docs = new Map();
  for (const [id, doc] of world.registers) docs.set(`courseAttendance/${id}`, doc);
  for (const id of [A, B, C]) docs.set(`courseGroups/${id}`, groupData(id));
  for (const each of Object.values(world.places)) docs.set(`courseEnrolments/${RUN}__${each.uid}`, each.data);
  const db = { collection: (name) => ({ doc: (id) => ({ id, path: `${name}/${id}` }) }) };
  const tx = {
    getAll: async (...refs) => refs.map((ref) => ({ id: ref.id, ref, exists: docs.has(ref.path), data: () => docs.get(ref.path) })),
  };
  return { db, tx };
}

// ===========================================================================
// Side by side
// ===========================================================================

describe("today's rollup and the one line a week, side by side", () => {
  const world = makeWorld();
  const people = Object.values(world.places);

  test("the fixture holds every shape: a visit, a move from a week, a plain move, a late joiner, not held, called off, excused, unfinished, unopened, no line, a facilitator, left, taken off, put back", () => {
    const place = (uid) => world.places[uid].place;
    assert.equal(place("visited").visits.length, 1);
    assert.equal(place("movedFromWeek").groupsByWeek.length, 2);
    assert.equal(place("plainMove").groupsByWeek, undefined);
    assert.equal(place("lateJoiner").joinedWeekNumber, 3);
    assert.equal(place("facilitatorWithPlace").role, "facilitator");
    assert.deepEqual(["left", "takenOff"].map((uid) => place(uid).status), ["withdrawn", "removed"]);
    assert.equal(world.registers.get(attendanceDocId(RUN, A, 2, 1)).held, false);
    assert.equal(world.sessionsOf(B).find((session) => session.weekNumber === 5).cancelled, true);
    assert.equal(world.registers.get(attendanceDocId(RUN, A, 6, 1)).pushedAt, null);
    assert.equal(world.registers.has(attendanceDocId(RUN, B, 6, 1)), false);
  });

  test("week by week, what each person's line counts as is what today's rollup counted that session as", () => {
    for (const { uid, place } of people) {
      const today = new Map(
        todaysFacts(place, world).map((fact) => [fact.weekNumber, countedAs(todaysRecompute([fact], { joinedWeekNumber: place.joinedWeekNumber, now: NOW }))]),
      );
      for (const week of WEEKS) {
        const line = weekLineOf(place, week, world.reads(uid));
        assert.equal(countedAs(rollupOfLines([line], NOW)), today.get(week) ?? "nothing", `${uid}, week ${week}: the line says ${line.kind} (${line.groupId})`);
      }
    }
  });

  test("the figures: every line added up, and the rollup the mirror hands the push, are today's", () => {
    for (const { uid, place } of people) {
      const input = { joinedWeekNumber: place.joinedWeekNumber, now: NOW };
      const today = todaysRecompute(todaysFacts(place, world), input);
      assert.deepEqual(strip(rollupOfLines(linesOf(place, world.reads(uid)), NOW)), strip(today), `${uid}: the lines`);
      assert.deepEqual(strip(recomputeRollup(todaysFacts(place, world), input)), strip(today), `${uid}: recomputeRollup`);
    }
  });

  test("the rollup the mirror writes on each place is today's", async () => {
    const { db, tx } = memoryStore(world);
    for (const { uid, place } of people) {
      if (!place.groupId) continue;
      const plan = await readMirrorPlan(tx, db, {
        runId: RUN,
        run: world.run,
        groupId: place.groupId,
        sessions: world.sessionsOf(place.groupId),
        members: [{ uid, joinedWeekNumber: place.joinedWeekNumber }],
        now: NOW,
      });
      assert.equal(plan.writes.length, 1, uid);
      assert.deepEqual(strip(plan.writes[0].rollup), strip(todaysRecompute(todaysFacts(place, world), { joinedWeekNumber: place.joinedWeekNumber, now: NOW })), `${uid}: the mirror`);
    }
  });

  test("the two shapes read wrongly today are read exactly as today: a plain move's earlier weeks, and week 1 of somebody placed after it", () => {
    const plainMove = world.places.plainMove;
    const weeks12 = [1, 2].map((week) => weekLineOf(plainMove.place, week, world.reads("plainMove")));
    assert.deepEqual(weeks12.map((each) => `${each.groupId} ${each.kind}`), [`${B} missed`, `${B} missed`], "Group B's finished weeks 1 and 2 with no line, as stored");
    const placed = world.places.placedAfterWeekOne;
    const week1 = weekLineOf(placed.place, 1, world.reads("placedAfterWeekOne"));
    assert.equal(week1.kind, "missed", "counted absent for week 1, as stored");
  });

  test("a group meeting twice a week (which no group does today): both sessions are lines, as the rollup counted both", () => {
    const run = world.run;
    const twice = { ...normalizeCourseGroup(A, groupData(A)), extraSession: { weekday: 4, startTimeLocal: "18:00", durationMinutes: 60, location: "", meetingUrl: null, notes: "" } };
    const sessions = resolveSessions(run, twice);
    assert.equal(sessions.filter((session) => session.weekNumber === 1).length, 2);
    const place = normalizeCourseEnrolment(`${RUN}__p`, { runId: RUN, uid: "p", status: "active", role: "learner", joinedWeekNumber: 1, groupId: A });
    const stored = new Map(sessions.map((session) => [session.sessionKey, { held: true, pushedAt: PUSHED, status: session.occurrence === 2 ? "absent" : "present", online: false }]));
    const reads = { sessionsOf: (id) => (id === A ? sessions : null), registerOf: (_, session) => stored.get(session.sessionKey) ?? null };
    const facts = sessions.map((session) => ({ sessionKey: session.sessionKey, weekNumber: session.weekNumber, occurrence: session.occurrence, ...stored.get(session.sessionKey) }));
    assert.deepEqual(strip(rollupOfLines(linesOf(place, reads), NOW)), strip(todaysRecompute(facts, { joinedWeekNumber: 1, now: NOW })));
    assert.equal(weekLineOf(place, 2, reads, 2).status, "absent");
  });
});

describe("the one figure that changes: a place read with its visits out of week order counts each week once", () => {
  /**
   * In Group A, with a visit to Group B in week 4 standing and a visit to
   * Group C in week 2 arranged after it, as the save once built the place
   * (the new visit last). Every register of every group is finished; Group
   * A's registers of weeks 2 and 4 say absent (they were elsewhere), every
   * other line says present.
   */
  const run = runOf();
  const sessions = new Map([A, B, C].map((id) => [id, sessionsFor(run, id)]));
  const unsorted = {
    ...normalizeCourseEnrolment(`${RUN}__p`, { runId: RUN, uid: "p", status: "active", role: "learner", joinedWeekNumber: 1, groupId: A }),
    visits: [
      { weekNumber: 4, groupId: B, arrangedByUid: "staff", arrangedAt: PUSHED },
      { weekNumber: 2, groupId: C, arrangedByUid: "staff", arrangedAt: PUSHED },
    ],
  };
  const registers = new Map();
  for (const groupId of [A, B, C]) {
    for (const week of WEEKS) {
      const absent = groupId === A && (week === 2 || week === 4);
      registers.set(attendanceDocId(RUN, groupId, week, 1), { runId: RUN, groupId, weekNumber: week, occurrence: 1, records: { p: absent ? "absent" : "present" }, online: {}, held: true, pushedAt: PUSHED });
    }
  }
  const world = { sessionsOf: (id) => sessions.get(id) ?? null, registers };
  const figures = (rollup) => ({ sessionsHeld: rollup.sessionsHeld, attendedInFull: rollup.attendedInFull, absent: rollup.absent });

  test("today's reading read weeks 2, 3 and 4 twice (nine sessions in a six-week run); the rule counts each of the six weeks once, at the session they were due at", async () => {
    assert.deepEqual(figures(todaysRecompute(todaysFacts(unsorted, world), { joinedWeekNumber: 1, now: NOW })), { sessionsHeld: 9, attendedInFull: 7, absent: 2 });
    const reads = {
      sessionsOf: world.sessionsOf,
      registerOf: (groupId, session) => {
        const stored = registers.get(attendanceDocId(RUN, groupId, session.weekNumber, session.occurrence));
        return stored ? { held: stored.held, pushedAt: stored.pushedAt, status: stored.records.p ?? null, online: false } : null;
      },
    };
    assert.deepEqual(figures(rollupOfLines(linesOf(unsorted, reads), NOW)), { sessionsHeld: 6, attendedInFull: 6, absent: 0 });
    // The mirror handed that place, as the save hands it the place it is writing.
    const docs = new Map([...registers].map(([id, doc]) => [`courseAttendance/${id}`, doc]));
    for (const id of [A, B, C]) docs.set(`courseGroups/${id}`, groupData(id));
    docs.set(`courseEnrolments/${RUN}__p`, { runId: RUN, uid: "p", status: "active", role: "learner", joinedWeekNumber: 1, groupId: A });
    const db = { collection: (name) => ({ doc: (id) => ({ id, path: `${name}/${id}` }) }) };
    const tx = { getAll: async (...refs) => refs.map((ref) => ({ id: ref.id, ref, exists: docs.has(ref.path), data: () => docs.get(ref.path) })) };
    const plan = await readMirrorPlan(tx, db, {
      runId: RUN,
      run,
      groupId: A,
      sessions: sessions.get(A),
      members: [{ uid: "p", joinedWeekNumber: 1 }],
      placesAfter: new Map([["p", unsorted]]),
      now: NOW,
    });
    assert.deepEqual(figures(plan.writes[0].rollup), { sessionsHeld: 6, attendedInFull: 6, absent: 0 });
  });

  test("with the visits in week order, as the save now builds the place and as every stored place is, today's reading and the rule agree", () => {
    const sorted = { ...unsorted, visits: [...unsorted.visits].sort((a, b) => a.weekNumber - b.weekNumber) };
    assert.deepEqual(figures(todaysRecompute(todaysFacts(sorted, world), { joinedWeekNumber: 1, now: NOW })), { sessionsHeld: 6, attendedInFull: 6, absent: 0 });
  });
});

// ===========================================================================
// ADDED: the two shapes as they are written from now on
// ===========================================================================

const { joinedWeekOnIntake } = await loadTs("lib/courses/joinedWeekOnIntake.ts");
const { recordAfterMove } = await loadTs("lib/courses/groupsByWeek.ts");
const { moveWeekOf } = await loadTs("lib/courses/staffMove/week.ts");

/**
 * The two shapes read wrongly above, as their writers now write them, read
 * by the same rule and by today's arithmetic over the same stored records:
 * somebody placed on an intake's course after their group's week 1 session
 * starts at week 2 (`joinedWeekOnIntake`, which every placer on an intake's
 * course asks), and a told place whose group has met is moved on the board
 * from the week the move rule gives (`moveWeekOf`), with a record of groups
 * by week (`recordAfterMove`, the one writer's), so the weeks marked on the
 * old group's registers stay there.
 */
describe("the two shapes as they are written from now on: read right, by the rule and by today's arithmetic alike", () => {
  const world = makeWorld();

  test("placed on an intake's course after Group C's week 1 session met: from week 2, and week 1 counts for nothing", () => {
    // Wed 7 Oct 2026 at 8pm in London: Group C met at 6pm.
    const firstWeek = joinedWeekOnIntake(world.run, normalizeCourseGroup(C, groupData(C)), new Date("2026-10-07T19:00:00Z"));
    assert.equal(firstWeek, 2);
    const written = normalizeCourseEnrolment(`${RUN}__placedAfterWeekOne`, { ...world.places.placedAfterWeekOne.data, joinedWeekNumber: firstWeek });
    const week1 = weekLineOf(written, 1, world.reads("placedAfterWeekOne"));
    assert.equal(countedAs(rollupOfLines([week1], NOW)), "nothing", `week 1 says ${week1.kind}`);
    const input = { joinedWeekNumber: firstWeek, now: NOW };
    const today = todaysRecompute(todaysFacts(written, world), input);
    assert.deepEqual(strip(rollupOfLines(linesOf(written, world.reads("placedAfterWeekOne")), NOW)), strip(today));
    const asStored = todaysRecompute(todaysFacts(world.places.placedAfterWeekOne.place, world), { joinedWeekNumber: 1, now: NOW });
    assert.equal(today.absent, asStored.absent - 1, "one absence fewer: the session that met before they were placed");
  });

  test("moved on the board from Group A to Group B after weeks 1 and 2 met: from week 3, and weeks 1 and 2 stay on Group A's registers", () => {
    // Wed 14 Oct 2026: Group A met on Mon 5 and Mon 12 Oct; Group B's week 3 is on Tue 20 Oct.
    const week = moveWeekOf({ oldSessions: world.sessionsOf(A), newSessions: world.sessionsOf(B), now: new Date("2026-10-14T12:00:00Z") });
    assert.equal(week.ok && week.weekNumber, 3);
    const record = recordAfterMove({ groupId: A }, B, 3);
    assert.deepEqual(record, [{ groupId: A, fromWeek: 1 }, { groupId: B, fromWeek: 3 }]);
    const written = normalizeCourseEnrolment(`${RUN}__plainMove`, { ...world.places.plainMove.data, groupsByWeek: record });
    const lines = [1, 2, 3].map((n) => weekLineOf(written, n, world.reads("plainMove")));
    assert.deepEqual(lines.map((line) => line.groupId), [A, A, B]);
    assert.deepEqual(lines.map((line) => countedAs(rollupOfLines([line], NOW))), ["excused", "nothing", "attendedInFull"]);
    const input = { joinedWeekNumber: 1, now: NOW };
    assert.deepEqual(strip(rollupOfLines(linesOf(written, world.reads("plainMove")), NOW)), strip(todaysRecompute(todaysFacts(written, world), input)));
  });
});
