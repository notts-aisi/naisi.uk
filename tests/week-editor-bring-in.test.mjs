/**
 * Bringing a whole week in from a document in the week editor: what a paste
 * makes, read by the one reader a week's words have, fitted to the week as
 * typed, put into the page by "Add these to week N", taken back by Undo and
 * stored only by the editor's Save.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. EACH FIXTURE (`tests/fixtures/bring-in/`, each made by hand in the shape
 *     that program puts on a clipboard, with made-up words): what was pasted
 *     as read, the blocks made with new ids, the things to check and the
 *     problems. Plain Markdown reads as the Weeks tab's paste reads it.
 *  2. A HEADING'S LEVEL DECIDES WHAT THE READER MAKES OF IT, by its place in
 *     the document's own outline.
 *  3. FITTING THE WEEK: each rule (This week left out, a second Why this week
 *     as a text with a heading, a second outcomes left out, the title only
 *     where the week has none, ids already used given others), the blocks
 *     after what the week holds, and Add off while a problem stands.
 *  4. A HOSTILE DOCUMENT, followed from the paste box to the blocks and what
 *     the member's page draws of them; a table too wide, a paste too deep and
 *     too many words, each refused.
 *  5. THE ROUTE: only the course's lead and an admin, a view-as session
 *     refused first, a course of the older combined form refused, the body's
 *     caps said in words, and nothing written.
 *  6. IN THE EDITOR, AS THE INTAKE'S LEAD: Add puts the blocks at the end,
 *     unsaved; Undo puts the page back exactly; Save stores them as a week's
 *     own words, nothing as HTML. Where it is wired.
 *  7. ONE READER: the bring-in module asks the house reader and declares none
 *     of its own; no module of the week editor's, nor the route, imports the
 *     Markdown library, and what the dialog sends to the browser never
 *     reaches the house reader.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { walkSource } from "./lib/functionScan.mjs";
import { walkEachFrom } from "./lib/clientGraph.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { groupDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const FIXTURES = join(ROOT, "tests", "fixtures", "bring-in");
const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");

const w = await makeWeeksTabWorld("__weekEditorBringIn");
const { world, draw, call, courseRoute, loadTs, everything } = w;

const B = await loadTs(join("lib", "courses", "weekEditor", "bringIn.ts"));
const F = await loadTs(join("lib", "courses", "weekEditor", "bringInFit.ts"));
const { BRING_IN_WORDS: W } = await loadTs(join("lib", "courses", "weekEditor", "words", "bringIn.ts"));
const { readPastedWeek } = await loadTs(join("lib", "courses", "weekBlocks", "paste.ts"));
const model = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const P = await loadTs(join("lib", "courses", "weekBlocks", "prose.ts"));
const { WEEK_BLOCK_LIMITS: L } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const store = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const MemberProse = (await loadTs(join("features", "courses", "weekBlocks", "Prose.tsx"))).default;
const ROUTE = await courseRoute("runs", "[runId]", "weeks", "[weekId]", "bring-in");
const SAVE = await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save");
const EDIT = join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]");
const Page = (await loadTs(join(EDIT, "page.tsx"))).default;

/** Ids minted in order, so two reads with the same counter give the same ids. */
function counter() {
  let n = 0;
  return (prefix) => `${prefix}-made${String(++n).padStart(6, "0")}`;
}

const WEEK_ONE = { weekNumber: 1, dayBeforeTime: null };
const html = (name) => ({ html: fixture(name), text: "" });
/** What each block made is, in a line: its kind, its role or title, and what a section holds. */
const shapeOf = (blocks) =>
  blocks.map((b) => [b.type, b.type === "text" ? `${b.role}:${b.heading}` : b.type === "part" ? b.title : "", ...(b.type === "part" ? [b.blocks.map((c) => c.type)] : [])]);
const fit = (read, page = { blocks: [], stored: [], title: "" }) => F.fitBroughtIn({ ...page, titleMax: 120, made: read });

// ---------------------------------------------------------------------------
// 1. Each fixture
// ---------------------------------------------------------------------------

