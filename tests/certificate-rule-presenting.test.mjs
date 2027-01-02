/**
 * PRESENTING, WHERE IT COUNTS TOWARDS AN INTAKE'S CERTIFICATE: the record of
 * how somebody will present and whether they did
 * (`src/lib/courses/certificateRule/presenting.ts`), its writers and the
 * deleter of lines of why (`presentingWrite.ts`), and when such a course is
 * over (`certificateEndOf`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *
 *  1. The ways, in the owner's order; the record's id; what a stored record
 *     reads as, a line of why only beside a way that asks for one, and a
 *     document that is not one as none.
 *  2. The two bodies: the person's choice (the first way keeps no line; the
 *     others need one line of at most 200 characters; the second date only
 *     where the course holds one) and a lead's record (a way, or null to
 *     undo), each refused where presenting does not count.
 *  3. The person's writer: the choice and its line, going back to the first
 *     way deletes the line, a lead's record left as it is; each refusal
 *     writes nothing; another kind at the address is never written over.
 *  4. The lead's writer: one of the four ways with who and when, an undo,
 *     nobody recording their own; the person's choice and line left as they
 *     are; no answer of either writer carries the line.
 *  5. The deleter of lines: every line on the run deleted in one
 *     transaction, the ways kept, no other run and no other kind touched.
 *  6. The end: the later of the last session and the end of the occasion's
 *     LATEST date (the second where one is set, else the first), only where
 *     presenting counts; with presenting on and no first date set, no end
 *     yet (`dateNotSet`); a stored date that cannot be an instant (a year of
 *     9999) throws nowhere, and where somebody stands reads it as not set.
 *     Somebody who chose the second date is not short before it has passed.
 *  9. The line of why is cleaned at the write and at the read, the cap
 *     after the cleaning.
 *  7. The older readers of the collection never see the new kind
 *     (`normalizeFinishRule`, `normalizeFinishDecision`, `readFinishing`,
 *     `finishedForMember`).
 *  8. An account that is deleted takes its record with it and clears who
 *     recorded somebody else's; a run that is destroyed takes every record.
 *
 * Every run, person, place, line and time here is made up.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { END, LAST_ENDS, RULE, RUN, decision, decisionPath, makeFinishWorld, rulePath } from "./lib/finishWorld.mjs";
import { intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: END });

const made = await makeFinishWorld("__certificateRulePresenting");
const { world, reset, loadTs } = made;
const presenting = await loadTs("lib/courses/certificateRule/presenting.ts");
const write = await loadTs("lib/courses/certificateRule/presentingWrite.ts");
const readers = await loadTs("lib/courses/certificateRule/read.ts");
const finishingModel = await loadTs("lib/courses/finishing/model.ts");
const record = await loadTs("lib/courses/finishing/record.ts");
const accountDeletion = await loadTs("lib/firestore/accountDeletion.ts");
const courseDeletion = await loadTs("lib/firestore/courseDeletion.ts");
const { normalizeCourseRun } = await loadTs("lib/firestore/courses.ts");
const { normalizeCourseEnrolment } = await loadTs("lib/firestore/courseEnrolments.ts");
const { normalizeCourseGroup } = await loadTs("lib/firestore/courseGroups.ts");

const FIRST = { dateKey: "2026-12-16", startTimeLocal: "17:30", place: "The old boathouse" };
const SECOND = { dateKey: "2026-12-18", startTimeLocal: "", place: "" };
const LINE = "My train home leaves that afternoon.";

/** An intake's rule on the world's run, giving a certificate, with presenting on unless told otherwise. */
function intakeRule(over = {}) {
  return {
    kind: "intake-rule",
    runId: RUN.agi,
    gives: true,
    sessions: { as: "count", atLeast: 3 },
    inPerson: 0,
    pieces: [],
    taught: 6,
    words: "To earn the certificate, come to at least 3 of the 6 sessions, and present your work, in person at the symposium if you can.",
    fingerprint: "0123456789abcdef",
    presenting: true,
    symposium: { first: FIRST, second: SECOND },
    setAt: END,
    firstSetAt: END,
    byUid: "claudia",
    ...over,
  };
}

