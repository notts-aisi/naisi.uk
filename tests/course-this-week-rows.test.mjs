/**
 * THIS WEEK, WORKED OUT BY ONE FUNCTION (`src/lib/courses/weekBlocks/thisWeekRows.ts`):
 * the rows every page, email, reminder and staff count asks of a week written
 * as blocks, when each is due, and how long the week takes.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. A WEEK WITH A THIS WEEK OF ITS AUTHOR'S OWN IS UNCHANGED, BY IDENTITY:
 *     for every such week the tree's suites and browser worlds build, the
 *     rows' needs are the table's task rows through `taskNeeds`, in order,
 *     each `when` is the stored row's, and its time is its "In all".
 *  2. A WEEK IN SECTIONS (each of those weeks with its table taken out, its
 *     twin, and the sectioned fixture): one row per row the week page's This
 *     week lists, with the same ids, needs and count; when each is due by the
 *     rule; the week's time.
 *  3. A WEEK OF NEITHER SHAPE: no rows and no time.
 *  4. AGREEMENT on every twin, as a participant's own state at nothing, half
 *     and all done: the count the one function gives is the week page's;
 *     done asks the readings as well as the writing; "Week N is open" lists
 *     the readings; what is left names an unticked reading; the packs page
 *     counts a pack inside a section.
 *  5. How long a week takes, for the group email and the getting-ready page.
 *
 * Every week here is made up, from the fixtures already in the tree.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks } from "./lib/weekBlocksFixture.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";
import { weekSixBlocks } from "./lib/weekSixWorld.mjs";
import { remindWeek } from "./lib/remindWeek.mjs";
import { NOW, RUN as WRITTEN_RUN, writtenSeed } from "./lib/writtenAnswersWorld.mjs";
import { courseworkWeekDoc } from "../scripts/e2e-fixtures/worlds/course-hub-term.mjs";

// The worlds' fixtures are read here, never a world: the clock is pinned all the same, as for any suite on a dated world.
mock.timers.enable({ apis: ["Date"], now: NOW });

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const rowsLib = await loadTs("lib/courses/weekBlocks/thisWeekRows.ts");
const progress = await loadTs("lib/courses/weekBlocks/progress.ts");
const sections = await loadTs("lib/courses/weekBlocks/sections.ts");
const weekWork = await loadTs("lib/courses/weekWork/model.ts");
const emails = await loadTs("lib/courses/weekEmails/model.ts");
const packs = await loadTs("lib/courses/packsAndCases/model.ts");
const paste = await loadTs("lib/courses/weekBlocks/paste.ts");
const markdownWrite = await loadTs("lib/courses/weekBlocks/markdownWrite.ts");
const weekTime = await loadTs("lib/courses/weekTime.ts");
const workWords = await loadTs("lib/courses/weekWork/words.ts");
const emailWords = await loadTs("lib/courses/weekEmails/words.ts");

/** A week as a lead loads it: written out as Markdown and pasted back against itself, so This week's covers are the paste's. */
function pasted(n, title, blocks) {
  const markdown = markdownWrite.weekToMarkdown({ weekNumber: n, title, blocks });
  const read = paste.readPastedWeek({ markdown, weekNumber: n, stored: blocks, dayBeforeTime: null });
  assert.deepEqual(read.problems, [], `week ${n} pastes back with problems`);
  assert.equal(read.minted, 0, `week ${n} pastes back with new ids`);
  return read.blocks;
}

/** A week of the browser world's coursework point, with This week (`thisWeek`) and the slips (`drawWeeks`) as a plan asks. */
function termWeek(weekNumber, { thisWeek = true, draw = false } = {}) {
  const state = { termRunId: "unit", thisWeek, drawWeeks: draw ? [weekNumber] : [] };
  return courseworkWeekDoc({ state, weekNumber, at: new Date("2026-11-01T12:00:00Z") }).blocks;
}

const written = writtenSeed();

