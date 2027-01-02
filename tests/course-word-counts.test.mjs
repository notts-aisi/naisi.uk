/**
 * WHAT COUNTS AS A WORD IN A PIECE OF COURSEWORK, BY THE KIND OF COURSE (run via `npm test`).
 *
 * On a course an intake of a per-course term names, a word is a run of
 * characters that are not white space holding at least one letter or digit,
 * in any script (`countAnswerWords`, `src/lib/answers/wordRange.ts`), for a
 * written answer as for a task's short answer; a written answer is counted
 * through `writtenWords` (`src/lib/courses/writtenAnswers/model.ts`), which
 * the page and every route that holds an answer to its words call. On a
 * course of the older combined form every count is exactly what it was: a
 * written answer counts any run that is not white space, and a task's short
 * answer counts as it always has.
 *
 *  1. The one function on a table of awkward words.
 *  2. The combined form's course: a table of today's answers, held through
 *     the pure counts, the page's counter and the routes' refusals.
 *  3. An intake's course: the page's counter and the routes' refusals agree
 *     on every row, for a written answer and for a task's short answer.
 *  4. An answer saved before the count changed, and words that hold no letter
 *     or digit (kept, counted as none).
 *  5. The terms unread: a course of the combined form counts as it always has.
 *  6. THE WALK: every file that imports a word counter, and every counter of
 *     its own, is listed with what it counts, both ways.
 *
 * Driven on the week page world (`tests/lib/weekBlocksPageWorld.mjs`), as
 * `tests/course-week-fewest-and-most-routes.test.mjs` is. Every word here is
 * made up for this file.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGI, ROUND } from "./lib/handoverWorld.mjs";
import { INTAKE, TERM, intakeEntry, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks } from "./lib/weekBlocksFixture.mjs";
import { NOW, RUN, makeWeekBlocksPageWorld } from "./lib/weekBlocksPageWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeekBlocksPageWorld("__courseWordCounts");
const { world, call, loadTs } = w;
const routes = {
  write: await w.courseRoute("runs", "[runId]", "written-answers", "[answerId]"),
  send: await w.courseRoute("runs", "[runId]", "written-answers", "[answerId]", "send"),
  submit: await w.courseRoute("runs", "[runId]", "weeks", "[weekId]", "submit"),
  task: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]"),
  finish: await w.courseRoute("runs", "[runId]", "tasks", "[taskId]", "finish"),
};
const written = await loadTs(join("lib", "courses", "writtenAnswers", "model.ts"));
const { countAnswerWords } = await loadTs(join("lib", "answers", "wordRange.ts"));
const { countWords: worksheetsCount } = await loadTs(join("lib", "firestore", "worksheets.ts"));
const { finishProblem } = await loadTs(join("lib", "courses", "handIns", "model.ts"));
const { finishProblemWords, wordsOfWords } = await loadTs(join("lib", "courses", "handIns", "words.ts"));
const { NOTHING_TO_SEND, stoppedSendWords } = await loadTs(join("lib", "courses", "weekWork", "words.ts"));
const { wordCountAgainstWords, wordCountWords } = await loadTs(join("lib", "courses", "writtenAnswerWords.ts"));

const ANSWER = "wa-s1";
const TASK = "tk-s3";
const answerPath = (uid) => `courseExerciseResponses/${RUN.agi}__${uid}__w03__${ANSWER}`;
const save = (who, text) => call(who, routes.write.PUT, { runId: RUN.agi, answerId: ANSWER }, { course: true, body: { weekId: "w03", text } });
const send = (who) => call(who, routes.send.POST, { runId: RUN.agi, answerId: ANSWER }, { course: true, body: { weekId: "w03" } });
const submit = (who) => call(who, routes.submit.POST, { runId: RUN.agi, weekId: "w03" }, { course: true, body: { submit: true } });
const saveTask = (who, text) => call(who, routes.task.PUT, { runId: RUN.agi, taskId: TASK }, { course: true, body: { weekId: "w03", text } });
const finish = (who) => call(who, routes.finish.POST, { runId: RUN.agi, taskId: TASK }, { course: true, body: { weekId: "w03" } });
const stored = (uid) => world.db.read(answerPath(uid));
const sendButtonOf = (html) => /<button[^>]*>(?:(?!<\/button>).)*Send my answer(?:(?!<\/button>).)*<\/button>/s.exec(html)?.[0] ?? "";
let minutes = 0;
const later = () => mock.timers.setTime(NOW.getTime() + ++minutes * 60_000);

/** Week 3 with its written answer's range and its task's ends as asked. */
function seedWeek({ range = null, fewest = null, most = null } = {}) {
  const blocks = sectionedWeekBlocks();
  blocks.find((block) => block.id === "pt-s4").blocks[0].words = range;
  const task = blocks.find((block) => block.id === "pt-s3").blocks.find((block) => block.id === TASK);
  task.answerWords = most;
  if (fewest !== null) task.answerFewest = fewest;
  else delete task.answerFewest;
  world.db.seed(`courseRuns/${RUN.agi}/weeks/w03`, { ...w.pastedWeekDoc(3, "A week in sections", blocks), published: true, ready: true });
}

