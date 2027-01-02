/**
 * THE SENTENCE OF AN INTAKE'S CERTIFICATE RULE, ITS STAFF LINES, AND ITS ONE
 * WRITER (`src/lib/courses/certificateRule/words.ts` and `write.ts`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *
 *  1. The sentence is built from the settings, and only here: every variant
 *     (in person or not, all in person, every session, one session, no
 *     piece, one, three), and a course with no certificate says nothing.
 *  2. The staff lines: the rule in one line and on a card.
 *  3. What is short, in words.
 *  4. The one writer: the pieces read from the weeks, the taught sessions
 *     from the plan, a share rounded up into the words, the fingerprint, the
 *     first save's time kept, who saved it; a course with no certificate
 *     stores no words; each refusal writes nothing; the combined form's rule
 *     is never written over.
 *  5. Presenting in the words: the clause last in every variant, with the
 *     default name of the occasion and with another, the pieces' clause
 *     without its "and"; with presenting off every variant byte for byte
 *     what it was; no date, time or place in the words; the staff lines and
 *     "not presented"; the occasion's name and the ways' words.
 *  6. Presenting through the one writer: off, the stored document is what
 *     it was; a rule stored before reads and saves unchanged, with its
 *     fingerprint; a date, a time, a place or a second date changes neither
 *     the words nor the fingerprint; the switch and the name change both.
 *
 * Every course, title, person and number here is made up.
 */
import { createHash } from "node:crypto";
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { END, RUN, makeFinishWorld } from "./lib/finishWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: END });

const made = await makeFinishWorld("__certificateRuleWords");
const { world, reset, loadTs } = made;
const words = await loadTs("lib/courses/certificateRule/words.ts");
const write = await loadTs("lib/courses/certificateRule/write.ts");
const { normalizeCourseRun } = await loadTs("lib/firestore/courses.ts");

const AFTER =
  " If you don’t, we’ll record that you audited the course. Keep on top of your sessions and arrange a swap early if you can’t make yours." +
  " The certificate is for work you’ve done yourself. If it’s clear you haven’t done the readings or written your own answers, we may ask you to do a piece again, or record that you audited the course.";

const map = { kind: "task", weekNumber: 3, name: "Map the harbour" };
const answerThree = { kind: "answer", weekNumber: 3, name: "" };
const sketch = { kind: "linkBox", weekNumber: 5, name: "Your sketch of the lock" };
const facts = (over) => ({ gives: true, needed: 4, taught: 7, inPerson: 2, pieces: [map], ...over });

describe("1. the sentence is built from the settings, and only here", () => {
  const sentence = (over) => words.certificateRuleSentence(facts(over));

  test("the frame, with a number in person and one piece", () => {
    assert.equal(sentence({}), `To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person, and hand in Map the harbour from week 3.${AFTER}`);
  });

  test("with none in person, and with no piece", () => {
    assert.equal(sentence({ inPerson: 0 }), `To earn the certificate, come to at least 4 of the 7 sessions, and hand in Map the harbour from week 3.${AFTER}`);
    assert.equal(sentence({ pieces: [] }), `To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person.${AFTER}`);
    assert.equal(sentence({ inPerson: 0, pieces: [] }), `To earn the certificate, come to at least 4 of the 7 sessions.${AFTER}`);
  });

  test("three pieces, joined as the site joins a list, a written answer named as one", () => {
    assert.equal(
      sentence({ pieces: [map, answerThree, sketch] }),
      `To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person, and hand in Map the harbour from week 3, the written answer from week 3 and Your sketch of the lock from week 5.${AFTER}`,
    );
    assert.equal(sentence({ pieces: [map, sketch] }).split(".")[0], "To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person, and hand in Map the harbour from week 3 and Your sketch of the lock from week 5");
  });

  test("all of them in person, every session, and a course of one session", () => {
    assert.equal(sentence({ inPerson: 4 }).split(".")[0], "To earn the certificate, come to at least 4 of the 7 sessions, all of them in person, and hand in Map the harbour from week 3");
    assert.equal(sentence({ needed: 7, inPerson: 3 }).split(".")[0], "To earn the certificate, come to all 7 sessions, 3 of them in person, and hand in Map the harbour from week 3");
    assert.equal(sentence({ needed: 1, taught: 1, inPerson: 0, pieces: [] }), `To earn the certificate, come to the session.${AFTER}`);
  });

  test("a title is used exactly as the editor holds it, less its spaces at either end", () => {
    assert.match(sentence({ pieces: [{ kind: "task", weekNumber: 2, name: "  a study of tides  " }] }), /and hand in a study of tides from week 2\./);
  });

  test("a course that gives no certificate says nothing at all", () => {
    assert.equal(sentence({ gives: false }), null);
    assert.equal(words.ruleSummaryWords(facts({ gives: false })), null);
    assert.equal(words.ruleCardWords(facts({ gives: false })), null);
  });

  test("no dash, no gendered word, nothing a member must not read", () => {
    const all = [sentence({ pieces: [map, answerThree, sketch] }), words.ruleSummaryWords(facts({})), words.ruleCardWords(facts({})), ...Object.values(words.STANDING_WORDS), words.AT_THE_LIMIT_MEANS].join(" ");
    assert.doesNotMatch(all, /—|–|\b(he|she|his|her)\b|\bgrade|\bscore|\bmark\b|\bcollate/i);
  });
});