const recordPath = (uid, runId = RUN.agi) => `courseFinishing/${presenting.presentingId(runId, uid)}`;
const RULE_DOC = intakeRule();
const choose = (uid, choice) => world.courseDb.runTransaction((tx) => write.writePresentingChoiceIn(tx, world.courseDb, { runId: RUN.agi, uid, choice }));
const recordIt = (uid, presented, byUid = "claudia") => world.courseDb.runTransaction((tx) => write.writePresentedIn(tx, world.courseDb, { runId: RUN.agi, uid, presented, byUid }));

beforeEach(() => {
  mock.timers.setTime(END.getTime());
  reset();
});

describe("1. the ways, the id and the record as stored", () => {
  test("four ways, in the owner's order", () => {
    assert.deepEqual([...presenting.PRESENTING_WAYS], ["first-date", "second-date", "live-call", "recorded"]);
    assert.equal(presenting.PRESENTING_KIND, "intake-presenting");
    assert.equal(presenting.presentingId("a-run__r0000001", "amara"), "a-run__r0000001__amara__presenting");
    assert.notEqual(presenting.presentingId(RUN.agi, "amara"), finishingModel.finishDecisionId(RUN.agi, "amara"), "never a lead's decision's address");
  });

  const id = presenting.presentingId(RUN.agi, "amara");
  const doc = (over) => ({ kind: "intake-presenting", runId: RUN.agi, uid: "amara", ...over });

  test("what a record reads as: a line only beside a way that asks for one", () => {
    assert.deepEqual(presenting.normalizePresenting(id, doc({ chose: "live-call", why: LINE, whyHeld: true, choseAt: END, presented: "recorded", presentedAt: END, byUid: "claudia" })), {
      runId: RUN.agi,
      uid: "amara",
      chose: "live-call",
      why: LINE,
      choseAt: END,
      presented: "recorded",
      presentedAt: END,
      byUid: "claudia",
    });
    assert.deepEqual(presenting.normalizePresenting(id, doc({})), { runId: RUN.agi, uid: "amara", chose: null, why: "", choseAt: null, presented: null, presentedAt: null, byUid: null }, "a record a lead made before anybody chose");
    assert.equal(presenting.normalizePresenting(id, doc({ chose: "first-date", why: LINE, whyHeld: true })).why, "", "never a line beside the first way");
    assert.equal(presenting.normalizePresenting(id, doc({ chose: "live-call", why: LINE, whyHeld: false })).why, "", "a line deleted is none");
    assert.equal(presenting.normalizePresenting(id, doc({ presented: null, presentedAt: END, byUid: "claudia" })).byUid, null, "nobody recorded an undone record");
  });

  test("a document that is not one reads as none", () => {
    assert.equal(presenting.normalizePresenting(id, undefined), null);
    assert.equal(presenting.normalizePresenting(id, doc({ kind: "person" })), null);
    assert.equal(presenting.normalizePresenting(id, doc({ uid: "bea" })), null, "a person that does not build the id");
    assert.equal(presenting.normalizePresenting(id, doc({ chose: "by-post" })), null);
    assert.equal(presenting.normalizePresenting(id, doc({ presented: true })), null);
  });
});