/** The run becomes an intake's: Autumn's form names it no more, and an intake of a per-course term names it. */
function intakesRun() {
  const form = structuredClone(world.db.read(`admissionRounds/${ROUND}`));
  form.programmes[AGI].runId = null;
  world.db.seed(`admissionRounds/${ROUND}`, form);
  world.db.seed(`admissionRounds/${TERM}`, termDoc({ programmeIds: [INTAKE], programmes: { [INTAKE]: intakeEntry({ runId: RUN.agi }) } }));
}

/** `run` while every read of the per-course terms fails: the one read the course's word rule asks. */
async function withTermsUnread(run) {
  const view = world.courseDb;
  const own = view.collection;
  view.collection = (path) => {
    const collection = own.call(view, path);
    if (path !== "admissionRounds") return collection;
    return new Proxy(collection, {
      get: (target, key) =>
        key === "where"
          ? (field, op, value) => {
              const query = target.where(field, op, value);
              return field === "formVersion" && value === 3 ? new Proxy(query, { get: (q, k) => (k === "get" ? () => Promise.reject(new Error("the terms could not be read")) : Reflect.get(q, k)) }) : query;
            }
          : Reflect.get(target, key),
    });
  };
  try {
    return await run();
  } finally {
    view.collection = own;
  }
}

// ---------------------------------------------------------------------------
describe("1. the one function: a word is a run that is not white space and holds a letter or a digit", () => {
  /** [text, words]. The first nine are the rule as the owner's brief states it. */
  const ONE = [
    ["don\u2019t", 1], ["well-known", 1], ["3", 1], ["e.g.", 1], ["\u2014", 0], ["\u2026", 0], ["\u2022", 0], ["\u{1F600}", 0], ["A , B", 2],
    // Punctuation
    ["Hello, world!", 2], ["(aside)", 1], ["\u201cquoted\u201d", 1], ["?!", 0], ["#", 0], ["-- --", 0], ["a & b", 2], ["a / b", 2], ["... and so on ...", 3], ["- one\n- two", 2],
    // Digits
    ["1. First", 2], ["4096", 1], ["3.14 is close", 3], ["\u0661\u0662\u0663", 1], ["\u216b", 1],
    // Other scripts
    ["\u041f\u0440\u0438\u0432\u0435\u0442 \u043c\u0438\u0440", 2], ["\u0645\u0631\u062d\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645", 2], ["\u05e9\u05dc\u05d5\u05dd \u05e2\u05d5\u05dc\u05dd", 2], ["\u0928\u092e\u0938\u094d\u0924\u0947 \u0926\u0941\u0928\u093f\u092f\u093e", 2], ["\u0393\u03b5\u03b9\u03ac \u03c3\u03bf\u03c5 \u03ba\u03cc\u03c3\u03bc\u03b5", 3], ["\u4f60\u597d\u4e16\u754c", 1],
    // Combining marks
    ["e\u0301cole", 1], ["\u0301", 0], ["a \u0301 b", 2],
    // A non-breaking space, tabs and new lines
    ["one\u00a0two", 2], ["one\ttwo\nthree\r\nfour", 4], ["  padded  ", 1], ["\n\n\t", 0],
    // Nothing
    ["", 0], ["   ", 0],
    // What draws as nothing: a zero-width space glues, a blank that draws as nothing parts, and neither is a word
    ["a\u200bb", 1], ["a \u200b b", 2], ["a\u2800b", 2], ["\u3164", 0],
  ];

  test("each row, through the one function, a written answer on an intake's course, and a task's short answer", () => {
    for (const [text, expected] of ONE) {
      const said = JSON.stringify(text);
      assert.equal(countAnswerWords(text), expected, said);
      assert.equal(written.writtenWords(text, "intake"), expected, `${said}: a written answer`);
      assert.equal(written.answerWords("", { one: text, two: text }, "intake"), expected * 2, `${said}: an answer in boxes`);
      // A task's short answer counts with the same function: held to a fewest one above it, the count it says is this one.
      const problem = finishProblem({ closes: "answer", driveOnly: false, answerWords: null, answerFewest: expected + 1 }, "", text, "intake");
      if (expected === 0) assert.equal(problem?.kind, "missing", said);
      else assert.deepEqual(problem, { kind: "underWords", words: expected, fewest: expected + 1 }, said);
    }
  });

  test("the written answer's count on any other course, and on a page that could not read the rule, is the one it always was", () => {
    for (const [text] of ONE) {
      for (const rule of ["combined", "unread", undefined]) assert.equal(written.writtenWords(text, rule), worksheetsCount(text), `${JSON.stringify(text)}, ${rule}`);
      assert.equal(written.countTurnsOnRule(text, null), countAnswerWords(text) !== worksheetsCount(text), JSON.stringify(text));
    }
  });
});

