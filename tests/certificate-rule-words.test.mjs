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
 *     is never written over; a run no intake names keeps no intake's rule.
 *  5. Presenting in the words: the clause last in every variant, with the
 *     default name of the occasion and with another, the pieces' clause
 *     without its "and"; with presenting off every variant byte for byte
 *     what it was; no date, time or place in the words; the staff lines and
 *     "not presented"; the occasion's name and the ways' words.
 *  6. Presenting through the one writer: off, the stored document is what
 *     it was; a rule stored before reads and saves unchanged, with its
 *     fingerprint; a date, a time, a place or a second date changes neither
 *     the words nor the fingerprint; the switch and the name change both; a
 *     date more than two years after the save (its moment, or the clock),
 *     and a second date not after the first, are refused with nothing
 *     written.
 *  7. The forms a fix changed: one session needed in person reads ", in
 *     person"; two or more written answers that count in one week are
 *     numbered; a title is kept as written. And every rule outside those
 *     shapes reads, word for word and fingerprint for fingerprint, as it did
 *     before the fix (a table of rules, each pinned).
 *  8. A task closed by a tick alone never counts: with the key stored on it
 *     it is not in the list, the sentence or the stored rule; the same task
 *     closed with a link counts from the next save.
 *  9. A task or a link box with no name left (its block taken out since the
 *     save) reads "the task from week {w}" or "the link box from week {w}"
 *     in the staff line, and no sentence is built from one: the block reader
 *     keeps no task without a title and no link box without a label.
 *
 * Every course, title, person and number here is made up.
 */
import { createHash } from "node:crypto";
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { END, RUN, makeFinishWorld } from "./lib/finishWorld.mjs";
import { intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: END });

const made = await makeFinishWorld("__certificateRuleWords");
const { world, loadTs } = made;

/** The run the writer's sections save on: one an intake of a per-course term names (a term of this suite's own). */
const INTAKE_RUN = "tide-studies-spring-2031__run00031";
const INTAKE_ID = "tide-studies-sp31";
const TERM_PATH = "admissionRounds/tide-term-2031__t3rm0031";
function reset() {
  made.reset();
  world.db.seed(TERM_PATH, termDoc({ label: "Spring 2031", programmeIds: [INTAKE_ID], programmes: { [INTAKE_ID]: intakeEntry({ name: "Tide Studies", shortName: "Tide Studies", runId: INTAKE_RUN }) }, questionSetIds: [] }));
}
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
const missing = (piece) => ({ ...piece, counts: false });
const counted = (piece) => ({ ...piece, counts: true });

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

  test("one taught session is a session, one needed in person reads in person, and two written answers of a week are numbered", () => {
    assert.equal(words.ruleSummaryWords(facts({ needed: 1, taught: 1, inPerson: 0, pieces: [] })), "the 1 session.");
    assert.equal(words.ruleSummaryWords(facts({ needed: 1, taught: 1, inPerson: 1, pieces: [] })), "the 1 session, in person.");
    assert.equal(words.ruleSummaryWords(facts({ needed: 1, taught: 8, inPerson: 1, pieces: [] })), "1 of the 8 sessions, in person.");
    assert.equal(words.ruleCardWords(facts({ needed: 1, taught: 1, inPerson: 1, pieces: [] })), "1 of 1 session · 1 in person");
    assert.equal(words.ruleCardWords(facts({ needed: 1, taught: 8, inPerson: 0, pieces: [] })), "1 of 8 sessions");
    const second = { kind: "answer", weekNumber: 3, name: "" };
    assert.equal(words.ruleSummaryWords(facts({ inPerson: 0, pieces: [answerThree, second] })), "4 of the 7 sessions, and the first written answer from week 3 and the second written answer from week 3 handed in.");
  });

  test("the words of each state", () => {
    assert.deepEqual(words.STANDING_WORDS, { "on-track": "On track", "at-the-limit": "At the limit", "past-the-rule": "Past the rule", meets: "Meets the rule" });
    assert.equal(words.AT_THE_LIMIT_MEANS, "At the limit means they need every session left, or every one left in person.");
  });
});