describe("1. each fixture: what was pasted, the blocks made, the things to check, the problems", () => {
  test("a Google Doc: its title, its sections and parts as the house reader makes them; a picture and a link it cannot hold left out and said", () => {
    const read = B.bringInRead(html("google-docs.html"), WEEK_ONE);
    assert.equal(read.source, "googleDocs");
    assert.equal(read.title, "Reading a forecast");
    assert.deepEqual(read.problems, []);
    assert.deepEqual(shapeOf(read.blocks), [
      ["text", "why:Why this week"],
      ["outcomes", ""],
      ["text", "before:Before the session"],
      ["part", "Start with a base rate", ["source", "reflection"]],
      ["part", "A table of numbers", ["table"]],
      ["inTheSession", ""],
      ["text", "section:Where to go next"],
    ]);
    assert.deepEqual(read.checks, ["Left out: 1 picture; 1 link left as words."]);
    // What was pasted, as read: headings at their depth, list items, a table's rows; a link as its words.
    assert.deepEqual(read.pasted.slice(0, 3), [
      { kind: "heading", depth: 1, text: "Reading a forecast" },
      { kind: "heading", depth: 2, text: "Why this week" },
      { kind: "words", text: "A first look at how a made-up forecast is put together, and what moves it." },
    ]);
    assert.ok(read.pasted.some((line) => line.kind === "item" && line.marker === "1." && line.text === "Read: A field guide to base rates, Ada Example, 2024. 15 minutes."));
    assert.ok(read.pasted.some((line) => line.kind === "row" && line.head && line.cells.join("|") === "Year|Count"));
    assert.ok(!JSON.stringify(read.pasted).includes("https://"), "no address on the left");
    // Every id new, each its kind's.
    const ids = model.weekItems(read.blocks).map((item) => item.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.ok(model.isWeekItemId(id), id);
    // What the source still lacks, said by the fitting and naming the block.
    const fitted = fit(read);
    assert.deepEqual(fitted.problems, []);
    assert.deepEqual(fitted.checks, [{ words: "Section 1 has no minutes", blockId: read.blocks[3].blocks[0].id }]);
    assert.equal(fitted.title, "Reading a forecast", "an empty week takes the document's title");
  });

  test("Word: its Title is the week's title line and its headings the sections and parts under it; a comment left out", () => {
    const read = B.bringInRead(html("word.html"), WEEK_ONE);
    assert.equal(read.source, "word");
    assert.equal(read.title, "Sizing a question");
    assert.deepEqual(shapeOf(read.blocks), [
      ["text", "why:Why this week"],
      ["text", "before:Before the session"],
      ["part", "Two short readings", ["source", "source", "reflection"]],
      ["inTheSession", ""],
    ]);
    assert.deepEqual(read.checks, ["Left out: 1 comment."]);
    // Brought into another week, its title line names week 1: the reader's own problem, and nothing to add.
    const elsewhere = B.bringInRead(html("word.html"), { weekNumber: 2, dayBeforeTime: null });
    assert.deepEqual(elsewhere.blocks, []);
    assert.equal(elsewhere.problems[0], W.cannotYet("This is week 1’s Markdown, and you’re loading week 2. Check the week, or change the first line."));
  });

  test("a web page: its top level used for several headings, so no title line; a picture, a quote and a dividing line left out", () => {
    const read = B.bringInRead(html("web-page.html"), WEEK_ONE);
    assert.equal(read.source, "webPage");
    assert.equal(read.title, "");
    assert.deepEqual(shapeOf(read.blocks), [
      ["text", "why:Why this week"],
      ["text", "before:Before the session"],
      ["part", "Find the source", ["source", "reflection"]],
      ["inTheSession", ""],
      ["text", "section:Further notes"],
    ]);
    assert.deepEqual(read.checks, ["Left out: 1 picture; 1 quote left as words; 1 dividing line."]);
  });

  test("a Google Doc in its Title and Subtitle styles: neither is a heading on its clipboard, so both are read as words and the week's title is typed by hand", () => {
    const read = B.bringInRead(html("google-docs-title.html"), WEEK_ONE);
    assert.equal(read.source, "googleDocs");
    assert.equal(read.title, "");
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.checks, [W.severalTopHeadings], "its sections are Heading 1s, so none is the title");
    assert.deepEqual(shapeOf(read.blocks), [["text", "plain:"], ["text", "why:Why this week"], ["text", "before:Before the session"], ["part", "Label three keys", []], ["inTheSession", ""]]);
    assert.deepEqual(
      read.blocks[0].body.map((p) => P.runsText(p.runs)),
      ["Sorting a drawer of keys", "A made-up week about putting things in order"],
    );
    // Into a week that ends in a section, words with no heading of their own keep Add off, in the model's words.
    assert.deepEqual(fit(read, { blocks: sectionedWeekBlocks(), stored: [], title: "" }).problems, [W.cannotYet("Text with no heading of its own after a part belongs inside that part.")]);
    assert.deepEqual(fit(read).problems, []);
  });

  test("plain Markdown reads exactly as the Weeks tab's paste reads it: the same blocks, ids and all, with the same ids minted", () => {
    const markdown = fixture("week.md");
    const read = B.bringInRead({ html: null, text: markdown }, WEEK_ONE, counter());
    const tab = readPastedWeek({ markdown, weekNumber: 1, stored: null, dayBeforeTime: null, mint: counter() });
    assert.equal(read.source, "markdown");
    assert.deepEqual(read.blocks, tab.blocks);
    assert.equal(read.title, tab.title);
    assert.deepEqual(read.checks, tab.checks);
    assert.deepEqual(read.pasted[0], { kind: "words", text: "# Checking a claim" }, "what was pasted, line by line, as typed");
    // A clipboard that brought HTML with nothing in it is read as its plain words.
    assert.deepEqual(B.bringInRead({ html: "   ", text: markdown }, WEEK_ONE, counter()).blocks, tab.blocks);
  });

  test("ids written into a week copied out are never kept: every id is new", () => {
    const markdown = "## Why this week {#tx-kept0000001}\n\nWords.\n";
    const read = B.bringInRead({ html: null, text: markdown }, WEEK_ONE);
    assert.equal(read.blocks.length, 1);
    assert.notEqual(read.blocks[0].id, "tx-kept0000001");
  });
});

// ---------------------------------------------------------------------------
// 2. A heading's level
// ---------------------------------------------------------------------------

