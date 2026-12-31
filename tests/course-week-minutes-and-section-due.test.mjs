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
const { runsText } = await loadTs("lib/courses/weekBlocks/prose.ts");
const { missingOf } = await loadTs("lib/courses/weekEditor/missing.ts");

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
/** A week as a save stores it: settled against the week as stored (none: everything it carries is the save's own). */
const settled = (blocks, stored = null) => model.sanitizeWeekBlocks(settleLib.settleWeekBlocks(blocks, stored));
const copy = (blocks, n = 5, options = {}) => weekToMarkdown({ weekNumber: n, title: "A made-up week", blocks }, options);
const paste = (markdown, stored, n = 5, dayBeforeTime = null) => readPastedWeek({ markdown, weekNumber: n, stored, dayBeforeTime });
const find = (blocks, id) => model.allBlocks(blocks).find((block) => block.id === id);
/** The check when a section's "Due:" line is not one of the writer's phrases alone. */
const DUE_WORDS = (n) =>
  `Part ${n}: the “Due:” line under its heading isn’t “before the session”, “by the end of the day before the session” or “at the session” and nothing more, so it stays as words.`;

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
    // Each block's minutes are a mark beside its id, never words: "{5 min}".
    assert.match(markdown, /^\*\*Reflect\*\* \{5 min\} \{#rs-m1\}$/m);
    assert.match(markdown, /^\*\*Checklist\*\* \{5 min\} \{#ck-m1\}$/m);
    assert.match(markdown, /^\*\*Written answer\*\* · 100 to 200 words \{45 min\} \{#wa-m1\}$/m);
    assert.match(markdown, /^\*\*Fill in: My plan\*\* \{10 min\} \{#fi-m1\}$/m);
    assert.match(markdown, /^\*\*Talk:\*\* a 2-minute pitch · picked by each person \{15 min\} \{#cs-m1\}$/m);
    assert.match(markdown, /^\*\*In the session\*\* \{5 min\} \{#is-m2\}$/m);
    assert.match(markdown, /^## In the session \{10 min\} \{#is-m1\}$/m);
    assert.match(markdown, /\*\*Read:\*\* \[A made-up piece src-m1\]\(https:\/\/example\.com\/src-m1\), Ada Example, 2025\. About 20 minutes\. \{20 min\} \{#src-m1\}/);
    assert.match(markdown, /\| Pack one \{15 min\} \{#pk-m1\} \| \[One\]\(https:\/\/example\.com\/one\) \| 15 minutes \|/);
    assert.match(markdown, /- \[Review A\]\(https:\/\/example\.com\/a\), if you like numbers \{20 min\} \{#pk-m3\}/);
    const prose = markdown.split("\n").filter((line) => !line.startsWith("**Settings:**"));
    assert.deepEqual(prose.filter((line) => / · \d+ minutes?( \{|$)/.test(line)), [], "no time in words is written as a mark");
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
      "1. **Read:** [A piece](https://example.com/piece), Ada Example, 2025. 20 minutes. {20 min}",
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
    const out = settleLib.settleWeekBlocks(blocks, null);
    assert.equal(find(out, "src-m1").time, "About 20 minutes");
    assert.equal(find(out, "src-m2").time, "About 10 minutes");
    assert.equal(find(out, "co-m1").packs[0].time, "About 15 minutes");
    assert.equal(find(out, "co-m1").packs[1].time, "25 minutes", "its own words say its minutes");
    assert.equal(find(out, "co-m2").packs[0].time, "About 20 minutes", "an option written as a list gains its time in words");
    const plain = sectionedWeekBlocks();
    assert.deepEqual(settleLib.settleWeekBlocks(plain, null), plain, "nothing carries minutes: nothing is written");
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
    // CHANGED ON PURPOSE: the list says the written time short, as it is one number of minutes; the section's words
    // are not rewritten.
    assert.equal(sectionWords.sectionTimeWords(rowOf(out, "pt-m1")), "40 min");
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
      "1. **Read:** [A piece](https://example.com/piece), Ada Example, 2025. 20 minutes. {20 min}",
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
    const out = settleLib.settleWeekBlocks(blocks, null);
    assert.equal(find(out, "wa-m1").due, "atSession");
    assert.equal(settleLib.answerDueSetBySection(out, "wa-m1"), "atSession");
    delete find(blocks, "pt-m2").due;
    assert.equal(find(settleLib.settleWeekBlocks(blocks, null), "wa-m1").due, "dayBefore");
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
      assert.match(markdown, /^\*\*Written answer\*\* · 100 to 200 words \{45 min\} \{#wa-m1\}$/m, "the answer in it says no due of its own");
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
    assert.ok(words.checks.includes(DUE_WORDS(1)), words.checks.join("\n"));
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
    assert.match(markdown, /\*\*In the session\*\* \{5 min\} \{#is-m2\}\n\nYou will try the tool in pairs\.\n\n1\. Open it\.\n2\. Swap notes\.\n\nBefore you come/);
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
 * A WEEK AS DEV HOLDS ONE SINCE TASKS AND LINK BOXES CARRY MINUTES: sections
 * holding only numbered tasks and link boxes (and words), one with no time of
 * its own, one with a range, one with a word range beside its time, and
 * Before the session with a time that is not their sum. Nothing in it is a
 * minute set by this step, so no save that sets none may change a word.
 */
function numberedTasksWeek() {
  const task = (id, minutes) => ({
    id,
    type: "task",
    title: `A made-up task ${id}`,
    what: [p(run("Do the made-up thing."))],
    closes: "tick",
    linkLabel: "",
    question: "",
    answerWords: null,
    driveOnly: false,
    minutes,
  });
  const box = (id, minutes) => ({ id, type: "linkBox", label: `A made-up link ${id}`, hint: "", driveOnly: false, minutes });
  return [
    { id: "tx-n0", type: "text", role: "before", heading: "Before the session", time: "About 2 hours", body: [p(run("Work through the sections in order."))] },
    { id: "pt-n1", type: "part", title: "Try the tool", time: "", framing: [], blocks: [task("tk-n1", 25), box("lb-n1", 5), task("tk-n2", 15)] },
    { id: "pt-n2", type: "part", title: "Two more", time: "20 to 30 minutes", framing: [], blocks: [task("tk-n3", 10), task("tk-n4", 15)] },
    { id: "pt-n3", type: "part", title: "Leave a link", time: "200 to 300 words, about 30 minutes", framing: [p(run("Then a short note."))], blocks: [box("lb-n2", 20)] },
    {
      id: "pt-n4",
      type: "part",
      title: "Your pitch",
      time: "",
      framing: [],
      blocks: [
        task("tk-n6", 10),
        {
          id: "cs-n1",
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
        },
      ],
    },
  ];
}

/**
 * A WEEK WHOSE WORDS LOOK LIKE MARKS AND ARE NOT: notes, prompts, items and
 * words that end " · 10 minutes" in plain words, braces written as words
 * ("{25 percent}", "{a, b}", "{#this}", "{5 min}"), and a section with no Due
 * whose framing opens with a bold "Due:" line of exactly the writer's words.
 * Copied and pasted back it is the same week, with no minutes and no Due.
 */
function wordsLikeMarksWeek() {
  return [
    {
      id: "pt-w1",
      type: "part",
      title: "Read and reflect",
      time: "About 30 minutes",
      framing: [p(run("Due:", { bold: true }), run(" before the session"))],
      blocks: [
        source("src-w1", { time: "20 minutes", note: [run("Only the first half · 10 minutes")] }),
        source("src-w2", { time: "", note: [run("About {25 percent} of it, where $x^{2}$ is \\frac{1}{2}, the set {a, b}")] }),
        source("src-w3", { time: "15 minutes · 10 minutes", note: [run("Then write {#this} down, in {5 min}")] }),
        { id: "rs-w1", type: "reflection", prompts: [{ id: "rp-w1", text: "What stayed with you · 10 minutes" }, { id: "rp-w2", text: "Ends in {5 min}" }] },
        { id: "ck-w1", type: "checklist", items: [{ id: "ci-w1", title: "Install it · 10 minutes", mirrorToMyWork: false }] },
        {
          id: "co-w1",
          type: "chooseOne",
          form: "list",
          title: "one made-up review that fits you",
          givenBy: "fellow",
          kind: "read",
          time: "",
          noteHeading: "",
          questions: [],
          packs: [
            { id: "pk-w1", name: "Review A", time: "", note: [run("if you like numbers · 10 minutes")], read: [run("Review A", { href: "https://example.com/a" })] },
            { id: "pk-w2", name: "Review B", time: "", note: [run("or {10 min}")], read: [run("Review B", { href: "https://example.org/b" })] },
          ],
        },
      ],
    },
    {
      id: "pt-w2",
      type: "part",
      title: "Write it down",
      time: "",
      framing: [],
      blocks: [
        {
          id: "wa-w1",
          type: "writtenAnswer",
          prompt: [p(run("What would change your mind · 10 minutes"))],
          boxes: [],
          guidance: [p(run("A strong answer names one thing {#not-an-id}."))],
          words: { min: 100, max: 200 },
          due: "dayBefore",
        },
        {
          id: "gf-w1",
          type: "goFurther",
          heading: "Go further (optional)",
          intro: [p(run("Two ways in:")), ol([run("Read:", { bold: true }), run(" the first chapter")], [run("Watch:", { bold: true }), run(" the opening talk")])],
          items: [{ kind: "read", lead: "", title: "A made-up long read", url: "https://example.org/long", by: "", date: "", time: "", compute: "", why: [run("All of it.")] }],
        },
        { id: "tx-w1", type: "text", role: "plain", heading: "", time: "", body: [p(run("Words that end · 10 minutes, and pick one of {A, B}"))] },
      ],
    },
    { id: "is-w1", type: "inTheSession", body: [p(run("We compare notes · 10 minutes"))], beforeYouCome: [] },
  ];
}

/**
 * EVERY WEEK WRITTEN AS BLOCKS THAT THE TREE'S SUITES AND BROWSER WORLDS
 * BUILD, each with its This week where it has one and taken out where the
 * suites draw it in sections: the synthetic week, the week in sections with a
 * task and a link box, the guide's own Markdown as its first paste stores it,
 * week 1's shape (as weeks 1 and 3 of the page world), week 6's shape, the
 * Remind suites' two weeks, the written answers world's weeks 2 and 3, the
 * browser world's coursework weeks with and without This week (one giving out
 * slips), and the coursework notes journey's week of one reflection. And two
 * of this suite's own: a week as dev holds them, of numbered tasks and link
 * boxes, and a week whose words look like marks.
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
  ["a week of numbered tasks and link boxes, as dev holds one", numberedTasksWeek()],
  ["a week whose words look like marks", wordsLikeMarksWeek()],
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

/** Every block (and pack) of a week that carries minutes, by id: what a copy and paste may never add to. */
function minutesIn(blocks) {
  const out = {};
  for (const block of model.allBlocks(blocks)) {
    if (block.type === "chooseOne") for (const pack of block.packs) if (pack.minutes !== undefined) out[pack.id] = pack.minutes;
    if (block.minutes !== undefined && block.minutes !== null) out[block.id] = block.minutes;
  }
  return out;
}

/** What every reader of a week's times and dues reads of it: each section's row and words, This week's rows and time, each answer's due, the public page. */
function readings(blocks) {
  const sectionRows = sections.weekSections(blocks).rows.map((row) => ({ id: row.id, minutes: row.minutes, words: sectionWords.sectionTimeWords(row) }));
  const rows = rowsLib.thisWeekRows(blocks);
  return {
    sectionRows,
    parts: model.partsOf(blocks).map((part) => [part.id, part.time, part.due ?? null]),
    before: blocks.filter((block) => block.type === "text" && block.role === "before").map((block) => block.time),
    rows: rows.rows.map((row) => [row.key, row.when]),
    time: rowsLib.weekTimeOf(blocks),
    dues: model.allBlocks(blocks).flatMap((block) => (block.type === "writtenAnswer" ? [[block.id, block.due]] : [])),
    public: publicBlockWeek(blocks),
  };
}

/** The week with one word of its first reading (or its first text) changed: a save that sets no minute and no Due. */
function oneWordChanged(blocks) {
  const out = structuredClone(blocks);
  const first = model.allBlocks(out).find((block) => block.type === "source" || block.type === "text" || block.type === "task");
  if (first?.type === "source") first.title = `${first.title} (changed)`;
  else if (first?.type === "task") first.title = `${first.title} (changed)`;
  else if (first?.type === "text") first.body = [...first.body, p(run("One more line."))];
  return out;
}

describe("5. every week the tree builds, copied as Markdown and pasted back, is the same week", () => {
  test("block for block, id for id and word for word, with nothing minted, filled or taken out", () => {
    assert.ok(FIXTURES.length >= 19, "the tree's weeks are all here");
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
        // Nothing new is written for a week stored before minutes and Dues: no time mark, no Due line, no minutes gained.
        assert.doesNotMatch(markdown, /^\*\*Due:\*\*/m, what);
        assert.doesNotMatch(markdown, /(?<!\\)\{\d+ min\}/, `${what}: a time mark nobody set`);
        assert.deepEqual(minutesIn(read.blocks), minutesIn(stored), `${what}: minutes gained or lost`);
        assert.ok(!read.checks.some((line) => line.includes("its time now") || line.includes("time is now")), `${what}: a time rewritten`);
      }
    }
  });

  test("a save that sets no minute and no Due changes no word of any of them: tasks and link boxes that carry minutes included", () => {
    for (const [what, blocks] of [...FIXTURES, ...TWINS]) {
      const stored = model.sanitizeWeekBlocks(blocks);
      // Saved again as it is, and saved with one word of something else changed: every time and due reads as before.
      assert.deepEqual(settleLib.settleWeekBlocks(stored, stored), stored, what);
      const edited = model.sanitizeWeekBlocks(oneWordChanged(stored));
      const saved = settled(edited, stored);
      assert.deepEqual(saved, edited, `${what}: a save of one word changed more`);
      assert.deepEqual(readings(saved), readings(edited), what);
      assert.deepEqual(settleLib.dueLockedChanges(stored, saved, new Map(model.allBlocks(stored).map((block) => [block.id, 5]))), [], what);
    }
    // The dev-shaped week is the case that needs it: every block of each section carries minutes, and no section's words follow them.
    const dev = model.sanitizeWeekBlocks(numberedTasksWeek());
    assert.equal(sections.weekSections(dev).rows.find((row) => row.id === "pt-n1").minutes, 45, "the page adds them up as ever");
    assert.equal(find(settled(oneWordChanged(dev), dev), "pt-n1").time, "");
    assert.equal(find(settled(oneWordChanged(dev), dev), "pt-n2").time, "20 to 30 minutes");
    assert.equal(find(settled(oneWordChanged(dev), dev), "tx-n0").time, "About 2 hours");
  });

  test("and every reader of a week's times and dues reads, after a copy and paste and after a save, what it read before", () => {
    for (const [what, blocks] of [...FIXTURES, ...TWINS]) {
      const stored = model.sanitizeWeekBlocks(blocks);
      const read = paste(copy(stored), stored);
      assert.deepEqual(readings(asCopiedBefore(read.blocks, stored)), readings(stored), what);
      assert.deepEqual(readings(settled(stored, stored)), readings(stored), what);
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

// ---------------------------------------------------------------------------
// 7. The time mark
// ---------------------------------------------------------------------------

describe("7. a block's minutes are a mark that sits where its id sits, and nothing brace-shaped slips by", () => {
  const week = () => model.sanitizeWeekBlocks(sectionedWeekBlocks());
  const withLine = (markdown, id, change) => markdown.split("\n").map((line) => (line.includes(`{#${id}}`) ? change(line) : line)).join("\n");
  const slipOf = (read, slip) => read.problems.some((problem) => problem.includes(`has “${slip}”, which reads as a mark and isn’t one`));

  test("beside the id, before it or after it, the mark gives the block its minutes and keeps its id and its words", () => {
    const stored = week();
    const markdown = copy(stored);
    for (const change of [(line) => line.replace(" {#src-s1}", " {20 min} {#src-s1}"), (line) => `${line} {20 min}`]) {
      const read = paste(withLine(markdown, "src-s1", change), stored);
      assert.deepEqual(read.problems, []);
      assert.equal(read.minted, 0);
      assert.deepEqual(read.removed, []);
      assert.equal(find(read.blocks, "src-s1").minutes, 20);
      const { minutes, ...rest } = find(read.blocks, "src-s1");
      assert.equal(minutes, 20);
      assert.deepEqual(rest, find(stored, "src-s1"), "nothing of the mark is left in its words");
    }
  });

  test("a mark typed after the id as words, a mis-typed mark or a second id never mints an id or leaves braces: the paste says so and is not saved", () => {
    const stored = week();
    const markdown = copy(stored);
    for (const [typed, slip] of [
      [" · 20 minutes", "{#src-s1}"],
      [" {25}", "{25}"],
      [" {20 mins}", "{20 mins}"],
      [" {20min}", "{20min}"],
      [" { 20 min}", "{ 20 min}"],
      [" {min 25}", "{min 25}"],
      [" {min: 20}", "{min: 20}"],
      [" {#src s9}", "{#src s9}"],
      [" {20 min} {25 min}", "{20 min}"],
      [" {#src-s9}", "{#src-s1}"],
    ]) {
      const read = paste(withLine(markdown, "src-s1", (line) => `${line}${typed}`), stored);
      assert.ok(slipOf(read, slip), `${typed}: ${read.problems.join(" ")}`);
    }
    // A slip after the id still finds the id: nothing new is minted.
    assert.equal(paste(withLine(markdown, "src-s1", (line) => `${line} {20 mins}`), stored).minted, 0);
    // A mark-shaped brace in the middle of a line is one too.
    const middle = paste(withLine(markdown, "src-s1", (line) => line.replace(" 20 minutes.", " {20 min} 20 minutes.")), stored);
    assert.ok(slipOf(middle, "{20 min}"), middle.problems.join(" "));
    // A time in words typed after a reading's id, the way a time used to be written beside one.
    assert.ok(paste(withLine(markdown, "src-s1", (line) => `${line} · 20 minutes`), stored).problems.length > 0);
  });

  test("a time mark where nothing takes minutes is said, never dropped", () => {
    const stored = week();
    const markdown = copy(stored);
    const nowhere = "A time mark (“{25 min}”) sits where nothing takes minutes.";
    for (const id of ["rp-s1", "tx-s1"]) {
      const read = paste(withLine(markdown, id, (line) => line.replace(` {#${id}}`, ` {5 min} {#${id}}`)), stored);
      assert.ok(read.problems.some((problem) => problem.startsWith(nowhere)), `${id}: ${read.problems.join(" ")}`);
    }
    const heading = paste(withLine(markdown, "pt-s2", (line) => line.replace(" {#pt-s2}", " {5 min} {#pt-s2}")), stored);
    assert.ok(heading.problems.includes("Part 2: a section’s time is its blocks’ minutes added up, so its heading carries no time mark. Put each block’s minutes beside its own id."));
    const further = paste(copy(settled(minutesWeek())).replace("**Go further (optional)** {#gf-m2}", "**Go further (optional)** {10 min} {#gf-m2}"), settled(minutesWeek()));
    assert.ok(further.problems.some((problem) => problem.startsWith(nowhere)), further.problems.join(" "));
  });

  test("braces a mark could be read from are escaped by Copy as Markdown, every other brace is written as it is, and all come back as words", () => {
    const stored = model.sanitizeWeekBlocks(wordsLikeMarksWeek());
    const markdown = copy(stored);
    assert.match(markdown, /About \{25 percent\} of it, where \$x\^\{2\}\$ is \\\\frac\{1\}\{2\}, the set \{a, b\} \{#src-w2\}/);
    assert.match(markdown, /Then write \\\{#this\} down, in \\\{5 min\}/);
    assert.match(markdown, /^1\. \*\*Read\\:\*\* the first chapter$/m, "a bold label in Go further's introduction is written with its colon escaped");
    assert.match(markdown, /Only the first half · 10 minutes \{#src-w1\}/, "plain words, never a mark");
    const read = paste(markdown, stored);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.blocks, stored);
    assert.deepEqual(minutesIn(read.blocks), {});
  });

  test("a fresh paste with maths or a set in braces is accepted, stores its words as written, and copies back the same", () => {
    const markdown = [
      "# Week 5: A made-up week",
      "",
      "### Part 1: Work it out",
      "",
      "Pick one of {A, B}",
      "",
      "1. **Read:** [A made-up primer](https://example.com/primer), Ada Example, 2025. 20 minutes. Where $x^{2}$ is \\frac{1}{2} and the set is {1, 2}",
      "",
      "**Written answer** · 100 to 200 words",
      "",
      "What is $x^{2}$ when x = 3, and is \\mathbb{R} {closed}?",
      "",
    ].join("\n");
    const read = paste(markdown, null);
    assert.deepEqual(read.problems, []);
    const part = model.partsOf(read.blocks)[0];
    assert.equal(runsText(part.framing[0].runs), "Pick one of {A, B}");
    assert.equal(runsText(part.blocks[0].note), "Where $x^{2}$ is \\frac{1}{2} and the set is {1, 2}");
    assert.equal(runsText(part.blocks[1].prompt[0].runs), "What is $x^{2}$ when x = 3, and is \\mathbb{R} {closed}?");
    assert.deepEqual(minutesIn(read.blocks), {});
    const again = paste(copy(read.blocks), read.blocks);
    assert.deepEqual(again.problems, []);
    assert.deepEqual(again.blocks, read.blocks);
    assert.match(copy(read.blocks), /Pick one of \{A, B\}\n/, "words in braces are written as they are");
  });

  test("the same words in a guide's own Markdown, pasted fresh, are words and give no minutes", () => {
    const markdown = [
      "# Week 5: A made-up week",
      "",
      "### Part 1: Read (about 30 minutes)",
      "",
      "1. **Read:** [A piece](https://example.com/piece), Ada Example, 2025. 20 minutes. Only the first half · 10 minutes",
      "",
      "**Reflect** · 10 minutes",
      "",
      "- What stayed with you?",
      "",
    ].join("\n");
    const read = paste(markdown, null);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(minutesIn(read.blocks), {});
    assert.deepEqual(model.partsOf(read.blocks)[0].blocks[0].note, [run("Only the first half · 10 minutes")]);
  });
});

// ---------------------------------------------------------------------------
// 8. A section's words change only with its numbers
// ---------------------------------------------------------------------------

describe("8. a section's time follows its minutes only where a save sets or changes one, and keeps every other word", () => {
  test("the time words keep what is not the time", () => {
    const keep = minutesLib.timeWordsKeeping;
    assert.equal(keep(45, ""), "About 45 minutes");
    assert.equal(keep(45, "20 to 30 minutes"), "About 45 minutes");
    assert.equal(keep(45, "200 to 300 words, about 30 minutes"), "200 to 300 words, about 45 minutes");
    assert.equal(keep(30, "200 to 300 words, about 30 minutes"), "200 to 300 words, about 30 minutes", "its own words say it");
    assert.equal(keep(45, "250 to 350 words"), "250 to 350 words, about 45 minutes");
    assert.equal(keep(45, "About 30 minutes, 200 to 300 words"), "About 45 minutes, 200 to 300 words");
    // Anything but one simple time is the author's own words, and stays exactly as written.
    for (const words of ["About 70 minutes, plus your forecast", "An hour or more", "30 minutes reading, 15 minutes writing", "Ten minutes", "Up to an hour, more if you like"]) {
      assert.equal(keep(45, words), words, words);
      assert.equal(minutesLib.simpleTime(words), null, words);
    }
    // CHANGED ON PURPOSE: a section adding up to 0 says no time at all, never "0 minutes" (section 11).
    assert.equal(keep(0, "About 10 minutes"), "");
    assert.equal(keep(null, "200 to 300 words"), "200 to 300 words");
  });

  test("a minute set or changed in a section writes its time, keeping a word range; sections nobody touched keep theirs", () => {
    const stored = model.sanitizeWeekBlocks(numberedTasksWeek());
    const next = structuredClone(stored);
    find(next, "tk-n1").minutes = 30;
    find(next, "lb-n2").minutes = 25;
    const out = settled(next, stored);
    assert.equal(find(out, "pt-n1").time, "About 50 minutes");
    assert.equal(find(out, "pt-n2").time, "20 to 30 minutes", "nothing changed there");
    assert.equal(find(out, "pt-n3").time, "200 to 300 words, about 25 minutes");
    assert.equal(find(out, "tx-n0").time, "About 1 hour 40 minutes", "a minute changed: Before the session follows the sections before it (50, 25 and 25)");
    // A Due set on a section is a change there too.
    const due = structuredClone(stored);
    find(due, "pt-n2").due = "before";
    assert.equal(find(settled(due, stored), "pt-n2").time, "About 25 minutes");
  });

  test("a section whose time is not one simple time keeps its words when its minutes change; the rail still shows the sum", () => {
    for (const words of ["30 minutes reading, 15 minutes writing", "An hour or more", "Ten minutes"]) {
      const stored = model.sanitizeWeekBlocks(numberedTasksWeek());
      find(stored, "pt-n1").time = words;
      const next = structuredClone(stored);
      find(next, "tk-n1").minutes = 30;
      const out = settled(next, stored);
      assert.equal(find(out, "pt-n1").time, words, words);
      assert.equal(sections.weekSections(out).rows.find((row) => row.id === "pt-n1").minutes, 50);
    }
  });

  test("Before the session follows only the sections it adds up: a minute changed in one due at the session leaves it", () => {
    const stored = model.sanitizeWeekBlocks(numberedTasksWeek());
    const next = structuredClone(stored);
    find(next, "cs-n1").minutes = 25;
    const out = settled(next, stored);
    assert.equal(find(out, "tx-n0").time, "About 2 hours", "the section with the talk is due at the session");
    assert.equal(find(out, "pt-n4").time, "About 35 minutes", "its own time follows its own minute");
    // A Due that moves that section before the session is a change to what Before the session adds up.
    find(next, "pt-n4").due = "before";
    assert.equal(find(settled(next, stored), "tx-n0").time, "About 2 hours 5 minutes", "45, 25, 20 and 35");
  });

  test("the save that takes out a section's last block with no minutes settles its time: what it adds up to changed", () => {
    const stored = model.sanitizeWeekBlocks(numberedTasksWeek());
    const part = find(stored, "pt-n1");
    part.time = "About 50 minutes";
    part.blocks.push(source("src-n1", { time: "5 minutes" }));
    const without = structuredClone(stored);
    find(without, "pt-n1").blocks.pop();
    assert.equal(find(settled(without, stored), "pt-n1").time, "About 45 minutes");
    // Putting one in, with no minutes, leaves the words: the section no longer adds up whole.
    assert.equal(find(settled(stored, without), "pt-n1").time, "About 50 minutes");
    // Moving blocks about, or changing their words, is no change to what it adds up to.
    const moved = structuredClone(stored);
    find(moved, "pt-n1").blocks.reverse();
    find(moved, "tk-n1").title = "A renamed made-up task";
    assert.deepEqual(settled(moved, stored), moved);
  });

  test("a section whose time already says its minutes keeps saying them, and the check says when a time is written", () => {
    const stored = settled(model.sanitizeWeekBlocks(numberedTasksWeek()), null);
    assert.equal(find(stored, "pt-n1").time, "About 45 minutes", "a first paste of numbers is the author's own");
    const markdown = copy(stored).replace("### Part 1: Try the tool (about 45 minutes)", "### Part 1: Try the tool (about 50 minutes)");
    const read = paste(markdown, stored);
    assert.deepEqual(read.problems, []);
    assert.equal(find(read.blocks, "pt-n1").time, "About 45 minutes", "nobody types a section's total");
    assert.ok(read.checks.includes("Part 1 said “About 50 minutes”; what it holds adds up to “About 45 minutes”, which is its time now."), read.checks.join("\n"));
    // A section with no time of its own gaining one is said too.
    const fresh = paste(copy(model.sanitizeWeekBlocks(numberedTasksWeek())), null);
    assert.ok(fresh.checks.includes("Part 1’s time is now “About 45 minutes”, what it holds adds up to."), fresh.checks.join("\n"));
  });

  test("the in-place edit of one block leaves every other section's words as they were", () => {
    const stored = model.sanitizeWeekBlocks(numberedTasksWeek());
    const edited = structuredClone(stored);
    find(edited, "tk-n3").title = "A renamed made-up task";
    assert.deepEqual(settled(edited, stored), edited);
  });
});

// ---------------------------------------------------------------------------
// 9. A section's Due line
// ---------------------------------------------------------------------------

describe("9. a section's Due line is one of the writer's phrases and nothing more; anything else stays words, every one", () => {
  const sectionWith = (line) => ["# Week 5: A made-up week", "", "### Part 1: Write it down", "", line, "", "**Written answer** · 100 to 200 words", "", "What would change your mind?", ""].join("\n");

  for (const line of ["**Due:** before the session on Tuesday", "**Due:** before the session, so bring it along.", "**Due:** at the session, or the day after"]) {
    test(`“${line}” keeps its words and sets no Due`, () => {
      const read = paste(sectionWith(line), null);
      assert.deepEqual(read.problems, []);
      const part = model.partsOf(read.blocks)[0];
      assert.ok(!("due" in part));
      assert.equal(runsText(part.framing[0].runs), line.replace(/\*\*/g, ""));
      assert.ok(read.checks.includes(DUE_WORDS(1)), read.checks.join("\n"));
    });
  }

  test("a section with no Due whose words open with a bold Due line of the writer's own words keeps them as words through a copy", () => {
    const stored = model.sanitizeWeekBlocks(wordsLikeMarksWeek());
    const markdown = copy(stored);
    assert.match(markdown, /\{#pt-w1\}\n\n\*\*Due\\:\*\* before the session\n/);
    const read = paste(markdown, stored);
    assert.ok(!("due" in find(read.blocks, "pt-w1")));
    assert.deepEqual(find(read.blocks, "pt-w1").framing, find(stored, "pt-w1").framing);
  });
});

// ---------------------------------------------------------------------------
// 10. A list under In the session inside a section
// ---------------------------------------------------------------------------

describe("10. nothing written under In the session inside a section becomes a public reading by where it sits", () => {
  const markdown = (marked) =>
    [
      "# Week 5: A made-up week",
      "",
      "### Part 1: Get ready",
      "",
      "**In the session** {#is-new}",
      "",
      "You will try the made-up tool together, with these to hand:",
      "",
      `1. **Read:** [The made-up handout](https://example.com/handout), Ada Example, 2025.${marked ? " {#src-h1}" : ""}`,
      `2. **Watch:** [The made-up slides](https://example.org/slides).${marked ? " {#src-h2}" : ""}`,
      "",
    ].join("\n");

  test("a list of readings with no id marks stays In the session's words, off the public page, and the check says so", () => {
    const read = paste(markdown(false), null);
    assert.deepEqual(read.problems, []);
    const part = model.partsOf(read.blocks)[0];
    assert.deepEqual(part.blocks.map((block) => block.type), ["inTheSession"]);
    assert.match(JSON.stringify(part.blocks[0].body), /The made-up handout/);
    const view = JSON.stringify(publicBlockWeek(read.blocks));
    assert.ok(!view.includes("The made-up handout") && !view.includes("The made-up slides"), view);
    assert.ok(read.checks.some((line) => line.startsWith("Part 1: the list of readings under its In the session line is read as part of In the session")), read.checks.join("\n"));
  });

  test("the same list with its id marks is the section's own readings, as Copy as Markdown writes them", () => {
    const read = paste(markdown(true), null);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(model.partsOf(read.blocks)[0].blocks.map((block) => block.type), ["inTheSession", "source", "source"]);
    assert.match(JSON.stringify(publicBlockWeek(read.blocks)), /The made-up handout/);
  });

  test("Go further ends with its own list of sources: a reading of the section after it is the section's, counted and public, as without the Go further line", () => {
    const further = (withGoFurther) =>
      [
        "# Week 5: A made-up week",
        "",
        "### Part 1: More",
        "",
        ...(withGoFurther ? ["**Go further (optional)** {#gf-new}", "", "1. **Read:** [A made-up extra](https://example.com/extra).", "", "And then, for everybody:", ""] : []),
        "1. **Read:** [The made-up section reading](https://example.org/section-reading).",
        "",
      ].join("\n");
    const read = paste(further(true), null);
    assert.deepEqual(read.problems, []);
    const part = model.partsOf(read.blocks)[0];
    assert.deepEqual(part.blocks.map((block) => block.type), ["goFurther", "text", "source"]);
    assert.deepEqual(part.blocks[0].items.map((item) => item.title), ["A made-up extra"]);
    const view = JSON.stringify(publicBlockWeek(read.blocks));
    assert.ok(view.includes("The made-up section reading") && !view.includes("A made-up extra"), view);
    assert.deepEqual(progress.partNeeds(part).tickIds, [part.blocks[2].id], "the section's reading is counted");
    // The same reading with no Go further line: counted and public the same.
    const plain = model.partsOf(paste(further(false), null).blocks)[0];
    assert.deepEqual(plain.blocks.map((block) => block.type), ["source"]);
  });
});

// ---------------------------------------------------------------------------
// 11. One "none"
// ---------------------------------------------------------------------------

describe("11. minutes null and no minutes key are one none: to the reader, the writer, the comparison and the history", () => {
  test("a week whose blocks say null reads, writes, compares and fingerprints as the same week with no key", () => {
    const none = model.sanitizeWeekBlocks(minutesWeek()).map((block) => structuredClone(block));
    for (const block of model.allBlocks(none)) {
      if (block.type === "task" || block.type === "linkBox") continue;
      if (block.type === "chooseOne") for (const pack of block.packs) delete pack.minutes;
      else delete block.minutes;
    }
    const nulls = structuredClone(none);
    for (const block of model.allBlocks(nulls)) {
      if (block.type === "task" || block.type === "linkBox") continue;
      if (block.type === "chooseOne") for (const pack of block.packs) pack.minutes = null;
      if (model.takesTime(block) && block.type !== "chooseOne") block.minutes = null;
    }
    assert.deepEqual(model.sanitizeWeekBlocks(nulls), model.sanitizeWeekBlocks(none), "the reader");
    assert.equal(copy(nulls), copy(none), "the writer");
    assert.deepEqual(model.weekBlocksProblems(nulls), model.weekBlocksProblems(none));
    assert.deepEqual(compare.compareWeeks({ title: "x", blocks: none }, { title: "x", blocks: nulls }).rows.filter((row) => row.state !== "same"), [], "the comparison");
    assert.equal(edit.weekFingerprint(model.sanitizeWeekBlocks(nulls)), edit.weekFingerprint(model.sanitizeWeekBlocks(none)), "the history");
    for (const block of model.allBlocks(nulls)) assert.equal(model.blockMinutes(block), model.blockMinutes(find(none, block.id)), block.id);
    assert.deepEqual(settled(nulls, none), settled(none, none), "a save");
  });
});

// ---------------------------------------------------------------------------
// 12. A block's own line straight under a section's heading
// ---------------------------------------------------------------------------

describe("12. with no time on a section's heading, a block's own line straight under it is that block, never the section's time", () => {
  test("a written answer's line, a Reflect line with its mark, and a Due line", () => {
    const answer = paste(
      ["# Week 5: A made-up week", "", "### Part 1: Write it down", "", "**Written answer** · 250 to 350 words · due by the end of the day before the session", "", "What would change your mind?", ""].join("\n"),
      null,
    );
    assert.deepEqual(answer.problems, []);
    const part = model.partsOf(answer.blocks)[0];
    assert.equal(part.time, "");
    assert.deepEqual([part.blocks[0].type, part.blocks[0].words, part.blocks[0].due], ["writtenAnswer", { min: 250, max: 350 }, "dayBefore"]);
    const reflect = paste(["# Week 5: A made-up week", "", "### Part 1: Stop and think", "", "**Reflect** {5 min}", "", "- What stayed with you?", ""].join("\n"), null);
    assert.deepEqual(reflect.problems, []);
    assert.equal(model.partsOf(reflect.blocks)[0].blocks[0].minutes, 5);
    const due = paste(["# Week 5: A made-up week", "", "### Part 1: Write", "", "**Due:** by the end of the day before the session", "", "**Written answer**", "", "Why?", ""].join("\n"), null);
    assert.deepEqual([model.partsOf(due.blocks)[0].time, model.partsOf(due.blocks)[0].due], ["", "dayBefore"]);
  });
});

// ---------------------------------------------------------------------------
// 11. A block given 0 minutes says no time at all, and still counts as minutes set
// ---------------------------------------------------------------------------

describe("11. a block given 0 minutes says no time anywhere a participant reads it, never “0 min”, and still has its minutes set", () => {
  const ZERO = /\b0 ?min(?:ute)?s?\b/i;
  /** Every word of the week a participant can be shown: each block's stored time, This week's rows and total, each section's line, the public week. */
  const shownWords = (blocks) => {
    const rows = rowsLib.thisWeekRows(blocks);
    const sectioned = sections.weekSections(blocks);
    return JSON.stringify([
      model.allBlocks(blocks).map((block) => [block.time ?? "", ...(block.type === "chooseOne" ? block.packs.map((pack) => pack.time) : [])]),
      rows.time,
      sectioned.rows.map((row) => [sectionWords.sectionTimeWords(row), sectionWords.sectionLineWords(row)]),
      publicBlockWeek(blocks),
    ]);
  };

  test("a reading at 0: the save writes no time words for it, whatever it was written with; its 0 is still minutes set", () => {
    const blocks = minutesWeek();
    find(blocks, "src-m1").minutes = 0;
    const out = settleLib.settleWeekBlocks(blocks, null);
    assert.equal(find(out, "src-m1").time, "", "no time words, never “0 minutes”");
    assert.equal(minutesLib.timeTextFor(0, "About 10 minutes"), "");
    assert.equal(minutesLib.timeTextFor(0, "0 minutes"), "", "not even its own words saying none");
    assert.equal(model.blockMinutes(find(out, "src-m1")), 0, "0 is a number of minutes");
    assert.ok(!missingOf(out).some((thing) => thing.blockId === "src-m1"), "the ready check takes it as set");
    assert.doesNotMatch(shownWords(out), ZERO);
    // The Markdown keeps its mark, and reads back the same.
    const markdown = weekToMarkdown({ weekNumber: 1, title: "A made-up week", blocks: out });
    assert.match(markdown, /\{0 min\}/);
    const back = readPastedWeek({ markdown, weekNumber: 1, stored: out, dayBeforeTime: null });
    assert.deepEqual(back.problems, []);
    assert.deepEqual([find(back.blocks, "src-m1").minutes, find(back.blocks, "src-m1").time], [0, ""]);
  });

  test("a pack at 0: the save writes no time words for it; its 0 is still minutes set", () => {
    const blocks = minutesWeek();
    find(blocks, "co-m1").packs[0].minutes = 0;
    const out = settleLib.settleWeekBlocks(blocks, null);
    assert.equal(find(out, "co-m1").packs[0].time, "");
    assert.equal(find(out, "co-m1").packs[1].time, "25 minutes", "the other pack as it was");
    assert.ok(!missingOf(out).some((thing) => thing.blockId === "co-m1"), "the ready check takes it as set");
    assert.doesNotMatch(shownWords(out), ZERO);
  });

  test("a section whose blocks are all 0, and Before the session adding up to 0: no time in words, none on This week, the section's line or its button, and the week still lacks no minutes", () => {
    const zero = (block) => {
      if (block.type === "chooseOne") return { ...block, packs: block.packs.map((pack) => ({ ...pack, minutes: 0 })) };
      return "minutes" in block || model.takesTime(block) ? { ...block, minutes: 0 } : block;
    };
    const blocks = minutesWeek().map((block) => (block.type === "part" ? { ...block, time: "About 45 minutes", blocks: block.blocks.map(zero) } : block));
    const stored = minutesWeek();
    const out = settleLib.settleWeekBlocks(blocks, stored);
    for (const part of model.partsOf(out)) {
      assert.equal(sections.minutesOf(part), 0, part.id);
      assert.equal(part.time, "", `${part.id}: its time taken out, never “0 minutes”`);
    }
    assert.equal(find(out, "tx-m0").time, "", "Before the session says no time either");
    const rows = rowsLib.thisWeekRows(out);
    assert.equal(rows.time, "", "This week's total");
    for (const row of sections.weekSections(out).rows) {
      assert.equal(sectionWords.sectionTimeWords(row), "", row.id);
      assert.doesNotMatch(sectionWords.sectionListLineWords(sectionWords.sectionTimeWords(row), "before your session"), ZERO, "the phone's section button");
    }
    assert.deepEqual(missingOf(out).filter((thing) => /minutes/i.test(thing.words)), [], "nothing lacks minutes");
    assert.doesNotMatch(shownWords(out), ZERO);
    // A word range beside the time is kept alone.
    assert.equal(minutesLib.timeWordsKeeping(0, "200 to 300 words, about 45 minutes"), "200 to 300 words");
    assert.equal(minutesLib.timeWordsKeeping(0, "About 45 minutes"), "");
    assert.equal(sectionWords.shownMinutesWords(0), "");
    assert.equal(sectionWords.shownMinutesWords(25), "25 min");
  });
});