describe("2. the two bodies", () => {
  const rule = { gives: true, presenting: true, symposium: { first: FIRST, second: SECOND } };
  const noSecond = { ...rule, symposium: { first: FIRST, second: null } };
  const R = presenting.PRESENTING_REFUSALS;

  test("the person's choice: the first way keeps no line; the others one line, trimmed", () => {
    assert.deepEqual(presenting.parsePresentingChoice({ way: "first-date", why: LINE }, rule), { ok: true, value: { way: "first-date", why: "" } });
    assert.deepEqual(presenting.parsePresentingChoice({ way: "live-call", why: `  ${LINE}  ` }, rule), { ok: true, value: { way: "live-call", why: LINE } });
    assert.deepEqual(presenting.parsePresentingChoice({ way: "second-date", why: LINE }, rule).value.way, "second-date");
    assert.equal(presenting.parsePresentingChoice({ way: "recorded", why: "x".repeat(200) }, rule).ok, true);
  });

  test("the person's refusals", () => {
    const error = (raw, over = rule) => presenting.parsePresentingChoice(raw, over).error;
    assert.equal(error({ way: "live-call" }), R.noLine);
    assert.equal(error({ way: "live-call", why: "   " }), R.noLine);
    assert.equal(error({ way: "live-call", why: "x".repeat(201) }), R.lineTooLong);
    assert.equal(error({ way: "live-call", why: "\u0007\n\u202e" }), R.noLine, "nothing left once cleaned");
    assert.equal(error({ way: "second-date", why: LINE }, noSecond), R.noSecondDate);
    assert.equal(error({ way: "by-post", why: LINE }), R.way);
    assert.equal(error(null), R.way);
    for (const off of [null, { ...rule, presenting: undefined }, { ...rule, gives: false }]) assert.equal(error({ way: "first-date" }, off), R.notCounted);
    assert.deepEqual([R.way, R.noLine, R.lineTooLong, R.noSecondDate, R.notCounted], [
      "Choose how you’ll present.",
      "Say why in a line first.",
      "Keep it to one line: 200 characters at most.",
      "This course has no second date.",
      "Presenting doesn’t count towards this course’s certificate.",
    ]);
  });

  test("a lead's record: one of the four ways, or null to undo", () => {
    assert.deepEqual(presenting.parsePresented({ presented: "recorded" }, rule), { ok: true, value: { presented: "recorded" } });
    assert.deepEqual(presenting.parsePresented({ presented: null }, rule), { ok: true, value: { presented: null } });
    assert.equal(presenting.parsePresented({ presented: "second-date" }, noSecond).error, R.noSecondDate);
    assert.equal(presenting.parsePresented({}, rule).error, R.recorded);
    assert.equal(presenting.parsePresented({ presented: true }, rule).error, R.recorded);
    assert.equal(presenting.parsePresented({ presented: "recorded" }, null).error, R.notCounted);
    assert.equal(R.recorded, "Say which way they presented, or undo it.");
  });
});

describe("3. the person's writer", () => {
  test("the choice and its line, with when; going back to the first way deletes the line", async () => {
    world.db.seed(rulePath, RULE_DOC);
    assert.deepEqual(await choose("amara", { way: "live-call", why: LINE }), { chose: "live-call", presented: null });
    assert.deepEqual(world.db.read(recordPath("amara")), { kind: "intake-presenting", runId: RUN.agi, uid: "amara", chose: "live-call", why: LINE, whyHeld: true, choseAt: END });
    await choose("amara", { way: "first-date", why: "this is not kept" });
    assert.deepEqual(world.db.read(recordPath("amara")), { kind: "intake-presenting", runId: RUN.agi, uid: "amara", chose: "first-date", why: "", whyHeld: false, choseAt: END });
  });

  test("what a lead recorded is left as it is", async () => {
    world.db.seed(rulePath, RULE_DOC);
    await recordIt("amara", "live-call");
    await choose("amara", { way: "recorded", why: LINE });
    const stored = world.db.read(recordPath("amara"));
    assert.deepEqual([stored.presented, stored.presentedAt, stored.byUid, stored.chose, stored.why], ["live-call", END, "claudia", "recorded", LINE]);
  });

  test("each refusal writes nothing", async () => {
    world.db.seed(rulePath, intakeRule({ symposium: { first: FIRST, second: null } }));
    const before = made.everything();
    await assert.rejects(choose("amara", { way: "live-call" }), (err) => err.name === "PresentingRefused" && err.words === "Say why in a line first.");
    await assert.rejects(choose("amara", { way: "second-date", why: LINE }), (err) => err.words === "This course has no second date.");
    assert.equal(made.everything(), before);
    for (const rule of [intakeRule({ presenting: undefined, symposium: undefined }), intakeRule({ gives: false }), RULE(4)]) {
      world.db.seed(rulePath, rule);
      await assert.rejects(choose("amara", { way: "first-date" }), (err) => err.words === "Presenting doesn’t count towards this course’s certificate.");
    }
    world.db.seed(rulePath, RULE_DOC);
    const badAddress = (err) => err.name === "Error" && !("words" in err) && !/Presenting doesn’t count/.test(err.message);
    await assert.rejects(world.courseDb.runTransaction((tx) => write.writePresentingChoiceIn(tx, world.courseDb, { runId: "a/b", uid: "amara", choice: { way: "first-date" } })), badAddress, "a bad run id is a plain error, not the refusal about presenting");
    await assert.rejects(world.courseDb.runTransaction((tx) => write.writePresentedIn(tx, world.courseDb, { runId: RUN.agi, uid: "", presented: "recorded", byUid: "claudia" })), badAddress, "and a bad account id");
    assert.equal(world.db.read(recordPath("amara")), undefined);
  });

  test("a document of another kind at the address is never written over", async () => {
    world.db.seed(rulePath, RULE_DOC);
    world.db.seed(recordPath("amara"), { kind: "person", runId: RUN.agi, uid: "amara", finished: true });
    const before = made.everything();
    await assert.rejects(choose("amara", { way: "first-date" }), /another kind/);
    assert.equal(made.everything(), before);
  });
});

