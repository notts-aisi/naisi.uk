/**
 * A week in sections with a Task and a Link box: the two kinds in a week's
 * model, and today's editor carrying them unchanged.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *   sanitizeWeekBlocks, weekBlocksProblems   each kind's fields and limits; refused outside a section
 *   weekItems, blockLabel, newWeekItemId      ids from the one id maker, listed as every item is
 *   weekToMarkdown, readPastedWeek           "Copy as Markdown" and the paste keep both kinds and their ids
 *   applyBlockEdit, roundTripProblems        an edit in place to a neighbour keeps both kinds and their ids
 *   readDropsItems                           the one save refuses nothing for them: nothing is dropped
 *
 * The week is `sectionedWeekBlocks` in `tests/lib/weekBlocksFixture.mjs`:
 * made-up words, four sections, a task closed each way and a link box.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks } from "./lib/weekBlocksFixture.mjs";

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const model = await loadTs("lib/courses/weekBlocks/model.ts");
const { WEEK_BLOCK_LIMITS: L } = await loadTs("lib/courses/weekBlocks/limits.ts");
const { weekToMarkdown } = await loadTs("lib/courses/weekBlocks/markdownWrite.ts");
const { readPastedWeek } = await loadTs("lib/courses/weekBlocks/paste.ts");
const { mergeWeekIds } = await loadTs("lib/courses/weekBlocks/merge.ts");
const edit = await loadTs("lib/courses/weekEdit/model.ts");
const reader = await loadTs("lib/courses/weekBlocks/reader.ts");

const clone = (value) => structuredClone(value);
const counter = () => {
  let n = 0;
  return (prefix) => `${prefix}-new${++n}`;
};

/** The section holding the task and the link box. */
const toolSection = (blocks) => blocks.find((block) => block.id === "pt-s3");
const taskOf = (blocks, id = "tk-s1") => toolSection(blocks).blocks.find((block) => block.id === id);

