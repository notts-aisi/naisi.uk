/**
 * AN INTAKE'S CERTIFICATE RULE, AS STORED (`src/lib/courses/certificateRule/model.ts`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *
 *  1. An intake's rule is a kind of its own that no older reader reads as a
 *     number: a document of the kind `"intake-rule"` at the run's own id is
 *     no rule to `normalizeFinishRule`, `readFinishRule`, `readFinishing` or
 *     `finishedForMember`, so somebody who came to every session is not
 *     finished by it.
 *  2. What a stored rule reads as: every field, a course that gives no
 *     certificate with nothing else, and a document that is not one as none.
 *  3. A share is rounded up and never above the taught sessions, never below
 *     one; the sessions in person never above the sessions needed.
 *  4. The body the settings' route takes, with its refusals in staff words.
 *  5. The offers' check, and the taught sessions of a run's plan.
 *  6. The account's deletion clears who last saved it, and nothing else.
 *  7. Presenting on the rule: absent reads off and a rule stored before
 *     reads exactly as it did; on, with its occasion (a name kept only when
 *     it is not the default, two dates, a second only with a first); every
 *     malformed value reads as no rule; the body the settings' route takes,
 *     with its refusals; a course with no certificate keeps nothing of it.
 *
 * Every run, person and number here is made up.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { END, RUN, makeFinishWorld } from "./lib/finishWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: END });

const made = await makeFinishWorld("__certificateRuleModel");
const { world, reset, loadTs } = made;
const model = await loadTs("lib/courses/certificateRule/model.ts");
const finishingModel = await loadTs("lib/courses/finishing/model.ts");
const record = await loadTs("lib/courses/finishing/record.ts");
const accountDeletion = await loadTs("lib/firestore/accountDeletion.ts");
const { normalizeCourseRun } = await loadTs("lib/firestore/courses.ts");
const { normalizeCourseEnrolment } = await loadTs("lib/firestore/courseEnrolments.ts");

const SAVED = new Date("2026-11-02T09:30:00Z");
const FIRST = new Date("2026-10-20T14:00:00Z");

/** A stored rule of the new kind on the world's run, giving a certificate. */
function stored(over = {}) {
  return {
    kind: "intake-rule",
    runId: RUN.agi,
    gives: true,
    sessions: { as: "count", atLeast: 3 },
    inPerson: 2,
    pieces: [{ weekId: "w02", blockId: "k2-task", kind: "task" }],
    taught: 6,
    words: "To earn the certificate, come to at least 3 of the 6 sessions.",
    fingerprint: "0123456789abcdef",
    setAt: SAVED,
    firstSetAt: FIRST,
    byUid: "claudia",
    ...over,
  };
}

const rulePath = `courseFinishing/${RUN.agi}`;

describe("1. an intake's rule is a kind of its own that no older reader reads as a number", () => {
  test("the combined form's readers see no rule at all", async () => {
    reset();
    world.db.seed(rulePath, stored({ atLeast: 1 }));
    assert.equal(finishingModel.normalizeFinishRule(RUN.agi, world.db.read(rulePath)), null);
    assert.equal(await record.readFinishRule(world.courseDb, RUN.agi), null);
    assert.equal((await record.readFinishing(world.courseDb, RUN.agi)).rule, null);
    assert.equal((await record.readFinishing(world.courseDb, RUN.agi)).decisions.size, 0, "nor is it a decision about anybody");
  });

  test("somebody who came to every session is not finished by it, as with no rule", async () => {
    reset();
    const run = normalizeCourseRun(RUN.agi, world.db.read(`courseRuns/${RUN.agi}`));
    const place = normalizeCourseEnrolment(`${RUN.agi}__amara`, world.db.read(`courseEnrolments/${RUN.agi}__amara`));
    world.db.seed(rulePath, { kind: "rule", runId: RUN.agi, atLeast: 1, setAt: SAVED });
    assert.equal(await record.finishedForMember(world.courseDb, run, place, END), true, "the combined form's rule finishes her");
    world.db.seed(rulePath, stored());
    assert.equal(await record.finishedForMember(world.courseDb, run, place, END), false, "an intake's rule finishes nobody here");
  });

  test("its id is the run's own, as the combined form's rule is: a run holds one or the other", () => {
    assert.equal(model.intakeRuleId("a-run__r0000001"), finishingModel.finishRuleId("a-run__r0000001"));
  });
});

