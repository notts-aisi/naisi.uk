/**
 * THE READERS OF AN INTAKE'S CERTIFICATE RULE AND OF WHERE PEOPLE STAND
 * (`src/lib/courses/certificateRule/read.ts`), over the shared intake world
 * (`tests/lib/intakeHubWorld.mjs`: the Spring run an intake names, its two
 * groups and their people) with the rule saved through its one writer.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *
 *  1. The rule by its address; none for a run of a combined form, whatever
 *     it stores; none for a run with nothing saved. No standing for a run no
 *     intake names, even with an intake's rule stored on it, nor for a run
 *     being destroyed.
 *  2. Everybody taking part, during the course: each line from the register
 *     of the session they were due at, a session that did not happen counted
 *     as came and in person, a register not finished as still to come, a
 *     piece handed in counting, one asked for again with nothing new in not
 *     counting, one handed in late counting. Somebody who left, somebody
 *     taken off and somebody in no group are nobody's standing.
 *  3. At the end: meets and short, with what is short.
 *  4. A session that passed while its group was archived (it started at or
 *     after the group was last archived and before it was restored), with no
 *     register document, did not happen, and counts as came and in person. A
 *     register opened for it and never finished counts for nobody; a session
 *     before a second archive is owed as any session is; and a group whose
 *     archive time was never kept reads every unfinished register as still to
 *     come.
 *  5. One person's own standing is the same as their line of everybody's.
 *  6. A course that gives no certificate has no standing anywhere, and the
 *     readers answer nothing for a run of a combined form.
 *  7. Where presenting counts: each reader reads the presenting records and
 *     hands on the way chosen and the way recorded, never a line of why (the
 *     whole of each answer holds none); during the course nobody's state
 *     moves; the course is over only once the occasion's first date is, and
 *     then the rule is met only with a record; with presenting off, records
 *     stored on the run change nothing.
 *  8. A session that did not happen, in a group archived since: called off,
 *     or its register saying so, it keeps its line for somebody who moved
 *     out of that group, and counts as came and in person.
 *  9. Coursework asked for again, every kind, through the readers from
 *     stored rows: a written answer, a link box, a task closed with a link
 *     and one closed with an answer: asked for again with nothing back, it
 *     does not count and what is short names it; sent back after the ask, it
 *     counts. A task closed by a tick alone, with the key stored on it, is in
 *     neither the rule nor anybody's standing.
 *
 * Every person, group, title and time here is the shared world's or made up.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { FRIDAYS, intakeHubSeed, RUN, SPRING, THURSDAYS, TUESDAYS } from "./lib/intakeHubWorld.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

/** Fri 19 Feb 2027, noon in London: both groups have met twice, the last week is still to come. */
const MID = new Date("2027-02-19T12:00:00Z");
/** Fri 5 Mar 2027, noon: the run's last session (Thursdays', 4 Mar) is over. */
const END = new Date("2027-03-05T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: MID });

const w = await makeWeeksTabWorld("__certificateRuleRead");
const { world, loadTs } = w;
const read = await loadTs("lib/courses/certificateRule/read.ts");
const write = await loadTs("lib/courses/certificateRule/write.ts");
const { normalizeCourseRun, normalizeCourseWeek } = await loadTs("lib/firestore/courses.ts");

const at = (iso) => new Date(iso);
const p = (text) => ({ type: "p", runs: [{ text }] });
const TASK = "k1-chart";
const LINK = "k2-map";

/** The Spring run's plan: weeks 1, 2 and 4 taught, week 3 with no session. */
const PLAN = [1, 2, 3, 4].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}`, ...(n === 3 ? { sessions: "none" } : {}) }));

function weeks() {
  return {
    w01: {
      weekNumber: 1,
      title: "Canals",
      summary: "",
      published: true,
      blocks: [
        {
          id: "s1",
          type: "part",
          title: "Look at a canal",
          time: "",
          framing: [],
          blocks: [
            // Closed with a link: a task closed by a tick alone never counts (section 9).
            { id: TASK, type: "task", title: "Chart the canal", what: [p("Chart it.")], closes: "link", linkLabel: "Link to your chart", question: "", answerWords: null, driveOnly: false, minutes: null, countsForCertificate: true },
            { id: "k1-wa", type: "writtenAnswer", prompt: [p("Why here?")], boxes: [], guidance: [], words: null, due: "dayBefore" },
          ],
        },
      ],
    },
    w02: {
      weekNumber: 2,
      title: "Locks",
      summary: "",
      published: true,
      blocks: [{ id: "s2", type: "part", title: "Draw a lock", time: "", framing: [], blocks: [{ id: LINK, type: "linkBox", label: "Your canal map", hint: "", driveOnly: false, minutes: null, countsForCertificate: true }] }],
    },
  };
}

function registerOf(groupId, week, records, { pushed = true, held = true, online = {} } = {}) {
  return { runId: SPRING, groupId, weekNumber: week, occurrence: 1, records, online, held, pushedAt: pushed ? at("2027-02-20T09:00:00Z") : null, pushedByUid: "fern", participantNotes: {}, notes: "", markedByUid: "fern", updatedAt: at("2027-02-20T09:00:00Z") };
}
const registerPath = (groupId, week) => `courseAttendance/${SPRING}__${groupId}__w0${week}`;
const rowPath = (uid, weekId, id) => `courseExerciseResponses/${SPRING}__${uid}__${weekId}__${id}`;
const row = (uid, weekId, id, over) => ({ runId: SPRING, uid, weekId, weekNumber: Number(weekId.slice(1)), exerciseId: id, ...over });

/** The world at the middle of the run: registers, rows and one ask. */
function seedMiddle() {
  w.reset(intakeHubSeed());
  world.db.poke(`courseRuns/${SPRING}`, { weekPlan: PLAN, status: "running" });
  for (const [id, week] of Object.entries(weeks())) world.db.seed(`courseRuns/${SPRING}/weeks/${id}`, week);
  // Week 1: Tuesdays on Tue 9 Feb, Thursdays on Thu 11 Feb, both finished; Paula joined Thursdays' online.
  world.db.seed(registerPath(TUESDAYS, 1), registerOf(TUESDAYS, 1, { mo: "present", gwen: "absent", keira: "present" }));
  world.db.seed(registerPath(THURSDAYS, 1), registerOf(THURSDAYS, 1, { paula: "present", lena: "present" }, { online: { paula: true } }));
  // Week 2: Tuesdays' did not happen; Thursdays' register is not finished.
  world.db.seed(registerPath(TUESDAYS, 2), registerOf(TUESDAYS, 2, {}, { held: false }));
  world.db.seed(registerPath(THURSDAYS, 2), registerOf(THURSDAYS, 2, { paula: "present" }, { pushed: false }));
  // Mo finished the task before the session and left a link; Gwen finished it and was asked for it again; Paula finished it late.
  world.db.seed(rowPath("mo", "w01", TASK), row("mo", "w01", TASK, { kind: "task", text: "", linkUrl: "https://example.com/mo-chart", updatedAt: at("2027-02-08T10:00:00Z"), firstSentAt: at("2027-02-08T10:00:00Z"), sentAt: at("2027-02-08T10:00:00Z") }));
  world.db.seed(rowPath("mo", "w02", LINK), row("mo", "w02", LINK, { kind: "linkBox", linkUrl: "https://example.com/mo-map", updatedAt: at("2027-02-15T10:00:00Z") }));
  world.db.seed(rowPath("gwen", "w01", TASK), row("gwen", "w01", TASK, { kind: "task", text: "", linkUrl: "https://example.com/gwen-chart", updatedAt: at("2027-02-08T11:00:00Z"), firstSentAt: at("2027-02-08T11:00:00Z"), sentAt: at("2027-02-08T11:00:00Z") }));
  world.db.seed(`courseWeekWork/${SPRING}__gwen__w01`, {
    runId: SPRING,
    uid: "gwen",
    weekId: "w01",
    weekNumber: 1,
    askedAgain: { [TASK]: [{ id: "ask-1", at: at("2027-02-10T09:00:00Z"), byUid: "tess", byRole: "lead", kind: "task", why: "question", wanted: "Chart the whole canal.", wantedBy: "2027-02-20", aboutSavedAt: null, version: null, copy: null, remindedAt: null }] },
  });
  world.db.seed(rowPath("paula", "w01", TASK), row("paula", "w01", TASK, { kind: "task", text: "", linkUrl: "https://example.com/paula-chart", updatedAt: at("2027-02-12T10:00:00Z"), firstSentAt: at("2027-02-12T10:00:00Z"), sentAt: at("2027-02-12T10:00:00Z") }));
}

/** The rule, saved through its one writer over the run's own weeks: 2 of the 3 taught sessions, 1 in person, the two pieces. */
async function saveRule(settings = { gives: true, sessions: { as: "count", atLeast: 2 }, inPerson: 1 }) {
  const run = normalizeCourseRun(SPRING, world.db.read(`courseRuns/${SPRING}`));
  const runWeeks = Object.keys(weeks()).map((id) => normalizeCourseWeek(id, world.db.read(`courseRuns/${SPRING}/weeks/${id}`)));
  return world.courseDb.runTransaction((tx) => write.writeIntakeRuleIn(tx, world.courseDb, { run, settings, weeks: runWeeks, byUid: "tess" }));
}

const spring = () => normalizeCourseRun(SPRING, world.db.read(`courseRuns/${SPRING}`));
const byUid = (answer) => Object.fromEntries(answer.people.map((person) => [person.uid, person.standing]));
const brief = (standing) => ({ state: standing.state, came: standing.came, inPerson: standing.inPerson, toCome: standing.toCome, counting: standing.pieces.map((piece) => [piece.name, piece.reading, piece.counts]), short: standing.short });

function setTime(when) {
  mock.timers.setTime(when.getTime());
}

describe("1. the rule by its address", () => {
  test("the rule saved, as it reads; none before it is saved", async () => {
    seedMiddle();
    assert.equal(await read.readIntakeRule(world.courseDb, SPRING), null);
    await saveRule();
    const rule = await read.readIntakeRule(world.courseDb, SPRING);
    assert.deepEqual([rule.gives, rule.sessions, rule.inPerson, rule.taught, rule.byUid], [true, { as: "count", atLeast: 2 }, 1, 3, "tess"]);
    assert.deepEqual(rule.pieces, [
      { weekId: "w01", blockId: TASK, kind: "task" },
      { weekId: "w02", blockId: LINK, kind: "linkBox" },
    ]);
    assert.match(rule.words, /^To earn the certificate, come to at least 2 of the 3 sessions, 1 of them in person, and hand in Chart the canal from week 1 and Your canal map from week 2\./);
  });

  test("a run of a combined form reads as none, whatever it stores", async () => {
    seedMiddle();
    world.db.seed(`courseFinishing/${RUN.agi}`, { kind: "rule", runId: RUN.agi, atLeast: 4, setAt: MID });
    assert.equal(await read.readIntakeRule(world.courseDb, RUN.agi), null);
    assert.equal(await read.readStandings(world.courseDb, normalizeCourseRun(RUN.agi, world.db.read(`courseRuns/${RUN.agi}`)), MID), null);
    assert.equal(await read.readOwnStanding(world.courseDb, RUN.agi, "amara", MID), null);
    assert.equal(await read.readIntakeRule(world.courseDb, "a/b"), null);
  });

  test("a run no intake names has no standing, even with an intake's rule stored on it", async () => {
    seedMiddle();
    await saveRule();
    const stored = world.db.read(`courseFinishing/${SPRING}`);
    world.db.seed(`courseFinishing/${RUN.agi}`, { ...stored, runId: RUN.agi });
    const combined = normalizeCourseRun(RUN.agi, world.db.read(`courseRuns/${RUN.agi}`));
    assert.equal((await read.readIntakeRule(world.courseDb, RUN.agi)).runId, RUN.agi, "by its address, the document reads as stored");
    assert.equal(await read.readStandings(world.courseDb, combined, MID), null);
    assert.equal(await read.readOwnStanding(world.courseDb, RUN.agi, "amara", MID), null);
  });

  test("a run being destroyed has no standing, for everybody or for one person", async () => {
    seedMiddle();
    await saveRule();
    assert.notEqual(await read.readStandings(world.courseDb, spring(), MID), null);
    world.db.poke(`courseRuns/${SPRING}`, { destroying: true });
    assert.equal(await read.readStandings(world.courseDb, spring(), MID), null);
    assert.equal(await read.readOwnStanding(world.courseDb, SPRING, "mo", MID), null);
  });
});

describe("2. everybody taking part, during the course", () => {
  test("each person's lines and pieces, by the one rule", async () => {
    seedMiddle();
    await saveRule();
    const answer = await read.readStandings(world.courseDb, spring(), MID);
    assert.equal(answer.over, false);
    assert.deepEqual(answer.people.map((person) => person.uid).sort(), ["gwen", "keira", "lena", "mo", "paula"], "somebody who left, somebody taken off and somebody in no group are nobody's standing");
    const people = byUid(answer);
    assert.deepEqual(brief(people.mo), { state: "on-track", came: 2, inPerson: 2, toCome: 1, counting: [["Chart the canal", "sent", true], ["Your canal map", "sent", true]], short: null });
    // Missed week 1; week 2 did not happen, so it counts; week 4 is the one left: at the limit.
    assert.deepEqual(brief(people.gwen), { state: "at-the-limit", came: 1, inPerson: 1, toCome: 1, counting: [["Chart the canal", "asked-again", false], ["Your canal map", "not-started", false]], short: null });
    // Online in week 1, week 2's register not finished: still to come.
    assert.deepEqual(brief(people.paula), { state: "on-track", came: 1, inPerson: 0, toCome: 2, counting: [["Chart the canal", "late", true], ["Your canal map", "not-started", false]], short: null });
    assert.deepEqual([people.lena.state, people.lena.came, people.lena.toCome], ["on-track", 1, 2]);
    assert.deepEqual([people.mo.needed, people.mo.inPersonNeeded, people.mo.taught], [2, 1, 3]);
  });
});

describe("3. at the end", () => {
  test("meets and short, with what is short", async () => {
    seedMiddle();
    await saveRule();
    world.db.seed(registerPath(TUESDAYS, 4), registerOf(TUESDAYS, 4, { mo: "present", gwen: "present", keira: "absent" }));
    world.db.seed(registerPath(THURSDAYS, 2), registerOf(THURSDAYS, 2, { paula: "present", lena: "present" }));
    world.db.seed(registerPath(THURSDAYS, 4), registerOf(THURSDAYS, 4, { paula: "present", lena: "absent" }, { online: { paula: true } }));
    setTime(END);
    try {
      const answer = await read.readStandings(world.courseDb, spring(), END);
      assert.equal(answer.over, true);
      const people = byUid(answer);
      assert.deepEqual([people.mo.state, people.mo.short], ["meets", null]);
      assert.deepEqual([people.gwen.state, people.gwen.came, people.gwen.short], ["short", 2, "No Chart the canal, no Your canal map"]);
      assert.deepEqual([people.paula.state, people.paula.came, people.paula.inPerson, people.paula.short], ["short", 3, 1, "No Your canal map"]);
      assert.deepEqual([people.lena.state, people.lena.came, people.lena.short], ["short", 2, "No Chart the canal, no Your canal map"]);
    } finally {
      setTime(MID);
    }
  });
});

describe("4. a session that passed while its group was archived", () => {
  /** Everybody's standing at the end, with Tuesdays' archive and restore as given. */
  async function atTheEnd(times, seed = () => {}) {
    seedMiddle();
    await saveRule();
    world.db.poke(`courseGroups/${TUESDAYS}`, times);
    seed();
    setTime(END);
    try {
      return byUid(await read.readStandings(world.courseDb, spring(), END));
    } finally {
      setTime(MID);
    }
  }
  // Tuesdays was archived the day before its week 4 session (Tue 2 Mar) and restored the day after: nobody met.
  const OVER_WEEK_FOUR = { archivedAt: at("2027-03-01T09:00:00Z"), restoredAt: at("2027-03-03T09:00:00Z") };

  test("with no register, it did not happen, and counts as came and in person", async () => {
    const people = await atTheEnd(OVER_WEEK_FOUR);
    assert.deepEqual([people.mo.state, people.mo.came, people.mo.inPerson, people.mo.toCome], ["meets", 3, 3, 0]);
    assert.deepEqual([people.gwen.came, people.gwen.inPerson], [2, 2], "missed week 1; weeks 2 and 4 did not happen");
  });

  test("a register somebody opened for it and never finished counts for nobody", async () => {
    const people = await atTheEnd(OVER_WEEK_FOUR, () => world.db.seed(registerPath(TUESDAYS, 4), registerOf(TUESDAYS, 4, { mo: "present", gwen: "absent" }, { pushed: false })));
    assert.deepEqual([people.mo.came, people.mo.toCome], [2, 1]);
    assert.deepEqual([people.gwen.state, people.gwen.came, people.gwen.short], ["short", 1, "1 session short, no Chart the canal, no Your canal map"]);
  });

  test("a session before the group's second archive was owed, as any session is", async () => {
    // Archived again the day after week 4 and restored the day after that: week 4 passed while the group met.
    const people = await atTheEnd({ archivedAt: at("2027-03-03T09:00:00Z"), restoredAt: at("2027-03-04T09:00:00Z") });
    assert.deepEqual([people.mo.came, people.mo.toCome], [2, 1]);
    assert.deepEqual([people.gwen.state, people.gwen.came], ["short", 1]);
  });

  test("a group whose archive time was never kept: an unfinished register is still to come", async () => {
    const people = await atTheEnd({ restoredAt: OVER_WEEK_FOUR.restoredAt });
    assert.deepEqual([people.mo.came, people.mo.toCome, people.gwen.came], [2, 1, 1]);
  });
});

describe("5. one person's own standing", () => {
  test("is the same as their line of everybody's", async () => {
    seedMiddle();
    await saveRule();
    const everybody = byUid(await read.readStandings(world.courseDb, spring(), MID));
    for (const uid of ["mo", "gwen", "paula", "lena", "keira"]) {
      assert.deepEqual(await read.readOwnStanding(world.courseDb, SPRING, uid, MID), everybody[uid], uid);
    }
    for (const uid of ["milo", "noor", "pia", "nobody"]) assert.equal(await read.readOwnStanding(world.courseDb, SPRING, uid, MID), null, uid);
  });
});

describe("6. a course that gives no certificate", () => {
  test("has no standing anywhere", async () => {
    seedMiddle();
    await saveRule({ gives: false, sessions: null, inPerson: 0 });
    assert.equal((await read.readIntakeRule(world.courseDb, SPRING)).gives, false);
    assert.equal(await read.readStandings(world.courseDb, spring(), MID), null);
    assert.equal(await read.readOwnStanding(world.courseDb, SPRING, "mo", MID), null);
  });
});

describe("7. where presenting counts", () => {
  const SETTINGS = { gives: true, sessions: { as: "count", atLeast: 2 }, inPerson: 1 };
  const FIRST = { dateKey: "2027-03-09", startTimeLocal: "18:00", place: "The long gallery" };
  const ON = { ...SETTINGS, presenting: true, symposium: { first: FIRST, second: null } };
  const LINES = { mo: "A line of my own about the date.", gwen: "Another line nobody else reads." };
  const presentingPath = (uid) => `courseFinishing/${SPRING}__${uid}__presenting`;
  /** Wed 10 Mar 2027 at midnight in London: the occasion's first date is over. */
  const AFTER_IT = new Date("2027-03-10T00:00:00Z");

  function seedRecords() {
    world.db.seed(presentingPath("mo"), { kind: "intake-presenting", runId: SPRING, uid: "mo", chose: "live-call", why: LINES.mo, whyHeld: true, choseAt: MID, presented: "live-call", presentedAt: MID, byUid: "tess" });
    world.db.seed(presentingPath("gwen"), { kind: "intake-presenting", runId: SPRING, uid: "gwen", chose: "recorded", why: LINES.gwen, whyHeld: true, choseAt: MID });
    world.db.seed(`courseFinishing/another-run__mo__presenting`, { kind: "intake-presenting", runId: "another-run", uid: "mo", presented: "recorded", presentedAt: MID, byUid: "tess" });
  }
  function seedEnd() {
    world.db.seed(registerPath(TUESDAYS, 4), registerOf(TUESDAYS, 4, { mo: "present", gwen: "present", keira: "present" }));
    world.db.seed(registerPath(THURSDAYS, 2), registerOf(THURSDAYS, 2, { paula: "present", lena: "present" }));
    world.db.seed(registerPath(THURSDAYS, 4), registerOf(THURSDAYS, 4, { paula: "present", lena: "present" }));
  }
  const noLine = (answer) => assert.doesNotMatch(JSON.stringify(answer), new RegExp(`${LINES.mo}|${LINES.gwen}|"why"|whyHeld`));

  test("during the course: the way chosen and the way recorded for each person, no line of why, and nobody's state moved", async () => {
    seedMiddle();
    await saveRule(SETTINGS);
    const before = byUid(await read.readStandings(world.courseDb, spring(), MID));
    await saveRule(ON);
    seedRecords();
    const answer = await read.readStandings(world.courseDb, spring(), MID);
    noLine(answer);
    const people = byUid(answer);
    for (const uid of Object.keys(before)) assert.deepEqual(brief(people[uid]), brief(before[uid]), uid);
    assert.deepEqual(people.mo.presenting, { counts: true, chose: "live-call", presented: "live-call" });
    assert.deepEqual(people.gwen.presenting, { counts: true, chose: "recorded", presented: null });
    assert.deepEqual(people.keira.presenting, { counts: true, chose: null, presented: null }, "nothing said, nothing recorded");
    for (const uid of ["mo", "gwen", "keira"]) {
      const own = await read.readOwnStanding(world.courseDb, SPRING, uid, MID);
      noLine(own);
      assert.deepEqual(own, people[uid], uid);
    }
  });

  test("the course is over only once the occasion's first date is, and then the rule is met only with a record", async () => {
    seedMiddle();
    await saveRule(ON);
    seedRecords();
    seedEnd();
    setTime(END);
    try {
      const waiting = await read.readStandings(world.courseDb, spring(), END);
      assert.equal(waiting.over, false, "the last session is over and the occasion's first date is still to come");
      assert.equal(byUid(waiting).mo.state, "on-track");
      setTime(AFTER_IT);
      const answer = await read.readStandings(world.courseDb, spring(), AFTER_IT);
      noLine(answer);
      assert.equal(answer.over, true);
      const people = byUid(answer);
      // Mo came, handed in both, and presented: meets. Keira came and handed in nothing, and has no record.
      assert.deepEqual([people.mo.state, people.mo.short], ["meets", null]);
      assert.deepEqual([people.keira.state, people.keira.short], ["short", "No Chart the canal, no Your canal map, not presented"]);
      assert.deepEqual([people.gwen.state, people.gwen.short], ["short", "No Chart the canal, no Your canal map, not presented"]);
      const mo = await read.readOwnStanding(world.courseDb, SPRING, "mo", AFTER_IT);
      assert.deepEqual(mo, people.mo);
    } finally {
      setTime(MID);
    }
  });

  test("with presenting off, records stored on the run change nothing", async () => {
    seedMiddle();
    await saveRule(SETTINGS);
    seedEnd();
    setTime(END);
    try {
      const without = await read.readStandings(world.courseDb, spring(), END);
      seedRecords();
      const withRecords = await read.readStandings(world.courseDb, spring(), END);
      assert.deepEqual(withRecords, without);
      assert.equal(withRecords.over, true);
      for (const person of withRecords.people) assert.equal("presenting" in person.standing, false, person.uid);
      assert.deepEqual(await read.readOwnStanding(world.courseDb, SPRING, "mo", END), byUid(without).mo);
    } finally {
      setTime(MID);
    }
  });
});

describe("8. a session that did not happen, in a group archived since", () => {
  // Ola spent weeks 1 and 2 in Fridays and moved to Tuesdays from week 4; Fridays, empty since, is archived.
  // The rule is 2 of the 3 taught sessions, 1 in person: came to Fridays' week 1, missed Tuesdays' week 4.
  function seedMoved({ calledOff }) {
    seedMiddle();
    const tuesdays = world.db.read(`courseGroups/${TUESDAYS}`);
    world.db.seed(`courseGroups/${FRIDAYS}`, {
      ...tuesdays,
      name: "Spring Fridays",
      archived: true,
      archivedAt: at("2027-02-22T09:00:00Z"),
      ...(calledOff ? { sessionChanges: { w02: { kind: "cancelled", reason: "The room was shut.", dateKey: "2027-02-16", byUid: "tess", at: at("2027-02-15T09:00:00Z") } } } : {}),
    });
    const place = world.db.read(`courseEnrolments/${SPRING}__keira`);
    world.db.seed(`courseEnrolments/${SPRING}__ola`, { ...place, uid: "ola", groupId: TUESDAYS, groupsByWeek: [{ groupId: FRIDAYS, fromWeek: 1 }, { groupId: TUESDAYS, fromWeek: 4 }] });
    world.db.seed(registerPath(FRIDAYS, 1), registerOf(FRIDAYS, 1, { ola: "present" }));
    if (!calledOff) world.db.seed(registerPath(FRIDAYS, 2), registerOf(FRIDAYS, 2, {}, { held: false, pushed: false }));
    world.db.seed(registerPath(TUESDAYS, 4), registerOf(TUESDAYS, 4, { mo: "present", gwen: "present", keira: "present", ola: "absent" }));
  }

  for (const [how, calledOff] of [["called off", true], ["its register saying it did not happen", false]]) {
    test(`${how}: it keeps its line for somebody who moved out, and counts as came and in person`, async () => {
      seedMoved({ calledOff });
      await saveRule();
      setTime(END);
      try {
        const answer = await read.readStandings(world.courseDb, spring(), END);
        const ola = byUid(answer).ola;
        assert.deepEqual([ola.state, ola.came, ola.inPerson, ola.missed, ola.toCome], ["short", 2, 2, 1, 0]);
        assert.equal(ola.short, "No Chart the canal, no Your canal map", "short of coursework alone, never of sessions");
        assert.deepEqual(await read.readOwnStanding(world.courseDb, SPRING, "ola", END), ola);
        assert.equal(byUid(answer).mo.came, 3, "nobody who was never in Fridays reads its registers");
      } finally {
        setTime(MID);
      }
    });
  }
});

describe("9. coursework asked for again, every kind, through the readers", () => {
  const ANSWER = "k2-wa";
  const SAY = "k2-say";
  const TICK = "k2-tick";
  const handedIn = at("2027-02-15T10:00:00Z");
  const asked = at("2027-02-20T09:00:00Z");
  const back = at("2027-02-25T10:00:00Z");

  /** Week 2 holds, beside its link box, a written answer, a task closed with an answer and one closed by a tick, each with the key. */
  function seedEveryKind() {
    seedMiddle();
    const week = world.db.read(`courseRuns/${SPRING}/weeks/w02`);
    const task = (id, title, closes, question = "") => ({ id, type: "task", title, what: [p("Do it.")], closes, linkLabel: "", question, answerWords: null, driveOnly: false, minutes: null, countsForCertificate: true });
    week.blocks[0].blocks.push(
      { id: ANSWER, type: "writtenAnswer", prompt: [p("What does a lock keeper decide?")], boxes: [], guidance: [], words: null, due: "dayBefore", countsForCertificate: true },
      task(SAY, "Say what the lock does", "answer", "What does the lock do?"),
      task(TICK, "Walk the towpath", "tick"),
    );
    world.db.seed(`courseRuns/${SPRING}/weeks/w02`, week);
    for (const uid of ["keira", "lena"]) {
      world.db.seed(rowPath(uid, "w01", TASK), row(uid, "w01", TASK, { kind: "task", text: "", linkUrl: `https://example.com/${uid}-chart`, updatedAt: at("2027-02-08T10:00:00Z"), firstSentAt: at("2027-02-08T10:00:00Z"), sentAt: at("2027-02-08T10:00:00Z") }));
      world.db.seed(rowPath(uid, "w02", LINK), row(uid, "w02", LINK, { kind: "linkBox", linkUrl: `https://example.com/${uid}-map`, updatedAt: handedIn }));
      world.db.seed(rowPath(uid, "w02", ANSWER), row(uid, "w02", ANSWER, { responseType: "text", text: "Who goes first.", words: 3, updatedAt: handedIn, firstSentAt: handedIn, sentAt: handedIn, submittedAt: handedIn }));
      world.db.seed(rowPath(uid, "w02", SAY), row(uid, "w02", SAY, { kind: "task", text: "It lifts boats.", updatedAt: handedIn, firstSentAt: handedIn, sentAt: handedIn }));
      world.db.seed(rowPath(uid, "w02", TICK), row(uid, "w02", TICK, { kind: "task", text: "", updatedAt: handedIn, firstSentAt: handedIn, sentAt: handedIn }));
      const ask = (id, kind) => [{ id, at: asked, byUid: "tess", byRole: "lead", kind, why: "question", wanted: "Say more.", wantedBy: "2027-02-27", aboutSavedAt: null, version: null, copy: null, remindedAt: null }];
      world.db.seed(`courseWeekWork/${SPRING}__${uid}__w01`, { runId: SPRING, uid, weekId: "w01", weekNumber: 1, askedAgain: { [TASK]: ask("ask-a", "task") } });
      world.db.seed(`courseWeekWork/${SPRING}__${uid}__w02`, {
        runId: SPRING,
        uid,
        weekId: "w02",
        weekNumber: 2,
        askedAgain: { [LINK]: ask("ask-b", "linkBox"), [ANSWER]: ask("ask-c", "answer"), [SAY]: ask("ask-d", "task"), [TICK]: ask("ask-e", "task") },
      });
    }
    // Lena sends each back after the ask: a second finish moves a task's `sentAt` (its first finish is kept), a new link
    // moves a link box's `updatedAt`, and a written answer's Send moves its `sentAt`.
    world.db.poke(rowPath("lena", "w01", TASK), { linkUrl: "https://example.com/lena-chart-2", updatedAt: back, sentAt: back });
    world.db.poke(rowPath("lena", "w02", LINK), { linkUrl: "https://example.com/lena-map-2", updatedAt: back });
    world.db.poke(rowPath("lena", "w02", ANSWER), { text: "Who goes first, and when.", words: 5, updatedAt: back, sentAt: back });
    world.db.poke(rowPath("lena", "w02", SAY), { text: "It lifts boats between levels.", updatedAt: back, sentAt: back });
    world.db.poke(rowPath("lena", "w02", TICK), { updatedAt: back, sentAt: back });
    // Both came to every session there was.
    world.db.seed(registerPath(TUESDAYS, 4), registerOf(TUESDAYS, 4, { mo: "present", gwen: "present", keira: "present" }));
    world.db.seed(registerPath(THURSDAYS, 2), registerOf(THURSDAYS, 2, { paula: "present", lena: "present" }));
    world.db.seed(registerPath(THURSDAYS, 4), registerOf(THURSDAYS, 4, { paula: "present", lena: "present" }));
  }

  test("asked for again and nothing back: no kind counts, and what is short names each; sent back after the ask: each counts", async () => {
    seedEveryKind();
    const saved = await saveRule();
    assert.deepEqual(saved.written.pieces.map((piece) => [piece.blockId, piece.kind]), [[TASK, "task"], [LINK, "linkBox"], [ANSWER, "answer"], [SAY, "task"]], "a task closed by a tick alone is not in the rule, with the key stored on it");
    assert.match(saved.written.words, /hand in Chart the canal from week 1, Your canal map from week 2, the written answer from week 2 and Say what the lock does from week 2\./);
    assert.doesNotMatch(saved.written.words, /Walk the towpath/);
    setTime(END);
    try {
      const people = byUid(await read.readStandings(world.courseDb, spring(), END));
      const pieces = (standing) => standing.pieces.map((piece) => [piece.blockId, piece.reading === "asked-again", piece.counts]);
      assert.deepEqual(pieces(people.keira), [[TASK, true, false], [LINK, true, false], [ANSWER, true, false], [SAY, true, false]]);
      assert.deepEqual([people.keira.state, people.keira.short], ["short", "No Chart the canal, no Your canal map, no written answer from week 2, no Say what the lock does"]);
      assert.deepEqual(pieces(people.lena), [[TASK, false, true], [LINK, false, true], [ANSWER, false, true], [SAY, false, true]]);
      assert.deepEqual([people.lena.state, people.lena.short], ["meets", null]);
      for (const uid of ["keira", "lena"]) {
        assert.equal(people[uid].pieces.some((piece) => piece.blockId === TICK), false, `${uid}: no tick-only task in a standing`);
        assert.deepEqual(await read.readOwnStanding(world.courseDb, SPRING, uid, END), people[uid], uid);
      }
    } finally {
      setTime(MID);
    }
  });
});