describe("2. a heading's level decides what the reader makes of it", () => {
  const wrap = (body) => ({ html: `<meta charset="utf-8">${body}`, text: "" });

  test("under Before the session, a heading one level down is a part, and one at the same level is a section of its own", () => {
    const down = B.bringInRead(wrap("<h2>Why this week</h2><p>Why.</p><h2>Before the session</h2><h3>Reading</h3><p>Words to read.</p>"), WEEK_ONE);
    assert.deepEqual(shapeOf(down.blocks), [["text", "why:Why this week"], ["text", "before:Before the session"], ["part", "Reading", []]]);
    const same = B.bringInRead(wrap("<h2>Why this week</h2><p>Why.</p><h2>Before the session</h2><h2>Reading</h2><p>Words to read.</p>"), WEEK_ONE);
    assert.deepEqual(shapeOf(same.blocks), [["text", "why:Why this week"], ["text", "before:Before the session"], ["text", "section:Reading"]]);
  });

  test("the outline: a title only from a first Title or Heading 1 that is the only top heading with a deeper heading under it; otherwise the top level is the sections", () => {
    const outline = (levels) => {
      const { depths, titled, severalAtTop } = B.outlineOf(levels);
      return { depths: Object.fromEntries(depths), titled, severalAtTop };
    };
    assert.deepEqual(outline([1, 2, 2, 3]), { depths: { 1: 1, 2: 2, 3: 3 }, titled: true, severalAtTop: false });
    assert.deepEqual(outline([0, 1, 1, 2]), { depths: { 0: 1, 1: 2, 2: 3 }, titled: true, severalAtTop: false }, "Word's Title above its headings");
    assert.deepEqual(outline([1, 3, 3]), { depths: { 1: 1, 3: 2 }, titled: true, severalAtTop: false }, "a level skipped is closed up");
    assert.deepEqual(outline([1, 1, 2]), { depths: { 1: 2, 2: 3 }, titled: false, severalAtTop: true });
    assert.deepEqual(outline([1, 2, 2, 1]), { depths: { 1: 1, 2: 2 }, titled: true, severalAtTop: false }, "a second top heading with nothing under it leaves the first the title");
    assert.deepEqual(outline([1, 2, 1, 2]), { depths: { 1: 2, 2: 3 }, titled: false, severalAtTop: true }, "two top headings each with a deeper one under it give no title");
    assert.deepEqual(outline([2, 1, 2]), { depths: { 1: 2, 2: 3 }, titled: false, severalAtTop: false }, "a top level that is not the first heading is no title");
    assert.deepEqual(outline([1]), { depths: { 1: 2 }, titled: false, severalAtTop: false }, "a lone heading with nothing deeper is a section");
    assert.deepEqual(outline([2, 3, 3]), { depths: { 2: 2, 3: 3 }, titled: false, severalAtTop: false }, "a lone Heading 2 over its parts stays a section");
    assert.deepEqual(outline([3, 4, 4]), { depths: { 3: 2, 4: 3 }, titled: false, severalAtTop: false });
    assert.deepEqual(outline([3, 3]), { depths: { 3: 2 }, titled: false, severalAtTop: false });
    assert.deepEqual(outline([]), { depths: {}, titled: false, severalAtTop: false });
  });

  test("one section pasted with its parts into a week with no title: no title is set, and it is one section with its parts", () => {
    const read = B.bringInRead(
      wrap("<h2>Before the session</h2><p>Two short pieces.</p><h3>Counting the jars</h3><p>Words to read.</p><h3>Weighing the jars</h3><p>More words.</p>"),
      WEEK_ONE,
    );
    assert.equal(read.title, "");
    assert.deepEqual(read.problems, []);
    assert.deepEqual(shapeOf(read.blocks), [["text", "before:Before the session"], ["part", "Counting the jars", []], ["part", "Weighing the jars", []]]);
    assert.ok(!read.checks.includes(W.severalTopHeadings));
    const fitted = fit(read);
    assert.equal(fitted.title, "", "the week keeps no title");
    assert.ok(!fitted.checks.some((check) => /title/.test(check.words)), "nothing about a title is said");
    assert.deepEqual(read.pasted[0], { kind: "heading", depth: 2, text: "Before the session" });
  });

  test("a document with a title over its sections: the title is set where the week has none, and the notice says so", () => {
    const read = B.bringInRead(
      wrap("<h1>Counting jars of buttons</h1><h2>Why this week</h2><p>Why.</p><h2>Before the session</h2><h3>A first count</h3><p>Words.</p><h2>In the session</h2><p>Together.</p>"),
      WEEK_ONE,
    );
    assert.equal(read.title, "Counting jars of buttons");
    assert.deepEqual(shapeOf(read.blocks), [["text", "why:Why this week"], ["text", "before:Before the session"], ["part", "A first count", []], ["inTheSession", ""]]);
    assert.ok(!read.checks.includes(W.severalTopHeadings));
    assert.equal(fit(read).title, "Counting jars of buttons");
    assert.equal(W.titleSet("Counting jars of buttons"), "The week’s title is now “Counting jars of buttons”, from the document.");
  });

  test("two top headings: no title is taken, that is a thing to check, and the top headings are the sections, never pushed down to parts", () => {
    const read = B.bringInRead(
      wrap("<h1>Before the session</h1><p>Words.</p><h2>Counting the buttons</h2><p>Words to read.</p><h1>In the session</h1><p>Together.</p>"),
      WEEK_ONE,
    );
    assert.equal(read.title, "");
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.checks, [W.severalTopHeadings]);
    assert.equal(W.severalTopHeadings, "The document has more than one top heading, so none was taken as the week’s title.");
    assert.deepEqual(shapeOf(read.blocks), [["text", "before:Before the session"], ["part", "Counting the buttons", []], ["inTheSession", ""]]);
    assert.deepEqual(read.pasted.filter((line) => line.kind === "heading").map((line) => line.depth), [2, 3, 2]);
    assert.equal(fit(read).title, "", "the week keeps no title");
    // A Google Doc whose every section is a Heading 1: the same.
    const every = B.bringInRead(wrap("<h1>Why this week</h1><p>Why.</p><h1>In the session</h1><p>Together.</p>"), WEEK_ONE);
    assert.equal(every.title, "");
    assert.deepEqual(shapeOf(every.blocks), [["text", "why:Why this week"], ["inTheSession", ""]]);
    assert.deepEqual(every.checks, [W.severalTopHeadings]);
  });

  test("a title over three sections with their parts, then one more top heading with nothing under it: the title is taken, the sections and parts keep their depths, and that heading is a fourth section, said as a thing to check", () => {
    const read = B.bringInRead(
      wrap(
        "<h1>Folding paper boats</h1>" +
          "<h2>Why this week</h2><p>Why.</p><h3>Part 1: A square sheet</h3><p>Words.</p>" +
          "<h2>Before the session</h2><p>Two folds.</p><h3>Part 2: The first crease</h3><p>Words to read.</p><h3>Part 3: The hull</h3><p>More words.</p>" +
          "<h2>In the session</h2><p>Together.</p><h3>Part 4: Floating them</h3><p>In a tray of water.</p>" +
          "<h1>Notes</h1><p>Spare paper is in the cupboard.</p>",
      ),
      WEEK_ONE,
    );
    assert.equal(read.title, "Folding paper boats");
    assert.deepEqual(read.problems, []);
    assert.deepEqual(shapeOf(read.blocks), [
      ["text", "why:Why this week"],
      ["part", "A square sheet", []],
      ["text", "before:Before the session"],
      ["part", "The first crease", []],
      ["part", "The hull", []],
      ["inTheSession", ""],
      ["part", "Floating them", []],
      ["text", "section:Notes"],
    ]);
    assert.deepEqual(read.pasted.filter((line) => line.kind === "heading").map((line) => line.depth), [1, 2, 3, 2, 3, 3, 2, 3, 2]);
    assert.ok(read.checks.includes(W.topHeadingAsSection("Notes")));
    assert.ok(!read.checks.includes(W.severalTopHeadings));
    assert.equal(W.topHeadingAsSection("Notes"), "“Notes” was a top heading in the document. It was read as a section.");
    assert.deepEqual(B.outlineOf([1, 2, 3, 2, 3, 3, 2, 3, 1]).asSections, [8]);
    assert.equal(fit(read).title, "Folding paper boats");
  });

  test("a top heading the reader takes as one of a week's own parts is never the title, even as the only top heading with deeper ones under it", () => {
    const read = B.bringInRead(
      wrap("<h1>Before the session</h1><p>A pair of things to read.</p><h2>Part 1: Counting the corks</h2><p>Words to read.</p><h1>Odds and ends</h1><p>A spare line.</p>"),
      WEEK_ONE,
    );
    assert.equal(read.title, "");
    assert.deepEqual(read.problems, []);
    assert.equal(read.checks[0], W.severalTopHeadings);
    assert.ok(!read.checks.includes(W.topHeadingAsSection("Odds and ends")), "a top heading is said as read as a section only beside a title");
    assert.deepEqual(shapeOf(read.blocks), [["text", "before:Before the session"], ["part", "Counting the corks", []], ["text", "section:Odds and ends"]]);
    assert.deepEqual(read.pasted.filter((line) => line.kind === "heading").map((line) => line.depth), [2, 3, 2]);
    // The words make the difference: by its levels alone the same outline gives a title.
    assert.equal(B.outlineOf([1, 2, 1], [true, false, false]).titled, false);
    assert.equal(B.outlineOf([1, 2, 1]).titled, true);
    assert.equal(fit(read).title, "", "the week keeps no title");
  });

  test("a first top heading the reader knows as a part by its pattern (Part 1: …) is never the title, and is brought in as the part it is", () => {
    const read = B.bringInRead(
      wrap("<h1>Part 1: Stacking the crates</h1><p>Words.</p><h2>Counting the slats</h2><p>Words to read.</p><h2>Nailing the corners</h2><p>More words.</p>"),
      WEEK_ONE,
    );
    assert.equal(read.title, "");
    assert.deepEqual(read.problems, []);
    assert.equal(read.blocks.length, 1);
    assert.equal(read.blocks[0].type, "part");
    assert.equal(read.blocks[0].title, "Stacking the crates");
    assert.deepEqual(read.pasted.filter((line) => line.kind === "heading").map((line) => line.depth), [2, 3, 3]);
    // By its levels alone the same outline gives a title; the part's own pattern makes the difference.
    assert.equal(B.outlineOf([1, 2, 2]).titled, true);
    assert.equal(fit(read).title, "", "the week keeps no title");
  });

  test("two top headings that each have a deeper heading under them: no title, both are sections with their parts, and the sentence about more than one top heading", () => {
    const read = B.bringInRead(
      wrap("<h1>Before the session</h1><p>Words.</p><h2>Part 1: Sorting the pebbles</h2><p>Words to read.</p><h1>In the session</h1><p>Together.</p><h2>Part 2: Weighing the pebbles</h2><p>On the scales.</p>"),
      WEEK_ONE,
    );
    assert.equal(read.title, "");
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.checks, [W.severalTopHeadings]);
    assert.deepEqual(shapeOf(read.blocks), [["text", "before:Before the session"], ["part", "Sorting the pebbles", []], ["inTheSession", ""], ["part", "Weighing the pebbles", []]]);
    assert.deepEqual(read.pasted.filter((line) => line.kind === "heading").map((line) => line.depth), [2, 3, 2, 3]);
    assert.deepEqual(B.outlineOf([1, 2, 1, 2]).asSections, []);
    assert.equal(fit(read).title, "", "the week keeps no title");
  });

  test("a document that starts at the third level: no title, its top headings are the sections and the next level its parts", () => {
    const read = B.bringInRead(wrap("<h3>Before the session</h3><p>Words.</p><h4>Sorting the shells</h4><p>Words to read.</p>"), WEEK_ONE);
    assert.equal(read.title, "");
    assert.deepEqual(read.problems, []);
    assert.deepEqual(shapeOf(read.blocks), [["text", "before:Before the session"], ["part", "Sorting the shells", []]]);
    const sections = B.bringInRead(wrap("<h3>Why this week</h3><p>Why.</p><h3>In the session</h3><p>Together.</p>"), WEEK_ONE);
    assert.equal(sections.title, "");
    assert.deepEqual(shapeOf(sections.blocks), [["text", "why:Why this week"], ["inTheSession", ""]]);
    assert.deepEqual(sections.checks, [], "several headings only at a level that could never give a title say nothing");
  });

  test("a subtitle style is never a section: its words are read as words, under the title", () => {
    const word = wrap(
      '<p class=MsoTitle>Sorting the shells</p><p class=MsoSubtitle>A short week on sorting things</p><h1>Why this week</h1><p class=MsoNormal>Why.</p><h1>In the session</h1><p class=MsoNormal>Together.</p>',
    );
    const read = B.bringInRead(word, WEEK_ONE);
    assert.equal(read.title, "Sorting the shells");
    assert.deepEqual(read.problems, []);
    assert.deepEqual(shapeOf(read.blocks), [["text", "plain:"], ["text", "why:Why this week"], ["inTheSession", ""]]);
    assert.deepEqual(read.blocks[0].body, [{ type: "p", runs: [{ text: "A short week on sorting things" }] }]);
    assert.deepEqual(read.pasted.slice(0, 2), [
      { kind: "heading", depth: 1, text: "Sorting the shells" },
      { kind: "words", text: "A short week on sorting things" },
    ]);
    // Without a Title, a subtitle above sections is words too, and never the title.
    const alone = B.bringInRead(wrap('<p class=MsoSubtitle>A short week</p><h1>Why this week</h1><p>Why.</p><h1>In the session</h1><p>Together.</p>'), WEEK_ONE);
    assert.equal(alone.title, "");
    assert.deepEqual(shapeOf(alone.blocks), [["text", "plain:"], ["text", "why:Why this week"], ["inTheSession", ""]]);
  });

  test("words in a heading that Markdown would read as marks stay words", () => {
    const read = B.bringInRead(wrap("<h2>Why this week {#tx-made0000001}</h2><p>**Not bold** and # not a heading.</p><h2>In the session</h2><p>Together.</p>"), WEEK_ONE);
    assert.deepEqual(read.problems, []);
    assert.equal(read.blocks[0].heading, "Why this week {#tx-made0000001}");
    assert.equal(read.blocks[0].role, "section", "its words are not the heading Why this week");
    assert.notEqual(read.blocks[0].id, "tx-made0000001");
    assert.deepEqual(read.blocks[0].body, [{ type: "p", runs: [{ text: "**Not bold** and # not a heading." }] }]);
  });
});