describe("2. what a stored rule reads as", () => {
  test("every field, as stored", () => {
    assert.deepEqual(model.normalizeIntakeRule(RUN.agi, stored()), {
      runId: RUN.agi,
      gives: true,
      sessions: { as: "count", atLeast: 3 },
      inPerson: 2,
      pieces: [{ weekId: "w02", blockId: "k2-task", kind: "task" }],
      taught: 6,
      words: "To earn the certificate, come to at least 3 of the 6 sessions.",
      fingerprint: "0123456789abcdef",
      setAt: SAVED,
      firstSetAt: FIRST,
      byUid: "claudia",
    });
    const share = model.normalizeIntakeRule(RUN.agi, stored({ sessions: { as: "share", percent: 75 }, byUid: null }));
    assert.deepEqual([share.sessions, share.byUid], [{ as: "share", percent: 75 }, null]);
  });

  test("a course that gives no certificate reads with nothing else, whatever else is stored", () => {
    assert.deepEqual(model.normalizeIntakeRule(RUN.agi, stored({ gives: false })), {
      runId: RUN.agi,
      gives: false,
      sessions: null,
      inPerson: 0,
      pieces: [],
      taught: 0,
      words: "",
      fingerprint: "none",
      setAt: SAVED,
      firstSetAt: FIRST,
      byUid: "claudia",
    });
  });

  test("a document that is not one reads as none", () => {
    const none = (over, id = RUN.agi) => model.normalizeIntakeRule(id, stored(over));
    assert.equal(model.normalizeIntakeRule(RUN.agi, undefined), null);
    assert.equal(none({ kind: "rule" }), null);
    assert.equal(none({ kind: "person" }), null);
    assert.equal(none({}, "another-run"), null, "a run id that is not the document's own");
    assert.equal(none({ gives: "yes" }), null);
    for (const sessions of [null, { as: "count", atLeast: 0 }, { as: "count", atLeast: 61 }, { as: "count", atLeast: 2.5 }, { as: "share", percent: 0 }, { as: "share", percent: 101 }, { as: "half" }]) {
      assert.equal(none({ sessions }), null, JSON.stringify(sessions));
    }
    for (const inPerson of [-1, 61, 1.5, "2", null]) assert.equal(none({ inPerson }), null, String(inPerson));
    for (const taught of [0, 61, null]) assert.equal(none({ taught }), null, String(taught));
    assert.equal(none({ pieces: "none" }), null);
    assert.equal(none({ pieces: [{ weekId: "w01", blockId: "k1", kind: "reflection" }] }), null, "a reflection never counts");
    assert.equal(none({ pieces: [{ weekId: "", blockId: "k1", kind: "task" }] }), null);
    const twentyOne = Array.from({ length: 21 }, (_, index) => ({ weekId: "w01", blockId: `k${index}`, kind: "task" }));
    assert.equal(none({ pieces: twentyOne }), null);
    assert.equal(none({ pieces: twentyOne.slice(0, 20) }).pieces.length, 20);
    assert.equal(none({ words: "" }), null);
    assert.equal(none({ words: "x".repeat(1201) }), null);
    assert.equal(none({ fingerprint: "none" }), null, "a course that gives a certificate has a fingerprint of its words");
    assert.equal(none({ fingerprint: "0123456789ABCDEF" }), null);
  });

  test("a document shaped like a rule but inconsistent reads as no rule, never as one that gives a certificate", () => {
    const none = (over) => model.normalizeIntakeRule(RUN.agi, stored(over));
    assert.equal(none({ sessions: { as: "count", atLeast: 7 } }), null, "more sessions needed than it says are taught");
    assert.equal(none({ sessions: { as: "count", atLeast: 6 } }).sessions.atLeast, 6, "every taught session is a rule");
    assert.equal(none({ inPerson: 4 }), null, "more in person than the sessions needed");
    assert.equal(none({ inPerson: 3 }).inPerson, 3, "all of them in person is a rule");
    assert.equal(none({ sessions: { as: "share", percent: 50 }, inPerson: 4 }), null, "more in person than a share's sessions needed (50% of 6 is 3)");
    assert.equal(none({ sessions: { as: "share", percent: 50 }, inPerson: 3 }).inPerson, 3);
    for (const weekId of ["week2", "w2", "w00", "w61", "w02/x"]) assert.equal(none({ pieces: [{ weekId, blockId: "k2-task", kind: "task" }] }), null, `a piece whose week id names no week: ${weekId}`);
    assert.equal(none({ gives: false, sessions: { as: "count", atLeast: 9 }, inPerson: 9 }).gives, false, "no certificate still reads as none given");
  });
});

