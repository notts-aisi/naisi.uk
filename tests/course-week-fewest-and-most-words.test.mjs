/**
 * A written answer's and a task's short answer's FEWEST AND MOST WORDS, the
 * pure half: the one rule (`src/lib/courses/weekBlocks/wordRule.ts`), the
 * stored shape (either end may be left out, a task's fewest beside its
 * most), the Markdown both ways, the words a person reads, a task's Finish,
 * the week's check the reminders read, a section's time said once, the
 * history's comparison and the "Tell people" letter.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The routes, the cards on the page and "See it as" are
 * `tests/course-week-fewest-and-most-routes.test.mjs`.
 *
 * TWO RULES. "intake" (a course an intake of a per-course term names):
 * under the fewest stops a send, a Submit and a Finish, and over the most
 * stops nothing. "combined" (every other course, Autumn 2026's kind): the
 * rule there always was, over the most stops and under the fewest stops
 * nothing. Every word here is made up.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks } from "./lib/weekBlocksFixture.mjs";
import ts from "typescript";
import { walkSource } from "./lib/functionScan.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
// The notice's two readers of who it reaches are the server's: the letter alone is asked here.
const { loadTs } = createLoader({
  stubs: [
    ["server-only", "export {};"],
    ["./counts", "export async function readWeekReach() {}\nexport async function readWeekWork() {}"],
    ["@/lib/email/courseFacilitatorEmails", "export async function resolveNoticeAudience() {}"],
  ],
});
const rule = await loadTs("lib/courses/weekBlocks/wordRule.ts");
const model = await loadTs("lib/courses/weekBlocks/model.ts");
const { WEEK_BLOCK_LIMITS: L } = await loadTs("lib/courses/weekBlocks/limits.ts");
const { weekToMarkdown } = await loadTs("lib/courses/weekBlocks/markdownWrite.ts");
const { readPastedWeek } = await loadTs("lib/courses/weekBlocks/paste.ts");
const words = await loadTs("lib/courses/writtenAnswerWords.ts");
const handIns = await loadTs("lib/courses/handIns/model.ts");
const handInWords = await loadTs("lib/courses/handIns/words.ts");
const weekWork = await loadTs("lib/courses/weekWork/model.ts");
const weekWorkWords = await loadTs("lib/courses/weekWork/words.ts");
const weekEmails = await loadTs("lib/courses/weekEmails/model.ts");
const groupWords = await loadTs("lib/courses/groupWeekWork/words.ts");
const sectionWords = await loadTs("lib/courses/weekBlocks/sectionWords.ts");
const sections = await loadTs("lib/courses/weekBlocks/sections.ts");
const compare = await loadTs("lib/courses/weekEdit/compare.ts");
const notice = await loadTs("lib/courses/weekEdit/notice.ts");
const editWords = await loadTs("lib/courses/weekEdit/words.ts");
const edit = await loadTs("lib/courses/weekEdit/model.ts");
const pageModel = await loadTs("lib/courses/weekEdit/pageModel.ts");
const found = await loadTs("lib/courses/weekBlocks/found.ts");
const pageWords = await loadTs("lib/courses/weekEdit/pageWords.ts");
const saveWeek = await loadTs("lib/courses/weekEdit/saveWeek.ts");

const clone = (value) => structuredClone(value);
const counter = () => {
  let n = 0;
  return (prefix) => `${prefix}-new${++n}`;
};
const lamps = (n) => Array.from({ length: n }, () => "lamp").join(" ");

/** The sectioned week with its written answer's range, its section's time and its short-answer task's ends set as asked. */
function weekWith({ range = { min: 100, max: 250 }, sectionTime = "About 30 minutes", fewest, most = 30 } = {}) {
  const blocks = sectionedWeekBlocks();
  const answerPart = blocks.find((block) => block.id === "pt-s4");
  answerPart.time = sectionTime;
  answerPart.blocks[0].words = range;
  const task = blocks.find((block) => block.id === "pt-s3").blocks.find((block) => block.id === "tk-s3");
  task.answerWords = most;
  if (fewest !== undefined) task.answerFewest = fewest;
  return blocks;
}
const answerOf = (blocks) => blocks.find((block) => block.id === "pt-s4").blocks[0];
const shortTaskOf = (blocks) => blocks.find((block) => block.id === "pt-s3").blocks.find((block) => block.id === "tk-s3");

// ---------------------------------------------------------------------------
// 1. The rule
// ---------------------------------------------------------------------------