/**
 * EVERY WEEK WITH A THIS WEEK OF ITS AUTHOR'S OWN that the tree builds: the
 * foundation's synthetic week (week 2 of the week-blocks page world); week 1's
 * shape as weeks 1 and 3 of that world paste it; week 6's shape; the two weeks
 * the Remind suites use; the written answers world's weeks 2 and 3; and the
 * browser world's coursework weeks with This week, one of them giving out
 * slips. The Remind journey's browser fixture writes the same This week as the
 * browser world's (its `thisWeekBlock` is a copy) over the same week 1, so
 * week 1 here is that week too.
 */
const TABLE_WEEKS = [
  ["the synthetic week holding every kind of block", syntheticWeekBlocks()],
  ["week 1's shape, pasted (week 1 of the page world)", pasted(1, "Who keeps the lamps", weekOneBlocks("k1", "Before session 1, if you can"))],
  ["week 1's shape, pasted (week 3 of the page world)", pasted(3, "The lamp makers", weekOneBlocks("k3"))],
  ["week 6's shape, pasted", pasted(6, "Your plan", weekSixBlocks("k6"))],
  ["the Remind suites' week", remindWeek("q1")],
  ["the Remind suites' week with a step to tick", remindWeek("q2", { checklist: true })],
  ["the written answers world's week 2", written[`courseRuns/${WRITTEN_RUN.agi}/weeks/w02`].blocks],
  ["the written answers world's week 3", written[`courseRuns/${WRITTEN_RUN.agi}/weeks/w03`].blocks],
  ["the browser world's coursework week 1 (the Remind journey's week too)", termWeek(1)],
  ["the browser world's coursework week 2", termWeek(2)],
  ["the browser world's coursework week 3, giving out slips", termWeek(3, { draw: true })],
];

/** The same week with its This week taken out: drawn in sections. */
const twinOf = (blocks) => blocks.filter((block) => block.type !== "thisWeek");
const tableOf = (blocks) => blocks.find((block) => block.type === "thisWeek");

/** The computation every reader made before: the table's task rows through `taskNeeds`, in order. */
const tableNeeds = (blocks) => tableOf(blocks).rows.filter((row) => row.type === "task").map((row) => progress.taskNeeds(blocks, row));

describe("1. a week with a This week of its author's own is unchanged, by identity", () => {
  test("every such week: the table's task rows' needs, in order, each due by its stored when, timed by its In all", () => {
    for (const [what, blocks] of TABLE_WEEKS) {
      const table = tableOf(blocks);
      const out = rowsLib.thisWeekRows(blocks);
      assert.equal(out.shape, "table", what);
      assert.equal(rowsLib.weekShape(blocks), "table", what);
      assert.equal(out.table, table, `${what}: the stored block itself`);
      assert.deepEqual(out.rows.map((row) => row.needs), tableNeeds(blocks), what);
      assert.deepEqual(rowsLib.weekTaskNeeds(blocks), tableNeeds(blocks), what);
      const taskRows = table.rows.filter((row) => row.type === "task");
      assert.deepEqual(out.rows.map((row) => row.when), taskRows.map((row) => row.when), what);
      assert.deepEqual(out.rows.map((row) => row.from.row), taskRows, `${what}: each row is the stored row`);
      assert.ok(out.rows.every((row) => row.from.kind === "table"), what);
      assert.equal(out.time, table.total, what);
      assert.equal(rowsLib.weekTimeOf(blocks), table.total, what);
      // Keys are stable and distinct.
      assert.equal(new Set(out.rows.map((row) => row.key)).size, out.rows.length, what);
    }
  });

  test("a week stored with its own This week counts no section it does not cover", () => {
    // The synthetic week's table says part 5 has nothing this week: it stays out of every count.
    const blocks = syntheticWeekBlocks();
    const covered = rowsLib.weekTaskNeeds(blocks).flatMap((needs) => [...needs.tickIds, ...needs.chooseOneIds, ...needs.talkIds]);
    assert.ok(!covered.includes("ci-1") && !covered.includes("co-2") && !covered.includes("cs-2"), "part 5 counted through a table that says none this week");
  });
});

/** The twins of every table week, and the sectioned fixture. */
const SECTION_WEEKS = [
  ...TABLE_WEEKS.map(([what, blocks]) => [`${what}, with its This week taken out`, twinOf(blocks)]),
  ["the week in sections with a task and a link box", sectionedWeekBlocks()],
];