describe("3. the sessions needed, as a number", () => {
  const share = (percent) => ({ gives: true, sessions: { as: "share", percent }, inPerson: 0 });
  const count = (atLeast, inPerson = 0) => ({ gives: true, sessions: { as: "count", atLeast }, inPerson });

  test("a share is rounded up and never above the taught sessions", () => {
    assert.equal(model.sessionsNeededOf(share(70), 8), 6, "70% of 8 is 5.6: 6");
    assert.equal(model.sessionsNeededOf(share(50), 6), 3, "a whole share is not rounded");
    assert.equal(model.sessionsNeededOf(share(1), 6), 1, "never below one");
    assert.equal(model.sessionsNeededOf(share(100), 6), 6);
    assert.equal(model.sessionsNeededOf(share(34), 3), 2, "34% of 3 is 1.02: 2");
    assert.equal(model.sessionsNeededOf(share(99), 1), 1, "never above the taught sessions");
    assert.equal(model.sessionsNeededOf(share(70), 10), 7);
    assert.equal(model.sessionsNeededOf(share(70), 0), 1, "a run with no taught session is asked for one, never none");
  });

  test("a count is the count; a course with no certificate needs nothing", () => {
    assert.equal(model.sessionsNeededOf(count(4), 6), 4);
    assert.equal(model.sessionsNeededOf({ gives: false, sessions: null, inPerson: 0 }, 6), 0);
    assert.equal(model.sessionsNeededOf({ gives: false, sessions: { as: "count", atLeast: 4 }, inPerson: 0 }, 6), 0);
  });

  test("the sessions in person are never more than the sessions needed", () => {
    assert.equal(model.inPersonNeededOf(count(4, 2), 6), 2);
    assert.equal(model.inPersonNeededOf({ gives: true, sessions: { as: "share", percent: 50 }, inPerson: 5 }, 6), 3);
    assert.equal(model.inPersonNeededOf({ gives: false, sessions: null, inPerson: 3 }, 6), 0);
  });
});