describe("1. the one rule: where a count stands, and what that stops on each kind of course", () => {
  test("where a count stands against each end, one end alone, and no range", () => {
    const both = { min: 200, max: 300 };
    assert.deepEqual(rule.wordsAgainst(0, both), { kind: "empty", words: 0 });
    assert.deepEqual(rule.wordsAgainst(120, both), { kind: "under", words: 120, fewest: 200 });
    assert.deepEqual(rule.wordsAgainst(200, both), { kind: "within", words: 200 });
    assert.deepEqual(rule.wordsAgainst(300, both), { kind: "within", words: 300 });
    assert.deepEqual(rule.wordsAgainst(340, both), { kind: "over", words: 340, most: 300 });
    assert.deepEqual(rule.wordsAgainst(120, { min: 200, max: null }), { kind: "under", words: 120, fewest: 200 });
    assert.deepEqual(rule.wordsAgainst(9000, { min: 200, max: null }), { kind: "within", words: 9000 });
    assert.deepEqual(rule.wordsAgainst(1, { min: null, max: 300 }), { kind: "within", words: 1 });
    assert.deepEqual(rule.wordsAgainst(301, { min: null, max: 300 }), { kind: "over", words: 301, most: 300 });
    assert.deepEqual(rule.wordsAgainst(5, null), { kind: "within", words: 5 });
  });

  test("on an intake's course under the fewest stops a send and over the most never does; on any other, exactly the reverse, as always", () => {
    const range = { min: 200, max: 300 };
    const cases = [0, 120, 250, 340].map((n) => rule.wordsAgainst(n, range));
    assert.deepEqual(cases.map((stand) => rule.stopsSending(stand, "intake")), [false, true, false, false]);
    assert.deepEqual(cases.map((stand) => rule.stopsSending(stand, "combined")), [false, false, false, true]);
    // A change to an answer already sent: never stopped on an intake's course; over the most on any other.
    assert.deepEqual(cases.map((stand) => rule.stopsChangeToSent(stand, "intake")), [false, false, false, false]);
    assert.deepEqual(cases.map((stand) => rule.stopsChangeToSent(stand, "combined")), [false, false, false, true]);
  });

  test("a payload that names no rule, or anything else, is drawn by the combined form's", () => {
    assert.equal(rule.wordRuleOf("intake"), "intake");
    for (const value of [undefined, null, "combined", "Intake", 1, {}]) assert.equal(rule.wordRuleOf(value), "combined");
  });

  test("a page that could not read the rule stops nothing: neither a send, nor a change, nor a Finish", () => {
    assert.equal(rule.wordRuleOf("unread"), "unread");
    for (const n of [0, 120, 250, 340]) {
      const stand = rule.wordsAgainst(n, { min: 200, max: 300 });
      assert.equal(rule.stopsSending(stand, "unread"), false, String(n));
      assert.equal(rule.stopsChangeToSent(stand, "unread"), false, String(n));
    }
    const task = { closes: "answer", driveOnly: false, answerFewest: 10, answerWords: 30 };
    assert.equal(handIns.finishProblem(task, "", lamps(5), "unread"), null);
    assert.equal(handIns.finishProblem(task, "", lamps(40), "unread"), null);
    // The section's drawn time is as stored: only an intake's course says the range on the answer instead.
    const blocks = weekWith({ sectionTime: "100 to 250 words, about 30 minutes" });
    assert.equal(sectionWords.rangeSaidOnce(blocks, "unread"), blocks);
  });
});

// ---------------------------------------------------------------------------
// 2. The stored shape
// ---------------------------------------------------------------------------

describe("2. the stored shape: either end may be left out, and a task's fewest beside its most", () => {
  test("a week stored today, with both ends on every range, reads exactly as stored", () => {
    for (const blocks of [syntheticWeekBlocks(), sectionedWeekBlocks()]) {
      assert.deepEqual(model.sanitizeWeekBlocks(blocks), blocks);
      assert.deepEqual(model.weekBlocksProblems(blocks), []);
    }
    // No task read from today's store gains a key it never had.
    assert.deepEqual(Object.keys(shortTaskOf(model.sanitizeWeekBlocks(sectionedWeekBlocks()))).sort(), [
      "answerWords", "closes", "driveOnly", "id", "linkLabel", "minutes", "question", "title", "type", "what",
    ]);
  });

  test("one end alone reads and passes the check; neither, an end that is not a whole number, or a fewest over the most reads as no range", () => {
    const readRange = (words) => {
      const blocks = weekWith();
      answerOf(blocks).words = words;
      return answerOf(model.sanitizeWeekBlocks(blocks)).words;
    };
    assert.deepEqual(readRange({ min: 200, max: null }), { min: 200, max: null });
    assert.deepEqual(readRange({ min: 200 }), { min: 200, max: null });
    assert.deepEqual(readRange({ max: 300 }), { min: null, max: 300 });
    assert.deepEqual(readRange({ min: 200, max: 300 }), { min: 200, max: 300 });
    for (const words of [{}, { min: null, max: null }, { min: "200", max: 300 }, { min: 2.5 }, { min: 0 }, { max: L.maxAnswerWords + 1 }, { min: 400, max: 300 }, "200 to 300"]) {
      assert.equal(readRange(words), null, JSON.stringify(words));
    }
    const fewestOnly = weekWith({ range: { min: 200, max: null } });
    assert.deepEqual(model.weekBlocksProblems(fewestOnly), []);
    const mostOnly = weekWith({ range: { min: null, max: 300 } });
    assert.deepEqual(model.weekBlocksProblems(mostOnly), []);
  });

  test("the check refuses an empty range, an end out of bounds, and a fewest over the most, in the words it always used", () => {
    const problemsFor = (words) => {
      const blocks = weekWith();
      answerOf(blocks).words = words;
      return model.weekBlocksProblems(blocks).join(" ");
    };
    for (const words of [{ min: null, max: null }, { min: 0, max: null }, { min: null, max: L.maxAnswerWords + 1 }, { min: 300, max: 200 }]) {
      assert.match(problemsFor(words), /the word range has to run from a smaller number to a larger one, at most 5000/, JSON.stringify(words));
    }
    assert.equal(model.wordRangeProblem({ min: 200, max: null }, 5000), null);
    assert.equal(model.wordRangeProblem({ min: null, max: null }, 5000), "empty");
    assert.equal(model.wordRangeProblem({ min: 300, max: 200 }, 5000), "backwards");
    assert.equal(model.wordRangeProblem({ min: 1.5, max: null }, 5000), "outside");
  });

  test("a task's short answer may say its fewest, its most, both or neither; a fewest is held to 1 to 300 and to no more than its most", () => {
    assert.deepEqual(model.weekBlocksProblems(weekWith({ fewest: 10, most: 30 })), []);
    assert.deepEqual(model.weekBlocksProblems(weekWith({ fewest: 10, most: null })), []);
    assert.deepEqual(model.weekBlocksProblems(weekWith({ most: null })), [], "a short answer no longer has to say its most");
    assert.match(model.weekBlocksProblems(weekWith({ fewest: 40, most: 30 })).join(" "), /fewest words can’t be more than its most/);
    assert.match(model.weekBlocksProblems(weekWith({ fewest: 0 })).join(" "), /fewest words are 1 to 300/);
    assert.match(model.weekBlocksProblems(weekWith({ fewest: 301, most: null })).join(" "), /fewest words are 1 to 300/);
    // The read side keeps a fewest only when it is one, and writes no key for none.
    const read = (fewest, most = 30) => {
      const blocks = weekWith({ most });
      shortTaskOf(blocks).answerFewest = fewest;
      return shortTaskOf(model.sanitizeWeekBlocks(blocks));
    };
    assert.equal(read(10).answerFewest, 10);
    assert.equal(read(10, null).answerFewest, 10);
    for (const fewest of [null, 0, 2.5, "10", 301, 40]) assert.equal("answerFewest" in read(fewest), false, String(fewest));
  });
});