// ---------------------------------------------------------------------------
/**
 * TODAY'S ANSWERS ON A COURSE OF THE COMBINED FORM, written from the code at the commit this change starts from,
 * before anything was changed: [text, a written answer's words, a task's short answer's words].
 */
const AUTUMN = [
  ["", 0, 0], ["   ", 0, 0], ["word", 1, 1], ["don\u2019t", 1, 1], ["well-known", 1, 1], ["3", 1, 1], ["e.g.", 1, 1],
  ["\u2014", 1, 0], ["\u2026", 1, 0], ["\u2022", 1, 0], ["\u{1F600}", 1, 0], ["A , B", 3, 2], ["- item one\n- item two", 6, 4],
  ["one\ttwo\nthree", 3, 3], ["one\u00a0two", 2, 2], ["a & b", 3, 2], ["a / b", 3, 2], ["na\u00efve caf\u00e9", 2, 2], ["e\u0301cole", 1, 1],
  ["\u0301", 1, 0], ["a \u0301 b", 3, 2], ["\u041f\u0440\u0438\u0432\u0435\u0442 \u043c\u0438\u0440", 2, 2], ["\u0645\u0631\u062d\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645", 2, 2],
  ["\u4f60\u597d\u4e16\u754c", 1, 1], ["\u0663", 1, 1], ["a\u200bb", 1, 1], ["a \u200b b", 3, 2], ["a\u0085b", 1, 2], ["a\u2800b", 1, 2], ["a\ufeffb", 2, 1],
  ["... and so on ...", 5, 3], ["(a) b", 2, 2], ["1. First", 2, 2], ["#", 1, 0], ["-- --", 2, 0], ["\u2013 \u2013 \u2013", 3, 0], ["I think \u2014 perhaps \u2014 yes", 6, 4],
];