// ---------------------------------------------------------------------------
// 3. Fitting the week
// ---------------------------------------------------------------------------

const text = (id, role, heading, words) => ({ id, type: "text", role, heading, time: "", body: [{ type: "p", runs: [{ text: words }] }] });

describe("3. fitting the week: nothing replaced, what only the document causes resolved and said, Add off while a problem stands", () => {
  test("the blocks go after everything the week holds, the week's own untouched", () => {
    const page = sectionedWeekBlocks();
    const read = B.bringInRead(html("web-page.html"), WEEK_ONE);
    const fitted = fit(read, { blocks: page, stored: page, title: "A week" });
    assert.equal(fitted.blocks.length, page.length + read.blocks.length);
    page.forEach((block, i) => assert.equal(fitted.blocks[i], block, "the very block, where it was"));
    assert.deepEqual(fitted.added, fitted.blocks.slice(page.length).map((b) => b.id));
  });

  test("a This week table is left out, and said first", () => {
    const markdown = [
      "## This week",
      "",
      "| Do this | Time | When |",
      "| --- | --- | --- |",
      "| Part 1 below | About 20 minutes | Before session 1 |",
      "",
      "## Before the session",
      "",
      "### Part 1: Read (about 20 minutes)",
      "",
      "Words.",
    ].join("\n");
    const read = B.bringInRead({ html: null, text: markdown }, WEEK_ONE);
    assert.ok(read.blocks.some((b) => b.type === "thisWeek"), "the reader made one");
    const fitted = fit(read);
    assert.ok(!fitted.blocks.some((b) => b.type === "thisWeek"));
    assert.deepEqual(fitted.checks[0], { words: W.thisWeekLeftOut, blockId: null });
    assert.deepEqual(fitted.problems, []);
  });

  test("a second Why this week is a text with a heading, its words kept, said with the block; a second After this week you can is left out", () => {
    const read = B.bringInRead(html("google-docs.html"), WEEK_ONE);
    const why = text("tx-pagewhy001", "why", "Why this week", "The week's own why.");
    const outcomes = { id: "oc-pageout001", type: "outcomes", heading: "After this week you can", items: ["Do one thing."] };
    const page = [why, outcomes];
    assert.deepEqual(model.sanitizeWeekBlocks(page), page, "a week the reader keeps");
    const fitted = fit(read, { blocks: page, stored: [], title: "" });
    const made = fitted.blocks.slice(page.length);
    assert.equal(made[0].role, "section");
    assert.equal(made[0].heading, "Why this week");
    assert.deepEqual(made[0].body, read.blocks[0].body);
    assert.ok(fitted.checks.some((c) => c.words === W.secondWhy && c.blockId === made[0].id));
    assert.ok(!made.some((b) => b.type === "outcomes"));
    assert.ok(fitted.checks.some((c) => c.words === W.secondOutcomes && c.blockId === null));
    assert.deepEqual(fitted.problems, []);
  });

  test("the title: set where the week has none, kept and said where it has one, refused where it is longer than a title holds", () => {
    const read = B.bringInRead(html("google-docs.html"), WEEK_ONE);
    assert.equal(fit(read).title, "Reading a forecast");
    const kept = fit(read, { blocks: [], stored: [], title: "The week's own title" });
    assert.equal(kept.title, "The week's own title");
    assert.deepEqual(kept.checks[0], { words: W.titleLeftOut("Reading a forecast"), blockId: null });
    assert.equal(fit(read, { blocks: [], stored: [], title: "Reading a forecast" }).checks.some((c) => c.words.startsWith("The document")), false, "the same title says nothing");
    const long = F.fitBroughtIn({ blocks: [], stored: [], title: "", titleMax: 10, made: read });
    assert.deepEqual(long.problems, [W.cannotYet("The title is 18 characters; the most is 10.")]);
  });

  test("an id the week as typed or as stored already uses is given another, with everything inside its block", () => {
    const read = B.bringInRead(html("google-docs.html"), WEEK_ONE);
    const part = read.blocks[3];
    const clash = { ...part, title: "The week's own part", blocks: [] };
    const fromStore = text(read.blocks[0].id, "section", "Taken out, not saved", "Words.");
    const fitted = fit(read, { blocks: [clash], stored: [fromStore], title: "" });
    const ids = model.weekItems(fitted.blocks).map((item) => item.id);
    assert.equal(new Set(ids).size, ids.length, "no id twice");
    assert.ok(!ids.includes(fromStore.id), "nor one the stored week has");
    const moved = fitted.blocks.find((b) => b.type === "part" && b.title === "Start with a base rate");
    assert.notEqual(moved.id, part.id);
    assert.notEqual(moved.blocks[0].id, part.blocks[0].id, "everything inside it too");
    assert.deepEqual(model.weekBlocksProblems(fitted.blocks), []);
  });

  test("Add is off while a problem stands: past the blocks a week holds, a text with no heading after a section, the reader's own", () => {
    const read = B.bringInRead(html("google-docs.html"), WEEK_ONE);
    const many = Array.from({ length: L.maxWeekBlocks - 2 }, (_, i) => text(`tx-filler${String(i).padStart(4, "0")}`, "section", `Filler ${i}`, "Words."));
    const full = fit(read, { blocks: many, stored: [], title: "" });
    assert.deepEqual(full.problems, [W.wouldPass(W.limitBlocks, W.blocksWords(many.length + read.blocks.length, L.maxWeekBlocks))]);
    // A paste whose first words come before any heading, brought into a week that ends in a section.
    const words = B.bringInRead({ html: '<meta charset="utf-8"><p>Opening words.</p><h2>In the session</h2><p>Together.</p>', text: "" }, WEEK_ONE);
    const after = fit(words, { blocks: sectionedWeekBlocks(), stored: [], title: "" });
    assert.deepEqual(after.problems, [W.cannotYet("Text with no heading of its own after a part belongs inside that part.")]);
    // A problem the week as typed already has is the week's, not the document's.
    assert.deepEqual(fit(words, { blocks: [...sectionedWeekBlocks(), text("tx-plainafter", "plain", "", "Mine.")], stored: [], title: "" }).problems, []);
  });
});