describe("4. the lead's writer", () => {
  test("one of the four ways, with who and when; an undo clears all three, and nothing is written with no record", async () => {
    world.db.seed(rulePath, RULE_DOC);
    for (const way of presenting.PRESENTING_WAYS) {
      assert.deepEqual(await recordIt("amara", way, "tess"), { chose: null, presented: way });
      const stored = world.db.read(recordPath("amara"));
      assert.deepEqual([stored.kind, stored.presented, stored.presentedAt, stored.byUid, "why" in stored, "chose" in stored], ["intake-presenting", way, END, "tess", false, false]);
    }
    await recordIt("amara", null);
    const undone = world.db.read(recordPath("amara"));
    assert.deepEqual([undone.presented, undone.presentedAt, undone.byUid], [null, null, null]);
    const before = made.everything();
    assert.deepEqual(await recordIt("bea", null), { chose: null, presented: null });
    assert.equal(made.everything(), before, "an undo with no record writes nothing");
  });

  test("the person's choice and line are left as they are, and neither writer's answer carries the line", async () => {
    world.db.seed(rulePath, RULE_DOC);
    const chosen = await choose("amara", { way: "recorded", why: LINE });
    const recorded = await recordIt("amara", "recorded");
    assert.deepEqual(recorded, { chose: "recorded", presented: "recorded" });
    assert.doesNotMatch(JSON.stringify([chosen, recorded]), /train|"why"/);
    const stored = world.db.read(recordPath("amara"));
    assert.deepEqual([stored.chose, stored.why, stored.whyHeld], ["recorded", LINE, true]);
  });

  test("refused: nobody records their own, the second date where there is none, presenting that does not count", async () => {
    world.db.seed(rulePath, intakeRule({ symposium: { first: FIRST, second: null } }));
    const before = made.everything();
    await assert.rejects(recordIt("claudia", "first-date", "claudia"), (err) => err.words === "Nobody records their own presenting.");
    await assert.rejects(recordIt("amara", "second-date"), (err) => err.words === "This course has no second date.");
    world.db.seed(rulePath, intakeRule({ presenting: undefined, symposium: undefined }));
    await assert.rejects(recordIt("amara", "first-date"), (err) => err.words === "Presenting doesn’t count towards this course’s certificate.");
    world.db.seed(rulePath, intakeRule({ symposium: { first: FIRST, second: null } }));
    assert.equal(made.everything(), before);
  });
});

