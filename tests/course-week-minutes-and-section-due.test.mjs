/**
 * MINUTES ON EVERY BLOCK THAT TAKES TIME, A SECTION'S OWN DUE, AND IN THE
 * SESSION AND GO FURTHER INSIDE A SECTION: the week model, the one reader of
 * a block's minutes (`blockMinutes`), a section's minutes (`minutesOf`), what
 * the server writes from them at every save (`settleWeekBlocks`), the one
 * check of a sent answer's due (`dueLockedChanges`), and the Markdown both
 * ways.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. Minutes on every kind that takes time: read, refused out of range,
 *     written and read back, and a time in words written from them; a block
 *     with none reads, writes and settles exactly as before.
 *  2. A section's minutes, and Before the session, added up.
 *  3. A section's Due: read first, taken by the answers in it, written and
 *     read in the Markdown, and fixed once anybody sent an answer it sets.
 *  4. In the session and Go further inside a section, through every reader.
 *  5. THE ROUND TRIP: every week the tree's suites and browser worlds build,
 *     copied as Markdown and pasted back against itself, comes back the same
 *     week, block for block, id for id and word for word; and settling any of
 *     them changes nothing.
 *  6. The in-place editor keeps a block's minutes, and the comparison shows a
 *     change to minutes or a Due.
 *
 * Every word and address here is made up.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticGuideMarkdown, syntheticWeekBlocks } from "./lib/weekBlocksFixture.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";
import { weekSixBlocks } from "./lib/weekSixWorld.mjs";
import { remindWeek } from "./lib/remindWeek.mjs";
import { NOW, RUN as WRITTEN_RUN, writtenSeed } from "./lib/writtenAnswersWorld.mjs";
import { courseworkWeekDoc } from "../scripts/e2e-fixtures/worlds/course-hub-term.mjs";
import { COURSEWORK } from "../scripts/e2e-fixtures/coursework-notes.mjs";

// The worlds' fixtures are read here, never a world: the clock is pinned all the same, as for any suite on a dated world.
mock.timers.enable({ apis: ["Date"], now: NOW });

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const model = await loadTs("lib/courses/weekBlocks/model.ts");
const minutesLib = await loadTs("lib/courses/weekBlocks/minutes.ts");
const sections = await loadTs("lib/courses/weekBlocks/sections.ts");
const sectionWords = await loadTs("lib/courses/weekBlocks/sectionWords.ts");
const rowsLib = await loadTs("lib/courses/weekBlocks/thisWeekRows.ts");
const settleLib = await loadTs("lib/courses/weekBlocks/settle.ts");
const progress = await loadTs("lib/courses/weekBlocks/progress.ts");
const { weekToMarkdown } = await loadTs("lib/courses/weekBlocks/markdownWrite.ts");
const { readPastedWeek } = await loadTs("lib/courses/weekBlocks/paste.ts");
const { coversFor } = await loadTs("lib/courses/weekBlocks/merge.ts");
const { foundRows, thingsToCheck } = await loadTs("lib/courses/weekBlocks/found.ts");
const { publicBlockWeek } = await loadTs("lib/courses/weekBlocks/publicWeek.ts");
const reader = await loadTs("lib/courses/weekBlocks/reader.ts");
const pairs = await loadTs("lib/courses/pairs/model.ts");
const edit = await loadTs("lib/courses/weekEdit/model.ts");
const compare = await loadTs("lib/courses/weekEdit/compare.ts");

const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });
const ol = (...items) => ({ type: "ol", items: items.map((runs) => ({ runs })) });
const source = (id, over = {}) => ({
  id,
  type: "source",
  kind: "read",
  lead: "",
  title: `A made-up piece ${id}`,
  url: `https://example.com/${id}`,
  by: "Ada Example",
  date: "2025",
  time: "",
  compute: "",
  note: [],
  ...over,
});
const settled = (blocks) => model.sanitizeWeekBlocks(settleLib.settleWeekBlocks(blocks));
const copy = (blocks, n = 5, options = {}) => weekToMarkdown({ weekNumber: n, title: "A made-up week", blocks }, options);
const paste = (markdown, stored, n = 5, dayBeforeTime = null) => readPastedWeek({ markdown, weekNumber: n, stored, dayBeforeTime });
const find = (blocks, id) => model.allBlocks(blocks).find((block) => block.id === id);

/**
 * A week in sections with every kind of block that takes time carrying its
 * minutes, a section with a Due of its own, and In the session and Go further
 * both inside a section and at the top.
 */