// ---------------------------------------------------------------------------
// 4. A hostile document
// ---------------------------------------------------------------------------

/** The elements the member's renderer draws a week's words as. */
const DRAWN = new Set(["p", "ul", "ol", "li", "strong", "em", "a", "div", "table", "thead", "tbody", "tr", "th", "td", "pre", "code"]);
const WEEK_KEYS = new Set(["type", "runs", "text", "lang", "items", "header", "rows", "cells", "bold", "italic", "href"]);

/** Every prose field of some blocks: a list of paragraphs, wherever it sits. */
function prosesIn(node, out = []) {
  if (Array.isArray(node)) {
    if (node.length > 0 && node.every((p) => p && typeof p === "object" && ["p", "ul", "ol", "table", "code"].includes(p.type) && !("id" in p))) out.push(node);
    else node.forEach((each) => prosesIn(each, out));
  } else if (node && typeof node === "object") for (const value of Object.values(node)) prosesIn(value, out);
  return out;
}

/**
 * What would make some blocks not a week's typed words (none when they are):
 * the reader of weeks keeps them exactly, every prose's keys are a week's own
 * and every address one the reader keeps, no string anywhere holds markup as
 * markup, and drawn by the member's renderer every prose is text (no element
 * but a week's own, nothing that runs or loads).
 */
function weekBlocksWordsProblems(blocks) {
  const problems = [];
  if (JSON.stringify(model.sanitizeWeekBlocks(blocks)) !== JSON.stringify(blocks)) problems.push("the reader of weeks does not keep these blocks exactly");
  for (const prose of prosesIn(blocks)) {
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object") return;
      for (const [key, value] of Object.entries(node)) {
        if (!WEEK_KEYS.has(key)) problems.push(`a key that is not a week's words': ${key}`);
        if (key === "href" && P.safeLinkUrl(value) !== value) problems.push(`an address the reader of weeks does not keep: ${value}`);
        walk(value);
      }
    };
    walk(prose);
    const drawn = renderToStaticMarkup(createElement(MemberProse, { prose }));
    for (const [tag, name, attrs] of drawn.matchAll(/<([a-z][a-z0-9]*)([^>]*)>/gi)) {
      if (!DRAWN.has(name.toLowerCase())) problems.push(`drawn as <${name}>`);
      if (/\son[a-z]+\s*=|\ssrc\s*=|javascript:/i.test(attrs)) problems.push(`drawn with something that runs or loads: ${tag}`);
    }
  }
  const strings = [];
  const each = (node) => (Array.isArray(node) ? node.forEach(each) : node && typeof node === "object" ? Object.values(node).forEach(each) : typeof node === "string" && strings.push(node));
  each(blocks);
  for (const s of strings) if (/<\/?(?:script|img|iframe|svg|style|a|p|b)[\s>/]/i.test(s) && !s.startsWith("Markup typed as words")) problems.push(`markup in a string: ${s.slice(0, 80)}`);
  return problems;
}