describe("2. a week in sections: one row a section, due by the rule, timed by its sections", () => {
  test("one row per row of the week page's This week, with the same ids, needs and count", () => {
    for (const [what, blocks] of SECTION_WEEKS) {
      const out = rowsLib.thisWeekRows(blocks);
      const page = sections.weekSections(blocks);
      assert.equal(out.shape, "sections", what);
      assert.equal(out.table, null, what);
      assert.deepEqual(out.rows.map((row) => row.key), page.rows.map((row) => row.id), what);
      assert.deepEqual(out.rows.map((row) => row.needs), page.rows.map((row) => row.needs), what);
      assert.deepEqual(out.rows.map((row) => progress.isCounted(row.needs)), page.rows.map((row) => row.counted), what);
      assert.deepEqual(out.rows.map((row) => row.from.row), page.rows, `${what}: each row is the section's`);
      assert.deepEqual(rowsLib.weekTaskNeeds(blocks), page.rows.map((row) => row.needs), what);
      // Something to count: before this, a week with no This week counted nothing at all.
      assert.ok(rowsLib.weekTaskNeeds(blocks).some(progress.isCounted), `${what} counts nothing`);
    }
  });

  test("when each is due: a written answer's own rule, a talk at the session, everything else before", () => {
    const whens = (blocks) => rowsLib.thisWeekRows(blocks).rows.map((row) => [row.key, row.when]);
    // Parts 1 to 3 readings, packs and reflections; part 4 the answer due the day before; part 5 the pitch; the case study at the top.
    assert.deepEqual(whens(twinOf(syntheticWeekBlocks())), [
      ["pt-1", "before"],
      ["pt-2", "before"],
      ["pt-3", "before"],
      ["pt-4", "dayBefore"],
      ["pt-5", "atSession"],
      ["cs-1", "atSession"],
    ]);
    // An answer due before the session; tasks and link boxes before it too.
    assert.deepEqual(whens(sectionedWeekBlocks()), [
      ["pt-s1", "before"],
      ["pt-s2", "before"],
      ["pt-s3", "before"],
      ["pt-s4", "before"],
    ]);
    // Every twin: the same when a section is due as the table its author wrote said of the row that stands for
    // it, except where that row said another rule than the written answer in the section says of itself
    // (the browser world's week says "before" over an answer due the day before): there the answer's own.
    for (const [what, blocks] of TABLE_WEEKS) {
      const table = tableOf(blocks).rows.filter((row) => row.type === "task");
      for (const row of rowsLib.thisWeekRows(twinOf(blocks)).rows) {
        const said = table.filter((task) => task.covers.length === 1 && task.covers[0] === row.key);
        if (said.length !== 1) continue;
        const answers = (row.from.row.number !== null ? blocks.find((block) => block.id === row.key).blocks : []).filter((child) => child.type === "writtenAnswer");
        if (answers.length > 0 && answers.every((answer) => answer.due !== said[0].when)) assert.equal(row.when, answers[0].due, `${what}: ${row.key}`);
        else assert.equal(row.when, said[0].when, `${what}: ${row.key}`);
      }
    }
  });

  test("a section with more than one answer takes the earliest rule; an answer's rule wins over a talk", () => {
    const answer = (id, due) => ({ id, type: "writtenAnswer", prompt: [], boxes: [], guidance: [], words: null, due });
    const talk = { id: "cs-x", type: "cases", heading: "", intro: [], talk: { minutes: 2, name: "pitch" }, prepare: [], givenBy: "fellow", groupLabel: "", startLabel: "", groups: [], note: [] };
    const part = (id, blocks) => ({ id, type: "part", title: id, time: "", framing: [], blocks });
    const whenOf = (blocks) => rowsLib.thisWeekRows([part("pt-x", blocks)]).rows[0].when;
    assert.equal(whenOf([answer("wa-1", "atSession"), answer("wa-2", "dayBefore")]), "dayBefore");
    assert.equal(whenOf([answer("wa-1", "atSession"), answer("wa-2", "before")]), "before");
    assert.equal(whenOf([answer("wa-1", "atSession"), talk]), "atSession");
    assert.equal(whenOf([answer("wa-1", "before"), talk]), "before", "the answer's own rule, not the talk's");
    assert.equal(whenOf([talk]), "atSession");
    assert.equal(whenOf([{ id: "src-x", type: "source", kind: "read", lead: "", title: "A piece", url: "https://example.com/x", by: "", date: "", time: "", compute: "", note: [] }]), "before");
  });

  test("the week's time: the sections' minutes when the page draws that total, else Before the session's, else none", () => {
    // No section carries its minutes: Before the session's heading, as written.
    assert.equal(rowsLib.thisWeekRows(twinOf(syntheticWeekBlocks())).time, "About 70 minutes, plus your forecast");
    assert.equal(rowsLib.thisWeekRows(twinOf(TABLE_WEEKS[1][1])).time, "About 60 minutes");
    // No Before the session, and not every counted section carries minutes: none.
    assert.equal(rowsLib.thisWeekRows(sectionedWeekBlocks()).time, "");
    // Every counted section carries them: their sum, in the page's own words, even beside a time in Before the session.
    const timed = sectionedWeekBlocks()
      .filter((block) => block.id === "pt-s3")
      .map((part) => ({ ...part, blocks: part.blocks.map((child) => (child.type === "task" && child.minutes === null ? { ...child, minutes: 10 } : child)) }));
    assert.equal(sections.weekSections(timed).totalMinutes, 45);
    assert.equal(rowsLib.thisWeekRows(timed).time, "45 min");
    const before = { id: "tx-b", type: "text", role: "before", heading: "Before the session", time: "About an hour", body: [] };
    assert.equal(rowsLib.thisWeekRows([before, ...timed]).time, "45 min");
  });
});