describe("2. the staff lines", () => {
  test("the rule in one line", () => {
    assert.equal(words.ruleSummaryWords(facts({})), "4 of the 7 sessions, 2 of them in person, and Map the harbour from week 3 handed in.");
    assert.equal(words.ruleSummaryWords(facts({ inPerson: 0, pieces: [map, sketch] })), "4 of the 7 sessions, and Map the harbour from week 3 and Your sketch of the lock from week 5 handed in.");
    assert.equal(words.ruleSummaryWords(facts({ inPerson: 0, pieces: [] })), "4 of the 7 sessions.");
  });

  test("the rule on a card", () => {
    assert.equal(words.ruleCardWords(facts({ pieces: [map, sketch] })), "4 of 7 sessions · 2 in person · 2 handed in");
    assert.equal(words.ruleCardWords(facts({ inPerson: 0, pieces: [] })), "4 of 7 sessions");
  });

  test("the words of each state", () => {
    assert.deepEqual(words.STANDING_WORDS, { "on-track": "On track", "at-the-limit": "At the limit", "past-the-rule": "Past the rule", meets: "Meets the rule" });
    assert.equal(words.AT_THE_LIMIT_MEANS, "At the limit means they need every session left, or every one left in person.");
  });
});

describe("3. what is short, in words", () => {
  const short = (over) => words.shortWords({ joinedWeek: null, sessionsShort: 0, inPerson: 3, inPersonNeeded: 2, missing: [], ...over });

  test("each part, and the parts joined with each after the first lower case", () => {
    assert.equal(short({}), null, "nothing short");
    assert.equal(short({ sessionsShort: 1 }), "1 session short");
    assert.equal(short({ sessionsShort: 2 }), "2 sessions short");
    assert.equal(short({ inPerson: 1, inPersonNeeded: 3 }), "1 in person, needs 3");
    assert.equal(short({ missing: [map] }), "No Map the harbour");
    assert.equal(short({ sessionsShort: 1, missing: [map] }), "1 session short, no Map the harbour");
    assert.equal(short({ sessionsShort: 2, inPerson: 0, inPersonNeeded: 2, missing: [map, sketch] }), "2 sessions short, 0 in person, needs 2, no Map the harbour, no Your sketch of the lock");
  });

  test("somebody who joined late: their words begin with the week they joined, only when something is short", () => {
    assert.equal(short({ joinedWeek: 3, sessionsShort: 1 }), "Joined in week 3, 1 session short");
    assert.equal(short({ joinedWeek: 3, missing: [map] }), "Joined in week 3, no Map the harbour");
    assert.equal(short({ joinedWeek: 3 }), null);
  });

  test("no rule in person asks nothing in person", () => {
    assert.equal(short({ inPerson: 0, inPersonNeeded: 0 }), null);
  });
});

// ---------------------------------------------------------------------------
// 4. The one writer
// ---------------------------------------------------------------------------