describe("4. a hostile document, from the paste box to the blocks and what is drawn", () => {
  test("a script, an event attribute, a script or data address and a picture's address: none reaches what is made, what is shown, or what is drawn", () => {
    const read = B.bringInRead(html("hostile.html"), WEEK_ONE);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.checks, ["Left out: 2 pictures; 1 drawing; 1 video or embed; 3 links left as words."]);
    const all = JSON.stringify({ blocks: read.blocks, pasted: read.pasted });
    for (const bad of ["<script", "alert(1)", "alert(2)", "alert(3)", "javascript", "data:text", "onerror=alert(6)", "track.png", "example.com/frame", "taken", "Never words", "drawn"]) {
      assert.ok(!all.includes(bad), `${bad} reached what is made`);
    }
    // Markup typed as words stays words, escaped once for the reader and read back as typed.
    assert.ok(all.includes("Markup typed as words: <img src=x onerror=alert(8)> stays words."));
    const hrefs = P.proseLines(prosesIn(read.blocks).flat()).flat().filter((run) => run.href).map((run) => run.href);
    assert.deepEqual(hrefs, ["https://example.org/fine"], "the one link kept");
    assert.deepEqual(weekBlocksWordsProblems(read.blocks), []);
    // Every fixture's blocks hold the same property.
    for (const name of ["google-docs.html", "word.html", "web-page.html"]) assert.deepEqual(weekBlocksWordsProblems(B.bringInRead(html(name), WEEK_ONE).blocks), [], name);
    // The red case: markup as markup, a key that is not a week's, and an address the reader refuses are each found.
    const bad = structuredClone(read.blocks);
    bad[0].body[0].runs[0].href = "javascript:alert(1)";
    assert.match(weekBlocksWordsProblems(bad).join(" "), /an address the reader of weeks does not keep|does not keep these blocks/);
    const marked = structuredClone(read.blocks);
    marked[0].body[0].html = "<b>x</b>";
    assert.match(weekBlocksWordsProblems(marked).join(" "), /not a week's words|does not keep these blocks/);
  });

  test("a paste whose Markdown would pass the plain words' cap is refused before the reader reads it, and nothing of it is answered", () => {
    // Empty-worded headings: each passes every bound of the clipboard's walk, which counts words, not headings.
    const many = `<meta charset="utf-8">${"<h2>xy</h2>".repeat(40_000)}`;
    assert.ok(many.length < B.MAX_BRING_IN_HTML);
    assert.ok(B.piecesToMarkdown(Array.from({ length: 40_000 }, () => ({ heading: "xy", level: 2, prose: [] }))).length > B.MAX_BRING_IN_TEXT);
    const read = B.bringInRead({ html: many, text: "" }, WEEK_ONE);
    assert.deepEqual(read, { source: "webPage", pasted: [], title: "", blocks: [], checks: [], problems: [W.cannotYet(W.madeTooLong(B.MAX_BRING_IN_TEXT))] });
    assert.equal(W.cannotYet(W.madeTooLong(200_000)), "It can’t be added yet: written as a week it would be more than 200,000 characters, the most a paste reads.");
  });

  test("a table wider than a week's, a paste built too deep, and more words under one heading than a text holds: each refused in words, nothing made", () => {
    const wide = `<meta charset="utf-8"><h2>In the session</h2><table><tr>${"<td>x</td>".repeat(L.maxProseTableColumns + 1)}</tr></table>`;
    assert.deepEqual(B.bringInRead({ html: wide, text: "" }, WEEK_ONE), {
      source: "webPage",
      pasted: [],
      title: "",
      blocks: [],
      checks: [],
      problems: [W.cannotYet(W.tableColumns(L.maxProseTableColumns + 1, L.maxProseTableColumns))],
    });
    const spans = `<meta charset="utf-8"><table><tr><td colspan="100000000">x</td></tr></table>`;
    assert.deepEqual(B.bringInRead({ html: spans, text: "" }, WEEK_ONE).problems, [W.cannotYet(W.tableColumns(L.maxProseTableColumns + 1, L.maxProseTableColumns))]);
    const deep = `<meta charset="utf-8">${"<div>".repeat(2000)}words${"</div>".repeat(2000)}`;
    assert.deepEqual(B.bringInRead({ html: deep, text: "" }, WEEK_ONE).problems, [W.cannotYet(W.tooDeep)]);
    const long = `<meta charset="utf-8"><h2>In the session</h2><p>${"word ".repeat(2500)}</p>`;
    assert.deepEqual(B.bringInRead({ html: long, text: "" }, WEEK_ONE).problems, [W.cannotYet(W.underOneHeading(L.proseChars))]);
  });
});

// ---------------------------------------------------------------------------
// 5. The route
// ---------------------------------------------------------------------------

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };
const WEEK_TITLE = "A made-up week";
const ANSWER_KEYS = ["blocks", "checks", "pasted", "problems", "source", "title"];

function editorSeed() {
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  seed["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  seed["users/fern"] = account("fern", "Fern Adler");
  seed["users/mo"] = account("mo", "Mo Lindgren");
  seed[`courseGroups/${SPRING_GROUP}`] = groupDoc({
    runId: SPRING,
    name: "Spring Tuesdays",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 120, location: "Room S1", meetingUrl: null, notes: "" },
  });
  seed[`courseEnrolments/${SPRING}__mo`] = {
    runId: SPRING,
    courseId: COURSE.agi,
    uid: "mo",
    groupId: SPRING_GROUP,
    status: "active",
    role: "learner",
    selfEnrolled: false,
    applicationId: null,
    joinedWeekNumber: 1,
    allocatedEmailAt: null,
    attendance: {},
    createdAt: NOW,
    updatedAt: NOW,
  };
  seed[W1] = { ...syntheticWeekDoc({ weekNumber: 1, published: false }), title: WEEK_TITLE, blocks: sectionedWeekBlocks() };
  return seed;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(editorSeed());
  world.viewAs = false;
});

const bringIn = (who, body, options = {}) => call(who, ROUTE.POST, AT, { body, course: true, ...options });