describe("2. a course of the older combined form: every count, limit and refusal exactly as today", () => {
  test("the pure counts: a written answer by runs that are not white space, a task's short answer as it always was", () => {
    for (const [text, answer, task] of AUTUMN) {
      const said = JSON.stringify(text);
      assert.equal(written.writtenWords(text, "combined"), answer, `${said}: a written answer`);
      assert.equal(written.answerWords(text, null, "combined"), answer, said);
      assert.equal(written.wordsWhereAsked({ text }, [], "combined"), answer, said);
      // Held to a most one below its count, Finish says the count it made.
      const problem = finishProblem({ closes: "answer", driveOnly: false, answerWords: Math.max(task - 1, 0), answerFewest: null }, "", text, "combined");
      if (task === 0) assert.equal(problem?.kind, "missing", said);
      else assert.deepEqual(problem, { kind: "overWords", words: task, most: task - 1 }, said);
    }
  });

  test("the page's counter, what is stored, Send's refusal and Finish's, row by row", async () => {
    // Held to a most one below its count (a most is at least 1 there), so the refusal says the count it made; a count
    // of one is held to a most of one, and goes.
    const mostFor = (count) => (count >= 2 ? count - 1 : count === 1 ? 1 : null);
    for (const [text, answer, task] of AUTUMN) {
      const said = JSON.stringify(text);
      w.reset();
      later();
      const range = answer > 0 ? { min: null, max: mostFor(answer) } : null;
      seedWeek({ range, most: mostFor(task) });
      assert.equal((await save("chloe", text)).status, 200, said);
      if (answer === 0) {
        assert.equal(stored("chloe"), undefined, `${said}: stored`);
        assert.deepEqual([(await send("chloe")).status, (await send("chloe")).body.error], [409, NOTHING_TO_SEND], said);
      } else {
        assert.equal(stored("chloe").words, answer, `${said}: stored`);
        const { text: page } = await w.weekPage("chloe", 3);
        assert.ok(page.includes(wordCountWords(answer, range)), `${said}: the page's count`);
        const sent = await send("chloe");
        if (answer >= 2) assert.deepEqual([sent.status, sent.body.error], [409, stoppedSendWords({ kind: "over", words: answer, most: answer - 1 })], `${said}: Send`);
        else assert.equal(sent.status, 200, `${said}: Send`);
      }
      assert.equal((await saveTask("chloe", text)).status, 200, said);
      if (task > 0) assert.ok((await w.weekPage("chloe", 3)).text.includes(wordsOfWords(task, mostFor(task))), `${said}: the task's count`);
      const finished = await finish("chloe");
      if (task === 0) assert.deepEqual([finished.status, finished.body.error], [409, finishProblemWords({ kind: "missing", link: false, answer: true })], `${said}: Finish`);
      else if (task >= 2) assert.deepEqual([finished.status, finished.body.error], [409, finishProblemWords({ kind: "overWords", words: task, most: task - 1 })], `${said}: Finish`);
      else assert.equal(finished.status, 200, `${said}: Finish`);
    }
  });
});