describe("3. what is short, in words", () => {
  const short = (over) => words.shortWords({ joinedWeek: null, sessionsShort: 0, inPerson: 3, inPersonNeeded: 2, pieces: [], ...over });

  test("each part, and the parts joined with each after the first lower case", () => {
    assert.equal(short({}), null, "nothing short");
    assert.equal(short({ sessionsShort: 1 }), "1 session short");
    assert.equal(short({ sessionsShort: 2 }), "2 sessions short");
    assert.equal(short({ inPerson: 1, inPersonNeeded: 3 }), "1 in person, needs 3");
    assert.equal(short({ pieces: [missing(map)] }), "No Map the harbour");
    assert.equal(short({ pieces: [counted(map), missing(sketch)] }), "No Your sketch of the lock", "only what does not count is named");
    assert.equal(short({ sessionsShort: 1, pieces: [missing(map)] }), "1 session short, no Map the harbour");
    assert.equal(short({ sessionsShort: 2, inPerson: 0, inPersonNeeded: 2, pieces: [missing(map), missing(sketch)] }), "2 sessions short, 0 in person, needs 2, no Map the harbour, no Your sketch of the lock");
  });

  test("a written answer, a piece taken out of its week, and two pieces of one name", () => {
    assert.equal(short({ pieces: [missing(answerThree)] }), "No written answer from week 3");
    assert.equal(short({ sessionsShort: 1, pieces: [missing(answerThree)] }), "1 session short, no written answer from week 3");
    const second = { kind: "answer", weekNumber: 3, name: "" };
    assert.equal(short({ pieces: [counted(answerThree), missing(second)] }), "No second written answer from week 3", "numbered as the sentence numbers it");
    assert.equal(short({ pieces: [missing(answerThree), missing(second), missing({ kind: "answer", weekNumber: 5, name: "" })] }), "No first written answer from week 3, no second written answer from week 3, no written answer from week 5");
    assert.equal(short({ pieces: [missing({ kind: "task", weekNumber: 4, name: "" }), missing({ kind: "linkBox", weekNumber: 6, name: "  " })] }), "No task from week 4, no link box from week 6");
    const yours = (weekNumber) => ({ kind: "linkBox", weekNumber, name: "Your link" });
    assert.equal(short({ pieces: [missing(yours(2)), missing(yours(4)), missing(map)] }), "No Your link from week 2, no Your link from week 4, no Map the harbour");
    assert.equal(short({ pieces: [missing(yours(2)), counted(yours(4))] }), "No Your link", "a name shared with a piece that counts needs no week");
  });

  test("somebody who joined late and is short of anything reads the week they joined, alone", () => {
    assert.equal(short({ joinedWeek: 3, sessionsShort: 1 }), "Joined in week 3");
    assert.equal(short({ joinedWeek: 3, sessionsShort: 2, inPerson: 1, inPersonNeeded: 3, pieces: [missing(map)] }), "Joined in week 3");
    assert.equal(short({ joinedWeek: 3 }), null, "nothing short says nothing");
  });

  test("no rule in person asks nothing in person", () => {
    assert.equal(short({ inPerson: 0, inPersonNeeded: 0 }), null);
  });
});

// ---------------------------------------------------------------------------
// 4. The one writer
// ---------------------------------------------------------------------------

const RULE_PATH = `courseFinishing/${INTAKE_RUN}`;
const p = (text) => ({ type: "p", runs: [{ text }] });
// Closed with a link: a task closed by a tick alone never counts (section 8).
const task = (id, title, counts, closes = "link") => ({ id, type: "task", title, what: [p("Do it.")], closes, linkLabel: closes === "tick" ? "" : "Link to it", question: "", answerWords: null, driveOnly: false, minutes: null, ...(counts ? { countsForCertificate: true } : {}) });
const weekOf = (weekNumber, blocks) => ({ id: `w0${weekNumber}`, weekNumber, summary: "", materials: [], exercises: [], checklist: [], blocks: [{ id: `s${weekNumber}`, type: "part", title: "Part", time: "", framing: [], blocks }] });