describe("4. the body the settings' route takes", () => {
  const parse = (raw, taught = 6) => model.parseIntakeRuleSettings(raw, taught);

  test("a course that gives a certificate, by a count or by a share", () => {
    assert.deepEqual(parse({ gives: true, sessions: { as: "count", atLeast: 5 }, inPerson: 4 }), { ok: true, value: { gives: true, sessions: { as: "count", atLeast: 5 }, inPerson: 4 } });
    assert.deepEqual(parse({ gives: true, sessions: { as: "share", percent: 80 }, inPerson: 5 }), { ok: true, value: { gives: true, sessions: { as: "share", percent: 80 }, inPerson: 5 } });
    assert.deepEqual(parse({ gives: true, sessions: { as: "count", atLeast: 6 }, inPerson: 0 }).value.inPerson, 0);
  });

  test("a course that gives none keeps nothing else, whatever the page sent", () => {
    assert.deepEqual(parse({ gives: false, sessions: { as: "count", atLeast: 5 }, inPerson: 4 }), { ok: true, value: { gives: false, sessions: null, inPerson: 0 } });
    assert.deepEqual(parse({ gives: false }, 0), { ok: true, value: { gives: false, sessions: null, inPerson: 0 } }, "even with no taught session");
  });

  test("each refusal in staff words, from one place", () => {
    const error = (raw, taught) => parse(raw, taught).error;
    const R = model.INTAKE_RULE_REFUSALS;
    assert.equal(error(null), R.shape);
    assert.equal(error({ sessions: { as: "count", atLeast: 5 } }), R.shape);
    assert.equal(error({ gives: true, sessions: { as: "count", atLeast: 5 }, inPerson: 0 }, 0), R.noTaught);
    assert.equal(error({ gives: true, inPerson: 0 }), R.sessions);
    assert.equal(error({ gives: true, sessions: { as: "most" }, inPerson: 0 }), R.sessions);
    assert.equal(error({ gives: true, sessions: { as: "count", atLeast: 0 }, inPerson: 0 }), R.count);
    assert.equal(error({ gives: true, sessions: { as: "count", atLeast: "5" }, inPerson: 0 }), R.count);
    assert.equal(error({ gives: true, sessions: { as: "share", percent: 120 }, inPerson: 0 }), R.percent);
    assert.equal(error({ gives: true, sessions: { as: "count", atLeast: 3 }, inPerson: -1 }), R.inPerson);
    assert.equal(error({ gives: true, sessions: { as: "count", atLeast: 3 } }), R.inPerson);
    assert.equal(error({ gives: true, sessions: { as: "count", atLeast: 7 }, inPerson: 0 }), "The sessions needed can’t be more than the 6 taught sessions.");
    assert.equal(error({ gives: true, sessions: { as: "count", atLeast: 2 }, inPerson: 0 }, 1), "The sessions needed can’t be more than the 1 taught session.");
    assert.equal(error({ gives: true, sessions: { as: "count", atLeast: 3 }, inPerson: 4 }), "The sessions in person can’t be more than the 3 sessions needed.");
    assert.equal(error({ gives: true, sessions: { as: "share", percent: 10 }, inPerson: 2 }), "The sessions in person can’t be more than the 1 session needed.");
  });

  test("the refusals say nothing a person taking part reads, and no dash", () => {
    const all = [...Object.values(model.INTAKE_RULE_REFUSALS), model.moreThanTaughtWords(6), model.inPersonAboveNeededWords(1)].join(" ");
    assert.doesNotMatch(all, /—|–|\bgrade|\bscore|\bflag|\bprogramme\b|\bround\b/i);
  });
});