// ---------------------------------------------------------------------------
// 3. The Markdown, both ways
// ---------------------------------------------------------------------------

describe("3. the paste and Copy as Markdown carry both ends and one end alone", () => {
  const copyOf = (blocks) => weekToMarkdown({ weekNumber: 3, title: "A week in sections", blocks });
  const pasteOf = (markdown, stored) => readPastedWeek({ markdown, weekNumber: 3, stored, mint: counter() });

  for (const [range, phrase] of [
    [{ min: 100, max: 250 }, "100 to 250 words"],
    [{ min: 200, max: null }, "at least 200 words"],
    [{ min: null, max: 300 }, "up to 300 words"],
    [null, null],
  ]) {
    test(`a written answer with ${phrase ?? "no range"} copies out in those words and pastes back the same week`, () => {
      const blocks = weekWith({ range });
      const markdown = copyOf(blocks);
      const line = markdown.split("\n").find((each) => each.startsWith("**Written answer**"));
      if (phrase) assert.ok(line.includes(` · ${phrase} · `), line);
      else assert.ok(!/words/.test(line), line);
      const read = pasteOf(markdown, blocks);
      assert.deepEqual(read.problems, []);
      assert.deepEqual(read.blocks, blocks);
      assert.equal(read.minted, 0);
      assert.equal(copyOf(read.blocks), markdown, "a fixed point");
    });
  }

  for (const [fewest, most, phrase] of [
    [undefined, 30, "a short answer of up to 30 words"],
    [10, 30, "a short answer of 10 to 30 words"],
    [10, null, "a short answer of at least 10 words"],
    [undefined, null, "a short answer"],
  ]) {
    test(`a task's Settings line says "${phrase}" and pastes back the same task`, () => {
      const blocks = weekWith({ fewest, most });
      const markdown = copyOf(blocks);
      assert.ok(markdown.includes(`**Settings:** ${phrase} · 5 minutes`), markdown.split("\n").filter((each) => each.startsWith("**Settings")).join("\n"));
      const read = pasteOf(markdown, blocks);
      assert.deepEqual(read.problems, []);
      assert.deepEqual(read.blocks, blocks);
      assert.equal(copyOf(read.blocks), markdown);
    });
  }

  test("every week stored today copies out and pastes back identical", () => {
    for (const blocks of [syntheticWeekBlocks(), sectionedWeekBlocks()]) {
      const markdown = copyOf(blocks);
      const read = pasteOf(markdown, blocks);
      assert.deepEqual(read.problems, []);
      assert.deepEqual(read.blocks, model.sanitizeWeekBlocks(blocks));
    }
  });

  // A one-ended phrase is a section's time only where it opens or ends the words; a sentence that names one is the section's words.
  const SENTENCES = [
    "Write at least 200 words on the question below:",
    "Keep it to up to 300 words, and say why you think so",
    "In at least 150 words, say what would change your mind",
    // One end at the very edge beside a comma or a semicolon, where the rest is no time.
    "At least 200 words, about why the plan could fail",
    "Answer the question below; up to 300 words",
    "Up to 300 words, in your own words:",
    "Work in up to 3 groups, at least 200 words",
    "At least 200 words, up to 300 words",
  ];
  /** The answer's section with no time, opening with `sentence` as its first words. */
  const sectionOpening = (sentence) => {
    const blocks = weekWith();
    const part = blocks.find((block) => block.id === "pt-s4");
    part.time = "";
    part.framing = [{ type: "p", runs: [{ text: sentence }] }, ...part.framing];
    return blocks;
  };

  for (const sentence of SENTENCES) {
    test(`a section with no time whose first line is "${sentence}" keeps it as its words, copied out and pasted back`, () => {
      const blocks = sectionOpening(sentence);
      const markdown = copyOf(blocks);
      const read = pasteOf(markdown, blocks);
      assert.deepEqual(read.problems, []);
      assert.equal(read.blocks.find((block) => block.id === "pt-s4").time, "", "no time");
      assert.deepEqual(read.blocks, blocks, "the sentence stays the section's words");
      assert.equal(copyOf(read.blocks), markdown, "a fixed point");
    });
  }

  test("such a sentence over the length of a time is not refused as one", () => {
    const sentence = `Write at least 200 words on ${lamps(30)}, the keepers and the oil, and say which one matters most to you`;
    assert.ok(sentence.length > L.partTime, "longer than a time may be");
    const blocks = sectionOpening(sentence);
    const read = pasteOf(copyOf(blocks), blocks);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.blocks, blocks);
  });

  test("so is one that opens with one end and a comma, over the length of a time", () => {
    const sentence = `At least 200 words, about ${lamps(30)}, the keepers and the oil, and which one matters most to you`;
    assert.ok(sentence.length > L.partTime, "longer than a time may be");
    const blocks = sectionOpening(sentence);
    const markdown = copyOf(blocks);
    const read = pasteOf(markdown, blocks);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.blocks, blocks);
    assert.equal(copyOf(read.blocks), markdown);
  });

  test("a one-ended phrase opening or ending a section's time is still its time, in brackets, after a middle dot, or as its first line", () => {
    const head = "# Week 3: A made-up week\n\n";
    const timeOf = (markdown) => pasteOf(`${head}${markdown}`, null).blocks.find((block) => block.type === "part")?.time;
    assert.equal(timeOf("## Part 1: Read (at least 200 words, about 30 minutes)\n\nRead the piece.\n"), "At least 200 words, about 30 minutes");
    assert.equal(timeOf("## Part 1: Read · about 30 minutes; up to 300 words\n\nRead the piece.\n"), "About 30 minutes; up to 300 words");
    assert.equal(timeOf("## Part 1: Read\n\nUp to 300 words\n\nRead the piece.\n"), "Up to 300 words");
    assert.equal(timeOf("## Part 1: Read\n\nWrite at least 200 words on this\n\nRead the piece.\n"), "", "a sentence, not a time");
    // Both ends are read wherever they sit, as they always were.
    assert.equal(timeOf("## Part 1: Read\n\nWrite 200 to 300 words on this\n\nRead the piece.\n"), "Write 200 to 300 words on this");
  });

  test("a written answer the guide's older way takes no fewest and no most from a sentence that names one", () => {
    const head = "# Week 3: A made-up week\n\n";
    for (const [sentence, words] of [
      ["Write at least 200 words on the question below:", null],
      ["Keep it to up to 300 words, and say why you think so", null],
      ["At least 200 words", { min: 200, max: null }],
      ["At least 200 words, about why the plan could fail", null],
      ["At least 200 words, up to 300 words", null],
      ["At least 200 words, about 30 minutes", { min: 200, max: null }],
    ]) {
      const read = pasteOf(`${head}### Part 1: Your forecast, the week's written answer\n\n${sentence}\n\n**Will it come true?**\n\nA strong answer names its base rate.\n`, null);
      assert.deepEqual(read.problems, []);
      assert.deepEqual(answerOfPaste(read).words, words, sentence);
    }
  });

  test("a fresh paste reads one end from a part's brackets and from the answer's own line, and refuses a fewest over the most", () => {
    const head = "# Week 3: A made-up week\n\n";
    const fromLine = pasteOf(`${head}## Part 1: Your answer\n\n**Written answer** · at least 150 words · due before the session\n\nWhy would it fail?\n`, null);
    assert.deepEqual(fromLine.problems, []);
    assert.deepEqual(answerOfPaste(fromLine).words, { min: 150, max: null });
    const fromBrackets = pasteOf(`${head}### Part 1: Your forecast, the week's written answer (up to 300 words)\n\n**Will it come true?**\n\nA strong answer names its base rate.\n`, null);
    assert.deepEqual(answerOfPaste(fromBrackets).words, { min: null, max: 300 });
    const stored = weekWith();
    const turned = copyOf(stored).replace("a short answer of up to 30 words", "a short answer of 40 to 30 words");
    assert.match(pasteOf(turned, stored).problems.join(" "), /fewest words can’t be more than its most/);
    const fewestOnly = pasteOf(copyOf(stored).replace("a short answer of up to 30 words", "a short answer of at least 12 words"), stored);
    assert.deepEqual(fewestOnly.problems, []);
    assert.deepEqual([shortTaskOf(fewestOnly.blocks).answerFewest, shortTaskOf(fewestOnly.blocks).answerWords], [12, null]);
  });

  test("what the paste found names one end alone", () => {
    const rows = found.foundRows({ title: "W", weekNumber: 3, blocks: weekWith({ range: { min: 200, max: null } }) }, []);
    assert.ok(JSON.stringify(rows).includes("The written answer, at least 200 words"));
  });
});