function minutesWeek() {
  return [
    { id: "tx-m0", type: "text", role: "before", heading: "Before the session", time: "", body: [p(run("Work through the sections in order."))] },
    {
      id: "pt-m1",
      type: "part",
      title: "Read and reflect",
      time: "",
      framing: [],
      blocks: [
        source("src-m1", { time: "About 20 minutes", minutes: 20 }),
        { id: "rs-m1", type: "reflection", prompts: [{ id: "rp-m1", text: "What surprised you?" }], minutes: 5 },
        {
          id: "co-m1",
          type: "chooseOne",
          form: "table",
          title: "Pathway",
          givenBy: "facilitator",
          kind: "read",
          time: "",
          noteHeading: "",
          questions: [],
          packs: [
            { id: "pk-m1", name: "Pack one", time: "15 minutes", note: [], read: [run("One", { href: "https://example.com/one" })], minutes: 15 },
            { id: "pk-m2", name: "Pack two", time: "25 minutes", note: [], read: [run("Two", { href: "https://example.org/two" })], minutes: 25 },
          ],
        },
        { id: "ck-m1", type: "checklist", items: [{ id: "ci-m1", title: "Install the made-up tool", mirrorToMyWork: false }], minutes: 5 },
      ],
    },
    {
      id: "pt-m2",
      type: "part",
      title: "Write it down",
      time: "",
      framing: [],
      blocks: [
        {
          id: "wa-m1",
          type: "writtenAnswer",
          prompt: [p(run("What would change your mind?"))],
          boxes: [],
          guidance: [],
          words: { min: 100, max: 200 },
          due: "dayBefore",
          minutes: 45,
        },
        { id: "fi-m1", type: "fillIn", title: "My plan", groups: [{ heading: "First step", boxes: [{ id: "fb-m1", label: "" }] }], minutes: 10 },
      ],
      due: "dayBefore",
    },
    {
      id: "pt-m3",
      type: "part",
      title: "Get ready",
      time: "",
      framing: [],
      blocks: [
        {
          id: "cs-m1",
          type: "cases",
          heading: "",
          intro: [],
          talk: { minutes: 2, name: "pitch" },
          prepare: [],
          givenBy: "fellow",
          groupLabel: "",
          startLabel: "Start here",
          groups: [],
          note: [],
          minutes: 15,
        },
        {
          id: "is-m2",
          type: "inTheSession",
          body: [p(run("You will try the tool in pairs.")), ol([run("Open it.")], [run("Swap notes.")])],
          beforeYouCome: [p(run("Before you come (about 5 minutes). Your facilitators pair you up; bring a laptop."))],
          minutes: 5,
        },
        {
          id: "gf-m2",
          type: "goFurther",
          heading: "Go further (optional)",
          intro: [p(run("For anyone who wants more."))],
          items: [{ kind: "watch", lead: "", title: "A made-up talk", url: "https://example.org/talk", by: "Example Radio", date: "2024", time: "30 minutes", compute: "", why: [run("A long view.")] }],
        },
        source("src-m2", { time: "10 minutes", minutes: 10 }),
        {
          id: "tk-m1",
          type: "task",
          title: "Name a pattern",
          what: [p(run("Pick one pattern and name it."))],
          closes: "tick",
          linkLabel: "",
          question: "",
          answerWords: null,
          driveOnly: false,
          minutes: 10,
        },
        { id: "lb-m1", type: "linkBox", label: "Somewhere a check went wrong", hint: "", driveOnly: false, minutes: 5 },
      ],
    },
    {
      id: "pt-m4",
      type: "part",
      title: "Pick a review",
      time: "",
      framing: [],
      blocks: [
        {
          id: "co-m2",
          type: "chooseOne",
          form: "list",
          title: "one made-up review that fits you",
          givenBy: "fellow",
          kind: "read",
          time: "",
          noteHeading: "",
          questions: [],
          packs: [
            { id: "pk-m3", name: "Review A", time: "", note: [run("if you like numbers")], read: [run("Review A", { href: "https://example.com/a" })], minutes: 20 },
            { id: "pk-m4", name: "Review B", time: "", note: [], read: [run("Review B", { href: "https://example.org/b" })], minutes: 30 },
          ],
        },
      ],
    },
    { id: "is-m1", type: "inTheSession", body: [p(run("We compare notes as a group."))], beforeYouCome: [], minutes: 10 },
    {
      id: "gf-m1",
      type: "goFurther",
      heading: "Go further (optional)",
      intro: [],
      items: [{ kind: "read", lead: "", title: "A made-up book", url: "https://example.com/book", by: "Example Press", date: "", time: "", compute: "", why: [run("The whole story.")] }],
    },
  ];
}

// ---------------------------------------------------------------------------
// 1. Minutes on every kind that takes time
// ---------------------------------------------------------------------------