describe("5. the deleter of lines of why", () => {
  test("every line on the run goes in one transaction; the ways stay; no other run or kind is touched", async () => {
    world.db.seed(rulePath, RULE_DOC);
    await choose("amara", { way: "live-call", why: LINE });
    await choose("bea", { way: "recorded", why: "Another line of my own." });
    await choose("dev", { way: "first-date" });
    await recordIt("bea", "recorded");
    world.db.seed(recordPath("amara", "another-run"), { kind: "intake-presenting", runId: "another-run", uid: "amara", chose: "live-call", why: LINE, whyHeld: true });
    world.db.seed(decisionPath("kofi"), decision("kofi", true));
    const kofi = world.db.read(decisionPath("kofi"));
    const count = await world.courseDb.runTransaction(async (tx) => {
      const lines = await write.readLinesOfWhyIn(tx, world.courseDb, RUN.agi);
      lines.deleteAll();
      return lines.count;
    });
    assert.equal(count, 2);
    const amara = world.db.read(recordPath("amara"));
    const bea = world.db.read(recordPath("bea"));
    assert.deepEqual([amara.chose, amara.why, amara.whyHeld], ["live-call", "", false]);
    assert.deepEqual([bea.chose, bea.why, bea.whyHeld, bea.presented], ["recorded", "", false, "recorded"]);
    assert.equal(world.db.read(recordPath("amara", "another-run")).why, LINE, "another run's line is not touched");
    assert.deepEqual(world.db.read(decisionPath("kofi")), kofi);
    assert.deepEqual(world.db.read(rulePath), RULE_DOC);
    const again = await world.courseDb.runTransaction(async (tx) => (await write.readLinesOfWhyIn(tx, world.courseDb, RUN.agi)).count);
    assert.equal(again, 0);
  });
});