function answerOfPaste(read) {
  return model.allBlocks(read.blocks).find((block) => block.type === "writtenAnswer");
}

// ---------------------------------------------------------------------------
// 4. The words a person reads
// ---------------------------------------------------------------------------

describe("4. the words: the owner's three exactly, and each other one", () => {
  test("the owner's: under the fewest, over the most, and the range itself", () => {
    assert.equal(words.wordCountAgainstWords(120, { min: 200, max: 300 }), "120 of at least 200 words");
    assert.equal(words.wordCountAgainstWords(340, { min: 200, max: 300 }), "340 words, aim for 300 or fewer");
    assert.equal(words.rangeLineWords({ min: 200, max: 300 }), "200 to 300 words");
  });

  test("between the ends, a most alone, a fewest alone, one word, nothing written", () => {
    assert.equal(words.wordCountAgainstWords(250, { min: 200, max: 300 }), "250 words");
    assert.equal(words.wordCountAgainstWords(120, { min: null, max: 300 }), "120 words, up to 300");
    assert.equal(words.wordCountAgainstWords(250, { min: 200, max: null }), "250 words");
    assert.equal(words.wordCountAgainstWords(1, { min: 200, max: null }), "1 of at least 200 words");
    assert.equal(words.wordCountAgainstWords(1, null), "1 word");
    assert.equal(words.wordCountAgainstWords(0, { min: 200, max: 300 }), "0 of at least 200 words");
    assert.equal(words.rangeLineWords({ min: 200, max: null }), "At least 200 words");
    assert.equal(words.rangeLineWords({ min: null, max: 300 }), "Up to 300 words");
    assert.equal(words.rangeLineWords(null), "");
    assert.equal(words.fewestToSendWords(200), "Write at least 200 words to send it.");
    assert.equal(words.underFewestWords(120, 200), "Your written answer is 120 words. Write at least 200 to send it.");
    assert.equal(words.plainCountWords(12), "12 words");
    assert.equal(words.plainCountWords(1), "1 word");
  });

  test("a combined form's course reads as it always did, and a range with one end there in the same pattern", () => {
    assert.equal(words.wordCountWords(241, { min: 250, max: 350 }), "241 words · 250 to 350");
    assert.equal(words.wordCountWords(241, null), "241 words");
    assert.equal(words.wordCountWords(241, { min: 250, max: null }), "241 words · at least 250");
    assert.equal(words.wordCountWords(241, { min: null, max: 350 }), "241 words · up to 350");
    assert.equal(words.theQuestionWords({ min: 250, max: 350 }), "The question · 250 to 350 words");
    assert.equal(words.theQuestionWords({ min: 250, max: null }), "The question · at least 250 words");
    assert.equal(weekWorkWords.CUT_TO_SEND, "Cut your written answer to its limit to send it.");
    assert.equal(words.overLimitWords(45, 40, true), "That’s 45 words, over the limit of 40, so this change isn’t saved. Cut it to 40 or fewer.");
  });

  test("why Send is stopped: under the fewest by the new sentence, over the most by the one it always had", () => {
    assert.equal(weekWorkWords.stoppedSendWords({ kind: "under", words: 120, fewest: 200 }), "Your written answer is 120 words. Write at least 200 to send it.");
    assert.equal(weekWorkWords.stoppedSendWords({ kind: "over", words: 45, most: 40 }), "Your written answer is 45 words. The limit is 40.");
  });

  test("a task's short answer: its line, its count and Finish refused under the fewest", () => {
    assert.equal(handInWords.answerRangeLineWords({ min: 50, max: 80 }), "50 to 80 words. Saves as you type.");
    assert.equal(handInWords.answerRangeLineWords({ min: 50, max: null }), "At least 50 words. Saves as you type.");
    assert.equal(handInWords.answerRangeLineWords({ min: null, max: 80 }), "Up to 80 words. Saves as you type.");
    assert.equal(handInWords.answerRangeLineWords({ min: null, max: 80 }), handInWords.upToWords(80), "today's line kept");
    assert.equal(handInWords.answerRangeLineWords({ min: 50, max: 80 }, false), "50 to 80 words.");
    assert.equal(handInWords.finishProblemWords({ kind: "underWords", words: 30, fewest: 50 }), "Your short answer is 30 words. Write at least 50 to finish the task.");
    assert.equal(handInWords.finishProblemWords({ kind: "overWords", words: 95, most: 80 }), "Your short answer is 95 words. The most is 80.");
  });
});