describe("the two kinds in a week's model", () => {
  test("a week holding both reads back exactly as stored, and passes the week's own check", () => {
    const blocks = sectionedWeekBlocks();
    assert.deepEqual(model.sanitizeWeekBlocks(blocks), blocks);
    assert.deepEqual(model.weekBlocksProblems(blocks), []);
  });

  test("a task's fields: a title, what to do, what finishes it, the link's label, the question, the most words, Drive or Docs only, minutes", () => {
    const task = taskOf(sectionedWeekBlocks());
    assert.deepEqual(Object.keys(task).sort(), ["answerWords", "closes", "driveOnly", "id", "linkLabel", "minutes", "question", "title", "type", "what"]);
    const box = toolSection(sectionedWeekBlocks()).blocks.find((block) => block.type === "linkBox");
    assert.deepEqual(Object.keys(box).sort(), ["driveOnly", "hint", "id", "label", "minutes", "type"]);
  });

  test("what finishes a task is one of four, and each says whether it asks for a link or an answer", () => {
    assert.deepEqual([...model.TASK_CLOSES], ["tick", "link", "answer", "link-and-answer"]);
    assert.deepEqual(model.TASK_CLOSES.map(model.closesWithLink), [false, true, false, true]);
    assert.deepEqual(model.TASK_CLOSES.map(model.closesWithAnswer), [false, false, true, true]);
  });

  test("a task or a link box at the top of a week is refused by the check, and never read from a store", () => {
    const blocks = sectionedWeekBlocks();
    const task = taskOf(blocks);
    const box = toolSection(blocks).blocks.find((block) => block.type === "linkBox");
    const atTop = [blocks[0], task, box];
    assert.deepEqual(model.weekBlocksProblems(atTop), [
      "The task “Name a pattern” has to sit inside a section.",
      "The link box “Somewhere a check went wrong” has to sit inside a section.",
    ]);
    assert.deepEqual(model.sanitizeWeekBlocks(atTop), [blocks[0]]);
  });

  test("every limit is held on the save path, said in words", () => {
    const over = (mutate) => {
      const blocks = sectionedWeekBlocks();
      mutate(taskOf(blocks), toolSection(blocks).blocks.find((block) => block.type === "linkBox"));
      return model.weekBlocksProblems(blocks);
    };
    assert.match(over((task) => (task.title = "x".repeat(L.taskTitle + 1))).join(" "), /the title is 121 characters; the most is 120/);
    assert.match(over((task) => (task.title = "")).join(" "), /has no title/);
    assert.match(over((task) => (task.linkLabel = "")).join(" "), /asks for a link: give the box a label/);
    assert.match(over((task) => (task.question = "")).join(" "), /asks for a short answer: give it a question/);
    // CHANGED ON PURPOSE: a short answer may now say its fewest, its most, both or neither, so a task that
    // asks for one and says no most is no longer refused (it pinned "say the most words it takes").
    assert.deepEqual(over((task) => (task.answerWords = null)), []);
    assert.match(over((task) => (task.answerWords = L.maxTaskAnswerWords + 1)).join(" "), /at most 1 to 300 words/);
    assert.match(over((task) => (task.question = "q".repeat(L.taskQuestion + 1))).join(" "), /the question for its short answer is 301 characters/);
    assert.match(over((task) => (task.minutes = 601)).join(" "), /minutes are a whole number from 0 to 600/);
    assert.match(over((task) => (task.minutes = 2.5)).join(" "), /minutes are a whole number/);
    assert.match(over((task) => (task.closes = "a photo")).join(" "), /say what finishes it/);
    assert.match(over((_, box) => (box.label = "")).join(" "), /has no label/);
    assert.match(over((_, box) => (box.label = "y".repeat(L.linkBoxLabel + 1))).join(" "), /the label is 121 characters/);
    assert.match(over((_, box) => (box.hint = "z".repeat(L.linkBoxHint + 1))).join(" "), /the line under the label is 301 characters/);
    assert.match(over((_, box) => (box.minutes = -1)).join(" "), /minutes are a whole number from 0 to 600/);
    // A tick asks for neither: no label, question or most words needed.
    assert.deepEqual(over((task) => Object.assign(task, { closes: "tick", linkLabel: "", question: "", answerWords: null })), []);
  });

  test("the read side cuts to the caps and keeps only what it can trust", () => {
    const blocks = sectionedWeekBlocks();
    Object.assign(taskOf(blocks), { title: "t".repeat(500), answerWords: 9000, minutes: "30", driveOnly: "yes" });
    const read = taskOf(model.sanitizeWeekBlocks(blocks));
    assert.equal(read.title.length, L.taskTitle);
    assert.equal(read.answerWords, null);
    assert.equal(read.minutes, null);
    assert.equal(read.driveOnly, false);
    const unknown = sectionedWeekBlocks();
    taskOf(unknown).closes = "a photo";
    assert.equal(taskOf(model.sanitizeWeekBlocks(unknown)), undefined, "a task whose closing cannot be read is not trusted");
  });

  test("ids come from the one id maker, with each kind's prefix, and are listed as every item is", () => {
    assert.match(model.newWeekItemId(model.ID_PREFIX.task), /^tk-[a-z0-9]{10}$/);
    assert.match(model.newWeekItemId(model.ID_PREFIX.linkBox), /^lb-[a-z0-9]{10}$/);
    const items = model.weekItems(sectionedWeekBlocks()).filter((item) => item.kind === "block:task" || item.kind === "block:linkBox");
    assert.deepEqual(items, [
      { id: "tk-s1", kind: "block:task", label: "Name a pattern" },
      { id: "lb-s1", kind: "block:linkBox", label: "Somewhere a check went wrong" },
      { id: "tk-s2", kind: "block:task", label: "Install the made-up tool" },
      { id: "tk-s3", kind: "block:task", label: "One line on the tool" },
    ]);
  });

  test("the week's one reader lists its tasks and link boxes with the section each sits in", () => {
    const week = { summary: "", materials: [], exercises: [], checklist: [], blocks: sectionedWeekBlocks() };
    assert.deepEqual(reader.weekTaskBlocks(week).map((entry) => [entry.block.id, entry.partId]), [["tk-s1", "pt-s3"], ["tk-s2", "pt-s3"], ["tk-s3", "pt-s3"]]);
    assert.deepEqual(reader.weekLinkBoxes(week).map((entry) => [entry.block.id, entry.partId]), [["lb-s1", "pt-s3"]]);
    assert.deepEqual(reader.weekTaskBlocks({ ...week, blocks: undefined }), []);
  });
});