describe("1. minutes on every kind that takes time", () => {
  /** Each kind that carries its own `minutes`, by an id in the minutes week. */
  const CARRIERS = ["src-m1", "rs-m1", "ck-m1", "wa-m1", "fi-m1", "cs-m1", "is-m2", "tk-m1", "lb-m1", "is-m1"];

  test("read as stored for every kind, and the Choose one counts as its longest pack", () => {
    const blocks = model.sanitizeWeekBlocks(minutesWeek());
    const expected = { "src-m1": 20, "rs-m1": 5, "ck-m1": 5, "wa-m1": 45, "fi-m1": 10, "cs-m1": 15, "is-m2": 5, "tk-m1": 10, "lb-m1": 5, "is-m1": 10 };
    for (const id of CARRIERS) assert.equal(model.blockMinutes(find(blocks, id)), expected[id], id);
    assert.equal(model.blockMinutes(find(blocks, "co-m1")), 25, "the longest pack");
    assert.equal(model.blockMinutes(find(blocks, "co-m2")), 30, "the longest option");
    // Go further, words alone and a table take no time and carry none.
    assert.equal(model.blockMinutes(find(blocks, "gf-m2")), null);
    assert.equal(model.takesTime(find(blocks, "gf-m2")), false);
    assert.equal(model.takesTime(find(blocks, "tx-m0")), false);
    assert.equal(model.takesTime(find(blocks, "is-m2")), true);
  });

  test("a Choose one with a pack that says no minutes has none of its own", () => {
    const blocks = minutesWeek();
    delete find(blocks, "co-m1").packs[1].minutes;
    assert.equal(model.blockMinutes(find(model.sanitizeWeekBlocks(blocks), "co-m1")), null);
  });

  test("out of range or not a whole number: refused by the check and left out by the reader, on every kind", () => {
    for (const bad of [601, -1, 2.5]) {
      for (const id of [...CARRIERS, "pk-m1"]) {
        const blocks = minutesWeek();
        const holder = id === "pk-m1" ? find(blocks, "co-m1").packs[0] : find(blocks, id);
        holder.minutes = bad;
        const problems = model.weekBlocksProblems(blocks);
        assert.ok(
          problems.some((problem) => problem.endsWith("minutes are a whole number from 0 to 600.")),
          `${id} with ${bad}: ${problems.join(" ")}`,
        );
        const read = model.sanitizeWeekBlocks(blocks);
        const back = id === "pk-m1" ? find(read, "co-m1").packs[0] : find(read, id);
        assert.ok(id === "tk-m1" || id === "lb-m1" ? back.minutes === null : !("minutes" in back), `${id}: ${bad} is not kept`);
      }
    }
    assert.deepEqual(model.weekBlocksProblems(minutesWeek()), []);
  });

  test("a block with no minutes reads back with no key at all, exactly as stored", () => {
    for (const blocks of [syntheticWeekBlocks(), sectionedWeekBlocks()]) {
      assert.deepEqual(model.sanitizeWeekBlocks(blocks), blocks);
      assert.equal(JSON.stringify(model.sanitizeWeekBlocks(blocks)), JSON.stringify(blocks), "key for key");
    }
  });

  test("written out and pasted back, every kind's minutes come back, and the Markdown says them once each", () => {
    const blocks = settled(minutesWeek());
    const markdown = copy(blocks);
    assert.match(markdown, /^\*\*Reflect\*\* · 5 minutes \{#rs-m1\}$/m);
    assert.match(markdown, /^\*\*Checklist\*\* · 5 minutes \{#ck-m1\}$/m);
    assert.match(markdown, /^\*\*Written answer\*\* · 100 to 200 words · 45 minutes \{#wa-m1\}$/m);
    assert.match(markdown, /^\*\*Fill in: My plan\*\* · 10 minutes \{#fi-m1\}$/m);
    assert.match(markdown, /^\*\*Talk:\*\* a 2-minute pitch · picked by each person · 15 minutes \{#cs-m1\}$/m);
    assert.match(markdown, /^\*\*In the session\*\* · 5 minutes \{#is-m2\}$/m);
    assert.match(markdown, /^## In the session \(10 minutes\) \{#is-m1\}$/m);
    assert.match(markdown, /\*\*Read:\*\* \[A made-up piece src-m1\]\(https:\/\/example\.com\/src-m1\), Ada Example, 2025\. About 20 minutes\. · 20 minutes \{#src-m1\}/);
    assert.match(markdown, /\| Pack one \| \[One\]\(https:\/\/example\.com\/one\) \| 15 minutes · 15 minutes \{#pk-m1\}|\| Pack one \{#pk-m1\} \| \[One\]\(https:\/\/example\.com\/one\) \| 15 minutes · 15 minutes \|/);
    assert.match(markdown, /- \[Review A\]\(https:\/\/example\.com\/a\), if you like numbers · 20 minutes \{#pk-m3\}/);
    const read = paste(markdown, blocks);
    assert.deepEqual(read.problems, []);
    assert.equal(read.minted, 0);
    assert.deepEqual(read.blocks, blocks);
    assert.equal(copy(read.blocks), markdown, "a fixed point");
  });

  test("a minutes mark on a fresh paste sets them; a time in words alone sets none", () => {
    const markdown = [
      "# Week 5: A made-up week",
      "",
      "## Before the session",
      "",
      "### Part 1: Read (about 30 minutes)",
      "",
      "1. **Read:** [A piece](https://example.com/piece), Ada Example, 2025. 20 minutes. · 20 minutes",
      "2. **Read:** [Another piece](https://example.org/another), Ada Example, 2025. 10 minutes.",
      "",
    ].join("\n");
    const read = paste(markdown, null);
    assert.deepEqual(read.problems, []);
    const [first, second] = model.partsOf(read.blocks)[0].blocks;
    assert.equal(first.minutes, 20);
    assert.equal(first.time, "20 minutes");
    assert.ok(!("minutes" in second), "a time in words is not read as minutes");
    assert.equal(second.time, "10 minutes");
  });

  test("a time in words written from minutes: the block's own words while they say that number, the house's otherwise", () => {
    assert.deepEqual(
      ["22 minutes", "About 20 minutes", "45 mins", "1 hour", "About 2 hours", "2¼ hours", "1 hour 30 minutes", "an hour", "half an hour", "0 minutes"].map(minutesLib.minutesInTime),
      [22, 20, 45, 60, 120, 135, 90, 60, 30, 0],
    );
    for (const words of ["15 to 35 minutes", "About 70 minutes, plus your forecast", "An hour or more", "Up to 30 minutes", "250 to 350 words", "", "601 minutes"]) {
      assert.equal(minutesLib.minutesInTime(words), null, words);
    }
    assert.deepEqual([5, 20, 60, 90, 120, 0].map(minutesLib.aboutMinutesWords), [
      "About 5 minutes",
      "About 20 minutes",
      "About 1 hour",
      "About 1 hour 30 minutes",
      "About 2 hours",
      "0 minutes",
    ]);
    // Every one of the house's words reads back as its number.
    for (const minutes of [0, 1, 5, 59, 60, 61, 90, 135, 600]) assert.equal(minutesLib.minutesInTime(minutesLib.aboutMinutesWords(minutes)), minutes);
    assert.equal(minutesLib.timeTextFor(30, "About 20 minutes"), "About 30 minutes");
    assert.equal(minutesLib.timeTextFor(20, "20 minutes"), "20 minutes");
    assert.equal(minutesLib.timeTextFor(null, "15 to 35 minutes"), "15 to 35 minutes");
    assert.equal(minutesLib.timeTextFor(undefined, ""), "");
  });

  test("at a save, a source's and a pack's time are written from their minutes; one with none keeps its words", () => {
    const blocks = minutesWeek();
    find(blocks, "src-m1").time = "About 15 minutes";
    find(blocks, "src-m2").time = "15 to 35 minutes";
    find(blocks, "co-m1").packs[0].time = "";
    const out = settleLib.settleWeekBlocks(blocks);
    assert.equal(find(out, "src-m1").time, "About 20 minutes");
    assert.equal(find(out, "src-m2").time, "About 10 minutes");
    assert.equal(find(out, "co-m1").packs[0].time, "About 15 minutes");
    assert.equal(find(out, "co-m1").packs[1].time, "25 minutes", "its own words say its minutes");
    assert.equal(find(out, "co-m2").packs[0].time, "About 20 minutes", "an option written as a list gains its time in words");
    const plain = sectionedWeekBlocks();
    assert.deepEqual(settleLib.settleWeekBlocks(plain), plain, "nothing carries minutes: nothing is written");
  });
});

// ---------------------------------------------------------------------------
// 2. A section's minutes, and Before the session
// ---------------------------------------------------------------------------

describe("2. a section's minutes are its blocks', and Before the session adds up its sections", () => {
  const rowOf = (blocks, id) => sections.weekSections(blocks).rows.find((row) => row.id === id);

  test("every block that takes time carries minutes: their sum, the Choose one at its longest, In the session inside counted, Go further not", () => {
    const blocks = settled(minutesWeek());
    assert.equal(rowOf(blocks, "pt-m1").minutes, 20 + 5 + 25 + 5);
    assert.equal(rowOf(blocks, "pt-m2").minutes, 45 + 10);
    assert.equal(rowOf(blocks, "pt-m3").minutes, 15 + 5 + 10 + 10 + 5, "the talk, In the session, a reading, a task and a link box");
    assert.equal(rowOf(blocks, "pt-m4").minutes, 30);
    assert.equal(sectionWords.sectionTimeWords(rowOf(blocks, "pt-m1")), "55 min");
    // Written into the section's own time in words at the save, so every reader of the words reads the sum.
    assert.equal(find(blocks, "pt-m1").time, "About 55 minutes");
    assert.equal(find(blocks, "pt-m3").time, "About 45 minutes");
  });

  test("one block that takes time with no number: the time the section was written with stands, and is not rewritten", () => {
    const blocks = minutesWeek();
    const part = find(blocks, "pt-m1");
    part.time = "About 40 minutes";
    delete find(blocks, "rs-m1").minutes;
    const out = settled(blocks);
    assert.equal(rowOf(out, "pt-m1").minutes, null);
    assert.equal(sectionWords.sectionTimeWords(rowOf(out, "pt-m1")), "About 40 minutes");
    assert.equal(find(out, "pt-m1").time, "About 40 minutes");
    // With no time written, the page still adds up what carries a number, as it always has; the words are left empty.
    find(blocks, "pt-m1").time = "";
    const unwritten = settled(blocks);
    assert.equal(rowOf(unwritten, "pt-m1").minutes, 20 + 25 + 5);
    assert.equal(find(unwritten, "pt-m1").time, "", "a sum with a block left out is never written down");
  });

  test("a paste whose section says one time and whose blocks add up to another says so in the check", () => {
    const markdown = [
      "# Week 5: A made-up week",
      "",
      "## Before the session (about 2 hours)",
      "",
      "### Part 1: Read (about 30 minutes)",
      "",
      "1. **Read:** [A piece](https://example.com/piece), Ada Example, 2025. 20 minutes. · 20 minutes",
      "",
    ].join("\n");
    const read = paste(markdown, null);
    assert.deepEqual(read.problems, []);
    assert.equal(model.partsOf(read.blocks)[0].time, "About 20 minutes");
    assert.equal(read.blocks.find((block) => block.type === "text" && block.role === "before").time, "About 20 minutes");
    assert.ok(read.checks.includes("Part 1 said “About 30 minutes”; what it holds adds up to “About 20 minutes”, which is its time now."), read.checks.join("\n"));
    assert.ok(
      read.checks.includes("Before the session said “About 2 hours”; the sections before the session add up to “About 20 minutes”, which is its time now."),
      read.checks.join("\n"),
    );
  });

  test("Before the session: the sum of the sections due before the session once each carries its minutes; its written time otherwise", () => {
    const blocks = settled(minutesWeek());
    // Section 3 holds a talk, so it is due at the session and is not added; sections 1, 2 and 4 are.
    assert.equal(find(blocks, "tx-m0").time, "About 2 hours 20 minutes");
    assert.equal(minutesLib.minutesInTime(find(blocks, "tx-m0").time), 55 + 55 + 30);
    const one = minutesWeek();
    find(one, "tx-m0").time = "About 70 minutes, plus your plan";
    delete find(one, "fi-m1").minutes;
    assert.equal(find(settled(one), "tx-m0").time, "About 70 minutes, plus your plan", "a section with a block with no number: the written time stands");
  });

  test("a week's time: the sections' total when every counted one carries minutes, otherwise Before the session's, which the sum wrote", () => {
    const blocks = settled(minutesWeek());
    assert.equal(rowsLib.weekTimeOf(blocks), "3 hours 5 min", "55, 55, 45 and 30: every counted section");
    const one = minutesWeek();
    delete find(one, "cs-m1").minutes; // section 3, at the session, written with a time, now carries no total
    find(one, "pt-m3").time = "About 50 minutes";
    const out = settled(one);
    assert.equal(sections.weekSections(out).totalMinutes, null);
    assert.equal(rowsLib.weekTimeOf(out), "About 2 hours 20 minutes", "Before the session's time, added up from the sections before the session");
  });

  test("a case study at the top of a week is its own minutes", () => {
    const blocks = syntheticWeekBlocks().filter((block) => block.type !== "thisWeek");
    const cases = blocks.find((block) => block.type === "cases");
    assert.equal(sections.weekSections(blocks).rows.find((row) => row.id === cases.id).minutes, null);
    cases.minutes = 30;
    assert.equal(sections.weekSections(model.sanitizeWeekBlocks(blocks)).rows.find((row) => row.id === cases.id).minutes, 30);
  });
});

// ---------------------------------------------------------------------------
// 3. A section's Due
// ---------------------------------------------------------------------------

describe("3. when a section is due, set once on the section", () => {
  const whenOf = (blocks, id) => rowsLib.thisWeekRows(blocks).rows.find((row) => row.key === id).when;

  test("stored as one of the three or not at all; anything else is refused and not read", () => {
    const blocks = minutesWeek();
    assert.equal(find(model.sanitizeWeekBlocks(blocks), "pt-m2").due, "dayBefore");
    assert.ok(!("due" in find(model.sanitizeWeekBlocks(blocks), "pt-m1")), "a section with no Due has no key");
    find(blocks, "pt-m2").due = "whenever";
    assert.ok(model.weekBlocksProblems(blocks).includes("Part 2: when a section is due is before the session, by the end of the day before, or at the session."));
    assert.ok(!("due" in find(model.sanitizeWeekBlocks(blocks), "pt-m2")));
  });

  test("read first: a section's own Due wins over what it holds; with none, worked out as it always was", () => {
    const blocks = settled(minutesWeek());
    assert.equal(whenOf(blocks, "pt-m2"), "dayBefore");
    assert.equal(whenOf(blocks, "pt-m3"), "atSession", "no Due: a talk makes it due at the session, as before");
    assert.equal(whenOf(blocks, "pt-m1"), "before");
    const due = minutesWeek();
    find(due, "pt-m3").due = "before";
    find(due, "pt-m1").due = "atSession";
    assert.equal(whenOf(settled(due), "pt-m3"), "before");
    assert.equal(whenOf(settled(due), "pt-m1"), "atSession");
    // Every week stored today has none, and is due exactly as it was.
    for (const blocks of [sectionedWeekBlocks(), syntheticWeekBlocks().filter((block) => block.type !== "thisWeek")]) {
      assert.ok(model.partsOf(blocks).every((part) => !("due" in part)));
    }
  });

  test("a written answer in a section with a Due takes the section's at the save; one in a section with none keeps its own", () => {
    const blocks = minutesWeek();
    find(blocks, "pt-m2").due = "atSession";
    const out = settleLib.settleWeekBlocks(blocks);
    assert.equal(find(out, "wa-m1").due, "atSession");
    assert.equal(settleLib.answerDueSetBySection(out, "wa-m1"), "atSession");
    delete find(blocks, "pt-m2").due;
    assert.equal(find(settleLib.settleWeekBlocks(blocks), "wa-m1").due, "dayBefore");
    assert.equal(settleLib.answerDueSetBySection(blocks, "wa-m1"), null);
  });

  test("in the Markdown: one line under the section's heading, each of the three, with the course's day-before time", () => {
    for (const [due, words, dayBeforeTime] of [
      ["before", "before the session", null],
      ["dayBefore", "by the end of the day before the session", null],
      ["dayBefore", "by noon the day before the session", "12:00"],
      ["atSession", "at the session", null],
    ]) {
      const blocks = minutesWeek();
      find(blocks, "pt-m2").due = due;
      const week = settled(blocks);
      const markdown = copy(week, 5, { dayBeforeTime });
      assert.match(markdown, new RegExp(`### Part 2: Write it down \\(about 55 minutes\\) \\{#pt-m2\\}\\n\\n\\*\\*Due:\\*\\* ${words}\\n`));
      assert.match(markdown, /^\*\*Written answer\*\* · 100 to 200 words · 45 minutes \{#wa-m1\}$/m, "the answer in it says no due of its own");
      const read = paste(markdown, week, 5, dayBeforeTime);
      assert.deepEqual(read.problems, []);
      assert.deepEqual(read.blocks, week, `${due}, ${dayBeforeTime}`);
      assert.equal(find(read.blocks, "wa-m1").due, due);
    }
  });

  test("an answer's own due under a section's Due gives way, and the check says so; a Due line that says none of the three stays words", () => {
    const markdown = (dueLine, answerLine) =>
      [
        "# Week 5: A made-up week",
        "",
        "## Before the session",
        "",
        "### Part 1: Write it down",
        "",
        dueLine,
        "",
        answerLine,
        "",
        "What would change your mind?",
        "",
      ].join("\n");
    const read = paste(markdown("**Due:** at the session", "**Written answer** · 100 to 200 words · due before the session"), null);
    assert.deepEqual(read.problems, []);
    assert.equal(model.partsOf(read.blocks)[0].due, "atSession");
    assert.equal(model.partsOf(read.blocks)[0].blocks[0].due, "atSession");
    assert.ok(
      read.checks.includes("Part 1: its written answer is due when the section is, by the section’s “Due:” line, so the due on the answer’s own line is left out."),
      read.checks.join("\n"),
    );
    const same = paste(markdown("**Due:** at the session", "**Written answer** · 100 to 200 words · due at the session"), null);
    assert.ok(!same.checks.some((line) => line.includes("left out")), "the same due: nothing to say");
    const words = paste(markdown("**Due:** on Friday", "**Written answer** · 100 to 200 words"), null);
    assert.deepEqual(words.problems, []);
    assert.ok(!("due" in model.partsOf(words.blocks)[0]));
    assert.deepEqual(model.partsOf(words.blocks)[0].framing, [p(run("Due:", { bold: true }), run(" on Friday"))]);
    assert.ok(words.checks.includes("Part 1: the “Due:” line under its heading says neither before the session, by the end of the day before, nor at the session, so it stays as words."));
  });

  test("once anybody has sent an answer, the rule it is due by stays: changed by its section's Due or its own", () => {
    const stored = settled(minutesWeek());
    const changed = (fn) => {
      const next = structuredClone(stored);
      fn(next);
      return settled(next);
    };
    const sectionMoved = changed((blocks) => (find(blocks, "pt-m2").due = "atSession"));
    // Nobody has sent it: the change may go ahead.
    assert.deepEqual(settleLib.dueLockedChanges(stored, sectionMoved, new Map()), []);
    assert.deepEqual(settleLib.dueLockedChanges(stored, sectionMoved, new Map([["wa-m1", 0]])), []);
    // Somebody has: refused, with how many, by a count or by who.
    const lock = [{ answerId: "wa-m1", before: "dayBefore", after: "atSession", sent: 2 }];
    assert.deepEqual(settleLib.dueLockedChanges(stored, sectionMoved, new Map([["wa-m1", 2]])), lock);
    assert.deepEqual(settleLib.dueLockedChanges(stored, sectionMoved, new Map([["wa-m1", new Set(["a", "b"])]])), lock);
    // The section's Due taken off, the answer keeping the rule it had: nothing changes for what was sent.
    const offSame = changed((blocks) => delete find(blocks, "pt-m2").due);
    assert.deepEqual(settleLib.dueLockedChanges(stored, offSame, new Map([["wa-m1", 2]])), []);
    // An answer of its own, in a section with no Due, changed after a send: refused, as it always was in place.
    const plain = settled(sectionedWeekBlocks());
    const own = structuredClone(plain);
    find(own, "wa-s1").due = "atSession";
    assert.deepEqual(settleLib.dueLockedChanges(plain, own, new Map([["wa-s1", 1]])), [{ answerId: "wa-s1", before: "before", after: "atSession", sent: 1 }]);
    // An answer moved into a section with another Due: its rule changes, so refused.
    const moved = structuredClone(plain);
    const answer = find(moved, "wa-s1");
    find(moved, "pt-s4").blocks = [];
    find(moved, "pt-s1").blocks.push(answer);
    find(moved, "pt-s1").due = "dayBefore";
    assert.equal(settleLib.dueLockedChanges(plain, settled(moved), new Map([["wa-s1", 1]]))[0]?.after, "dayBefore");
    // A new answer, or one taken out, has nothing sent against a rule here.
    assert.deepEqual(settleLib.dueLockedChanges(null, plain, new Map([["wa-s1", 1]])), []);
  });
});

// ---------------------------------------------------------------------------
// 4. In the session and Go further inside a section
// ---------------------------------------------------------------------------

describe("4. In the session and Go further inside a section, through every reader", () => {
  const blocks = settled(minutesWeek());

  test("the model holds them in a section, and they are items of the week; neither asks anything", () => {
    assert.deepEqual(model.weekBlocksProblems(blocks), []);
    assert.ok(model.PART_CHILD_TYPES.includes("inTheSession") && model.PART_CHILD_TYPES.includes("goFurther"));
    const items = model.weekItems(blocks).map((item) => `${item.kind} ${item.id}`);
    assert.ok(items.includes("block:inTheSession is-m2") && items.includes("block:goFurther gf-m2"));
    // A Go further's sources are never items: nothing ticks them.
    assert.ok(!items.some((item) => item.includes("A made-up talk")));
    const needs = progress.partNeeds(find(blocks, "pt-m3"));
    assert.deepEqual(needs.tickIds, ["src-m2"], "the section's own reading, not Go further's");
    assert.deepEqual(needs.talkIds, ["cs-m1"]);
    const only = { ...find(blocks, "pt-m3"), blocks: [find(blocks, "is-m2"), find(blocks, "gf-m2")] };
    assert.equal(progress.isCounted(progress.partNeeds(only)), false, "a section of the two alone is never counted");
    // What finishes the section: neither is said.
    const row = sections.weekSections(blocks).rows.find((each) => each.id === "pt-m3");
    assert.equal(sectionWords.sectionClosesWords(row.closes), "get ready for your talk, tick the piece, finish the task and leave a link");
  });

  test("the check names them where they are", () => {
    const broken = minutesWeek();
    find(broken, "is-m2").beforeYouCome = [p(run("Bring a laptop."))];
    assert.ok(model.weekBlocksProblems(broken).includes("Part 3’s In the session: what to do before you come starts with a line that begins “Before you come”."));
  });

  test("never public: In the session and Go further's sources stay behind sign-in wherever they sit", () => {
    const view = publicBlockWeek(blocks);
    const text = JSON.stringify(view);
    assert.ok(!text.includes("A made-up talk") && !text.includes("try the tool in pairs") && !text.includes("A made-up book"));
    assert.deepEqual(
      view.parts.find((part) => part.title === "Get ready").items.map((item) => item.source.title),
      ["A made-up piece src-m2"],
    );
  });

  test("the pairs page finds an In the session inside a section, and a This week row saying get ready covers it", () => {
    assert.deepEqual(pairs.pairsAskOf(blocks), { blockId: "is-m2", laptops: true });
    const top = blocks.filter((block) => block.id !== "pt-m3");
    assert.equal(pairs.pairsAskOf(top), null, "the one at the top says nothing of pairs");
    assert.deepEqual(coversFor("Get ready for the hands-on session", blocks), ["is-m2", "is-m1"]);
  });

  test("the paste's report finds them inside a section, and does not ask for an In the session the section holds", () => {
    const rows = foundRows({ title: "A made-up week", weekNumber: 5, blocks }, []);
    assert.equal(
      rows.find((row) => row.label === "Part 3: Get ready").detail,
      "About 45 minutes · 1 source, a 2-minute pitch, In the session, Go further, 1 source, a task, “Name a pattern”, a link box, “Somewhere a check went wrong”",
    );
    const nested = blocks.filter((block) => block.type !== "inTheSession");
    assert.ok(!thingsToCheck({ markdown: "", blocks: nested, packTables: [], leftOut: [] }).some((line) => line.startsWith("No “In the session”")));
    assert.equal(foundRows({ title: "x", weekNumber: 5, blocks: nested }, []).find((row) => row.label === "In the session").state, "found");
    assert.deepEqual(
      reader.weekGoFurther({ blocks }).map((item) => item.title),
      ["A made-up talk", "A made-up book"],
    );
  });

  test("in the Markdown, read and written where they stand: a list in its words and the section's own sources after it stay apart", () => {
    const markdown = copy(blocks);
    assert.match(markdown, /\*\*In the session\*\* · 5 minutes \{#is-m2\}\n\nYou will try the tool in pairs\.\n\n1\. Open it\.\n2\. Swap notes\.\n\nBefore you come/);
    assert.match(markdown, /\*\*Go further \(optional\)\*\* \{#gf-m2\}\n\nFor anyone who wants more\.\n\n- \*\*Watch:\*\* \[A made-up talk\]/);
    // In the session's own words end on a numbered list: a list of sources straight after starts a list of its own.
    const sourcesAfter = minutesWeek();
    const part = find(sourcesAfter, "pt-m3");
    find(sourcesAfter, "is-m2").beforeYouCome = [p(run("Before you come, two things:")), ol([run("Charge a laptop.")], [run("Read the brief.")])];
    part.blocks = [find(sourcesAfter, "is-m2"), source("src-m3", { time: "5 minutes" }), find(sourcesAfter, "gf-m2"), source("src-m4")];
    const week = settled(sourcesAfter);
    const read = paste(copy(week), week);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.blocks, week);
  });

  test("a line that opens one with nothing under it is said, not dropped", () => {
    const markdown = ["# Week 5: A made-up week", "", "### Part 1: A section", "", "**Go further (optional)** {#gf-new}", "", "Some words but no list.", ""].join("\n");
    assert.ok(paste(markdown, null).problems.some((problem) => problem.startsWith("Part 1: a Go further line needs its list of sources under it")));
    const empty = ["# Week 5: A made-up week", "", "### Part 1: A section", "", "**In the session** {#is-new}", ""].join("\n");
    assert.ok(paste(empty, null).problems.includes("Part 1: an In the session line needs its words under it."));
  });
});

// ---------------------------------------------------------------------------
// 5. The round trip, over every week the tree builds
// ---------------------------------------------------------------------------

const written = writtenSeed();
const termWeek = (weekNumber, { thisWeek = true, draw = false } = {}) =>
  courseworkWeekDoc({ state: { termRunId: "unit", thisWeek, drawWeeks: draw ? [weekNumber] : [] }, weekNumber, at: new Date("2026-11-01T12:00:00Z") }).blocks;
/** A week as a world stores it after its first paste: written out and read back against itself, This week's covers worked out. */
const pastedOnce = (blocks) => {
  const read = readPastedWeek({ markdown: copy(blocks), weekNumber: 5, stored: blocks, dayBeforeTime: null });
  assert.deepEqual(read.problems, []);
  return read.blocks;
};
const guideWeek = () => {
  const read = readPastedWeek({ markdown: syntheticGuideMarkdown(), weekNumber: 3, stored: null, dayBeforeTime: null });
  assert.deepEqual(read.problems, []);
  return read.blocks;
};

/**
 * EVERY WEEK WRITTEN AS BLOCKS THAT THE TREE'S SUITES AND BROWSER WORLDS
 * BUILD, each with its This week where it has one and taken out where the
 * suites draw it in sections: the synthetic week, the week in sections with a
 * task and a link box, the guide's own Markdown as its first paste stores it,
 * week 1's shape (as weeks 1 and 3 of the page world), week 6's shape, the
 * Remind suites' two weeks, the written answers world's weeks 2 and 3, the
 * browser world's coursework weeks with and without This week (one giving out
 * slips), and the coursework notes journey's week of one reflection.
 */
const FIXTURES = [
  ["the synthetic week", syntheticWeekBlocks()],
  ["the week in sections", sectionedWeekBlocks()],
  ["the guide's own Markdown, as first pasted", guideWeek()],
  ["week 1's shape (week 1 of the page world, as its paste stores it)", pastedOnce(weekOneBlocks("k1", "Before session 1, if you can"))],
  ["week 1's shape (week 3 of the page world, as its paste stores it)", pastedOnce(weekOneBlocks("k3"))],
  ["week 6's shape, as its paste stores it", pastedOnce(weekSixBlocks("k6"))],
  ["the Remind suites' week", remindWeek("q1")],
  ["the Remind suites' week with a step to tick", remindWeek("q2", { checklist: true })],
  ["the written answers world's week 2", written[`courseRuns/${WRITTEN_RUN.agi}/weeks/w02`].blocks],
  ["the written answers world's week 3", written[`courseRuns/${WRITTEN_RUN.agi}/weeks/w03`].blocks],
  ...[1, 2, 3].map((n) => [`the browser world's coursework week ${n}`, termWeek(n)]),
  ["the browser world's coursework week 3, giving out slips", termWeek(3, { draw: true })],
  ...[1, 2, 3].map((n) => [`the browser world's coursework week ${n} with no This week`, termWeek(n, { thisWeek: false })]),
  [
    "the coursework notes journey's week",
    [
      {
        id: COURSEWORK.partId,
        type: "part",
        title: "The lamp keepers",
        time: "",
        framing: [],
        blocks: [{ id: COURSEWORK.stopId, type: "reflection", prompts: [{ id: COURSEWORK.promptId, text: COURSEWORK.prompt }] }],
      },
    ],
  ],
];
/**
 * The one thing a copy has always changed, before minutes or Dues: a This
 * week row stored with no "when" words of its own is copied out with the
 * session's ("Before session 5"), and a paste keeps them. The round trip
 * below holds every other field identical, and this one only where it was
 * empty.
 */
function asCopiedBefore(read, stored) {
  const out = structuredClone(read);
  out.forEach((block, i) => {
    const was = stored[i];
    if (block.type !== "thisWeek" || was?.type !== "thisWeek") return;
    block.rows.forEach((row, r) => {
      if (row.type === "task" && was.rows[r]?.type === "task" && was.rows[r].whenText === "") row.whenText = "";
    });
  });
  return out;
}

const TWINS = FIXTURES.filter(([, blocks]) => blocks.some((block) => block.type === "thisWeek")).map(([what, blocks]) => [
  `${what}, with its This week taken out`,
  blocks.filter((block) => block.type !== "thisWeek"),
]);

describe("5. every week the tree builds, copied as Markdown and pasted back, is the same week", () => {
  test("block for block, id for id and word for word, with nothing minted, filled or taken out", () => {
    assert.ok(FIXTURES.length >= 17, "the tree's weeks are all here");
    // Each week as the store reads it back (a browser world writes some fields as it likes; every reader reads this).
    for (const [what, stored] of [...FIXTURES, ...TWINS].map(([name, blocks]) => [name, model.sanitizeWeekBlocks(blocks)])) {
      for (const dayBeforeTime of [null, "12:00"]) {
        const markdown = copy(stored, 5, { dayBeforeTime });
        const read = paste(markdown, stored, 5, dayBeforeTime);
        assert.deepEqual(read.problems, [], `${what}: ${read.problems.join(" ")}`);
        assert.equal(read.minted, 0, `${what}: ids minted`);
        assert.deepEqual(read.removed, [], `${what}: something taken out`);
        assert.deepEqual(asCopiedBefore(read.blocks, stored), stored, `${what}, day before ${dayBeforeTime}: not the same week`);
        assert.equal(JSON.stringify(asCopiedBefore(read.blocks, stored)), JSON.stringify(stored), `${what}: not the same key for key`);
        // And from the first paste on, exactly the same: copied again and pasted again, nothing at all changes.
        const again = paste(copy(read.blocks, 5, { dayBeforeTime }), read.blocks, 5, dayBeforeTime);
        assert.deepEqual(again.blocks, read.blocks, `${what}: a second copy changed it`);
        assert.equal(copy(again.blocks, 5, { dayBeforeTime }), copy(read.blocks, 5, { dayBeforeTime }), `${what}: not a fixed point`);
        // Nothing new is written for a week stored before minutes and Dues: no minutes mark, no Due line.
        assert.doesNotMatch(markdown, /^\*\*Due:\*\*/m, what);
        const marked = markdown.split("\n").filter((line) => !line.startsWith("**Settings:**") && / · \d+ minutes?( \{#[^}]+\})?$/.test(line));
        assert.deepEqual(marked, [], `${what}: a minutes mark nobody set`);
        assert.ok(!read.checks.some((line) => line.includes("which is its time now")), `${what}: a time rewritten`);
      }
    }
  });

  test("settling any of them at a save writes nothing new: every week stored today is written back as it was", () => {
    for (const [what, stored] of [...FIXTURES, ...TWINS]) {
      assert.deepEqual(settleLib.settleWeekBlocks(stored), stored, what);
      const asRead = model.sanitizeWeekBlocks(stored);
      assert.deepEqual(settleLib.settleWeekBlocks(asRead), asRead, `${what}, as the store reads it`);
      assert.deepEqual(settleLib.dueLockedChanges(stored, stored, new Map(model.allBlocks(stored).map((block) => [block.id, 5]))), [], what);
    }
  });

  test("and every reader of a stored week's time and due reads what it read before: nothing in them carries minutes or a Due", () => {
    for (const [what, stored] of [...FIXTURES, ...TWINS]) {
      const all = model.allBlocks(stored);
      assert.ok(!all.some((block) => block.type !== "task" && block.type !== "linkBox" && "minutes" in block), `${what}: a block carries minutes`);
      assert.ok(!model.partsOf(stored).some((part) => "due" in part), `${what}: a section carries a Due`);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. The in-place editor and the comparison
// ---------------------------------------------------------------------------

describe("6. the in-place editor keeps a block's minutes, and a comparison shows minutes and a Due", () => {
  const editOf = (blocks, id, type, fields) => {
    const located = edit.locateBlock(blocks, id);
    const body = edit.parseEditBody({ base: edit.blockFingerprint(located.block), fields, ...(type === "source" ? { reading: "same" } : {}) }, type);
    assert.ok(!("error" in body), JSON.stringify(body));
    const applied = edit.applyBlockEdit(blocks, id, body);
    assert.ok(applied.ok, applied.error);
    return applied.blocks;
  };

  test("a change to a source's title keeps its minutes; a change to its time takes the new time's, or none", () => {
    const blocks = settled(minutesWeek());
    assert.equal(find(editOf(blocks, "src-m1", "source", { title: "A renamed piece" }), "src-m1").minutes, 20);
    assert.equal(find(editOf(blocks, "src-m1", "source", { time: "About 25 minutes" }), "src-m1").minutes, 25);
    assert.ok(!("minutes" in find(editOf(blocks, "src-m1", "source", { time: "15 to 35 minutes" }), "src-m1")));
    // A source with none gains none from a time changed in place.
    assert.ok(!("minutes" in find(editOf(sectionedWeekBlocks(), "src-s1", "source", { time: "25 minutes" }), "src-s1")));
  });

  test("a reflection's and a written answer's minutes stay through a change to their words, and nothing comes back different", () => {
    const blocks = settled(minutesWeek());
    assert.equal(find(editOf(blocks, "rs-m1", "reflection", { prompts: [{ id: "rp-m1", text: "What changed?" }] }), "rs-m1").minutes, 5);
    assert.equal(find(editOf(blocks, "wa-m1", "writtenAnswer", { question: "Why?" }), "wa-m1").minutes, 45);
    assert.deepEqual(edit.roundTripProblems(blocks), []);
  });

  test("the comparison: a section's Due, a block's minutes and a pack's are lines of their own; the two kinds named inside a section", () => {
    const before = settled(sectionedWeekBlocks());
    const after = structuredClone(before);
    find(after, "pt-s4").due = "atSession";
    find(after, "src-s1").minutes = 20;
    const rows = compare.compareWeeks({ title: "x", blocks: before }, { title: "x", blocks: after }).rows;
    assert.deepEqual(rows.find((row) => row.blockId === "pt-s4").after.slice(-1), ["Due at the session"]);
    assert.deepEqual(rows.find((row) => row.blockId === "src-s1").after.slice(-1), ["20 min"]);
    const week = settled(minutesWeek());
    assert.ok(compare.blockLines(find(week, "co-m1"))[0].endsWith(" · 15 min"));
    const added = compare.compareWeeks({ title: "x", blocks: [] }, { title: "x", blocks: week }).rows;
    assert.equal(added.find((row) => row.blockId === "is-m2").place, "Part 3’s In the session");
    assert.equal(added.find((row) => row.blockId === "gf-m2").place, "Part 3’s Go further");
  });
});