// ---------------------------------------------------------------------------
// 5. A task's Finish
// ---------------------------------------------------------------------------

describe("5. a task's Finish, by the course's rule", () => {
  const task = (over = {}) => ({ closes: "answer", driveOnly: false, answerWords: 80, answerFewest: 50, ...over });

  test("on an intake's course: refused under the fewest, finished at it and over the most", () => {
    assert.deepEqual(handIns.finishProblem(task(), "", lamps(30), "intake"), { kind: "underWords", words: 30, fewest: 50 });
    assert.equal(handIns.finishProblem(task(), "", lamps(50), "intake"), null);
    assert.equal(handIns.finishProblem(task(), "", lamps(95), "intake"), null);
    assert.deepEqual(handIns.finishProblem(task(), "", "", "intake"), { kind: "missing", link: false, answer: true });
  });

  test("on a combined form's course, exactly as always: refused over the most, never under the fewest", () => {
    assert.deepEqual(handIns.finishProblem(task(), "", lamps(95), "combined"), { kind: "overWords", words: 95, most: 80 });
    assert.equal(handIns.finishProblem(task(), "", lamps(30), "combined"), null);
    // Given no rule, the combined form's: every caller that predates the rule reads as it did.
    assert.deepEqual(handIns.finishProblem(task(), "", lamps(95)), { kind: "overWords", words: 95, most: 80 });
  });

  test("a short answer with no most saves and finishes on either course; a fewest alone holds only an intake's", () => {
    for (const course of ["intake", "combined"]) assert.equal(handIns.finishProblem(task({ answerWords: null, answerFewest: undefined }), "", lamps(400), course), null);
    assert.deepEqual(handIns.finishProblem(task({ answerWords: null }), "", lamps(10), "intake"), { kind: "underWords", words: 10, fewest: 50 });
    assert.equal(handIns.finishProblem(task({ answerWords: null }), "", lamps(10), "combined"), null);
  });
});