describe("5. the route: the course's lead and an admin only, a view-as session refused first, nothing written", () => {
  test("every reader the editor's other routes are asked as", async () => {
    const before = everything();
    const refused = [
      ["nobody", "a member on nothing"],
      ["mo", "somebody with a place on the course"],
      ["fern", "a facilitator of the course's group"],
      ["lloyd", "a reviewer"],
      ["claudia", "the lead of another course"],
      ["chloe", "a member placed on another course"],
      ["rahul", "a facilitator on another course"],
      ["nadia", "committee the Students' Union recognises"],
      ["drew", "a course drafter"],
    ];
    assert.equal((await bringIn(null, html("google-docs.html"))).status, 401, "signed out");
    for (const [who, whom] of refused) {
      const answer = await bringIn(who, html("google-docs.html"));
      assert.equal(answer.status, 403, whom);
      assert.deepEqual(Object.keys(answer.body), ["error"], `${whom}: nothing but the refusal`);
    }
    for (const who of ["tess", "zach"]) {
      const answer = await bringIn(who, html("google-docs.html"));
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body).slice(0, 200)}`);
      assert.deepEqual(Object.keys(answer.body).sort(), ANSWER_KEYS, `${who}: the keys it answers, and no more`);
      assert.deepEqual(shapeOf(answer.body.blocks), shapeOf(B.bringInRead(html("google-docs.html"), WEEK_ONE).blocks));
      assert.deepEqual(answer.body.checks, ["Left out: 1 picture; 1 link left as words."]);
    }
    const viewing = await bringIn("zach", html("google-docs.html"), { viewAs: true });
    assert.equal(viewing.status, 403, "a view-as session");
    assert.notEqual(viewing.body.error, "Forbidden", "in its own sentence");
    assert.equal(everything(), before, "nothing written for anybody");
  });

  test("a course of the older combined form is refused, for an admin and its lead, before the body is read, in the gate's own word", async () => {
    const before = everything();
    for (const who of ["zach", "claudia"]) {
      for (const body of [html("google-docs.html"), "not a body"]) {
        const answer = await call(who, ROUTE.POST, { runId: RUN.agi, weekId: "w03" }, { body, course: true });
        assert.equal(answer.status, 403, who);
        assert.deepEqual(answer.body, { error: "Forbidden" });
      }
    }
    assert.equal(everything(), before);
  });

  test("the body: its caps said in words, an empty paste said, and only then the week read", async () => {
    const tooLong = { html: "x".repeat(B.MAX_BRING_IN_HTML + 1), text: "" };
    assert.deepEqual((await bringIn("tess", tooLong)).body, { error: W.tooLong(B.MAX_BRING_IN_HTML + 1, B.MAX_BRING_IN_HTML) });
    const textTooLong = { html: null, text: "x".repeat(B.MAX_BRING_IN_TEXT + 1) };
    assert.deepEqual((await bringIn("tess", textTooLong)).body, { error: W.textTooLong(B.MAX_BRING_IN_TEXT + 1, B.MAX_BRING_IN_TEXT) });
    // The plain words are held to their cap only when they are what is read: beside HTML they are not read.
    const besideHtml = await bringIn("tess", { html: fixture("web-page.html"), text: "x".repeat(B.MAX_BRING_IN_TEXT + 1) });
    assert.equal(besideHtml.status, 200);
    assert.deepEqual(besideHtml.body.problems, []);
    // A body past both caps together is said without a count, which would not be the paste's.
    const whole = await bringIn("tess", { html: "x".repeat(B.MAX_BRING_IN_HTML), text: "x".repeat(B.MAX_BRING_IN_TEXT + 20_000) });
    assert.equal(whole.status, 400);
    assert.deepEqual(whole.body, { error: W.sentTooLong });
    for (const body of [{ html: null, text: "  " }, { html: 3, text: "" }, "not JSON", {}]) {
      const answer = await bringIn("tess", body);
      assert.equal(answer.status, 400, JSON.stringify(body));
      assert.deepEqual(answer.body, { error: W.emptyPaste });
    }
    assert.equal((await call("tess", ROUTE.POST, { runId: SPRING, weekId: "w59" }, { body: html("word.html"), course: true })).status, 404, "a week not in the plan");
  });
});

// ---------------------------------------------------------------------------
// 6. In the editor, as the intake's lead
// ---------------------------------------------------------------------------

async function openAs(who) {
  const page = await draw(who, Page, AT);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return { state: store.openEditor(page.element.props.data.stored), data: page.element.props.data };
}

/** A change the page hands the store (`ToolProps.replaceBlocks`, as `WeekEditor.tsx` dispatches it): the blocks with the block chosen, then the title where one is given. */
function apply(state, change) {
  let next = store.editorReducer(state, { type: "replaceBlocks", blocks: change.blocks, select: change.select });
  if (change.title !== undefined) next = store.editorReducer(next, { type: "setTitle", title: change.title });
  return next;
}

/** "Add these to week N", as the page does it (`addFitted`): the week after it, and the notice it leaves. */
function add(state, fitted, checks = []) {
  const { change, notice } = F.addFitted(state, fitted, checks);
  return { state: apply(state, change), notice };
}

describe("6. in the editor, as the intake's lead: Add, Undo, Save", () => {
  test("Add puts the blocks at the end, chosen, unsaved; Undo puts the page back exactly; Save stores them as a week's own words", async () => {
    for (const who of ["tess", "zach"]) {
      w.reset(editorSeed());
      const { state, data } = await openAs(who);
      const answer = await bringIn(who, html("google-docs.html"));
      const fitted = F.fitBroughtIn({ blocks: state.blocks, stored: data.stored.blocks, title: state.title, titleMax: data.limits.weekTitle, made: answer.body });
      assert.deepEqual(fitted.problems, []);
      assert.equal(fitted.title, WEEK_TITLE, "the week keeps its own title");
      // A block chosen before Add, which Undo puts back.
      const was = store.editorReducer(state, { type: "select", id: state.blocks[0].id });
      assert.equal(was.selected, state.blocks[0].id);
      const { state: added, notice } = add(was, fitted);
      assert.deepEqual(added.blocks.map((b) => b.id), [...was.blocks.map((b) => b.id), ...fitted.added]);
      assert.equal(added.selected, fitted.added[0]);
      assert.equal(added.title, was.title);
      assert.equal(added.unsaved, true, "nothing stored by Add");
      assert.equal(notice.titleSet, null, "a week with a title keeps it, and the notice says nothing of one");
      assert.equal(F.noticeStanding(notice, added), notice, "the notice stands on the week Add left");
      assert.deepEqual(world.db.read(W1).blocks, sectionedWeekBlocks(), "nothing stored by Add");
      // Undo: the page as it was, in the page only, its chosen block included.
      const undone = apply(added, F.undoAdded(notice, added));
      assert.deepEqual(undone.blocks, was.blocks);
      assert.equal(undone.blocks[0], was.blocks[0], "the very blocks");
      assert.equal(undone.title, was.title);
      assert.equal(undone.selected, was.selected, "the block chosen before Add is chosen again");
      assert.equal(undone.unsaved, false);
      // Add again, then Save.
      const { state: again } = add(undone, fitted);
      const built = store.saveBodyOf(again);
      assert.ok(built.ok, JSON.stringify(built));
      const saved = await call(who, SAVE.PUT, AT, { body: built.body, course: true });
      assert.equal(saved.status, 200, `${who}: ${JSON.stringify(saved.body).slice(0, 300)}`);
      const stored = world.db.read(W1).blocks;
      assert.deepEqual(stored.slice(sectionedWeekBlocks().length).map((b) => b.type), ["text", "outcomes", "text", "part", "part", "inTheSession", "text"]);
      assert.deepEqual(weekBlocksWordsProblems(stored), [], `${who}: stored as a week's own words`);
      assert.ok(!JSON.stringify(stored).includes("<"), `${who}: no markup stored`);
    }
  });

  test("a hostile document, added and saved: none of it is stored, and the one link is", async () => {
    const { state, data } = await openAs("tess");
    const answer = await bringIn("tess", html("hostile.html"));
    const fitted = F.fitBroughtIn({ blocks: state.blocks, stored: data.stored.blocks, title: state.title, titleMax: data.limits.weekTitle, made: answer.body });
    const built = store.saveBodyOf(add(state, fitted).state);
    assert.equal((await call("tess", SAVE.PUT, AT, { body: built.body, course: true })).status, 200);
    const stored = JSON.stringify(world.db.read(W1));
    for (const bad of ["<script", "javascript", "data:text", "track.png", "onmouseover", "onclick", "example.com/frame"]) assert.ok(!stored.includes(bad), bad);
    assert.ok(stored.includes("https://example.org/fine"));
  });

  test("a week with no title: Add sets the document's and says so, Undo takes it back off; the notice closed leaves the blocks and takes Undo with it", () => {
    const page = { blocks: sectionedWeekBlocks(), stored: sectionedWeekBlocks(), title: "" };
    let state = store.openEditor({ ...syntheticWeekDoc({ blocks: page.blocks }), title: "" });
    state = store.editorReducer(state, { type: "select", id: page.blocks[0].id });
    assert.equal(state.title, "");
    const read = B.bringInRead(html("google-docs.html"), WEEK_ONE);
    const fitted = F.fitBroughtIn({ blocks: state.blocks, stored: page.stored, title: state.title, titleMax: 120, made: read });
    const { state: added, notice } = add(state, fitted, fitted.checks);
    assert.equal(added.title, "Reading a forecast", "the document's title, set");
    assert.equal(notice.titleSet, "Reading a forecast");
    assert.equal(W.titleSet(notice.titleSet), "The week’s title is now “Reading a forecast”, from the document.");
    // Undo, before the notice is closed: the page exactly as it was.
    const undone = apply(added, F.undoAdded(notice, added));
    assert.deepEqual(undone.blocks, state.blocks);
    assert.equal(undone.title, "", "the title Add set is taken back off");
    assert.equal(undone.selected, state.selected);
    assert.equal(F.noticeStanding(notice, undone), null, "nor does the notice stand on the page put back");
    // Closed: the notice goes and Undo with it (the page holds none), and the blocks stay where Add put them.
    const closed = null;
    assert.equal(F.noticeStanding(closed, added), null);
    assert.deepEqual(added.blocks.slice(state.blocks.length).map((b) => b.id), fitted.added, "the blocks stay in the week");
    assert.equal(added.title, "Reading a forecast");
    // Any change to the week takes the notice away too.
    const typed = store.editorReducer(added, { type: "setTitle", title: "Reading a forecast again" });
    assert.equal(F.noticeStanding(notice, typed), null);
  });

  test("where it is wired: the menu offers it only while the page can be typed in, the tools hand it the store's replaceBlocks, the dialog asks the route", () => {
    const read = (...parts) => stripSource(readFileSync(join(SRC, ...parts), "utf8"), { keepStrings: true });
    const menu = read("features", "courses", "weekEditor", "WeekMenu.tsx");
    assert.match(menu, /!readOnly\s*&&[\s\S]{0,400}BRING_IN_WORDS\.menuItem/, "offered only while the page can be typed in");
    const editor = read("features", "courses", "weekEditor", "WeekEditor.tsx");
    assert.match(editor, /replaceBlocks:\s*\(next, select, title\)\s*=>\s*\{\s*if \(readOnly\) return;\s*dispatch\(\{ type: "replaceBlocks", blocks: next, select \}\);/);
    const tools = read("features", "courses", "weekEditor", "tools.ts");
    assert.match(tools, /replaceBlocks: \(next: WeekBlock\[\], select\?: string \| null, title\?: string\) => void;/);
    const dialog = read("features", "courses", "weekEditor", "BringIn.tsx");
    assert.match(dialog, /\/bring-in`/);
    assert.match(dialog, /fitBroughtIn\(/);
    assert.match(dialog, /markPasted\(/);
    // The page's Add, Undo and the notice's standing are the helpers tested above, and nothing of its own.
    assert.match(dialog, /const \{ change, notice: next \} = addFitted\(tools, fitted, checks\);\s*setNotice\(next\);\s*tools\.replaceBlocks\(change\.blocks, change\.select, change\.title\);/);
    assert.match(dialog, /const change = undoAdded\(shown, tools\);\s*tools\.replaceBlocks\(change\.blocks, change\.select, change\.title\);\s*setNotice\(null\);/);
    assert.match(dialog, /const shown = noticeStanding\(notice, tools\);/);
    // Closing the notice takes it away and touches nothing of the page; its press is named for what it leaves.
    assert.match(dialog, /const closeNotice = \(\) => setNotice\(null\);/);
    assert.match(dialog, /aria-label=\{W\.closeNotice\} onClick=\{closeNotice\}/);
    assert.equal(W.closeNotice, "Close. The blocks stay in the week.");
    assert.match(editor, /selected: state\.selected,\s*select: pick,/, "the tools hand it the block chosen now, read only");
  });
});

// ---------------------------------------------------------------------------
// 7. One reader
// ---------------------------------------------------------------------------

describe("7. one reader", () => {
  test("the bring-in module reads with the house reader and declares no reader of its own; nothing in the week editor or the route imports the Markdown library", async () => {
    const own = stripSource(readFileSync(join(SRC, "lib", "courses", "weekEditor", "bringIn.ts"), "utf8"), { keepStrings: true });
    assert.match(own, /import \{ readPastedWeek \} from "\.\.\/weekBlocks\/paste"/);
    const { MAX_PASTE_CHARS } = await loadTs(join("lib", "courses", "weekBlocks", "paste.ts"));
    assert.equal(B.MAX_BRING_IN_TEXT, MAX_PASTE_CHARS, "plain words are held to the Weeks tab's paste's own cap");
    assert.match(own, /readPastedWeek\(\{ markdown,/);
    assert.match(own, /readPastedHtml\(sent\.html\)/);
    const markdownImport = (source) => /from\s*["']marked["']|import\s*\(\s*["']marked["']\s*\)|require\(\s*["']marked["']\s*\)/.test(stripSource(source, { keepStrings: true }));
    const files = [
      ...walkSource(join(SRC, "lib", "courses", "weekEditor")),
      ...walkSource(join(SRC, "features", "courses", "weekEditor")),
      join(SRC, "app", "api", "courses", "runs", "[runId]", "weeks", "[weekId]", "bring-in", "route.ts"),
    ];
    assert.ok(files.length > 20);
    for (const file of files) assert.equal(markdownImport(readFileSync(file, "utf8")), false, file);
    // Held the other way: the house reader is where the library is read, and the check sees an import of it.
    assert.equal(markdownImport(readFileSync(join(SRC, "lib", "courses", "weekBlocks", "markdownRead.ts"), "utf8")), true);
    assert.equal(markdownImport('import { marked } from "marked";\nexport const read = marked;'), true, "a red case");
  });

  test("what the dialog sends to the browser never reaches the house reader, and the dialog reads no HTML itself: it reads through the route", () => {
    const entry = join(SRC, "features", "courses", "weekEditor", "BringIn.tsx");
    const { walks } = walkEachFrom([entry]);
    const { reached } = walks.get(entry);
    const names = [...reached.keys()].map((file) => file.slice(SRC.length + 1).split("\\").join("/"));
    for (const server of ["lib/courses/weekBlocks/markdownRead.ts", "lib/courses/weekBlocks/paste.ts", "lib/courses/weekEditor/bringIn.ts"]) {
      assert.ok(!names.includes(server), `${server} reached from the dialog: ${(reached.get(join(SRC, server)) ?? []).join(" > ")}`);
    }
    // The field's own paste reads HTML in the browser (the kinds draw it); the dialog asks nothing of that reader.
    const dialog = stripSource(readFileSync(entry, "utf8"), { keepStrings: true });
    assert.doesNotMatch(dialog, /pasteDoc|readPastedHtml|htmlparser2/);
    assert.ok(names.includes("lib/courses/weekEditor/bringInFit.ts"), "the fitting is the page's");
  });
});