describe("6. when a course where presenting counts is over", () => {
  const run = () => normalizeCourseRun(RUN.agi, world.db.read(`courseRuns/${RUN.agi}`));
  const groups = () => world.db.paths().filter((path) => path.startsWith("courseGroups/")).map((path) => normalizeCourseGroup(path.split("/")[1], world.db.read(path)));
  const ruleWith = (first) => ({ presenting: true, symposium: { first, second: null } });

  test("with presenting off, exactly the run's own end", async () => {
    const { runEndOf } = await loadTs("lib/courses/finishing/runEnd.ts");
    for (const rule of [null, { presenting: undefined, symposium: undefined }, { symposium: { first: FIRST, second: null } }]) {
      const end = presenting.certificateEndOf(run(), groups(), rule, END);
      assert.deepEqual([end.over, end.endsAt, end.run, end.dateNotSet], [true, LAST_ENDS, runEndOf(run(), groups(), END), false], JSON.stringify(rule));
    }
  });

  test("with presenting on and no first date set, the course has no end yet, however long after its last session", () => {
    for (const rule of [ruleWith(null), { presenting: true, symposium: { first: null, second: null } }, { presenting: true }]) {
      const end = presenting.certificateEndOf(run(), groups(), rule, new Date("2031-01-01T00:00:00Z"));
      assert.deepEqual([end.over, end.endsAt, end.dateNotSet, end.run.over], [false, null, true, true], JSON.stringify(rule));
    }
    const set = presenting.certificateEndOf(run(), groups(), ruleWith(FIRST), END);
    assert.equal(set.dateNotSet, false, "the moment a first date is set, the end is worked out");
  });

  test("the end is after the LATEST date: not over the day after the first, over the day after the second; winter and summer", () => {
    const both = (first, second) => ({ presenting: true, symposium: { first, second } });
    const at = (rule, when) => presenting.certificateEndOf(run(), groups(), rule, new Date(when));
    assert.deepEqual(at(both(FIRST, SECOND), "2026-12-17T12:00:00Z").over, false, "the day after the first date, the second still to come");
    assert.deepEqual(at(both(FIRST, SECOND), "2026-12-18T23:59:00Z").over, false, "on the second date itself");
    assert.deepEqual(at(both(FIRST, SECOND), "2026-12-19T00:00:00Z").endsAt, new Date("2026-12-19T00:00:00Z"));
    assert.equal(at(both(FIRST, SECOND), "2026-12-19T00:00:00Z").over, true, "midnight after the second date, London (winter)");
    const summer = both({ ...FIRST, dateKey: "2027-06-16" }, { ...SECOND, dateKey: "2027-06-23" });
    assert.deepEqual(at(summer, "2027-06-17T12:00:00Z").over, false);
    assert.deepEqual(at(summer, "2027-06-17T12:00:00Z").endsAt, new Date("2027-06-23T23:00:00Z"), "midnight in London in summer time, after the second date");
    assert.equal(at(summer, "2027-06-23T23:00:00Z").over, true);
    assert.deepEqual(at(both(FIRST, null), "2026-12-17T00:00:00Z").endsAt, new Date("2026-12-17T00:00:00Z"), "one date only: as before");
    assert.deepEqual(at(both(FIRST, { ...SECOND, dateKey: "2026-12-10" }), "2026-12-17T00:00:00Z").over, true, "a second date before the first is no second date");
  });

  test("a date that cannot be an instant throws nowhere: a first of 9999-12-31 is no first date, a second of it no second", () => {
    const far = { ...FIRST, dateKey: "9999-12-31" };
    const none = presenting.certificateEndOf(run(), groups(), { presenting: true, symposium: { first: far, second: null } }, END);
    assert.deepEqual([none.over, none.endsAt, none.dateNotSet], [false, null, true]);
    const second = presenting.certificateEndOf(run(), groups(), { presenting: true, symposium: { first: FIRST, second: far } }, new Date("2026-12-17T00:00:00Z"));
    assert.deepEqual([second.over, second.endsAt], [true, new Date("2026-12-17T00:00:00Z")]);
    const kept = presenting.certificateEndOf(run(), groups(), { presenting: true, symposium: { first: { ...FIRST, dateKey: "9999-06-01" }, second: null } }, END);
    assert.deepEqual([kept.over, kept.endsAt, kept.dateNotSet], [false, new Date("9999-06-01T23:00:00Z"), false]);
  });

  test("where somebody stands: a stored year of 9999 throws no read, and whoever chose the second date is not short before it", async () => {
    // The readers answer only for a run an intake of a per-course term names. In this world a combined form names the
    // run, so here the combined form is pointed at another run and a per-course term of this test's own names this one.
    const combinedPath = "admissionRounds/autumn-2026__sm4llt3rm";
    const combined = world.db.read(combinedPath);
    assert.equal(combined.programmes["agi-strategy"].runId, RUN.agi, "the combined form names the run in this world");
    world.db.seed(combinedPath, { ...combined, programmes: { ...combined.programmes, "agi-strategy": { ...combined.programmes["agi-strategy"], runId: "another-run" } } });
    world.db.seed("admissionRounds/made-up-term-2026__t3rm0026", termDoc({ label: "Made-up term", programmeIds: ["made-up-intake"], programmes: { "made-up-intake": intakeEntry({ name: "Made-up course", shortName: "Made-up", runId: RUN.agi }) }, questionSetIds: [] }));
    const amara = () => readers.readOwnStanding(world.courseDb, RUN.agi, "amara", new Date());
    const everybody = () => readers.readStandings(world.courseDb, run(), new Date());
    for (const dateKey of ["9999-12-31", "9999-06-01"]) {
      world.db.seed(rulePath, intakeRule({ symposium: { first: { ...FIRST, dateKey }, second: { ...SECOND, dateKey: "9999-12-31" } } }));
      const standings = await everybody();
      assert.equal(standings.over, false, dateKey);
      assert.ok(standings.people.length > 3, "people are read");
      assert.ok(standings.people.every((person) => person.standing.short === null), dateKey);
      assert.equal((await amara()).short, null, dateKey);
    }
    world.db.seed(rulePath, RULE_DOC);
    await choose("amara", { way: "second-date", why: LINE });
    mock.timers.setTime(new Date("2026-12-17T12:00:00Z").getTime());
    assert.deepEqual([(await amara()).state, (await amara()).short, (await everybody()).over], ["on-track", null, false], "the day after the first date");
    mock.timers.setTime(new Date("2026-12-19T00:00:00Z").getTime());
    assert.deepEqual([(await amara()).state, (await amara()).short], ["short", "Not presented"], "midnight after the second date, nothing recorded");
    await recordIt("amara", "second-date");
    assert.deepEqual([(await amara()).state, (await amara()).short], ["meets", null]);
  });

  test("the later of the last session and the end of the occasion's first date, London time", () => {
    const end = presenting.certificateEndOf(run(), groups(), ruleWith(FIRST), END);
    assert.deepEqual([end.over, end.endsAt, end.run.over], [false, new Date("2026-12-17T00:00:00Z"), true]);
    assert.equal(presenting.certificateEndOf(run(), groups(), ruleWith(FIRST), new Date("2026-12-16T23:59:00Z")).over, false, "not over on the day itself");
    assert.equal(presenting.certificateEndOf(run(), groups(), ruleWith(FIRST), new Date("2026-12-17T00:00:00Z")).over, true);
    const summer = presenting.certificateEndOf(run(), groups(), ruleWith({ ...FIRST, dateKey: "2027-06-16" }), END);
    assert.deepEqual(summer.endsAt, new Date("2027-06-16T23:00:00Z"), "midnight in London in summer time");
    const earlier = presenting.certificateEndOf(run(), groups(), ruleWith({ ...FIRST, dateKey: "2026-12-01" }), END);
    assert.deepEqual([earlier.over, earlier.endsAt], [true, LAST_ENDS], "a first date before the last session changes nothing");
  });

  test("a run whose sessions cannot be dated is never over, a first date or not", () => {
    const undated = normalizeCourseRun("run-undated", { courseId: "c", courseTitle: "A course", label: "A term", status: "running", enrolMode: "admissions", startDate: "", weekPlan: [] });
    const end = presenting.certificateEndOf(undated, [], ruleWith(FIRST), new Date("2031-01-01T00:00:00Z"));
    assert.deepEqual([end.over, end.endsAt], [false, null]);
  });
});