// ---------------------------------------------------------------------------
// 6. The week's check, and what the reminders say
// ---------------------------------------------------------------------------

describe("6. the week's check: an answer over its most is listed only on a combined form's course", () => {
  const blocks = weekWith({ range: { min: 100, max: 250 } });
  const stateWith = (answerWords, sent = false) => ({
    isTicked: () => true,
    isWritten: () => true,
    isSent: () => sent,
    isHandedIn: () => true,
    packOf: () => null,
    isReady: () => true,
    answerOf: () => ({ words: answerWords, emptyBoxes: 0 }),
  });
  const tasks = [];

  test("over the most: the limit's line on a combined form's course, as always, and nothing on an intake's", () => {
    assert.deepEqual(weekWork.weekCheck(blocks, tasks, stateWith(300), "combined"), [{ kind: "overLimit", words: 300, limit: 250 }]);
    assert.deepEqual(weekWork.weekCheck(blocks, tasks, stateWith(300)), [{ kind: "overLimit", words: 300, limit: 250 }], "no rule given: the combined form's");
    assert.deepEqual(weekWork.weekCheck(blocks, tasks, stateWith(300), "intake"), []);
  });

  test("under the fewest: nothing new on either course; an answer not sent is said by today's words for one", () => {
    for (const course of ["intake", "combined"]) {
      assert.deepEqual(weekWork.weekCheck(blocks, tasks, stateWith(50), course), []);
      const left = weekEmails.weekLeft({ blocks, tasks, state: stateWith(50), wordRule: course });
      assert.deepEqual(left, { items: [], notSent: true });
    }
  });

  test("an answer sent before its fewest rose: nothing lists it, so nothing marks it, chases it or reminds anybody of it", () => {
    // Sent with 150 words; the fewest is 200 now. The check, the reminders and Remind by hand read the same two functions.
    const raised = weekWith({ range: { min: 200, max: 250 } });
    for (const course of ["intake", "combined"]) {
      assert.deepEqual(weekWork.weekCheck(raised, tasks, stateWith(150, true), course), [], course);
      const left = weekEmails.weekLeft({ blocks: raised, tasks, state: stateWith(150, true), wordRule: course });
      assert.deepEqual(left, { items: [], notSent: false }, course);
      assert.deepEqual(groupWords.stillToDoItems(left), [], course);
    }
    // Whether the week is done reads what was sent, never its words.
    const needs = { tickIds: [], promptIds: [], answerIds: ["wa-s1"], chooseOneIds: [], talkIds: [], fillInIds: [], handInIds: [], unseenIds: [] };
    const done = weekWork.weekDone({ tasks: [needs], state: stateWith(150, true), submitted: false });
    assert.equal(done, true);
  });

  test("Remind by hand's line: 'cutting your written answer' on a combined form's course, and 'sending' it on an intake's, both its approved words", () => {
    const combined = weekEmails.weekLeft({ blocks, tasks, state: stateWith(300), wordRule: "combined" });
    const intake = weekEmails.weekLeft({ blocks, tasks, state: stateWith(300), wordRule: "intake" });
    assert.ok(groupWords.stillToDoItems(combined).includes("cutting your written answer to 250 words"));
    assert.ok(!groupWords.stillToDoItems(intake).some((item) => /cutting|limit/.test(item)));
    assert.ok(groupWords.stillToDoItems(intake).includes("sending your written answer"));
    assert.equal(weekWorkWords.notDoneWords({ kind: "overLimit", words: 300, limit: 250 }), "Your written answer is 300 words. The limit is 250.");
  });
});

// ---------------------------------------------------------------------------
// 7. A section's time, said once
// ---------------------------------------------------------------------------

describe("7. the range is never said twice: a section's drawn time leaves out the range its answer carries", () => {
  test("the real heading's shape, and the others", () => {
    assert.equal(sectionWords.timeWithoutWordRange("200 to 300 words, about 30 minutes"), "About 30 minutes");
    assert.equal(sectionWords.timeWithoutWordRange("About 30 minutes, 200 to 300 words"), "About 30 minutes");
    assert.equal(sectionWords.timeWithoutWordRange("About 20 minutes · up to 300 words"), "About 20 minutes");
    assert.equal(sectionWords.timeWithoutWordRange("at least 200 words; about 45 minutes"), "About 45 minutes");
    assert.equal(sectionWords.timeWithoutWordRange("200 to 300 words"), "");
    for (const kept of ["About 30 minutes", "30 minutes reading, 15 minutes writing", "Write 200 to 300 words in about 30 minutes", ""]) {
      assert.equal(sectionWords.timeWithoutWordRange(kept), kept);
    }
  });

  test("on an intake's course only a section holding an answer with its words loses the range; nothing stored changes; any other course reads as stored", () => {
    const blocks = weekWith({ sectionTime: "100 to 250 words, about 30 minutes" });
    blocks.find((block) => block.id === "pt-s1").time = "200 to 300 words, about 40 minutes";
    const stored = clone(blocks);
    assert.equal(sectionWords.rangeSaidOnce(blocks, "combined"), blocks, "the same array");
    const drawn = sectionWords.rangeSaidOnce(blocks, "intake");
    assert.equal(drawn.find((block) => block.id === "pt-s4").time, "About 30 minutes");
    assert.equal(drawn.find((block) => block.id === "pt-s1").time, "200 to 300 words, about 40 minutes", "a section with no answer keeps its words");
    assert.deepEqual(blocks, stored, "nothing stored is rewritten");
    // What This week's list says of it: the short form of the time alone.
    const row = sections.weekSections(drawn).rows.find((each) => each.id === "pt-s4");
    assert.equal(sectionWords.sectionTimeWords(row), "30 min");
    const asStored = sections.weekSections(blocks).rows.find((each) => each.id === "pt-s4");
    assert.equal(sectionWords.sectionTimeWords(asStored), "100 to 250 words, about 30 minutes");
    // An answer with no range, or a week with nothing to leave out: the same array.
    const none = weekWith({ range: null, sectionTime: "100 to 250 words, about 30 minutes" });
    shortTaskOf(none).answerWords = null;
    shortTaskOf(blocks).answerWords = null;
    assert.equal(sectionWords.rangeSaidOnce(none, "intake").find((block) => block.id === "pt-s4").time, "100 to 250 words, about 30 minutes");
  });
});