describe("today's editor carries both kinds, ids and all", () => {
  test("copied as Markdown and pasted back, the week is the same week: every id kept, none minted", () => {
    const blocks = sectionedWeekBlocks();
    const markdown = weekToMarkdown({ weekNumber: 3, title: "A week in sections", blocks });
    const read = readPastedWeek({ markdown, weekNumber: 3, stored: blocks, mint: counter() });
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.blocks, blocks);
    assert.equal(read.minted, 0);
    assert.deepEqual(read.removed, []);
    // A fixed point: copying what was read writes the same text.
    assert.equal(weekToMarkdown({ weekNumber: 3, title: "A week in sections", blocks: read.blocks }), markdown);
  });

  test("a task's own paragraph that starts with a word another block opens with stays in the task, two tasks to a section", () => {
    const blocks = sectionedWeekBlocks();
    const para = (text) => ({ type: "p", runs: [{ text }] });
    // Every word the reader takes as the start of another block, opening a plain paragraph of the task's own.
    const ownWords = [
      "Fill in the form on the made-up site first.",
      "Talk it through with somebody before you write.",
      "Reflect: what surprised you most?",
      "Checklist of what to have open: the explorer and your notes.",
      "Choose one pattern and stay with it.",
      "Written answer drafts can live in the same document.",
      "Send it to your facilitator if the link will not open.",
    ];
    taskOf(blocks).what = [...taskOf(blocks).what, ...ownWords.map(para)];
    taskOf(blocks, "tk-s3").what = [para("Talk to the person next to you, then write one line.")];
    const markdown = weekToMarkdown({ weekNumber: 3, title: "A week in sections", blocks });
    for (const words of ownWords) assert.ok(markdown.includes(`\n\n${words}\n`), words);
    const read = readPastedWeek({ markdown, weekNumber: 3, stored: blocks, mint: counter() });
    assert.deepEqual(read.problems, []);
    // The same blocks, the same ids, the same words.
    assert.deepEqual(read.blocks, blocks);
    assert.equal(read.minted, 0);
    assert.deepEqual(read.removed, []);
    assert.deepEqual(
      toolSection(read.blocks).blocks.map((block) => [block.type, block.id]),
      [["task", "tk-s1"], ["linkBox", "lb-s1"], ["task", "tk-s2"], ["task", "tk-s3"]],
    );
    assert.equal(weekToMarkdown({ weekNumber: 3, title: "A week in sections", blocks: read.blocks }), markdown);
  });

  test("a bold label after a task's words still opens its own block", () => {
    const markdown = [
      "# Week 3: Two kinds",
      "### Part 1: A section {#pt-1}",
      "**Task:** Try it {#tk-1}",
      "**Settings:** a tick",
      "Talk it through first.",
      "**Reflect** {#rs-1}",
      "- What changed your mind? {#rp-1}",
      "**Task:** And another {#tk-2}",
      "**Settings:** a tick",
      "Fill in nothing; just do it.",
    ].join("\n\n");
    const read = readPastedWeek({ markdown, weekNumber: 3, stored: null, mint: counter() });
    assert.deepEqual(read.problems, []);
    const section = read.blocks.find((block) => block.type === "part");
    assert.deepEqual(section.blocks.map((block) => block.type), ["task", "reflection", "task"]);
    assert.deepEqual(section.blocks[0].what, [{ type: "p", runs: [{ text: "Talk it through first." }] }]);
    assert.deepEqual(section.blocks[2].what, [{ type: "p", runs: [{ text: "Fill in nothing; just do it." }] }]);
  });

  test("the Markdown says each setting in words, and every id is written in", () => {
    const markdown = weekToMarkdown({ weekNumber: 3, title: "A week in sections", blocks: sectionedWeekBlocks() });
    assert.match(markdown, /\*\*Task:\*\* Name a pattern \{#tk-s1\}\n\n\*\*Settings:\*\* a link and a short answer of up to 80 words · Google Drive or Docs only · 25 minutes\n\n\*\*Label on the link box:\*\* Link to your notes\n\n\*\*Question for the short answer:\*\* What did you name it, and why\?/);
    assert.match(markdown, /\*\*Link box:\*\* Somewhere a check went wrong \{#lb-s1\}\n\n\*\*Settings:\*\* any site · 5 minutes\n\nFrom the news or a film\. Leave a link to it here\./);
    assert.match(markdown, /\*\*Task:\*\* Install the made-up tool \{#tk-s2\}\n\n\*\*Settings:\*\* a tick · Google Drive or Docs only\n/);
  });

  test("pasted into a week with none yet, both kinds get fresh ids with their own prefixes", () => {
    const markdown = weekToMarkdown({ weekNumber: 3, title: "A week in sections", blocks: sectionedWeekBlocks() });
    const read = readPastedWeek({ markdown, weekNumber: 3, stored: null, mint: counter() });
    assert.deepEqual(read.problems, []);
    const ids = model.weekItems(read.blocks).filter((item) => item.kind === "block:task" || item.kind === "block:linkBox").map((item) => item.id);
    assert.deepEqual(ids.map((id) => id.split("-")[0]), ["tk", "lb", "tk", "tk"]);
  });

  test("a task id that the week holds on a different kind of thing is never trusted", () => {
    const stored = sectionedWeekBlocks();
    const pasted = clone(stored);
    // The task now claims the reflection's prompt id.
    taskOf(pasted).id = "rp-s1";
    const merged = mergeWeekIds(stored, pasted, counter());
    assert.equal(taskOf(merged.blocks, "tk-new1")?.title, "Name a pattern");
    assert.deepEqual(merged.removed.map((item) => item.id), ["tk-s1"]);
  });

  test("a Task line outside a section, or with nothing to say what finishes it, is said and never dropped silently", () => {
    const top = "# Week 3: Stray\n\n**Task:** On its own {#tk-1}\n\n**Settings:** a tick\n\n### Part 1: A section (about 5 minutes) {#pt-1}\n\n**Checklist** {#ck-1}\n\n- [ ] One step {#ci-1}\n";
    assert.match(readPastedWeek({ markdown: top, weekNumber: 3, stored: null, mint: counter() }).problems.join(" "), /A Task or a Link box line sits outside a section/);
    const noClose = "# Week 3: Stray\n\n### Part 1: A section {#pt-1}\n\n**Task:** No closing {#tk-1}\n\nDo the thing.\n";
    assert.match(readPastedWeek({ markdown: noClose, weekNumber: 3, stored: null, mint: counter() }).problems.join(" "), /say what finishes the task “No closing”/);
    const odd = "# Week 3: Stray\n\n### Part 1: A section {#pt-1}\n\n**Task:** Odd {#tk-1}\n\n**Settings:** a tick · a photo\n";
    assert.match(readPastedWeek({ markdown: odd, weekNumber: 3, stored: null, mint: counter() }).problems.join(" "), /“a photo” isn’t something a task can be set to/);
  });

  test("a guide's own sentence that starts with a bold Task stays the guide's sentence", () => {
    const markdown = "# Week 3: Words\n\n### Part 1: A section {#pt-1}\n\n**Task:** read the first chapter before the session.\n";
    const read = readPastedWeek({ markdown, weekNumber: 3, stored: null, mint: counter() });
    assert.deepEqual(read.problems, []);
    assert.equal(model.allBlocks(read.blocks).some((block) => block.type === "task"), false);
  });

  test("the week of every other kind still copies out and reads back exactly as it did", () => {
    const blocks = syntheticWeekBlocks();
    const markdown = weekToMarkdown({ weekNumber: 3, title: "How sure are you?", blocks });
    assert.doesNotMatch(markdown, /\*\*(?:Task|Link box|Settings):\*\*/);
    assert.deepEqual(readPastedWeek({ markdown, weekNumber: 3, stored: blocks, mint: counter() }).blocks, blocks);
  });

  test("an edit in place to a reading in the same week keeps both kinds, and their ids, unchanged", () => {
    const blocks = sectionedWeekBlocks();
    const source = blocks[1].blocks[0];
    const body = edit.parseEditBody(
      { base: edit.blockFingerprint(source), fields: { title: "A first made-up piece, renamed" }, reading: "same" },
      "source",
    );
    assert.ok(!("error" in body), JSON.stringify(body));
    const applied = edit.applyBlockEdit(blocks, source.id, body);
    assert.equal(applied.ok, true, applied.error);
    assert.deepEqual(toolSection(applied.blocks), toolSection(blocks));
    assert.equal(applied.blocks[1].blocks[0].title, "A first made-up piece, renamed");
  });

  test("every block the side panel opens, saved back unchanged, changes nothing; a task or link box is not one it opens", () => {
    assert.deepEqual(edit.roundTripProblems(sectionedWeekBlocks()), []);
    assert.equal(edit.isEditableType("task"), false);
    assert.equal(edit.isEditableType("linkBox"), false);
  });

  test("the one save finds nothing dropped from a stored week that holds both", () => {
    const stored = sectionedWeekBlocks();
    assert.equal(edit.readDropsItems(stored, model.sanitizeWeekBlocks(stored)), false);
    assert.equal(edit.weekFingerprint(stored), edit.weekFingerprint(model.sanitizeWeekBlocks(stored)));
  });
});

describe("every reader of a week knows the two kinds", () => {
  const compare = libOf("lib/courses/weekEdit/compare.ts");
  const publicWeek = libOf("lib/courses/weekBlocks/publicWeek.ts");
  const found = libOf("lib/courses/weekBlocks/found.ts");
  const pageModel = libOf("lib/courses/weekEdit/pageModel.ts");

  test("the public view of a week never shows a task or a link box", async () => {
    const json = JSON.stringify((await publicWeek).publicBlockWeek(sectionedWeekBlocks()));
    for (const words of ["Name a pattern", "What did you name it", "Link to your notes", "Somewhere a check went wrong", "tk-s1", "lb-s1"]) {
      assert.ok(!json.includes(words), words);
    }
    // The section's readings still are.
    assert.ok(json.includes("A first made-up piece"));
  });

  test("history says what changed on a task, in words, and an added link box", async () => {
    const before = sectionedWeekBlocks();
    const after = clone(before);
    Object.assign(taskOf(after), { closes: "link", answerWords: null, minutes: 30 });
    toolSection(after).blocks = toolSection(after).blocks.filter((block) => block.type !== "linkBox");
    const result = (await compare).compareWeeks({ title: "W", blocks: before }, { title: "W", blocks: after });
    const changed = result.rows.find((row) => row.blockId === "tk-s1");
    assert.equal(changed.state, "changed");
    assert.equal(changed.place, "Part 3’s task");
    assert.match(changed.fields, /what finishes it, most words and minutes/);
    assert.ok(changed.before.includes("Finished by a link and a short answer of up to 80 words"));
    assert.ok(changed.after.includes("Finished by a link"));
    const removed = result.rows.find((row) => row.blockId === "lb-s1");
    assert.equal(removed.state, "removed");
    assert.deepEqual((await compare).blockLines(toolSection(before).blocks[1]), ["Somewhere a check went wrong", "From the news or a film. Leave a link to it here.", "5 min"]);
  });

  test("the editor's count beside each: people who finished a task, people who left a link", async () => {
    const { countLine } = await pageModel;
    assert.equal(countLine("task", { ticks: 0, answers: 3, sent: 2 }), "2 finished");
    assert.equal(countLine("linkBox", { ticks: 0, answers: 1, sent: 0 }), "1 link");
    assert.equal(countLine("linkBox", { ticks: 0, answers: 4, sent: 0 }), "4 links");
  });

  test("what the paste found names each task and link box in its section", async () => {
    const rows = (await found).foundRows({ title: "W", weekNumber: 3, blocks: sectionedWeekBlocks() }, []);
    const text = JSON.stringify(rows);
    assert.match(text, /a task, “Name a pattern”/);
    assert.match(text, /a link box, “Somewhere a check went wrong”/);
  });

  test("what the paste found says This week is worked out from the sections for a paste with sections and no table; a table, or neither, as before", async () => {
    const { foundRows } = await found;
    const thisWeekRow = (blocks) => foundRows({ title: "W", weekNumber: 3, blocks }, []).find((row) => row.label === "This week");
    const sectioned = sectionedWeekBlocks();
    assert.deepEqual(thisWeekRow(sectioned), { state: "found", label: "This week", detail: "Worked out from 4 sections", indent: false });
    assert.deepEqual(thisWeekRow(sectioned.filter((block) => block.id === "pt-s1")), { state: "found", label: "This week", detail: "Worked out from 1 section", indent: false });
    // A table of its author's own: its own line, as before.
    assert.deepEqual(thisWeekRow(syntheticWeekBlocks()), { state: "found", label: "This week", detail: "3 tasks · In all: About 2 hours · 1 optional, not counted", indent: false });
    // Neither a table nor a section: not in the Markdown, as before.
    assert.deepEqual(thisWeekRow(sectioned.filter((block) => block.type !== "part")), { state: "missing", label: "This week", detail: "Not in the Markdown", indent: false });
  });
});

/** A module under test, loaded once its describe block asks for it. */
function libOf(path) {
  return loadTs(path);
}