describe("3. a week of neither shape", () => {
  test("no rows and no time: no table, and no section", () => {
    const words = [
      { id: "tx-w", type: "text", role: "why", heading: "Why this week", time: "", body: [] },
      { id: "tx-b", type: "text", role: "before", heading: "Before the session", time: "About an hour", body: [] },
      { id: "is-1", type: "inTheSession", body: [], beforeYouCome: [] },
    ];
    for (const blocks of [[], words]) {
      assert.equal(rowsLib.weekShape(blocks), "none");
      assert.deepEqual(rowsLib.thisWeekRows(blocks), { shape: "none", rows: [], time: "", table: null });
      assert.deepEqual(rowsLib.weekTaskNeeds(blocks), []);
    }
  });
});

/** Every id a row needs, done or not, as a participant's own state. */
function stateOf(blocks, doneRows) {
  const ticked = new Set();
  const written = new Set();
  const sent = new Set();
  const handedIn = new Set();
  const ready = new Set();
  const packOf = new Map();
  const everything = [...blocks, ...blocks.flatMap((block) => (block.type === "part" ? block.blocks : []))];
  for (const needs of doneRows) {
    needs.tickIds.forEach((id) => ticked.add(id));
    needs.promptIds.forEach((id) => written.add(id));
    needs.fillInIds.forEach((id) => written.add(id));
    needs.answerIds.forEach((id) => sent.add(id));
    progress.handInIdsOf(needs).forEach((id) => handedIn.add(id));
    needs.talkIds.forEach((id) => ready.add(id));
    for (const id of needs.chooseOneIds) {
      const chooseOne = everything.find((block) => block.id === id);
      const pack = chooseOne.packs[0].id;
      packOf.set(id, pack);
      ticked.add(pack);
    }
  }
  return {
    isTicked: (id) => ticked.has(id),
    isWritten: (id) => written.has(id),
    isSent: (id) => sent.has(id),
    isHandedIn: (id) => handedIn.has(id),
    isReady: (id) => ready.has(id),
    packOf: (id) => packOf.get(id) ?? null,
    caseOf: () => null,
    answerOf: (id) => (sent.has(id) ? { words: 120, emptyBoxes: 0 } : { words: 0, emptyBoxes: 0 }),
  };
}

/** The week page's own count of its sections, as `BlockWeek` works it out. */
function pageCount(blocks, state) {
  const rows = sections.weekSections(blocks).rows.filter((row) => row.counted);
  return { done: rows.filter((row) => progress.taskDone(row.needs, state)).length, of: rows.length };
}