// ---------------------------------------------------------------------------
// 8. History, the in-place edit, and telling people
// ---------------------------------------------------------------------------

describe("8. history's comparison of one end, the in-place edit's one end, and telling offers nobody for one end", () => {
  test("history names a change to one end, and a task's fewest", () => {
    const before = weekWith();
    const after = clone(before);
    answerOf(after).words = { min: 100, max: null };
    shortTaskOf(after).answerFewest = 10;
    const result = compare.compareWeeks({ title: "W", blocks: before }, { title: "W", blocks: after });
    const answerRow = result.rows.find((row) => row.blockId === "wa-s1");
    assert.equal(answerRow.state, "changed");
    assert.match(answerRow.fields, /word range/);
    assert.ok(answerRow.before.includes("100 to 250 words"));
    assert.ok(answerRow.after.includes("at least 100 words"));
    const taskRow = result.rows.find((row) => row.blockId === "tk-s3");
    assert.match(taskRow.fields, /fewest words/);
    assert.ok(taskRow.before.includes("Finished by a short answer of up to 30 words"));
    assert.ok(taskRow.after.includes("Finished by a short answer of 10 to 30 words"));
    assert.equal(editWords.HISTORY_WORDS.writtenAnswer(4, ["words"], { min: 200, max: null }), "Part 4: written answer’s word range now at least 200");
    assert.equal(editWords.HISTORY_WORDS.writtenAnswer(4, ["words"], { min: 200, max: 300 }), "Part 4: written answer’s word range now 200 to 300");
  });

  test("the in-place edit takes one end, from its body and from its two boxes", () => {
    assert.deepEqual(edit.parseEditBody({ base: "0123456789abcdef", fields: { words: { min: 200, max: null } } }, "writtenAnswer").edit.fields.words, { min: 200, max: null });
    assert.deepEqual(edit.parseEditBody({ base: "0123456789abcdef", fields: { words: { max: 300 } } }, "writtenAnswer").edit.fields.words, { min: null, max: 300 });
    assert.deepEqual(edit.parseEditBody({ base: "0123456789abcdef", fields: { words: { min: "200", max: 300 } } }, "writtenAnswer"), { error: editWords.EDIT_REFUSAL.wordsShape });
    assert.deepEqual(pageModel.rangeOf("200", ""), { words: { min: 200, max: null } });
    assert.deepEqual(pageModel.rangeOf("", "300"), { words: { min: null, max: 300 } });
    assert.deepEqual(pageModel.rangeOf("", ""), { words: null });
    assert.deepEqual(pageModel.rangeOf("two hundred", ""), { error: editWords.EDIT_REFUSAL.wordsShape });
    assert.equal(pageModel.rangeBoxesWords("200", ""), "at least 200");
    assert.equal(pageModel.rangeBoxesWords("", "300"), "up to 300");
    assert.equal(pageModel.rangeBoxesWords("200", "300"), "200 to 300");
    assert.equal(pageModel.rangeWords({ min: null, max: 300 }), "up to 300 words");
    const base = edit.blockFingerprint(answerOf(weekWith()));
    const applied = edit.applyBlockEdit(weekWith(), "wa-s1", { base, edit: { type: "writtenAnswer", fields: { words: { min: 120, max: null } } } });
    assert.equal(applied.ok, true, applied.error);
    assert.deepEqual(answerOf(applied.blocks).words, { min: 120, max: null });
    const backwards = edit.applyBlockEdit(weekWith(), "wa-s1", { base, edit: { type: "writtenAnswer", fields: { words: { min: 300, max: 120 } } } });
    assert.equal(backwards.ok, false);
  });

  test("the live letter speaks of both ends or none; a range left with one end alone has no letter, so telling offers nobody", () => {
    const save = (after) => ({
      kind: "edit",
      partNumber: 4,
      change: { type: "writtenAnswer", changed: ["words"], words: { before: { min: 100, max: 250 }, after }, due: { before: "before", after: "before" }, followed: [] },
      work: { takenOut: [] },
    });
    assert.ok(notice.letterFor(save({ min: 200, max: 300 }), 3).lines[0].includes("now asks for 200 to 300 words"));
    assert.ok(notice.letterFor(save(null), 3).lines[0].includes("no longer has a word range"));
    assert.equal(notice.letterFor(save({ min: 200, max: null }), 3), null);
    assert.equal(notice.letterFor(save({ min: null, max: 300 }), 3), null);
    assert.equal(
      editWords.TELL_REFUSAL.oneEnd,
      "The written answer’s word range now has only a fewest or only a most, and a notice has no words for that yet, so nobody is told about this change.",
    );
    // A question reworded with the range is the reworded question's letter, as before.
    const both = save({ min: 200, max: null });
    both.change.changed = ["question", "words"];
    assert.ok(notice.letterFor(both, 3).subject.includes("reworded question"));
  });
});