describe("7. the older readers of the collection never see the new kind", () => {
  const REC = { kind: "intake-presenting", runId: RUN.agi, uid: "amara", chose: "live-call", why: LINE, whyHeld: true, presented: "live-call", presentedAt: END, byUid: "claudia" };

  test("normalizeFinishRule and normalizeFinishDecision read it as nothing", () => {
    const id = presenting.presentingId(RUN.agi, "amara");
    assert.equal(finishingModel.normalizeFinishRule(id, REC), null);
    assert.equal(finishingModel.normalizeFinishDecision(id, REC), null);
    assert.equal(finishingModel.normalizeFinishDecision(id, { ...REC, finished: true }), null, "not even with a finished on it");
  });

  test("readFinishing and finishedForMember read exactly what they read without it", async () => {
    world.db.seed(rulePath, RULE(4));
    world.db.seed(decisionPath("bea"), decision("bea", true));
    const run = normalizeCourseRun(RUN.agi, world.db.read(`courseRuns/${RUN.agi}`));
    const place = (uid) => normalizeCourseEnrolment(`${RUN.agi}__${uid}`, world.db.read(`courseEnrolments/${RUN.agi}__${uid}`));
    const without = await record.readFinishing(world.courseDb, RUN.agi);
    const finishedBefore = await Promise.all(["amara", "bea", "tariq"].map((uid) => record.finishedForMember(world.courseDb, run, place(uid), END)));
    for (const uid of ["amara", "bea", "tariq"]) world.db.seed(recordPath(uid), { ...REC, uid, finished: true });
    const withIt = await record.readFinishing(world.courseDb, RUN.agi);
    assert.deepEqual([withIt.rule, [...withIt.decisions.entries()]], [without.rule, [...without.decisions.entries()]]);
    assert.deepEqual(await Promise.all(["amara", "bea", "tariq"].map((uid) => record.finishedForMember(world.courseDb, run, place(uid), END))), finishedBefore);
    assert.equal(await record.readFinishRule(world.courseDb, RUN.agi).then((rule) => rule.atLeast), 4);
  });
});

/** The store, with `count()` on every query it hands out, answered by counting what the query returns. */
function counting(target) {
  return new Proxy(target, {
    get(object, property) {
      const value = object[property];
      if (property === "count" && object.isQuery) {
        return () => ({
          get: async () => {
            const count = (await object.get()).docs.length;
            return { data: () => ({ count }) };
          },
        });
      }
      if (typeof value === "function" && ["collection", "doc", "where", "limit", "select"].includes(property)) {
        return (...args) => counting(value.apply(object, args));
      }
      return typeof value === "function" ? value.bind(object) : value;
    },
  });
}