/** The first reading on the path of a week, with its title. */
function firstReadingOf(blocks) {
  for (const block of blocks) {
    if (block.type !== "part") continue;
    const source = block.blocks.find((child) => child.type === "source");
    if (source) return source;
  }
  return null;
}

/** Whether a table covers every section of its week, and the case study at its top. */
function tableCoversEverySection(blocks) {
  const covered = new Set(tableOf(blocks).rows.flatMap((row) => (row.type === "task" ? row.covers : [])));
  return blocks.every((block) => (block.type === "part" || block.type === "cases" ? covered.has(block.id) : true));
}

describe("4. agreement: every reader says what the week page says, on every twin", () => {
  test("N of M at nothing, half and all done is the week page's section count", () => {
    for (const [what, blocks] of SECTION_WEEKS) {
      const tasks = rowsLib.weekTaskNeeds(blocks);
      const counted = tasks.filter(progress.isCounted);
      for (const [stage, done] of [
        ["nothing", []],
        ["half", counted.slice(0, Math.floor(counted.length / 2))],
        ["all", counted],
      ]) {
        const state = stateOf(blocks, done);
        assert.deepEqual(progress.tasksDone(tasks, state), pageCount(blocks, state), `${what}, ${stage} done`);
        assert.deepEqual(progress.tasksDone(tasks, state), { done: done.length, of: counted.length }, `${what}, ${stage} done`);
      }
    }
  });

  test("done asks the readings too: everything written and sent with one reading unticked is not done; ticked, it is", () => {
    for (const [what, blocks] of SECTION_WEEKS) {
      const reading = firstReadingOf(blocks);
      if (!reading) continue;
      const tasks = rowsLib.weekTaskNeeds(blocks);
      const asks = weekWork.weekWritingNeeds(blocks);
      const all = stateOf(blocks, tasks.filter(progress.isCounted));
      const oneUnticked = { ...all, isTicked: (id) => id !== reading.id && all.isTicked(id) };
      assert.equal(weekWork.weekDone({ tasks, state: oneUnticked, submitted: false, asks }), false, `${what}: done with a reading not ticked`);
      assert.equal(weekWork.weekDone({ tasks, state: all, submitted: false, asks }), true, `${what}: not done with everything done`);
      // What is left names that reading, as the reminders and the week's check do.
      const left = emails.weekLeft({ blocks, tasks, state: oneUnticked });
      assert.deepEqual(left.items.filter((item) => item.kind === "readings"), [{ kind: "readings", titles: [reading.title] }], what);
    }
  });

  test("\"Week N is open\" lists the readings, and exactly what the same week lists with a table that covers every section", () => {
    for (const [what, blocks] of TABLE_WEEKS) {
      const twin = twinOf(blocks);
      const asks = emails.blockWeekAsks(twin, rowsLib.weekTaskNeeds(twin));
      const readings = twin.flatMap((block) => (block.type === "part" ? block.blocks.filter((child) => child.type === "source") : []));
      if (readings.length > 0) assert.deepEqual(asks.find((ask) => ask.kind === "readings"), { kind: "readings", count: readings.length }, what);
      if (tableCoversEverySection(blocks)) {
        assert.deepEqual(asks, emails.blockWeekAsks(blocks, rowsLib.weekTaskNeeds(blocks)), `${what}: asks other than its table did`);
      }
    }
    // At least one week of each kind was compared.
    assert.ok(TABLE_WEEKS.some(([, blocks]) => tableCoversEverySection(blocks)));
    assert.ok(TABLE_WEEKS.some(([, blocks]) => !tableCoversEverySection(blocks)));
  });

  test("the packs page counts a pack inside a section", () => {
    // The synthetic week's pack is in part 3: counted with its table (which covers part 3) and with none.
    assert.deepEqual(packs.countedPackTitlesOf(syntheticWeekBlocks(), packs.drawOf(syntheticWeekBlocks())), ["Pack"]);
    assert.deepEqual(packs.countedPackTitlesOf(twinOf(syntheticWeekBlocks()), packs.drawOf(twinOf(syntheticWeekBlocks()))), ["Pack"]);
    // The browser world's week that gives out slips: its table covers three parts and not the pathway's; with no table, its section counts.
    const slips = termWeek(3, { draw: true });
    assert.deepEqual(packs.countedPackTitlesOf(slips, packs.drawOf(slips)), [], "a table that does not cover the pathway counts it now");
    const sectioned = termWeek(3, { thisWeek: false, draw: true });
    assert.deepEqual(packs.countedPackTitlesOf(sectioned, packs.drawOf(sectioned)), ["Pathway"]);
  });
});