// ---------------------------------------------------------------------------
// 9. Every place asks the rule
// ---------------------------------------------------------------------------

describe("8b. what a course no intake names refuses, and a fewest sent as nothing", () => {
  test("a range with one end alone and a task's fewest, each named by its place; both ends, none, and a most alone on a task are not", () => {
    assert.deepEqual(model.combinedCourseWordProblems(weekWith({ range: { min: 100, max: 250 } })), []);
    assert.deepEqual(model.combinedCourseWordProblems(weekWith({ range: null, most: null })), []);
    assert.deepEqual(model.combinedCourseWordProblems(syntheticWeekBlocks()), []);
    assert.deepEqual(model.combinedCourseWordProblems(weekWith({ range: { min: 200, max: null }, fewest: 10 })), [
      "Part 3’s task “One line on the tool”: only a course that takes its own applications holds a short answer’s fewest words, so leave them out here.",
      "Part 4’s written answer: a word range is two whole numbers, at least and at most, or none.",
    ]);
    assert.deepEqual(model.combinedCourseWordProblems(weekWith({ range: { min: null, max: 300 } })), [
      "Part 4’s written answer: a word range is two whole numbers, at least and at most, or none.",
    ]);
    // The in-place panel's refusal is the words it had before one end could be left out.
    assert.equal(editWords.EDIT_REFUSAL.wordsBothEnds, "A word range is two whole numbers, at least and at most, or none.");
  });

  test("the panel's hint is true on both kinds of course", () => {
    assert.equal(pageWords.PANEL_WORDS.wordsHint, "Leave both empty for no word range. On a course that takes its own applications, either one may be left empty.");
  });

  test("a task's fewest sent as nothing is no fewest: no problem, and stored with no key", () => {
    const blocks = weekWith();
    shortTaskOf(blocks).answerFewest = null;
    assert.deepEqual(model.weekBlocksProblems(blocks), []);
    assert.equal("answerFewest" in shortTaskOf(model.sanitizeWeekBlocks(blocks)), false);
    assert.deepEqual(model.combinedCourseWordProblems(blocks), []);
    // The week editor's Save reads it the same way.
    const read = saveWeek.readSentWeek(blocks, sectionedWeekBlocks(), { weekNumber: 3, title: "A week in sections" });
    assert.equal(read.ok, true, JSON.stringify(read));
    assert.equal("answerFewest" in shortTaskOf(read.blocks), false);
  });
});

describe("9. the guard: every place in src that holds words to a range asks the course's rule", () => {
  const files = [...walkSource(SRC)].filter((path) => /\.(ts|tsx)$/.test(path));
  const read = (path) => readFileSync(path, "utf8");
  const rel = (path) => path.slice(SRC.length + 1);

  test("every call of the check, what is left of a week, and a task's Finish in src passes the course's rule", () => {
    // Read with the parser, so a call inside a call is counted as one call with its own arguments.
    const missing = [];
    const calls = [];
    for (const path of files) {
      const text = read(path);
      if (!/\b(?:finishProblem|weekCheck|weekLeft)\(/.test(text)) continue;
      const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const name = node.expression.text;
          const where = `${rel(path)}: ${name}`;
          if (name === "finishProblem" || name === "weekCheck") {
            calls.push(where);
            if (node.arguments.length < 4) missing.push(where);
          } else if (name === "weekLeft") {
            calls.push(where);
            const [input] = node.arguments;
            const named = input && ts.isObjectLiteralExpression(input) && input.properties.some((property) => property.name && property.name.getText(source) === "wordRule");
            if (!named) missing.push(where);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    assert.deepEqual(calls.sort(), [
      "app/api/courses/runs/[runId]/tasks/[taskId]/finish/route.ts: finishProblem",
      "features/courses/weekBlocks/TaskCard.tsx: finishProblem",
      "lib/courses/groupWeekWork/earlier.ts: weekLeft",
      "lib/courses/groupWeekWork/load.ts: weekLeft",
      "lib/courses/weekEmails/model.ts: weekCheck",
      // Twice: whether only a slip is left, and the list the reminder prints.
      "lib/scheduler/jobs/weekReminders.ts: weekLeft",
      "lib/scheduler/jobs/weekReminders.ts: weekLeft",
    ], "every caller, found; a new one is held to the same");
    assert.deepEqual(missing, [], "each of these must pass the course's word rule");
  });

  test("nothing in src compares a written answer's or a task's count with an end of its range outside the one rule", () => {
    const allowed = new Set(["lib/courses/weekBlocks/wordRule.ts", "lib/courses/writtenAnswerWords.ts"]);
    const offenders = [];
    for (const path of files) {
      if (allowed.has(rel(path))) continue;
      const text = read(path);
      if (/(?:words|range)\??\.(?:min|max)\s*[<>]=?|[<>]=?\s*\w+\.words\??\.(?:min|max)\b|>\s*\w+\.answerWords\b|<\s*\w+\.answerFewest\b/.test(text)) offenders.push(rel(path));
    }
    // The stored range's own reader and check compare the two ends with each other, never with a count.
    assert.deepEqual(offenders.sort(), ["lib/courses/weekBlocks/model.ts"]);
  });
});