/** A run of six taught weeks out of seven, the fourth with no session. */
function runOf(id = INTAKE_RUN) {
  const weekPlan = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}`, ...(n === 4 ? { sessions: "none" } : {}) }));
  return normalizeCourseRun(id, { courseId: "c", courseTitle: "A course", label: "A term", status: "running", enrolMode: "admissions", startDate: "2031-01-06", weekPlan });
}

const WEEKS = [weekOf(2, [task("t2", "Map the harbour", true), task("t2b", "Not counted", false)]), weekOf(6, [task("t6", "Your sketch of the lock", true)])];

/** One save, as the route makes it: the writer inside a transaction. */
async function save(settings, { weeks = WEEKS, byUid = "claudia", run = runOf(), now } = {}) {
  return world.courseDb.runTransaction((tx) => write.writeIntakeRuleIn(tx, world.courseDb, { run, settings, weeks, byUid, ...(now ? { now } : {}) }));
}

describe("4. the one writer", () => {
  test("the first save: pieces from the weeks, taught from the plan, a share rounded up into the words (60% of 6 is 3.6: 4), who saved it and when", async () => {
    reset();
    const result = await save({ gives: true, sessions: { as: "share", percent: 60 }, inPerson: 2 });
    const stored = world.db.read(RULE_PATH);
    const sentence = `To earn the certificate, come to at least 4 of the 6 sessions, 2 of them in person, and hand in Map the harbour from week 2 and Your sketch of the lock from week 6.${AFTER}`;
    assert.deepEqual(stored, {
      kind: "intake-rule",
      runId: INTAKE_RUN,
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
    world.db.seed(RULE_PATH, { kind: "rule", runId: INTAKE_RUN, atLeast: 4, setAt: END });
    const before = made.everything();
    await assert.rejects(save({ gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 }), /another kind/);
    assert.equal(made.everything(), before);
  });

  test("a run no intake names keeps no intake's rule: a combined form's run, and a run nobody names, are written nothing", async () => {
    reset();
    const before = made.everything();
    await assert.rejects(save({ gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 }, { run: runOf(RUN.agi) }), /No intake names this run/);
    await assert.rejects(save({ gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 }, { run: runOf("nobody-names-this__run00099") }), /No intake names this run/);
    await assert.rejects(save({ gives: false, sessions: null, inPerson: 0 }, { run: runOf(RUN.agi) }), /No intake names this run/, "not even no certificate");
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
    const short = (over) => words.shortWords({ joinedWeek: null, sessionsShort: 0, inPerson: 3, inPersonNeeded: 2, pieces: [], ...over });
    assert.equal(short({ notPresented: true }), "Not presented");
    assert.equal(short({ sessionsShort: 1, notPresented: true }), "1 session short, not presented");
    assert.equal(short({ sessionsShort: 1, pieces: [missing(map)], notPresented: true }), "1 session short, no Map the harbour, not presented");
    assert.equal(short({ joinedWeek: 3, notPresented: true }), "Joined in week 3", "a late joiner reads the week they joined alone");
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
    const all = [on({ pieces: [map, answerThree, sketch] }), words.ruleSummaryWords({ ...facts({}), presenting: true }), words.shortWords({ joinedWeek: null, sessionsShort: 1, inPerson: 0, inPersonNeeded: 0, pieces: [], notPresented: true })].join(" ");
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
  /** Saved on Thu 10 Jan 2030, so the run's dates in 2031 are within two years of the save. */
  const near = (settings) => save(settings, { now: new Date("2030-01-10T12:00:00Z") });

  test("presenting off: the stored document is byte for byte what it was, whatever occasion the page sent", async () => {
    reset();
    await near(BASE);
    const plain = made.everything();
    reset();
    await near({ ...BASE, presenting: false, symposium: { name: "the open evening", first: FIRST, second: SECOND } });
    assert.equal(made.everything(), plain);
    const stored = world.db.read(RULE_PATH);
    assert.deepEqual([stored.words, stored.fingerprint, "presenting" in stored, "symposium" in stored], [OFF_WORDS, print(OFF_WORDS), false, false]);
  });

  test("a rule stored before reads unchanged, and saving the same settings again changes neither its words nor its fingerprint", async () => {
    reset();
    const before = { kind: "intake-rule", runId: INTAKE_RUN, gives: true, sessions: BASE.sessions, inPerson: 2, pieces: [{ weekId: "w02", blockId: "t2", kind: "task" }, { weekId: "w06", blockId: "t6", kind: "task" }], taught: 6, words: OFF_WORDS, fingerprint: print(OFF_WORDS), byUid: "tess", setAt: END, firstSetAt: END };
    world.db.seed(RULE_PATH, before);
    const model = await loadTs("lib/courses/certificateRule/model.ts");
    const { kind, ...fields } = before;
    assert.equal(kind, "intake-rule");
    assert.deepEqual(model.normalizeIntakeRule(INTAKE_RUN, world.db.read(RULE_PATH)), fields);
    const again = await near(BASE);
    assert.deepEqual([again.first, again.wordsChanged, world.db.read(RULE_PATH).fingerprint], [false, false, print(OFF_WORDS)]);
    assert.deepEqual(world.db.read(RULE_PATH), { ...before, byUid: "claudia" });
  });

  test("presenting on: both keys stored, and the sentence says it", async () => {
    reset();
    const result = await near({ ...BASE, presenting: true, symposium: { first: FIRST, second: null } });
    const stored = world.db.read(RULE_PATH);
    assert.deepEqual([stored.presenting, stored.symposium, stored.words, stored.fingerprint], [true, { first: FIRST, second: null }, ON_WORDS, print(ON_WORDS)]);
    assert.deepEqual([result.written.presenting, result.written.symposium], [true, { first: FIRST, second: null }]);
  });

  test("a date set, moved or taken off, a time, a place, a second date: the words and the fingerprint do not change", async () => {
    reset();
    await near({ ...BASE, presenting: true });
    const words0 = world.db.read(RULE_PATH).words;
    for (const symposium of [
      { first: FIRST, second: null },
      { first: { ...FIRST, dateKey: "2031-03-15" }, second: null },
      { first: { ...FIRST, startTimeLocal: "18:00", place: "The long gallery" }, second: null },
      { first: FIRST, second: SECOND },
      { first: FIRST, second: null },
      { first: null, second: null },
    ]) {
      const result = await near({ ...BASE, presenting: true, symposium });
      assert.deepEqual([result.wordsChanged, world.db.read(RULE_PATH).words, world.db.read(RULE_PATH).fingerprint], [false, words0, print(ON_WORDS)], JSON.stringify(symposium));
      assert.deepEqual(world.db.read(RULE_PATH).symposium, symposium, "the dates are kept as set");
    }
  });

  test("the switch and the name change the words and the fingerprint", async () => {
    reset();
    await near(BASE);
    const on = await near({ ...BASE, presenting: true, symposium: { first: FIRST, second: null } });
    assert.deepEqual([on.wordsChanged, world.db.read(RULE_PATH).fingerprint], [true, print(ON_WORDS)]);
    const renamed = await near({ ...BASE, presenting: true, symposium: { name: "the open evening", first: FIRST, second: null } });
    const renamedWords = ON_WORDS.replace("in person at the symposium", "in person at the open evening");
    assert.deepEqual([renamed.wordsChanged, world.db.read(RULE_PATH).words, world.db.read(RULE_PATH).fingerprint], [true, renamedWords, print(renamedWords)]);
    const back = await near({ ...BASE, presenting: true, symposium: { name: "the symposium", first: FIRST, second: null } });
    assert.deepEqual([back.wordsChanged, world.db.read(RULE_PATH).words, "name" in world.db.read(RULE_PATH).symposium], [true, ON_WORDS, false], "the default name is not stored");
    const off = await near(BASE);
    const stored = world.db.read(RULE_PATH);
    assert.deepEqual([off.wordsChanged, stored.words, stored.fingerprint, "presenting" in stored, "symposium" in stored], [true, OFF_WORDS, print(OFF_WORDS), false, false]);
  });

  test("a second date with no first is refused with nothing written", async () => {
    reset();
    const before = made.everything();
    await assert.rejects(near({ ...BASE, presenting: true, symposium: { first: null, second: SECOND } }), (err) => err.name === "IntakeRuleRefused" && err.words === "Set the first date before a second one.");
    assert.equal(made.everything(), before);
  });

  test("a date too far off, and a second date not after the first, are refused with nothing written; far is measured from the save, the clock when none is given", async () => {
    reset();
    const before = made.everything();
    await assert.rejects(save({ ...BASE, presenting: true, symposium: { first: FIRST, second: null } }), (err) => err.name === "IntakeRuleRefused" && err.words === "That date is too far off. Choose one within two years.", "saved on the clock's day, more than two years before the date");
    await assert.rejects(near({ ...BASE, presenting: true, symposium: { first: SECOND, second: FIRST } }), (err) => err.words === "The second date has to be later than the first.");
    await assert.rejects(near({ ...BASE, presenting: true, symposium: { first: FIRST, second: FIRST } }), (err) => err.words === "The second date has to be later than the first.");
    assert.equal(made.everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 7. The forms a fix changed, and every other rule as it was
// ---------------------------------------------------------------------------

describe("7. the forms a fix changed, and every other rule as it was", () => {
  const sentence = (over) => words.certificateRuleSentence(facts(over));
  const opening = (over) => sentence(over).split(".")[0];
  const answer = (weekNumber) => ({ kind: "answer", weekNumber, name: "" });

  test("one session needed, in person: \", in person\", never \"all of them\"", () => {
    assert.equal(sentence({ needed: 1, taught: 1, inPerson: 1, pieces: [] }), `To earn the certificate, come to the session, in person.${AFTER}`);
    assert.equal(opening({ needed: 1, taught: 8, inPerson: 1, pieces: [] }), "To earn the certificate, come to at least 1 of the 8 sessions, in person");
    assert.equal(opening({ needed: 1, taught: 1, inPerson: 1 }), "To earn the certificate, come to the session, in person, and hand in Map the harbour from week 3");
    assert.equal(opening({ needed: 6, taught: 8, inPerson: 1, pieces: [] }), "To earn the certificate, come to at least 6 of the 8 sessions, 1 of them in person");
    assert.equal(opening({ needed: 2, taught: 8, inPerson: 2, pieces: [] }), "To earn the certificate, come to at least 2 of the 8 sessions, all of them in person");
    assert.equal(
      words.certificateRuleSentence(facts({ needed: 1, taught: 1, inPerson: 1, pieces: [], presenting: true, symposium: { first: null, second: null } })),
      `To earn the certificate, come to the session, in person, and present your work, in person at the symposium if you can.${AFTER}`,
      "the presenting clause stays last",
    );
  });

  test("two or more written answers that count in one week are numbered in their order; one in a week keeps its name", () => {
    assert.equal(
      opening({ inPerson: 0, pieces: [answer(5), map, answer(5)] }),
      "To earn the certificate, come to at least 4 of the 7 sessions, and hand in the first written answer from week 5, Map the harbour from week 3 and the second written answer from week 5",
    );
    assert.equal(
      opening({ inPerson: 0, pieces: [answer(2), answer(5), answer(5), answer(5)] }),
      "To earn the certificate, come to at least 4 of the 7 sessions, and hand in the written answer from week 2, the first written answer from week 5, the second written answer from week 5 and the third written answer from week 5",
    );
    const twelve = Array.from({ length: 12 }, () => answer(4));
    const named = opening({ inPerson: 0, pieces: twelve });
    for (const place of ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "11th", "12th"]) assert.match(named, new RegExp(`the ${place} written answer from week 4`));
  });

  test("a title is kept as written, whatever it ends with", () => {
    assert.match(sentence({ inPerson: 0, pieces: [{ kind: "task", weekNumber: 4, name: "Who keeps the lock?" }] }), /and hand in Who keeps the lock\? from week 4\. If you don’t/);
  });

  // Each rule's words and fingerprint as they were before the fix, captured by running the function then: none of these has
  // one session needed in person or two written answers that count in one week, so not one byte may move.
  const BEFORE = [
    ["in person and one task", {"needed": 4, "taught": 7, "inPerson": 2, "pieces": [{"kind": "task", "weekNumber": 3, "name": "Chart the estuary"}]}, "To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person, and hand in Chart the estuary from week 3.", "5153a97ad0e61c09"],
    ["none in person, one task", {"needed": 4, "taught": 7, "inPerson": 0, "pieces": [{"kind": "task", "weekNumber": 3, "name": "Chart the estuary"}]}, "To earn the certificate, come to at least 4 of the 7 sessions, and hand in Chart the estuary from week 3.", "92e44ec671dfd8bc"],
    ["in person, no piece", {"needed": 4, "taught": 7, "inPerson": 2, "pieces": []}, "To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person.", "bcdc1ef48d9c3869"],
    ["nothing but sessions", {"needed": 4, "taught": 7, "inPerson": 0, "pieces": []}, "To earn the certificate, come to at least 4 of the 7 sessions.", "424045bd5ca4f815"],
    ["all of them in person, three kinds", {"needed": 4, "taught": 7, "inPerson": 4, "pieces": [{"kind": "task", "weekNumber": 2, "name": "Chart the estuary"}, {"kind": "answer", "weekNumber": 3, "name": ""}, {"kind": "linkBox", "weekNumber": 5, "name": "Your tide table"}]}, "To earn the certificate, come to at least 4 of the 7 sessions, all of them in person, and hand in Chart the estuary from week 2, the written answer from week 3 and Your tide table from week 5.", "fe585e6431a70405"],
    ["every session, some in person", {"needed": 7, "taught": 7, "inPerson": 3, "pieces": []}, "To earn the certificate, come to all 7 sessions, 3 of them in person.", "dc5e0608a95743da"],
    ["every session, all in person", {"needed": 7, "taught": 7, "inPerson": 7, "pieces": [{"kind": "linkBox", "weekNumber": 6, "name": "Your tide table"}]}, "To earn the certificate, come to all 7 sessions, all of them in person, and hand in Your tide table from week 6.", "e027814add24b3bb"],
    ["one taught session", {"needed": 1, "taught": 1, "inPerson": 0, "pieces": []}, "To earn the certificate, come to the session.", "63a3d798790fecb0"],
    ["one taught session, a piece", {"needed": 1, "taught": 1, "inPerson": 0, "pieces": [{"kind": "answer", "weekNumber": 1, "name": ""}]}, "To earn the certificate, come to the session, and hand in the written answer from week 1.", "9c367e6a7a47f457"],
    ["at least 1 of 8, none in person", {"needed": 1, "taught": 8, "inPerson": 0, "pieces": []}, "To earn the certificate, come to at least 1 of the 8 sessions.", "47c57df82012859b"],
    ["1 of them in person", {"needed": 6, "taught": 8, "inPerson": 1, "pieces": []}, "To earn the certificate, come to at least 6 of the 8 sessions, 1 of them in person.", "8db223206c6fd027"],
    ["2 needed, both in person", {"needed": 2, "taught": 8, "inPerson": 2, "pieces": []}, "To earn the certificate, come to at least 2 of the 8 sessions, all of them in person.", "cbb339f2506df094"],
    ["a title ending in a question mark", {"needed": 5, "taught": 8, "inPerson": 2, "pieces": [{"kind": "task", "weekNumber": 4, "name": "Who keeps the lock?"}]}, "To earn the certificate, come to at least 5 of the 8 sessions, 2 of them in person, and hand in Who keeps the lock? from week 4.", "7baf9e1093b6aea6"],
    ["written answers in two weeks", {"needed": 5, "taught": 8, "inPerson": 0, "pieces": [{"kind": "answer", "weekNumber": 2, "name": ""}, {"kind": "answer", "weekNumber": 6, "name": ""}]}, "To earn the certificate, come to at least 5 of the 8 sessions, and hand in the written answer from week 2 and the written answer from week 6.", "fdf6eb6186cda4a2"],
    ["a written answer and a task in one week", {"needed": 5, "taught": 8, "inPerson": 0, "pieces": [{"kind": "answer", "weekNumber": 4, "name": ""}, {"kind": "task", "weekNumber": 4, "name": "Chart the estuary"}]}, "To earn the certificate, come to at least 5 of the 8 sessions, and hand in the written answer from week 4 and Chart the estuary from week 4.", "80e8dad9ec2bf205"],
    ["presenting, the default name", {"needed": 4, "taught": 7, "inPerson": 2, "pieces": [{"kind": "task", "weekNumber": 3, "name": "Chart the estuary"}], "presenting": true, "symposium": {"first": null, "second": null}}, "To earn the certificate, come to at least 4 of the 7 sessions, 2 of them in person, hand in Chart the estuary from week 3, and present your work, in person at the symposium if you can.", "e9a1aae270bd0514"],
    ["presenting, another name, no piece", {"needed": 4, "taught": 7, "inPerson": 0, "pieces": [], "presenting": true, "symposium": {"name": "the summer showcase", "first": null, "second": null}}, "To earn the certificate, come to at least 4 of the 7 sessions, and present your work, in person at the summer showcase if you can.", "c97ac1eb89accc8c"],
  ];

  test("every rule outside those shapes reads word for word, and fingerprint for fingerprint, as it did", () => {
    for (const [name, rule, opened, printed] of BEFORE) {
      const now = words.certificateRuleSentence({ gives: true, ...rule });
      assert.equal(now, `${opened}${AFTER}`, name);
      assert.equal(write.fingerprintOf(now), printed, name);
      assert.equal(createHash("sha256").update(now, "utf8").digest("hex").slice(0, 16), printed, name);
    }
  });
});

// ---------------------------------------------------------------------------
// 8. A task closed by a tick alone never counts
// ---------------------------------------------------------------------------

describe("8. a task closed by a tick alone never counts", () => {
  const settings = { gives: true, sessions: { as: "count", atLeast: 4 }, inPerson: 0 };
  const ticked = [weekOf(2, [task("t2", "Map the harbour", true), task("tick", "Read the tide chart", true, "tick")]), weekOf(6, [task("t6", "Your sketch of the lock", true)])];

  test("with the key stored on it: not in the list, the sentence or the stored rule", async () => {
    reset();
    const result = await save(settings, { weeks: ticked });
    const stored = world.db.read(RULE_PATH);
    assert.deepEqual(stored.pieces, [{ weekId: "w02", blockId: "t2", kind: "task" }, { weekId: "w06", blockId: "t6", kind: "task" }]);
    assert.deepEqual(result.pieces.map((piece) => piece.blockId), ["t2", "t6"]);
    assert.doesNotMatch(stored.words, /Read the tide chart/);
    assert.equal(stored.words, `To earn the certificate, come to at least 4 of the 6 sessions, and hand in Map the harbour from week 2 and Your sketch of the lock from week 6.${AFTER}`);
  });

  test("the same task closed with a link, an answer, or both counts from the next save", async () => {
    for (const closes of ["link", "answer", "link-and-answer"]) {
      reset();
      await save(settings, { weeks: ticked });
      const before = world.db.read(RULE_PATH).words;
      const changed = [weekOf(2, [task("t2", "Map the harbour", true), task("tick", "Read the tide chart", true, closes)]), ticked[1]];
      assert.equal(world.db.read(RULE_PATH).words, before, "nothing changes before the save");
      const again = await save(settings, { weeks: changed });
      assert.deepEqual(world.db.read(RULE_PATH).pieces.map((piece) => piece.blockId), ["t2", "tick", "t6"], closes);
      assert.match(world.db.read(RULE_PATH).words, /hand in Map the harbour from week 2, Read the tide chart from week 2 and Your sketch of the lock from week 6\./, closes);
      assert.equal(again.wordsChanged, true, closes);
    }
  });
});

// ---------------------------------------------------------------------------
// 9. A piece with no name left, in the staff line
// ---------------------------------------------------------------------------

const blocks = await loadTs("lib/courses/weekBlocks/model.ts");
const reader = await loadTs("lib/courses/weekBlocks/reader.ts");

describe("9. a piece with no name left reads by its kind in the staff line, and no sentence is built from one", () => {
  const untitled = { kind: "task", weekNumber: 4, name: "" };
  const unlabelled = { kind: "linkBox", weekNumber: 6, name: "  " };

  test("a task or a link box whose block was taken out since the save: \"the task from week 4\", \"the link box from week 6\"", () => {
    assert.equal(words.ruleSummaryWords(facts({ pieces: [map, untitled, unlabelled] })), "4 of the 7 sessions, 2 of them in person, and Map the harbour from week 3, the task from week 4 and the link box from week 6 handed in.");
    assert.equal(words.ruleSummaryWords(facts({ inPerson: 0, pieces: [untitled], presenting: true })), "4 of the 7 sessions, the task from week 4 handed in, and presented.");
    assert.equal(words.ruleCardWords(facts({ pieces: [map, untitled, unlabelled] })), "4 of 7 sessions · 2 in person · 3 handed in", "the card counts them as before");
    assert.deepEqual(words.piecesInRuleWords([answerThree, untitled]), ["the written answer from week 3", "the task from week 4"], "a written answer keeps its name");
  });

  test("the block reader keeps no task without a title and no link box without a label, so the writer never names one", () => {
    const counting = { countsForCertificate: true };
    const read = blocks.sanitizeWeekBlocks([
      { id: "s1", type: "part", title: "Part", time: "", framing: [], blocks: [task("t0", "", true), task("t1", "   ", true), { id: "l0", type: "linkBox", label: " ", hint: "", driveOnly: false, minutes: null, ...counting }] },
    ]);
    assert.deepEqual(read[0].blocks, [], "each is dropped as it is read");
    assert.deepEqual(reader.countingPiecesOf([{ ...weekOf(4, []), blocks: read }]), []);
  });
});