describe("5. how long a week takes, for the group email and the getting-ready page", () => {
  const published = (blocks) => ({ summary: "", materials: [], exercises: [], checklist: [], blocks, published: true });

  test("a week with its own This week: its In all, exactly as before", () => {
    for (const [what, blocks] of TABLE_WEEKS) {
      const total = tableOf(blocks).total.trim();
      const before = total ? (/^[A-Z][a-z]/.test(total) ? total.charAt(0).toLowerCase() + total.slice(1) : total) : null;
      assert.equal(weekTime.weekReadingTime(published(blocks)), before, what);
    }
  });

  test("a week in sections: the sections' total, else Before the session's time, else nothing to say", () => {
    assert.equal(weekTime.weekReadingTime(published(twinOf(TABLE_WEEKS[1][1]))), "about 60 minutes");
    assert.equal(weekTime.weekReadingTime(published(sectionedWeekBlocks())), null);
    const timed = sectionedWeekBlocks()
      .filter((block) => block.id === "pt-s3")
      .map((part) => ({ ...part, blocks: part.blocks.map((child) => (child.type === "task" && child.minutes === null ? { ...child, minutes: 10 } : child)) }));
    assert.equal(weekTime.weekReadingTime(published(timed)), "45 min");
    assert.equal(weekTime.weekReadingTime({ ...published(twinOf(TABLE_WEEKS[1][1])), published: false }), null, "a week not published");
  });
});

describe("6. a week in sections names a section as its page heads it; a week with its own table, a part", () => {
  test("what is left of a reflection says \"section N\" on a week in sections and \"part N\" on the same week with its table", () => {
    const blocks = TABLE_WEEKS[1][1];
    const nothing = stateOf(blocks, []);
    const lines = (week) => emailWords.weekLeftWords(emails.weekLeft({ blocks: week, tasks: rowsLib.weekTaskNeeds(week), state: nothing }));
    const asTable = lines(blocks);
    const inSections = lines(twinOf(blocks));
    assert.deepEqual(asTable.filter((line) => /reflection/.test(line)), ["Your part 1 reflection is empty.", "Your part 2 reflection is empty.", "Your part 3 reflection is empty."]);
    assert.deepEqual(inSections.filter((line) => /reflection/.test(line)), ["Your section 1 reflection is empty.", "Your section 2 reflection is empty.", "Your section 3 reflection is empty."]);
    // That one word and nothing else.
    assert.deepEqual(inSections.map((line) => line.replace(/^Your section (\d) /, "Your part $1 ")), asTable);
  });

  test("the check's line, each way it is said", () => {
    const line = (item) => workWords.notDoneWords({ kind: "reflection", ...item });
    assert.equal(line({ partNumber: 3, empty: true }), "Your part 3 reflection is empty.");
    assert.equal(line({ partNumber: 3, empty: false }), "Your part 3 reflection isn’t finished.");
    assert.equal(line({ partNumber: 3, empty: true, inSections: true }), "Your section 3 reflection is empty.");
    assert.equal(line({ partNumber: 3, empty: false, inSections: true }), "Your section 3 reflection isn’t finished.");
    assert.equal(line({ partNumber: null, empty: true, inSections: true }), "A reflection is empty.");
    // A week with its own table carries no mark of sections at all, so what travels for it is what always did.
    const table = weekWork.weekCheck(TABLE_WEEKS[1][1], rowsLib.weekTaskNeeds(TABLE_WEEKS[1][1]), stateOf(TABLE_WEEKS[1][1], []));
    assert.ok(table.filter((item) => item.kind === "reflection").every((item) => !("inSections" in item)));
  });
});