describe("8. an account that is deleted, and a run that is destroyed", () => {
  function seedRecords() {
    world.db.seed(rulePath, RULE_DOC);
    world.db.seed(recordPath("amara"), { kind: "intake-presenting", runId: RUN.agi, uid: "amara", chose: "live-call", why: LINE, whyHeld: true, presented: "live-call", presentedAt: END, byUid: "claudia" });
    world.db.seed(recordPath("bea"), { kind: "intake-presenting", runId: RUN.agi, uid: "bea", presented: "first-date", presentedAt: END, byUid: "amara" });
    world.db.seed(recordPath("amara", "another-run"), { kind: "intake-presenting", runId: "another-run", uid: "amara", chose: "recorded", why: LINE, whyHeld: true });
    world.db.seed(recordPath("dev", "another-run"), { kind: "intake-presenting", runId: "another-run", uid: "dev", presented: "recorded", presentedAt: END, byUid: "tess" });
  }
  const finishing = () => world.db.paths().filter((path) => path.startsWith("courseFinishing/")).sort();

  test("the person's records go, on every run; the records they made about somebody else stay, with who made them cleared", async () => {
    seedRecords();
    assert.equal(await accountDeletion.clearCourseFinishing(world.courseDb, "amara"), 3);
    assert.deepEqual(finishing(), [rulePath, recordPath("bea"), recordPath("dev", "another-run")].sort());
    const bea = world.db.read(recordPath("bea"));
    assert.deepEqual([bea.byUid, bea.presented, bea.presentedAt], [null, "first-date", END], "what was recorded stays");
    assert.equal(world.db.read(recordPath("dev", "another-run")).byUid, "tess");
  });

  test("a lead who is deleted: the records they made keep their way, with nobody named", async () => {
    seedRecords();
    assert.equal(await accountDeletion.clearCourseFinishing(world.courseDb, "claudia"), 2, "the record they made and the rule they saved");
    const amara = world.db.read(recordPath("amara"));
    assert.deepEqual([amara.byUid, amara.presented, amara.why], [null, "live-call", LINE]);
  });

  test("a run that is destroyed takes every record on it, and no other run's", async () => {
    seedRecords();
    world.db.poke(`courseRuns/${RUN.agi}`, { status: "completed" });
    const db = counting(world.courseDb);
    const counts = await courseDeletion.countRunDestroyTargets(db, normalizeCourseRun(RUN.agi, world.db.read(`courseRuns/${RUN.agi}`)));
    assert.equal(counts.finishing, 3, "the rule and two records");
    const result = await courseDeletion.destroyRunCascade(db, null, RUN.agi, { actorUid: "an-admin", actorName: "An admin" });
    assert.equal(result.deleted.finishing, 3);
    assert.deepEqual(finishing(), [recordPath("amara", "another-run"), recordPath("dev", "another-run")].sort());
  });
});

describe("9. the line of why is cleaned, at the write and at the read", () => {
  const rule = { gives: true, presenting: true, symposium: { first: FIRST, second: SECOND } };
  const parseWhy = (why) => presenting.parsePresentingChoice({ way: "live-call", why }, rule);

  test("a tab and a line break become a space; other control characters and bidirectional controls go; one space at a time; the ends trimmed", () => {
    assert.deepEqual(parseWhy("My\ttrain\u202e home \u0007leaves  that\nafternoon.\u2029 ").value, { way: "live-call", why: "My train home leaves that afternoon." });
    assert.deepEqual(parseWhy(LINE).value.why, LINE, "a clean line is kept as it was");
  });

  test("the cap is applied after the cleaning", () => {
    assert.equal(parseWhy(`${"x".repeat(200)}\u0007\u202e\t`).value.why, "x".repeat(200));
    assert.equal(parseWhy(`${"x".repeat(100)} ${"x".repeat(100)}`).error, presenting.PRESENTING_REFUSALS.lineTooLong, "201 once cleaned");
  });

  test("the writer stores the cleaned line, and a line stored before reads through the same cleaner", async () => {
    world.db.seed(rulePath, RULE_DOC);
    await choose("amara", { way: "recorded", why: "  My\ttrain\u200f home leaves that afternoon. " });
    assert.equal(world.db.read(recordPath("amara")).why, "My train home leaves that afternoon.");
    const id = presenting.presentingId(RUN.agi, "bea");
    const stored = { kind: "intake-presenting", runId: RUN.agi, uid: "bea", chose: "live-call", why: " Another\u2066 line\nof mine\t ", whyHeld: true };
    assert.equal(presenting.normalizePresenting(id, stored).why, "Another line of mine");
  });
});