// ---------------------------------------------------------------------------
describe("3. an intake's course: the page's counter and the routes agree on every row", () => {
  test("a written answer: stored, drawn and refused with the same count; a task's short answer: drawn and refused with it too", async () => {
    for (const [text, , count] of AUTUMN) {
      const said = JSON.stringify(text);
      w.reset();
      intakesRun();
      later();
      const range = { min: count + 1, max: null };
      seedWeek({ range, fewest: count + 1 });
      assert.equal((await save("chloe", text)).status, 200, said);
      if (text.trim() === "") {
        assert.equal(stored("chloe"), undefined, said);
      } else {
        assert.deepEqual([stored("chloe").words, stored("chloe").text], [count, text.trim()], `${said}: stored, the words kept`);
      }
      const { text: page, html } = await w.weekPage("chloe", 3);
      const refused = await send("chloe");
      if (count === 0) {
        assert.deepEqual([refused.status, refused.body.error], [409, NOTHING_TO_SEND], `${said}: Send`);
        assert.equal(sendButtonOf(html), "", `${said}: a Send is drawn for an answer with no word`);
      } else {
        assert.ok(page.includes(wordCountAgainstWords(count, range)), `${said}: the page's count`);
        assert.deepEqual([refused.status, refused.body.error], [409, stoppedSendWords({ kind: "under", words: count, fewest: count + 1 })], `${said}: Send`);
        const held = await submit("chloe");
        assert.deepEqual([held.status, held.body.error], [409, stoppedSendWords({ kind: "under", words: count, fewest: count + 1 })], `${said}: Submit`);
      }
      assert.equal((await saveTask("chloe", text)).status, 200, said);
      const finished = await finish("chloe");
      if (count === 0) {
        assert.deepEqual([finished.status, finished.body.error], [409, finishProblemWords({ kind: "missing", link: false, answer: true })], `${said}: Finish`);
      } else {
        assert.deepEqual([finished.status, finished.body.error], [409, finishProblemWords({ kind: "underWords", words: count, fewest: count + 1 })], `${said}: Finish`);
        assert.ok((await w.weekPage("chloe", 3)).text.includes(wordCountAgainstWords(count, { min: count + 1, max: null })), `${said}: the task's count`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
describe("4. on an intake's course, an answer saved before, and words with no letter or digit", () => {
  test("an answer saved under the old count is held to its fewest by the new one, in the sentence that limit always had", async () => {
    w.reset();
    intakesRun();
    later();
    seedWeek({ range: { min: 5, max: null } });
    const text = "- one two\n- three four";
    assert.equal((await save("chloe", text)).status, 200);
    // As the row stood before the count changed: six words, over its fewest of five.
    world.db.poke(answerPath("chloe"), { words: 6 });
    const refused = await send("chloe");
    assert.deepEqual([refused.status, refused.body.error], [409, "Your written answer is 4 words. Write at least 5 to send it."]);
    assert.ok((await w.weekPage("chloe", 3)).text.includes("4 of at least 5 words"));
    // Saving the same words again writes nothing; a word more saves, with the new count, and sends.
    later();
    assert.equal((await save("chloe", text)).status, 200);
    assert.equal(stored("chloe").words, 6, "a save that changes no word wrote something");
    later();
    assert.equal((await save("chloe", `${text} five`)).status, 200);
    assert.equal(stored("chloe").words, 5);
    assert.equal((await send("chloe")).status, 200);
  });

  // ADDED: the draft's line in This week ("Draft · N words") drew the count stored at the last save, so a row saved
  // under the older count said more words than the answer's own counter beside it. On an intake's course it now
  // counts the words themselves by the rule, as the counter and Send do; on a course of the combined form it draws
  // the stored count exactly as before.
  test("the week page's draft line counts the words by the rule on an intake's course, and draws the stored count on any other", async () => {
    const text = "- one two\n- three four";
    const draftLines = (page) => [...page.matchAll(/Draft · \d+ words?/g)].map((m) => m[0]);
    w.reset();
    later();
    seedWeek({ range: null });
    assert.equal((await save("chloe", text)).status, 200);
    assert.equal(stored("chloe").words, 6);
    world.db.poke(answerPath("chloe"), { words: 9 });
    const combined = draftLines((await w.weekPage("chloe", 3)).text);
    assert.ok(combined.length > 0, "the week page drew no draft line");
    assert.deepEqual([...new Set(combined)], ["Draft · 9 words"], "a course of the combined form no longer draws the stored count");

    w.reset();
    intakesRun();
    later();
    seedWeek({ range: { min: 5, max: null } });
    assert.equal((await save("chloe", text)).status, 200);
    assert.equal(stored("chloe").words, 4);
    // As the row stood before the count changed: six words.
    world.db.poke(answerPath("chloe"), { words: 6 });
    const { text: page } = await w.weekPage("chloe", 3);
    assert.deepEqual([...new Set(draftLines(page))], ["Draft · 4 words"], "the draft line drew the stored count on an intake's course");
    assert.ok(page.includes("4 of at least 5 words"), "the answer's own counter");
  });

  test("an answer sent before and not changed since keeps the rule it was sent against: Send and Submit refuse nothing", async () => {
    w.reset();
    intakesRun();
    later();
    seedWeek({ range: null });
    assert.equal((await save("chloe", "- one two\n- three four")).status, 200);
    assert.equal((await send("chloe")).status, 200);
    seedWeek({ range: { min: 5, max: null } });
    world.db.poke(answerPath("chloe"), { words: 6 });
    later();
    assert.equal((await send("chloe")).status, 200);
    const submitted = await submit("chloe");
    assert.deepEqual([submitted.status, submitted.body.sent], [200, []]);
  });

  test("words that hold no letter or digit are kept, counted as none, and never refused as an emptied answer", async () => {
    w.reset();
    intakesRun();
    later();
    seedWeek({ range: null });
    assert.equal((await save("chloe", "\u2014")).status, 200);
    assert.deepEqual([stored("chloe").text, stored("chloe").words], ["\u2014", 0]);
    later();
    assert.equal((await save("chloe", "A first thought")).status, 200);
    assert.equal((await send("chloe")).status, 200);
    later();
    const changed = await save("chloe", "\u2026");
    assert.equal(changed.status, 200, "a sent answer changed to words with no letter or digit was refused");
    assert.deepEqual([stored("chloe").text, stored("chloe").words], ["\u2026", 0]);
    // Emptied for real, once sent: refused, as always.
    later();
    assert.equal((await save("chloe", "   ")).status, 400);
  });
});

// ---------------------------------------------------------------------------
describe("5. when the terms cannot be read", () => {
  test("a course of the combined form counts as it always has, and saves", async () => {
    w.reset();
    later();
    seedWeek({ range: null });
    const saved = await withTermsUnread(() => save("chloe", "x \u2014 y"));
    assert.equal(saved.status, 200);
    assert.equal(stored("chloe").words, 3);
    later();
    assert.equal((await withTermsUnread(() => send("chloe"))).status, 200);
  });

  test("on an intake's course, a count that turns on the rule is made as the combined form makes it until the rule can be read", async () => {
    w.reset();
    intakesRun();
    later();
    seedWeek({ range: null });
    assert.equal((await withTermsUnread(() => save("chloe", "x \u2014 y"))).status, 200);
    assert.equal(stored("chloe").words, 3);
    later();
    assert.equal((await save("chloe", "x \u2014 y z")).status, 200);
    assert.equal(stored("chloe").words, 3, "the rule, read again, counts three words");
  });
});

// ---------------------------------------------------------------------------
describe("6. THE WALK: every word counter, and every file that imports one, is listed with what it counts", () => {
  const SRC = join(process.cwd(), "src");
  /** The homes of the counters a page or a route may import, and the names each exports that count words. */
  const HOMES = {
    "lib/firestore/worksheets.ts": ["countWords"],
    "lib/courses/writtenAnswers/model.ts": ["countWords", "writtenWords", "answerWords", "wordsWhereAsked", "readWrittenAnswerAsAsked", "countTurnsOnRule", "countWhereAskedTurnsOnRule"],
    "lib/answers/wordRange.ts": ["countAnswerWords", "wordFit", "wordMeterWords", "answersOutsideRange"],
  };
  /** Every importer of a counter, with what it counts. A coursework count on a course an intake names goes through the one function. */
  const IMPORTERS = new Map([
    ["app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts", "a written answer's save: its stored count by the course's rule (writtenWords), the rule read only when the two rules count it differently"],
    ["app/api/courses/runs/[runId]/written-answers/[answerId]/send/route.ts", "a written answer's Send: the words where it asks now, by the course's rule, held to its fewest or most"],
    ["app/api/courses/runs/[runId]/weeks/[weekId]/submit/route.ts", "the week's old Submit: each answer's words where it asks now, by the course's rule, held to its fewest or most"],
    ["features/courses/weekBlocks/WrittenAnswerCard.tsx", "the written answer's counter on the page, by the course's rule from the payload: the count the routes hold"],
    ["features/courses/weekBlocks/BlockWeek.tsx", "This week's draft line on the week page: on an intake's course the words where the answer asks now, by the course's rule from the payload; the stored count on any other"],
    ["features/courses/memberWrites.tsx", "See it as: a written answer held in the page counted by the course's rule, as its route would"],
    ["features/courses/weekBlocks/TaskCard.tsx", "a task's short answer's counter: the one function, on every course, as it always was"],
    ["lib/courses/handIns/model.ts", "a task's Finish (page and route): the one function, on every course, as it always was"],
    ["features/courses/weekBlocks/ReflectStop.tsx", "a reflection's count, drawn only on an intake's course and never stored or held to anything: the one function"],
    ["lib/courses/writtenAnswers/model.ts", "the written answer's counts themselves: the one function on an intake's course, the worksheets' count on any other"],
    ["app/api/courses/runs/[runId]/feedback/route.ts", "the most words of feedback's comment, written by staff: not a piece of coursework, counted as it always was"],
    ["features/courses/feedback/FeedbackWriter.tsx", "the counter under feedback's comment, as its route counts it: not a piece of coursework"],
    ["app/api/courses/runs/[runId]/work-ratings/route.ts", "the most words of a work rating's comment: not a piece of coursework, counted as it always was"],
    ["features/courses/written/RatingForTheTeam.tsx", "the counter under a work rating's comment, as its route counts it: not a piece of coursework"],
    ["features/worksheets/respond/WorksheetQuestionField.tsx", "a worksheet's answer, the committee's worksheets: not a course"],
    ["components/answers/WordMeter.tsx", "the word meter an intake's application form draws: not a course"],
    ["features/applications/applyIntake/QuestionField.tsx", "an intake's application form: not a course"],
    ["lib/applications/intakes/apply/answers.ts", "an intake's application form's check before it is sent: not a course"],
  ]);
  /** Every counter of words defined in its own file, with what it counts. */
  const OWN_COUNTERS = new Map([
    ["lib/firestore/worksheets.ts", "the worksheets' count, runs that are not white space: a written answer's on a course of the combined form"],
    ["lib/answers/wordRange.ts", "the one function: a run holding a letter or a digit, on an intake's course and on its application form"],
    ["lib/applications/validate.ts", "the combined form's application form: not a course"],
    ["lib/courses/teamPage/model.ts", "a team page's summary, an incubator team's own page: not a week's written answer or task, counted as it always was"],
    ["lib/courses/coursework/input.ts", "whether an answer is long enough to send to Pangram, an admin's check with its own minimum: no count a person is held to"],
    ["lib/ai/pangram.ts", "Pangram's own minimum of words: no count a person is held to"],
  ]);

  function walk() {
    return import("./lib/functionScan.mjs").then(async ({ walkSource, resolveImport }) => {
      const { stripSource } = await import("./lib/stripSource.mjs");
      const files = new Map();
      for (const full of walkSource(SRC)) files.set(full.slice(SRC.length + 1).split("\\").join("/"), { full, code: stripSource(readFileSync(full, "utf8"), { keepStrings: true }) });
      return { files, resolveImport };
    });
  }

  /** What is wrong with the tree, as the walk reads it. */
  function problemsIn({ files, resolveImport }) {
    const problems = [];
    const importers = new Set();
    const counters = new Set();
    for (const [path, { full, code }] of files) {
      for (const m of code.matchAll(/\bimport\s+(?:type\s+)?\{([\s\S]*?)\}\s*from\s*["']([^"']+)["']/g)) {
        const to = full ? resolveImport(full, m[2], SRC) : null;
        const home = to ? to.slice(SRC.length + 1).split("\\").join("/") : m[2].replace(/^@\//, "").replace(/$/, ".ts");
        const names = m[1].split(",").map((part) => part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]);
        if (HOMES[home] && names.some((name) => HOMES[home].includes(name))) importers.add(path);
      }
      // A function named for counting words (countWords, countAnswerWords, wordCount) that takes text.
      if (/\bfunction\s+(?:count(?:[A-Z]\w*)?Words|wordCount)\s*\(\s*\w+\s*:\s*string\b/.test(code)) counters.add(path);
    }
    for (const path of importers) if (!IMPORTERS.has(path)) problems.push(`${path} imports a word counter and is not listed`);
    for (const path of IMPORTERS.keys()) if (!importers.has(path)) problems.push(`${path} is listed and imports no word counter`);
    for (const path of counters) if (!OWN_COUNTERS.has(path)) problems.push(`${path} counts words of its own and is not listed`);
    for (const path of OWN_COUNTERS.keys()) if (!counters.has(path)) problems.push(`${path} is listed and counts no words of its own`);
    return problems;
  }

  test("the tree, both ways", async () => {
    const tree = await walk();
    assert.ok(tree.files.size > 1000, `read ${tree.files.size} files`);
    assert.deepEqual(problemsIn(tree), []);
    for (const why of [...IMPORTERS.values(), ...OWN_COUNTERS.values()]) assert.ok(why.length >= 30, why);
  });

  test("the walk fails on a new counter, a new importer and a listed one gone", async () => {
    const tree = await walk();
    const red = (change, expected) => {
      const files = new Map(tree.files);
      change(files);
      const found = problemsIn({ files, resolveImport: tree.resolveImport });
      assert.ok(found.some((problem) => problem.includes(expected)), `the walk missed: ${expected} (found ${JSON.stringify(found)})`);
    };
    red((files) => files.set("features/courses/weekBlocks/NewBox.tsx", { full: join(SRC, "features/courses/weekBlocks/NewBox.tsx"), code: 'import { countWords } from "@/lib/firestore/worksheets";' }), "NewBox.tsx imports a word counter and is not listed");
    red((files) => files.set("lib/courses/newPiece/words.ts", { full: join(SRC, "lib/courses/newPiece/words.ts"), code: "export function countPieceWords(text: string): number { return text.split(/\\s+/).length; }" }), "words.ts counts words of its own and is not listed");
    red((files) => files.delete("features/courses/weekBlocks/ReflectStop.tsx"), "ReflectStop.tsx is listed and imports no word counter");
  });
});