const RULE_PATH = `courseFinishing/${RUN.agi}`;
const p = (text) => ({ type: "p", runs: [{ text }] });
const task = (id, title, counts) => ({ id, type: "task", title, what: [p("Do it.")], closes: "tick", linkLabel: "", question: "", answerWords: null, driveOnly: false, minutes: null, ...(counts ? { countsForCertificate: true } : {}) });
const weekOf = (weekNumber, blocks) => ({ id: `w0${weekNumber}`, weekNumber, summary: "", materials: [], exercises: [], checklist: [], blocks: [{ id: `s${weekNumber}`, type: "part", title: "Part", time: "", framing: [], blocks }] });

/** A run of six taught weeks out of seven, the fourth with no session. */
function runOf(id = RUN.agi) {
  const weekPlan = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}`, ...(n === 4 ? { sessions: "none" } : {}) }));
  return normalizeCourseRun(id, { courseId: "c", courseTitle: "A course", label: "A term", status: "running", enrolMode: "admissions", startDate: "2031-01-06", weekPlan });
}

const WEEKS = [weekOf(2, [task("t2", "Map the harbour", true), task("t2b", "Not counted", false)]), weekOf(6, [task("t6", "Your sketch of the lock", true)])];

/** One save, as the route makes it: the writer inside a transaction. */
async function save(settings, { weeks = WEEKS, byUid = "claudia", run = runOf() } = {}) {
  return world.courseDb.runTransaction((tx) => write.writeIntakeRuleIn(tx, world.courseDb, { run, settings, weeks, byUid }));
}

describe("4. the one writer", () => {
  test("the first save: pieces from the weeks, taught from the plan, a share rounded up into the words (60% of 6 is 3.6: 4), who saved it and when", async () => {
    reset();
    const result = await save({ gives: true, sessions: { as: "share", percent: 60 }, inPerson: 2 });
    const stored = world.db.read(RULE_PATH);
    const sentence = `To earn the certificate, come to at least 4 of the 6 sessions, 2 of them in person, and hand in Map the harbour from week 2 and Your sketch of the lock from week 6.${AFTER}`;
    assert.deepEqual(stored, {
      kind: "intake-rule",
      runId: RUN.agi,
      gives: true,
      sessions: { as: "share", percent: 60 },
      inPerson: 2,
      pieces: [
        { weekId: "w02", blockId: "t2", kind: "task" },
        { weekId: "w06", blockId: "t6", kind: "task" },
      ],
      taught: 6,
      words: sentence,
      fingerprint: createHash("sha256").update(sentence).digest("hex").slice(0, 16),
      byUid: "claudia",
      setAt: END,
      firstSetAt: END,
    });
    assert.deepEqual([result.first, result.wordsChanged, result.before], [true, true, null]);
    assert.deepEqual(result.pieces.map((piece) => piece.name), ["Map the harbour", "Your sketch of the lock"]);
  });

  test("a later save keeps the first save's time, and says whether the words changed", async () => {
    reset();
    await save({ gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 });
    const later = new Date(END.getTime() + 86_400_000);
    mock.timers.setTime(later.getTime());
    try {
      const same = await save({ gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 }, { byUid: "tess" });
      assert.deepEqual([same.first, same.wordsChanged], [false, false]);
      assert.deepEqual([world.db.read(RULE_PATH).firstSetAt, world.db.read(RULE_PATH).setAt, world.db.read(RULE_PATH).byUid], [END, later, "tess"]);
      const changed = await save({ gives: true, sessions: { as: "count", atLeast: 5 }, inPerson: 0 });
      assert.deepEqual([changed.first, changed.wordsChanged, changed.before.sessions], [false, true, { as: "count", atLeast: 4 }]);
      assert.deepEqual(world.db.read(RULE_PATH).firstSetAt, END);
    } finally {
      mock.timers.setTime(END.getTime());
    }
  });

  test("a switch or a title changed in the weeks reaches the words only through a save", async () => {
    reset();
    await save({ gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 });
    const before = world.db.read(RULE_PATH).words;
    const renamed = [weekOf(2, [task("t2", "Map the river", true)])];
    const again = await save({ gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 }, { weeks: renamed });
    assert.notEqual(world.db.read(RULE_PATH).words, before);
    assert.match(world.db.read(RULE_PATH).words, /hand in Map the river from week 2\./);
    assert.deepEqual([again.wordsChanged, world.db.read(RULE_PATH).pieces], [true, [{ weekId: "w02", blockId: "t2", kind: "task" }]]);
  });

  test("a course that gives no certificate stores no words, no pieces and the fixed fingerprint", async () => {
    reset();
    const result = await save({ gives: false, sessions: null, inPerson: 0 });
    const stored = world.db.read(RULE_PATH);
    assert.deepEqual([stored.gives, stored.sessions, stored.inPerson, stored.pieces, stored.words, stored.fingerprint], [false, null, 0, [], "", "none"]);
    assert.deepEqual([result.first, result.wordsChanged], [true, false]);
  });

  test("each refusal writes nothing", async () => {
    reset();
    const before = made.everything();
    await assert.rejects(save({ gives: true, sessions: { as: "count", atLeast: 7 }, inPerson: 0 }), (err) => err.name === "IntakeRuleRefused" && err.words === "The sessions needed can’t be more than the 6 taught sessions.");
    await assert.rejects(save({ gives: true, sessions: { as: "count", atLeast: 3 }, inPerson: 4 }), (err) => err.words === "The sessions in person can’t be more than the 3 sessions needed.");
    const many = [weekOf(2, Array.from({ length: 21 }, (_, index) => task(`t${index}`, `Piece ${index}`, true)))];
    await assert.rejects(save({ gives: true, sessions: { as: "count", atLeast: 3 }, inPerson: 0 }, { weeks: many }), (err) => err.words.startsWith("At most 20 pieces"));
    const long = [weekOf(2, Array.from({ length: 12 }, (_, index) => task(`t${index}`, `${"A long title ".repeat(6)}${index}`, true)))];
    await assert.rejects(save({ gives: true, sessions: { as: "count", atLeast: 3 }, inPerson: 0 }, { weeks: long }), (err) => err.words.startsWith("The sentence people read would be too long"));
    assert.equal(made.everything(), before);
  });

  test("the combined form's rule is never written over", async () => {
    reset();
    world.db.seed(RULE_PATH, { kind: "rule", runId: RUN.agi, atLeast: 4, setAt: END });
    const before = made.everything();
    await assert.rejects(save({ gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 }), /another kind/);
    assert.equal(made.everything(), before);
  });

  test("what a save would store can be asked without writing, and is what the save stores", async () => {
    reset();
    const settings = { gives: true, sessions: { as: "count", atLeast: 6 }, inPerson: 6 };
    const built = write.intakeRuleToStore({ run: runOf(), settings, weeks: WEEKS });
    assert.equal(built.ok, true);
    assert.match(built.fields.words, /^To earn the certificate, come to all 6 sessions, all of them in person, and hand in/);
    await save(settings);
    const { kind, byUid, setAt, firstSetAt, ...rest } = world.db.read(RULE_PATH);
    assert.deepEqual([kind, byUid, setAt, firstSetAt], ["intake-rule", "claudia", END, END]);
    assert.deepEqual(rest, built.fields);
  });
});

// ---------------------------------------------------------------------------
// 5. Presenting in the words
// ---------------------------------------------------------------------------

describe("5. presenting in the words", () => {
  const CLAUSE = ", and present your work, in person at the symposium if you can";
  const on = (over, symposium = { first: null, second: null }) => words.certificateRuleSentence(facts({ presenting: true, symposium, ...over }));
  const off = (over) => words.certificateRuleSentence(facts(over));
  const VARIANTS = [
    ["in person and one piece", {}, "come to at least 4 of the 7 sessions, 2 of them in person, hand in Map the harbour from week 3"],
    ["none in person", { inPerson: 0 }, "come to at least 4 of the 7 sessions, hand in Map the harbour from week 3"],
    ["no piece", { pieces: [] }, "come to at least 4 of the 7 sessions, 2 of them in person"],
    ["neither", { inPerson: 0, pieces: [] }, "come to at least 4 of the 7 sessions"],
    ["three pieces", { pieces: [map, answerThree, sketch] }, "come to at least 4 of the 7 sessions, 2 of them in person, hand in Map the harbour from week 3, the written answer from week 3 and Your sketch of the lock from week 5"],
    ["all of them in person", { inPerson: 4 }, "come to at least 4 of the 7 sessions, all of them in person, hand in Map the harbour from week 3"],
    ["every session", { needed: 7, inPerson: 3 }, "come to all 7 sessions, 3 of them in person, hand in Map the harbour from week 3"],
    ["a course of one session", { needed: 1, taught: 1, inPerson: 0, pieces: [] }, "come to the session"],
  ];

  for (const [name, over, middle] of VARIANTS) {
    test(`the clause last: ${name}`, () => {
      assert.equal(on(over), `To earn the certificate, ${middle}${CLAUSE}.${AFTER}`);
    });
  }

  test("with presenting off, every variant is byte for byte what it was, whatever occasion is handed in", () => {
    const before = {
      "in person and one piece": `To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person, and hand in Map the harbour from week 3.${AFTER}`,
      "none in person": `To earn the certificate, come to at least 4 of the 7 sessions, and hand in Map the harbour from week 3.${AFTER}`,
      "no piece": `To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person.${AFTER}`,
      neither: `To earn the certificate, come to at least 4 of the 7 sessions.${AFTER}`,
      "three pieces": `To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person, and hand in Map the harbour from week 3, the written answer from week 3 and Your sketch of the lock from week 5.${AFTER}`,
      "all of them in person": `To earn the certificate, come to at least 4 of the 7 sessions, all of them in person, and hand in Map the harbour from week 3.${AFTER}`,
      "every session": `To earn the certificate, come to all 7 sessions, 3 of them in person, and hand in Map the harbour from week 3.${AFTER}`,
      "a course of one session": `To earn the certificate, come to the session.${AFTER}`,
    };
    for (const [name, over] of VARIANTS) {
      assert.equal(off(over), before[name], name);
      assert.equal(off({ ...over, presenting: false, symposium: { name: "the open evening", first: null, second: null } }), before[name], name);
      assert.equal(off({ ...over, symposium: { name: "the open evening" } }), before[name], name);
    }
    assert.equal(words.certificateRuleSentence(facts({ gives: false, presenting: true })), null, "no certificate says nothing, presenting or not");
  });

  test("another name for the occasion reads in the clause, as set", () => {
    assert.equal(on({ inPerson: 0, pieces: [] }, { name: "the open evening", first: null, second: null }), `To earn the certificate, come to at least 4 of the 7 sessions, and present your work, in person at the open evening if you can.${AFTER}`);
    assert.match(on({}, { name: "Harbour Night", first: null, second: null }), /, hand in Map the harbour from week 3, and present your work, in person at Harbour Night if you can\./);
  });

  test("no date, time or place is in the words: setting, moving or taking one off changes nothing", () => {
    const none = on({});
    const first = { dateKey: "2031-03-14", startTimeLocal: "17:30", place: "The old boathouse" };
    for (const symposium of [
      { first, second: null },
      { first: { ...first, dateKey: "2031-03-15" }, second: null },
      { first: { ...first, startTimeLocal: "" }, second: null },
      { first: { ...first, place: "The long gallery" }, second: null },
      { first, second: { dateKey: "2031-03-21", startTimeLocal: "12:00", place: "" } },
    ]) {
      assert.equal(on({}, symposium), none, JSON.stringify(symposium));
    }
  });

  test("the staff lines", () => {
    const staff = (over) => ({ ...facts(over), presenting: true });
    assert.equal(words.ruleSummaryWords(staff({})), "4 of the 7 sessions, 2 of them in person, Map the harbour from week 3 handed in, and presented.");
    assert.equal(words.ruleSummaryWords(staff({ inPerson: 0, pieces: [map, sketch] })), "4 of the 7 sessions, Map the harbour from week 3 and Your sketch of the lock from week 5 handed in, and presented.");
    assert.equal(words.ruleSummaryWords(staff({ pieces: [] })), "4 of the 7 sessions, 2 of them in person, and presented.");
    assert.equal(words.ruleSummaryWords(staff({ inPerson: 0, pieces: [] })), "4 of the 7 sessions, and presented.");
    assert.equal(words.ruleCardWords(staff({ pieces: [map, sketch] })), "4 of 7 sessions · 2 in person · 2 handed in · presented");
    assert.equal(words.ruleCardWords(staff({ inPerson: 0, pieces: [] })), "4 of 7 sessions · presented");
    assert.equal(words.ruleSummaryWords(facts({ presenting: false })), "4 of the 7 sessions, 2 of them in person, and Map the harbour from week 3 handed in.", "off: as it was");
    assert.equal(words.ruleCardWords(facts({ presenting: false, pieces: [map, sketch] })), "4 of 7 sessions · 2 in person · 2 handed in", "off: as it was");
  });

  test("not presented, last of what is short", () => {
    const short = (over) => words.shortWords({ joinedWeek: null, sessionsShort: 0, inPerson: 3, inPersonNeeded: 2, missing: [], ...over });
    assert.equal(short({ notPresented: true }), "Not presented");
    assert.equal(short({ sessionsShort: 1, notPresented: true }), "1 session short, not presented");
    assert.equal(short({ sessionsShort: 1, missing: [map], notPresented: true }), "1 session short, no Map the harbour, not presented");
    assert.equal(short({ joinedWeek: 3, notPresented: true }), "Joined in week 3, not presented");
    assert.equal(short({ notPresented: false }), null);
  });

  test("the occasion's name, at the start of a line too, and the ways' words in order", () => {
    assert.equal(words.DEFAULT_OCCASION, "the symposium");
    assert.deepEqual([words.occasionOf(null), words.occasionOf({}), words.occasionOf({ symposium: { first: null, second: null } })], ["the symposium", "the symposium", "the symposium"]);
    assert.deepEqual([words.occasionOf({ symposium: { name: "the open evening" } }), words.occasionAtLineStartOf({ symposium: { name: "the open evening" } })], ["the open evening", "The open evening"]);
    assert.equal(words.occasionAtLineStartOf(null), "The symposium");
    const rule = { symposium: { name: "the open evening" } };
    assert.deepEqual(
      ["first-date", "second-date", "live-call", "recorded"].map((way) => words.presentingWayWords(way, rule)),
      ["in person at the open evening", "in person on the second date", "live over a video call", "in a video recorded beforehand"],
    );
    assert.equal(words.presentingWayWords("first-date", null), "in person at the symposium");
  });

  test("no dash, no gendered word, nothing a member must not read", () => {
    const all = [on({ pieces: [map, answerThree, sketch] }), words.ruleSummaryWords({ ...facts({}), presenting: true }), words.shortWords({ joinedWeek: 2, sessionsShort: 1, inPerson: 0, inPersonNeeded: 0, missing: [], notPresented: true })].join(" ");
    assert.doesNotMatch(all, /—|–|\b(he|she|his|her)\b|\bgrade|\bscore|\bmark\b|\bcollate/i);
  });
});

// ---------------------------------------------------------------------------
// 6. Presenting through the one writer
// ---------------------------------------------------------------------------

describe("6. presenting through the one writer", () => {
  const BASE = { gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 2 };
  const FIRST = { dateKey: "2031-03-14", startTimeLocal: "17:30", place: "The old boathouse" };
  const SECOND = { dateKey: "2031-03-21", startTimeLocal: "12:00", place: "" };
  const OFF_WORDS = `To earn the certificate, come to at least 4 of the 6 sessions, 2 of them in person, and hand in Map the harbour from week 2 and Your sketch of the lock from week 6.${AFTER}`;
  const ON_WORDS = `To earn the certificate, come to at least 4 of the 6 sessions, 2 of them in person, hand in Map the harbour from week 2 and Your sketch of the lock from week 6, and present your work, in person at the symposium if you can.${AFTER}`;
  const print = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

  test("presenting off: the stored document is byte for byte what it was, whatever occasion the page sent", async () => {
    reset();
    await save(BASE);
    const plain = made.everything();
    reset();
    await save({ ...BASE, presenting: false, symposium: { name: "the open evening", first: FIRST, second: SECOND } });
    assert.equal(made.everything(), plain);
    const stored = world.db.read(RULE_PATH);
    assert.deepEqual([stored.words, stored.fingerprint, "presenting" in stored, "symposium" in stored], [OFF_WORDS, print(OFF_WORDS), false, false]);
  });

  test("a rule stored before reads unchanged, and saving the same settings again changes neither its words nor its fingerprint", async () => {
    reset();
    const before = { kind: "intake-rule", runId: RUN.agi, gives: true, sessions: BASE.sessions, inPerson: 2, pieces: [{ weekId: "w02", blockId: "t2", kind: "task" }, { weekId: "w06", blockId: "t6", kind: "task" }], taught: 6, words: OFF_WORDS, fingerprint: print(OFF_WORDS), byUid: "tess", setAt: END, firstSetAt: END };
    world.db.seed(RULE_PATH, before);
    const model = await loadTs("lib/courses/certificateRule/model.ts");
    const { kind, ...fields } = before;
    assert.equal(kind, "intake-rule");
    assert.deepEqual(model.normalizeIntakeRule(RUN.agi, world.db.read(RULE_PATH)), fields);
    const again = await save(BASE);
    assert.deepEqual([again.first, again.wordsChanged, world.db.read(RULE_PATH).fingerprint], [false, false, print(OFF_WORDS)]);
    assert.deepEqual(world.db.read(RULE_PATH), { ...before, byUid: "claudia" });
  });

  test("presenting on: both keys stored, and the sentence says it", async () => {
    reset();
    const result = await save({ ...BASE, presenting: true, symposium: { first: FIRST, second: null } });
    const stored = world.db.read(RULE_PATH);
    assert.deepEqual([stored.presenting, stored.symposium, stored.words, stored.fingerprint], [true, { first: FIRST, second: null }, ON_WORDS, print(ON_WORDS)]);
    assert.deepEqual([result.written.presenting, result.written.symposium], [true, { first: FIRST, second: null }]);
  });

  test("a date set, moved or taken off, a time, a place, a second date: the words and the fingerprint do not change", async () => {
    reset();
    await save({ ...BASE, presenting: true });
    const words0 = world.db.read(RULE_PATH).words;
    for (const symposium of [
      { first: FIRST, second: null },
      { first: { ...FIRST, dateKey: "2031-03-15" }, second: null },
      { first: { ...FIRST, startTimeLocal: "18:00", place: "The long gallery" }, second: null },
      { first: FIRST, second: SECOND },
      { first: FIRST, second: null },
      { first: null, second: null },
    ]) {
      const result = await save({ ...BASE, presenting: true, symposium });
      assert.deepEqual([result.wordsChanged, world.db.read(RULE_PATH).words, world.db.read(RULE_PATH).fingerprint], [false, words0, print(ON_WORDS)], JSON.stringify(symposium));
      assert.deepEqual(world.db.read(RULE_PATH).symposium, symposium, "the dates are kept as set");
    }
  });

  test("the switch and the name change the words and the fingerprint", async () => {
    reset();
    await save(BASE);
    const on = await save({ ...BASE, presenting: true, symposium: { first: FIRST, second: null } });
    assert.deepEqual([on.wordsChanged, world.db.read(RULE_PATH).fingerprint], [true, print(ON_WORDS)]);
    const renamed = await save({ ...BASE, presenting: true, symposium: { name: "the open evening", first: FIRST, second: null } });
    const renamedWords = ON_WORDS.replace("in person at the symposium", "in person at the open evening");
    assert.deepEqual([renamed.wordsChanged, world.db.read(RULE_PATH).words, world.db.read(RULE_PATH).fingerprint], [true, renamedWords, print(renamedWords)]);
    const back = await save({ ...BASE, presenting: true, symposium: { name: "the symposium", first: FIRST, second: null } });
    assert.deepEqual([back.wordsChanged, world.db.read(RULE_PATH).words, "name" in world.db.read(RULE_PATH).symposium], [true, ON_WORDS, false], "the default name is not stored");
    const off = await save(BASE);
    const stored = world.db.read(RULE_PATH);
    assert.deepEqual([off.wordsChanged, stored.words, stored.fingerprint, "presenting" in stored, "symposium" in stored], [true, OFF_WORDS, print(OFF_WORDS), false, false]);
  });

  test("a second date with no first is refused with nothing written", async () => {
    reset();
    const before = made.everything();
    await assert.rejects(save({ ...BASE, presenting: true, symposium: { first: null, second: SECOND } }), (err) => err.name === "IntakeRuleRefused" && err.words === "Set the first date before a second one.");
    assert.equal(made.everything(), before);
  });
});