describe("5. the offers' check, and the taught sessions", () => {
  test("a course's offers may go once its rule is saved, giving a certificate or not", () => {
    assert.equal(model.offersOpenFor(null), false);
    assert.equal(model.offersOpenFor(model.normalizeIntakeRule(RUN.agi, stored())), true);
    assert.equal(model.offersOpenFor(model.normalizeIntakeRule(RUN.agi, stored({ gives: false }))), true);
  });

  test("the taught sessions are the plan's sessions, a week with no session left out", () => {
    const plan = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}`, ...(n === 4 || n === 7 ? { sessions: "none" } : {}) }));
    const run = normalizeCourseRun("run-taught", { courseId: "c", courseTitle: "A course", label: "A term", status: "running", enrolMode: "admissions", startDate: "2031-01-06", weekPlan: plan });
    assert.equal(model.taughtSessionsOf(run), 6);
    assert.equal(model.taughtSessionsOf(normalizeCourseRun("run-none", { ...run, weekPlan: [] })), 0);
  });
});

describe("6. an account that is deleted", () => {
  test("who last saved the rule is cleared, and the rule is kept whole", async () => {
    reset();
    world.db.seed(rulePath, stored({ byUid: "claudia" }));
    world.db.seed("courseFinishing/another-run", stored({ runId: "another-run", byUid: "tess" }));
    assert.equal(await accountDeletion.clearCourseFinishing(world.courseDb, "claudia"), 1);
    const after = world.db.read(rulePath);
    assert.equal(after.byUid, null);
    assert.deepEqual({ ...after, byUid: "claudia" }, stored({ byUid: "claudia" }), "nothing else of it changes");
    assert.equal(world.db.read("courseFinishing/another-run").byUid, "tess");
    assert.equal(model.normalizeIntakeRule(RUN.agi, after).byUid, null, "and it still reads as the rule");
  });
});

describe("7. presenting, on the rule", () => {
  const DAY = { dateKey: "2031-03-14", startTimeLocal: "17:30", place: "The old boathouse" };
  const LATER = { dateKey: "2031-03-21", startTimeLocal: "", place: "" };
  const on = (symposium = { first: DAY, second: null }, over = {}) => stored({ presenting: true, symposium, ...over });

  test("absent reads off: a rule stored before reads exactly as it did, with no key of presenting", () => {
    const read = model.normalizeIntakeRule(RUN.agi, stored());
    assert.deepEqual(Object.keys(read).sort(), ["byUid", "fingerprint", "firstSetAt", "gives", "inPerson", "pieces", "runId", "sessions", "setAt", "taught", "words"]);
  });

  test("on, with its occasion: as stored, a name kept only where it is not the default", () => {
    const read = model.normalizeIntakeRule(RUN.agi, on());
    assert.deepEqual([read.presenting, read.symposium], [true, { first: DAY, second: null }]);
    assert.deepEqual(model.normalizeIntakeRule(RUN.agi, on({ name: "the open evening", first: DAY, second: LATER })).symposium, { name: "the open evening", first: DAY, second: LATER });
    assert.deepEqual(model.normalizeIntakeRule(RUN.agi, on({ first: null, second: null })).symposium, { first: null, second: null }, "no date set yet");
    assert.deepEqual(model.normalizeIntakeRule(RUN.agi, on({ name: "the symposium", first: null, second: null })).symposium, { first: null, second: null }, "the default stored by hand reads as none");
  });

  test("every value no rule can hold reads as no rule, failing closed", () => {
    const none = (over) => model.normalizeIntakeRule(RUN.agi, stored(over));
    for (const presenting of [false, "yes", 1, null]) assert.equal(none({ presenting, symposium: { first: null, second: null } }), null, String(presenting));
    assert.equal(none({ symposium: { first: DAY, second: null } }), null, "an occasion without presenting");
    assert.equal(none({ presenting: true }), null, "presenting without its occasion");
    assert.equal(none({ presenting: true, symposium: "soon" }), null);
    assert.equal(none({ presenting: true, symposium: { second: null } }), null, "a first date neither set nor null");
    assert.equal(none({ presenting: true, symposium: { first: null, second: LATER } }), null, "a second date with no first");
    for (const date of [
      { ...DAY, dateKey: "2031-02-30" },
      { ...DAY, dateKey: "14/03/2031" },
      { ...DAY, startTimeLocal: "25:00" },
      { ...DAY, startTimeLocal: "5.30pm" },
      { ...DAY, place: "x".repeat(121) },
      { ...DAY, place: "two\nlines" },
      { ...DAY, place: " spaced " },
      { dateKey: "2031-03-14", startTimeLocal: "17:30" },
    ]) {
      assert.equal(none({ presenting: true, symposium: { first: date, second: null } }), null, JSON.stringify(date));
    }
    for (const name of ["", " the open evening", "x".repeat(41), "two\nlines", 7, null]) {
      assert.equal(none({ presenting: true, symposium: { name, first: null, second: null } }), null, JSON.stringify(name));
    }
    assert.equal(model.normalizeIntakeRule(RUN.agi, on({ first: { ...DAY, place: "x".repeat(120) }, second: null })).symposium.first.place.length, 120);
  });

  test("a course that gives no certificate reads with nothing of presenting, whatever is stored", () => {
    const read = model.normalizeIntakeRule(RUN.agi, on(undefined, { gives: false }));
    assert.equal("presenting" in read || "symposium" in read, false);
  });

  const parse = (raw, taught = 6) => model.parseIntakeRuleSettings(raw, taught);
  const BASE = { gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 2 };

  test("the body: off or absent keeps no occasion; on keeps it, the name trimmed and the default dropped", () => {
    assert.deepEqual(parse({ ...BASE, presenting: false, symposium: { first: DAY } }), { ok: true, value: BASE });
    assert.deepEqual(parse({ ...BASE, symposium: { first: DAY } }), { ok: true, value: BASE });
    assert.deepEqual(parse({ ...BASE, presenting: true }), { ok: true, value: { ...BASE, presenting: true, symposium: { first: null, second: null } } }, "no date set yet");
    assert.deepEqual(parse({ ...BASE, presenting: true, symposium: { name: "  the open evening ", first: { dateKey: "2031-03-14", place: "  The old boathouse " }, second: null } }).value.symposium, {
      name: "the open evening",
      first: { dateKey: "2031-03-14", startTimeLocal: "", place: "The old boathouse" },
      second: null,
    });
    for (const name of ["the symposium", "", "   ", null]) {
      assert.deepEqual(parse({ ...BASE, presenting: true, symposium: { name, first: DAY, second: LATER } }).value.symposium, { first: DAY, second: LATER }, JSON.stringify(name));
    }
    assert.deepEqual(parse({ gives: false, presenting: true, symposium: { first: DAY } }), { ok: true, value: { gives: false, sessions: null, inPerson: 0 } }, "no certificate keeps nothing of presenting");
  });

  test("what the body keeps, sent again, is kept unchanged: the writer checks it a second time", () => {
    const first = parse({ ...BASE, presenting: true, symposium: { name: "the open evening", first: DAY, second: LATER } }).value;
    assert.deepEqual(parse(first), { ok: true, value: first });
  });

  test("each refusal in staff words, from one place", () => {
    const R = model.INTAKE_RULE_REFUSALS;
    const error = (over) => parse({ ...BASE, presenting: true, ...over }).error;
    assert.equal(parse({ ...BASE, presenting: "yes" }).error, R.presenting);
    assert.equal(error({ symposium: "soon" }), R.dates);
    assert.equal(error({ symposium: { first: "2031-03-14" } }), R.dates);
    assert.equal(error({ symposium: { first: null, second: LATER } }), R.secondNeedsFirst);
    assert.equal(error({ symposium: { first: { ...DAY, dateKey: "2031-02-30" } } }), R.notADate);
    assert.equal(error({ symposium: { first: { ...DAY, startTimeLocal: "5.30pm" } } }), R.notATime);
    assert.equal(error({ symposium: { first: { ...DAY, place: "x".repeat(121) } } }), R.place);
    assert.equal(error({ symposium: { first: { ...DAY, place: "two\nlines" } } }), R.place);
    assert.equal(error({ symposium: { name: "x".repeat(41), first: null } }), R.occasion);
    assert.equal(error({ symposium: { name: "two\nlines", first: null } }), R.occasion);
    assert.equal(error({ symposium: { name: 7, first: null } }), R.occasion);
    assert.deepEqual(
      [R.presenting, R.dates, R.occasion, R.secondNeedsFirst, R.notADate, R.notATime, R.place],
      [
        "Say whether presenting counts towards the certificate.",
        "Send the dates as a first and a second, each a day or nothing yet.",
        "The name has to be one line, 40 characters at most.",
        "Set the first date before a second one.",
        "That isn’t a date.",
        "A start time is like 18:00.",
        "The place has to be one line, 120 characters at most.",
      ],
    );
  });
});
