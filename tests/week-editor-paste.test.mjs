/**
 * Pasting from a Google Doc, Word or a web page into the week editor's words:
 * what a paste keeps, what it leaves out, the line that says so, a heading
 * made a Text of its own, Undo, and the Save.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. EACH SOURCE (`src/lib/courses/weekEditor/pasteDoc.ts`, over the
 *     clipboard fixtures in `tests/fixtures/paste/`, each made by hand in the
 *     shape that program puts on a clipboard, with made-up words): where it
 *     came from, its pieces, what is kept and left out, and the line, in a
 *     Text's words, in a written answer's question and in a field of one line.
 *     Plain words say nothing.
 *  2. THE LINE NEVER SAYS MORE THAN HAPPENED (the guard): for every fixture
 *     and every shape of field, each count the line says is counted again
 *     from the words the plan puts in, and each kind the line does not say is
 *     not in them.
 *  3. NOTHING PASTED IS HTML: every fixture's words, to the editor's document
 *     and back through the reader of weeks, are the same words; no string in
 *     them holds markup; every link is one the reader of weeks keeps.
 *  4. IN THE EDITOR: the piece put in where the cursor is joins the words
 *     beside it; the paste is one step of the history, so Undo puts back the
 *     words and the cursor exactly; in a table's cell words are one line; the
 *     plugin hands only a paste with HTML to the field, never one with Shift
 *     held, and never plain words.
 *  5. A HEADING IN A TEXT, THROUGH THE STORE AND THE SAVE: new Texts with
 *     new ids straight after it, in its section; Undo puts back the blocks,
 *     their ids and the block chosen exactly; Save stores the split, as the
 *     intake's lead and as an admin. A full section makes no new block and
 *     the line says why.
 *  6. WHERE IT IS WIRED: the field's paste, the line under it with Undo, and
 *     the Text handing its words the split.
 *  7. A HOSTILE PASTE, FROM THE CLIPBOARD TO WHAT IS STORED AND DRAWN: a
 *     script, an event attribute, a `javascript:` address, a picture's
 *     address (`tests/fixtures/paste/hostile.html`), and a paste built to be
 *     huge or deep, each followed from the clipboard through the plan, the
 *     editor's document, the Save and the member's page.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { assertCostInStep, costOf } from "./lib/workCost.mjs";
import { TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { NOW, RUN, makeWeeksTabWorld, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const FIXTURES = join(ROOT, "tests", "fixtures", "paste");
const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const M = await loadTs(join("lib", "courses", "weekEditor", "pasteDoc.ts"));
const D = await loadTs(join("lib", "courses", "weekEditor", "proseDoc.ts"));
const P = await loadTs(join("lib", "courses", "weekBlocks", "prose.ts"));
const { WEEK_BLOCK_LIMITS: L } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const S = await loadTs(join("features", "courses", "weekEditor", "proseSchema.ts"));
const PP = await loadTs(join("features", "courses", "weekEditor", "pastePlugin.ts"));
const MemberProse = (await loadTs(join("features", "courses", "weekBlocks", "Prose.tsx"))).default;
const { getSchema } = await import("@tiptap/react");
const { Fragment, Node: PMNode, Slice } = await import("@tiptap/pm/model");
const { AllSelection, EditorState, TextSelection } = await import("@tiptap/pm/state");
const { closeHistory, history, redo, undo } = await import("@tiptap/pm/history");
const { handlePaste: tablePaste } = await import("@tiptap/pm/tables");
const CodeBlock = (await import("@tiptap/extension-code-block")).default;

const CLASSES = { list: "list", link: "inlineLink", code: "code" };
const schemaOf = (shape) => getSchema(S.proseExtensions(shape, shape.line ? L.inlineChars : L.proseChars, CLASSES));
const PROSE = schemaOf({ line: false, lists: true, table: true, offersLists: true });
const LINE = schemaOf({ line: true, lists: false, table: false, offersLists: false });

/** The fields a paste can land in, as `ProseSlot` hands them to the plan. */
const TEXT = { line: false, lists: true, table: true };
const ANSWER = { line: false, lists: true, table: false };
const ONE_LINE = { line: true, lists: false, table: false };
const ROOM = { place: { section: 2 }, room: 10 };

const SOURCES = [
  ["google-docs.html", "googleDocs"],
  ["word.html", "word"],
  ["web-page.html", "webPage"],
  ["plain-words.html", "webPage"],
];
const read = (name) => M.readPastedHtml(fixture(name));

// ---------------------------------------------------------------------------
// 1. Each source
// ---------------------------------------------------------------------------

describe("1. each source: what is kept, what is left out, and the line", () => {
  test("where each paste came from, told from the clipboard's own marks", () => {
    for (const [name, source] of SOURCES) assert.equal(read(name).source, source, name);
    const cocoa = '<html><head><meta name="Generator" content="Cocoa HTML Writer"></head><body><p>Words.</p></body></html>';
    assert.equal(M.pasteSourceOf(cocoa), "document", "a program's own HTML that is none of the three is a document");
    assert.equal(M.pasteSourceOf("<p>Words.</p>"), "document", "HTML with no mark at all is a document");
  });

  test("a Google Doc in a Text's words: three headings made texts of their own, the two lists and four links kept, the two pictures left out", () => {
    const r = read("google-docs.html");
    assert.deepEqual(
      r.pieces.map((piece) => piece.heading),
      [null, "A first heading", "A second heading", "A third heading"],
    );
    const plan = M.planPaste(r, TEXT, ROOM);
    assert.equal(plan.words, "Pasted from a Google Doc. Kept: 3 headings, each as a text of its own; 2 lists; 4 links. Left out: 2 pictures.");
    assert.deepEqual(plan.into, [
      {
        type: "p",
        runs: [{ text: "Some opening words, with " }, { text: "one bold phrase", bold: true }, { text: " and " }, { text: "a first link", href: "https://example.org/first" }, { text: "." }],
      },
    ]);
    assert.deepEqual(
      plan.texts.map((text) => [text.heading, text.body.map((p) => p.type)]),
      [
        ["A first heading", ["p", "ul"]],
        ["A second heading", ["p"]],
        ["A third heading", ["ol"]],
      ],
    );
    assert.deepEqual(plan.texts[0].body[0].runs, [{ text: "Words under the first heading, in " }, { text: "italics", italic: true }, { text: " here." }]);
    assert.equal(plan.refusal, null);
  });

  test("a Google Doc in a written answer's question: the headings as bold words, said; in a field of one line, all of it one line", () => {
    const r = read("google-docs.html");
    const answer = M.planPaste(r, ANSWER, null);
    assert.equal(answer.words, "Pasted from a Google Doc. Kept: 3 headings, as bold words; 2 lists; 4 links. Left out: 2 pictures.");
    assert.deepEqual(answer.texts, []);
    assert.deepEqual(answer.into[1], { type: "p", runs: [{ text: "A first heading", bold: true }] });
    const line = M.planPaste(r, ONE_LINE, null);
    assert.equal(line.words, "Pasted from a Google Doc. Kept: 3 headings, as bold words; 2 lists, as words; 4 links. Left out: 2 pictures.");
    assert.equal(line.into.length, 1);
  });

  test("a Word document: its heading, its two lists (numbered and bulleted, written as paragraphs), its table and one link kept; what Word adds left out and said", () => {
    const r = read("word.html");
    const plan = M.planPaste(r, TEXT, ROOM);
    assert.equal(
      plan.words,
      "Pasted from a Word document. Kept: 1 heading, as a text of its own; 2 lists; 1 table; 1 link. " +
        "Left out: 1 picture; 1 drawing; 1 link left as words; 1 footnote; 1 comment; colours and fonts; underlining.",
    );
    assert.deepEqual(plan.into, [
      { type: "p", runs: [{ text: "Opening words before any heading, with " }, { text: "bold words", bold: true }, { text: ", " }, { text: "italic words", italic: true }, { text: " and underlined words." }] },
    ]);
    const [text] = plan.texts;
    assert.equal(text.heading, "A heading in the document");
    assert.deepEqual(
      text.body.map((p) => p.type),
      ["p", "ol", "ul", "table"],
    );
    assert.deepEqual(text.body[0].runs, [{ text: "Words under it, one of them red, with " }, { text: "a link that is kept", href: "https://example.org/kept" }, { text: " and a link that is not." }]);
    assert.deepEqual(
      text.body[1].items.map((item) => P.runsText(item.runs)),
      ["A numbered step", "A second step"],
      "the hand-drawn numbers are passed over, and the list is numbered",
    );
    assert.equal(JSON.stringify(plan).includes("[1]") || JSON.stringify(plan).includes("[SO1]"), false, "the footnote's number and the comment's initials are not words");
    assert.equal(JSON.stringify(plan).includes("The words of a footnote") || JSON.stringify(plan).includes("The words of a comment"), false);
    assert.deepEqual(text.body[3].header.map((cell) => P.runsText(cell.runs)), ["Column one", "Column two"]);
    const answer = M.planPaste(r, ANSWER, null);
    assert.equal(
      answer.words,
      "Pasted from a Word document. Kept: 1 heading, as bold words; 2 lists; 1 table, as lines; 1 link. " +
        "Left out: 1 picture; 1 drawing; 1 link left as words; 1 footnote; 1 comment; colours and fonts; underlining.",
    );
    assert.ok(answer.into.some((p) => p.type === "p" && P.runsText(p.runs) === "Column one | Column two"));
  });

  test("a web page: its heading, list, table, link and code kept; its picture, video, older link, quote (its words kept), footnote, rule, colours and fonts left out", () => {
    const r = read("web-page.html");
    const plan = M.planPaste(r, TEXT, ROOM);
    assert.equal(
      plan.words,
      "Pasted from a web page. Kept: 1 heading, as a text of its own; 1 list; 1 table; 1 link; 1 block of code. " +
        "Left out: 1 picture; 1 video or embed; 1 link left as words; 1 quote left as words; 1 footnote; 1 dividing line; colours and fonts.",
    );
    assert.deepEqual(plan.into, [], "the page's words start with the heading: nothing goes into the text pasted into");
    const body = plan.texts[0].body;
    assert.deepEqual(body.find((p) => p.type === "code"), { type: "code", lang: "", text: 'print("hello")\nprint("again")' }, "code kept exactly");
    assert.deepEqual(
      body.find((p) => p.type === "ol").items.map((item) => P.runsText(item.runs)),
      ["First in order", "Second in order", "Under the second"],
      "a list inside an item gives its items after it",
    );
    const table = body.find((p) => p.type === "table");
    assert.deepEqual(table.rows[1].cells, [{ runs: [{ text: "Across both columns" }] }, { runs: [] }], "a merged cell's words in its first place");
    assert.ok(!JSON.stringify(plan).includes("The note itself"), "the page's own list of footnotes goes with the footnote");
    assert.ok(
      body.some((p) => p.type === "p" && P.runsText(p.runs) === "Words set apart as a quote."),
      "a quote is left out as a quote and its words kept as words",
    );
  });

  test("plain words, with no marks: typed as words, and nothing is said", () => {
    for (const field of [TEXT, ANSWER, ONE_LINE]) {
      const plan = M.planPaste(read("plain-words.html"), field, field === TEXT ? ROOM : null);
      assert.equal(plan.words, null);
      assert.deepEqual(plan.into, [{ type: "p", runs: [{ text: "Plain words copied from a sentence, with nothing else in them." }] }]);
    }
  });

  test("bold and italic alone are kept and say nothing; one colour or one font named throughout is not said, two are", () => {
    const quiet = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><p style="color:#1f1f1f;font-family:Georgia">A <b>bold</b> and <i>italic</i> line.</p>'), TEXT, ROOM);
    assert.equal(quiet.words, null);
    assert.deepEqual(quiet.into[0].runs, [{ text: "A " }, { text: "bold", bold: true }, { text: " and " }, { text: "italic", italic: true }, { text: " line." }]);
    const two = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><p>One line <span style="font-family:Courier">in two</span> fonts.</p>'), TEXT, ROOM);
    assert.equal(two.words, null, "a font named for some words and none for the rest is one font named");
    const mixed = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><p style="font-family:Arial">One line <span style="font-family:Courier">in two</span> fonts.</p>'), TEXT, ROOM);
    assert.equal(mixed.words, "Pasted from a web page. Left out: colours and fonts.");
    const marked = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><p>A <mark>marked</mark> word, <s>crossed out</s>.</p>'), TEXT, ROOM);
    assert.equal(marked.words, "Pasted from a web page. Left out: colours and fonts; crossing out.");
  });

  test("a heading longer than a text's heading holds stays where it stands as bold words, and is not counted as a heading", () => {
    const long = "A".repeat(L.textHeading + 1);
    const plan = M.planPaste(M.readPastedHtml(`<meta charset="utf-8"><h2>${long}</h2><p>Words.</p>`), TEXT, ROOM);
    assert.deepEqual(plan.texts, []);
    assert.deepEqual(plan.into[0], { type: "p", runs: [{ text: long, bold: true }] });
    assert.equal(plan.words, null);
  });

  test("the line, one and several: each part only when it is not none", () => {
    const W = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><ul><li>a</li></ul><ul><li>b</li></ul><p><img src="https://example.org/a.png"><img src="https://example.org/b.png"></p>'), TEXT, ROOM);
    assert.equal(W.words, "Pasted from a web page. Kept: 2 lists. Left out: 2 pictures.");
    const left = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><p><img src="https://example.org/a.png"></p>'), TEXT, ROOM);
    assert.equal(left.words, "Pasted from a web page. Left out: 1 picture.", "only a picture: the line says so, and nothing goes in");
    assert.deepEqual(left.into, []);
  });
});

// ---------------------------------------------------------------------------
// 2. The guard: the line never says more than happened
// ---------------------------------------------------------------------------

/** The kept parts of a line, each as a kind and a number. */
function keptSaid(words) {
  const part = /Kept: (.*?)\.(?: Left out:|$)/.exec(words ?? "")?.[1];
  const said = {};
  for (const item of part ? part.split("; ") : []) {
    const patterns = [
      ["headingsAsTexts", /^(\d+) headings?, (?:each )?as a text of its own$/],
      ["headingsAsBold", /^(\d+) headings?, as bold words(?:, because .*)?$/],
      ["lists", /^(\d+) lists?$/],
      ["listsAsOther", /^(\d+) lists?, as (?:lines|words)$/],
      ["tables", /^(\d+) tables?$/],
      ["tablesAsOther", /^(\d+) tables?, as (?:lines|words)$/],
      ["links", /^(\d+) links?$/],
      ["code", /^(\d+) blocks? of code$/],
      ["codeAsWords", /^(\d+) blocks? of code, as words$/],
    ];
    const hit = patterns.find(([, pattern]) => pattern.test(item));
    assert.ok(hit, `a kept part the guard cannot read: "${item}"`);
    said[hit[0]] = Number(hit[1].exec(item)[1]);
  }
  return said;
}

/** What the plan holds, counted again from its words. */
function heldIn(plan, read) {
  const all = [...plan.into, ...plan.texts.flatMap((text) => text.body)];
  const lines = P.proseLines(all);
  const headings = read.pieces.filter((piece) => piece.heading !== null).map((piece) => piece.heading);
  return {
    headingsAsTexts: plan.texts.filter((text) => text.heading.trim().length > 0 && headings.includes(text.heading)).length,
    headingsAsBold: lines.flat().filter((run) => run.bold && !run.italic && !run.href && headings.includes(run.text)).length,
    lists: all.filter((p) => p.type === "ul" || p.type === "ol").length,
    tables: all.filter((p) => p.type === "table").length,
    // A link is a stretch of words with one address, a space between its words or not.
    links: lines.map((line) => line.filter((run) => run.href || /\S/.test(run.text))).reduce((n, line) => n + line.filter((run, at) => run.href && run.href !== line[at - 1]?.href).length, 0),
    code: all.filter((p) => p.type === "code").length,
  };
}

describe("2. the guard: what the line says was kept is exactly what the words hold", () => {
  const cases = [];
  for (const [name] of SOURCES) {
    for (const [fieldName, field] of [
      ["a Text's words", TEXT],
      ["a written answer's question", ANSWER],
      ["a field of one line", ONE_LINE],
      ["a field with no list or table", { line: false, lists: false, table: false }],
    ]) {
      for (const room of field === TEXT ? [ROOM, { place: "week", room: 0 }, { place: { section: 3 }, room: 1 }, null] : [null]) cases.push([name, fieldName, field, room]);
    }
  }

  test("every fixture, every field: each count said is counted again from the words, and nothing unsaid is there", () => {
    assert.ok(cases.length >= 28, `${cases.length} cases`);
    for (const [name, fieldName, field, room] of cases) {
      const r = read(name);
      const plan = M.planPaste(r, field, room);
      const said = keptSaid(plan.words);
      const held = heldIn(plan, r);
      const where = `${name} in ${fieldName} (room ${JSON.stringify(room)})`;
      assert.equal(said.headingsAsTexts ?? 0, held.headingsAsTexts, `${where}: headings as texts`);
      assert.equal(said.headingsAsBold ?? 0, plan.texts.length > 0 ? 0 : held.headingsAsBold, `${where}: headings as bold words`);
      if (said.headingsAsBold) assert.equal(held.headingsAsBold, said.headingsAsBold, `${where}: every heading said as bold words is bold words`);
      for (const kind of ["lists", "tables", "links", "code"]) assert.equal(said[kind] ?? 0, held[kind], `${where}: ${kind}`);
      // A list or table said to be lines or words is not a list or table in the words.
      if (said.listsAsOther) assert.equal(held.lists, 0, where);
      if (said.tablesAsOther) assert.equal(held.tables, 0, where);
      if (field.line) assert.ok(plan.into.length <= 1 && plan.into.every((p) => p.type === "p"), `${where}: one line`);
    }
  });

  test("the guard reads a line that says more than happened as a failure", () => {
    const r = read("google-docs.html");
    const plan = M.planPaste(r, TEXT, ROOM);
    const lying = { ...plan, words: plan.words.replace("4 links", "5 links") };
    assert.notEqual(keptSaid(lying.words).links, heldIn(lying, r).links);
    const hiding = { ...plan, into: [...plan.into, { type: "table", header: [{ runs: [{ text: "x" }] }], rows: [] }] };
    assert.notEqual(keptSaid(hiding.words).tables ?? 0, heldIn(hiding, r).tables);
  });
});

// ---------------------------------------------------------------------------
// 3. Nothing pasted is HTML
// ---------------------------------------------------------------------------

const WEEK_KEYS = new Set(["type", "runs", "text", "lang", "items", "header", "rows", "cells", "bold", "italic", "href"]);

/**
 * What would make some words not a week's words (none when they are): the
 * reader of weeks keeps them exactly, every key is a week's own, every
 * address is one the reader keeps, and drawn on the member's page every
 * string is text (no element but a week's own, nothing that runs).
 */
function weekWordsProblems(prose) {
  if (!Array.isArray(prose)) return ["not a week's words: a week's words are a list of paragraphs"];
  const problems = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
      if (!WEEK_KEYS.has(key)) problems.push(`a key that is not a week's: ${key}`);
      if (key === "href" && P.safeLinkUrl(value) !== value) problems.push(`an address the reader of weeks does not keep: ${value}`);
      walk(value);
    }
  };
  walk(prose);
  if (problems.length > 0) return problems;
  if (JSON.stringify(P.sanitizeProse(prose)) !== JSON.stringify(prose)) problems.push("the reader of weeks does not keep these words exactly");
  const html = renderToStaticMarkup(createElement(MemberProse, { prose }));
  const elements = new Set([...html.matchAll(/<([a-z][a-z0-9]*)/g)].map((m) => m[1]));
  for (const tag of elements) if (!["p", "ul", "ol", "li", "strong", "em", "a", "div", "table", "thead", "tbody", "tr", "th", "td", "pre", "code"].includes(tag)) problems.push(`drawn as <${tag}>`);
  if (/\son[a-z]+=|javascript:|<script|<img|\ssrc=/i.test(html)) problems.push(`drawn with something that runs or loads: ${html.slice(0, 200)}`);
  return problems;
}

describe("3. nothing pasted is ever HTML", () => {
  test("every fixture's words, to the editor's document and back through the reader of weeks, are the same words", () => {
    for (const [name] of SOURCES) {
      for (const field of [TEXT, ANSWER, ONE_LINE]) {
        const plan = M.planPaste(read(name), field, field === TEXT ? ROOM : null);
        for (const prose of [plan.into, ...plan.texts.map((text) => text.body)]) {
          assert.deepEqual(P.sanitizeProse(D.proseFromEditor(D.proseToEditor(prose))), prose, `${name}: ${JSON.stringify(prose).slice(0, 100)}`);
        }
        const text = JSON.stringify(plan);
        assert.doesNotMatch(text, /<\/?[a-z][a-z0-9:-]*[\s>/]/i, `${name}: markup in what a paste makes`);
        for (const run of P.proseLines([...plan.into, ...plan.texts.flatMap((t) => t.body)]).flat()) {
          if (run.href) assert.equal(P.safeLinkUrl(run.href), run.href, `${name}: ${run.href}`);
        }
      }
    }
  });

  test("the property the typed words hold (only a week's own keys; drawn, every string is text) holds over every fixture's result, and fails on markup", () => {
    for (const name of [...SOURCES.map(([n]) => n), "hostile.html"]) {
      for (const field of [TEXT, ANSWER, ONE_LINE]) {
        const plan = M.planPaste(read(name), field, field === TEXT ? ROOM : null);
        for (const prose of [plan.into, ...plan.texts.map((text) => text.body)]) assert.deepEqual(weekWordsProblems(prose), [], `${name}`);
      }
    }
    // The red case: words holding markup as markup, or a key that is not a week's, are found.
    assert.match(weekWordsProblems([{ type: "p", html: "<b>bold</b>", runs: [] }]).join(" "), /a key that is not a week's: html/);
    assert.match(weekWordsProblems([{ type: "p", runs: [{ text: "x", href: "javascript:alert(1)" }] }]).join(" "), /an address the reader of weeks does not keep/);
    assert.match(weekWordsProblems("<p>Words</p>").join(" "), /not a week's words/);
  });

  test("markup written as words in a document is words: four characters stay four characters", () => {
    const plan = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><p>Type &lt;b&gt; to see it.</p>'), TEXT, ROOM);
    assert.deepEqual(plan.into, [{ type: "p", runs: [{ text: "Type <b> to see it." }] }]);
    const script = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><p>Before</p><script>alert(1)</script><style>p{}</style><p onclick="x()">After <a href="javascript:alert(1)">this</a></p>'), TEXT, ROOM);
    assert.deepEqual(script.into, [
      { type: "p", runs: [{ text: "Before" }] },
      { type: "p", runs: [{ text: "After this" }] },
    ]);
    assert.equal(script.words, "Pasted from a web page. Left out: 1 link left as words.");
  });
});

// ---------------------------------------------------------------------------
// 4. In the editor
// ---------------------------------------------------------------------------

describe("4. in the editor: put in where the cursor is, one step of the history", () => {
  const startOf = (schema, json, at) => {
    let state = EditorState.create({ schema, doc: PMNode.fromJSON(schema, json), plugins: [history()] });
    return state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
  };

  test("the words before a heading join the words at the cursor, and Undo puts back the words and the cursor exactly", () => {
    const typed = D.proseToEditor([{ type: "p", runs: [{ text: "Before after" }] }]);
    let state = startOf(PROSE, typed, 8);
    state = state.apply(state.tr.insertText("typed ", 8));
    const before = state;
    const plan = M.planPaste(read("google-docs.html"), TEXT, ROOM);
    state = state.apply(PP.pasteInto(state, PP.pastedSlice(state.schema, D.proseToEditor(plan.into))));
    assert.deepEqual(D.proseOut(state.doc.toJSON(), L.proseChars), [
      {
        type: "p",
        runs: [
          { text: "Before typed Some opening words, with " },
          { text: "one bold phrase", bold: true },
          { text: " and " },
          { text: "a first link", href: "https://example.org/first" },
          { text: ".after" },
        ],
      },
    ]);
    let undone = state;
    undo(state, (tr) => (undone = state.apply(tr)));
    assert.ok(undone.doc.eq(before.doc), "Undo takes back the paste and nothing typed before it");
    assert.equal(undone.selection.from, before.selection.from);
  });

  test("a field of one line takes the one line; a list and a table go in as they are where the field holds them", () => {
    let line = startOf(LINE, D.runsToEditor([{ text: "A note" }]), 7);
    const plan = M.planPaste(read("google-docs.html"), ONE_LINE, null);
    line = line.apply(PP.pasteInto(line, PP.pastedSlice(line.schema, D.runsToEditor(plan.into[0].runs))));
    line.doc.check();
    assert.equal(line.doc.childCount, 1);
    const word = M.planPaste(read("word.html"), TEXT, null);
    let prose = startOf(PROSE, D.proseToEditor([]), 1);
    prose = prose.apply(PP.pasteInto(prose, PP.pastedSlice(prose.schema, D.proseToEditor(word.into))));
    prose.doc.check();
    assert.deepEqual(
      D.proseOut(prose.doc.toJSON(), L.proseChars).map((p) => p.type),
      ["p", "p", "p", "ol", "ul", "table"],
      "the words before the heading, the heading as bold words, then its words",
    );
  });

  test("a field of one line reads a paste as the converter reads a document as one line", () => {
    for (const [name] of [...SOURCES, ["hostile.html"]]) {
      const r = read(name);
      const all = r.pieces.flatMap((piece) => (piece.heading === null ? piece.prose : [{ type: "p", runs: [{ text: piece.heading, bold: true }] }, ...piece.prose]));
      const line = M.planPaste(r, ONE_LINE, null).into;
      const runs = D.runsFromEditor(D.proseToEditor(all));
      assert.deepEqual(line, runs.length > 0 ? [{ type: "p", runs }] : [], name);
    }
  });

  test("in a table's cell words are one line", () => {
    const table = D.proseToEditor([{ type: "table", header: [{ runs: [{ text: "h" }] }], rows: [{ cells: [{ runs: [{ text: "c" }] }] }] }]);
    const inCell = startOf(PROSE, table, 4);
    assert.equal(PP.inTableCell(inCell), true);
    assert.equal(PP.inTableCell(startOf(PROSE, D.proseToEditor([{ type: "p", runs: [{ text: "x" }] }]), 1)), false);
  });

  test("the plugin hands the field a paste with HTML, and leaves plain words and Shift held to the editor", () => {
    const [plugin] = PP.pasteExtension().config.addProseMirrorPlugins.call({});
    const said = [];
    const view = {
      dom: {
        dispatchEvent(event) {
          said.push(event.detail);
          event.preventDefault();
          return false;
        },
      },
    };
    const pasteOf = (types) => ({ clipboardData: { getData: (type) => types[type] ?? "" } });
    assert.equal(plugin.props.handlePaste(view, pasteOf({ "text/html": "<p>x</p>", "text/plain": "x" })), true);
    assert.deepEqual(said, [{ html: "<p>x</p>" }]);
    assert.equal(plugin.props.handlePaste(view, pasteOf({ "text/plain": "x" })), false, "plain words are typed as words");
    plugin.props.handleKeyDown(view, { shiftKey: true });
    assert.equal(plugin.props.handlePaste(view, pasteOf({ "text/html": "<p>y</p>" })), false, "Shift held: paste as plain words");
    plugin.props.handleDOMEvents.keyup(view, { shiftKey: false });
    assert.equal(
      plugin.props.handlePaste(view, pasteOf({ "text/html": '<meta charset="utf-8"><p data-pm-slice="1 1 []">Copied in the editor</p>' })),
      false,
      "a copy from a text editor is left to the editor's own schema",
    );
    const unheard = { dom: { dispatchEvent: () => true } };
    assert.equal(plugin.props.handlePaste(unheard, pasteOf({ "text/html": "<p>z</p>" })), false, "a field nobody listens round is left to the editor");
    assert.equal(said.length, 1);
    // Shift+Insert is a paste like any other: read, not left as plain words.
    plugin.props.handleKeyDown(view, { shiftKey: true, key: "Shift" });
    plugin.props.handleKeyDown(view, { shiftKey: true, key: "Insert" });
    assert.equal(plugin.props.handlePaste(view, pasteOf({ "text/html": "<p>w</p>" })), true, "Shift+Insert is read like any paste");
    assert.deepEqual(said.at(-1), { html: "<p>w</p>" });
  });

  test("Ctrl or Cmd+Z is said to the field first, which takes it while a paste that made texts can be undone whole; otherwise it is the editor's own undo", () => {
    const [plugin] = PP.pasteExtension().config.addProseMirrorPlugins.call({});
    let taking = true;
    const asked = [];
    const view = { dom: { dispatchEvent: (event) => (asked.push(event.type), taking && event.preventDefault(), !taking) } };
    assert.equal(plugin.props.handleKeyDown(view, { key: "z", ctrlKey: true }), true, "taken by the field");
    assert.equal(plugin.props.handleKeyDown(view, { key: "z", metaKey: true }), true);
    assert.deepEqual(asked, [PP.PASTE_UNDO_EVENT, PP.PASTE_UNDO_EVENT]);
    taking = false;
    assert.equal(plugin.props.handleKeyDown(view, { key: "z", ctrlKey: true }), false, "nothing to undo whole: the editor's own undo");
    for (const keys of [{ key: "z", ctrlKey: true, shiftKey: true }, { key: "z" }, { key: "y", ctrlKey: true }]) plugin.props.handleKeyDown(view, keys);
    assert.equal(asked.length, 3, "a redo, a letter and Ctrl+Y are not undo");
  });

  test("after a paste is taken back whole, a redo that would bring back its words without its texts is not taken; an earlier redo still is, and the next change ends it", () => {
    const [plugin] = PP.pasteExtension().config.addProseMirrorPlugins.call({});
    const json = D.proseToEditor([{ type: "p", runs: [{ text: "Words" }] }]);
    let state = EditorState.create({ schema: PROSE, doc: PMNode.fromJSON(PROSE, json), plugins: [history(), plugin] });
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 6)));
    const step = (command) => command(state, (tr) => (state = state.apply(tr)));
    state = state.apply(closeHistory(state.tr.insertText(" typed", 6)));
    const typed = state.doc;
    const plan = M.planPaste(read("google-docs.html"), TEXT, ROOM);
    state = state.apply(PP.pasteInto(state, PP.pastedSlice(state.schema, D.proseToEditor(plan.into))));
    const after = state.doc;
    step(undo);
    assert.ok(state.doc.eq(typed), "the paste's words taken back");
    state = state.apply(PP.refusingRedoTo(state, after));
    step(redo);
    assert.ok(state.doc.eq(typed), "redo does not bring back the words alone");
    step(undo);
    assert.ok(!state.doc.eq(typed), "the typing before it is undone as ever");
    step(redo);
    assert.ok(state.doc.eq(typed), "and redone as ever");
    step(redo);
    assert.ok(state.doc.eq(typed), "and still never the paste's words alone");
    state = state.apply(state.tr.insertText("!"));
    state = state.apply(PP.pasteInto(state, PP.pastedSlice(state.schema, D.proseToEditor(plan.into))));
    const again = state.doc;
    step(undo);
    step(redo);
    assert.ok(state.doc.eq(again), "a later paste, not taken back whole, is redone as any change");
  });

  test("only the editor's own undo back to the words before a paste that made texts takes the paste back; choosing everything and deleting it, a cut, or a paste over the pasted words is an edit, and the texts stay", () => {
    const [plugin] = PP.pasteExtension().config.addProseMirrorPlugins.call({});
    // An empty Text, and a paste into it that puts words in the field and makes texts.
    let state = EditorState.create({ schema: PROSE, doc: PMNode.fromJSON(PROSE, D.proseToEditor([])), plugins: [history(), plugin] });
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1)));
    const before = state.doc;
    const plan = M.planPaste(read("google-docs.html"), TEXT, ROOM);
    assert.ok(plan.into.length > 0 && plan.texts.length > 0, "a paste that puts words in and makes texts");
    const pasted = state.apply(PP.pasteInto(state, PP.pastedSlice(state.schema, D.proseToEditor(plan.into))));
    const all = pasted.apply(pasted.tr.setSelection(new AllSelection(pasted.doc)));
    // Everything chosen and deleted (a cut is the same change), and a paste over it that puts no words in.
    for (const [how, tr] of [
      ["chosen and deleted", all.tr.deleteSelection()],
      ["a paste over the pasted words", PP.pasteInto(all, null)],
    ]) {
      const after = all.apply(tr);
      assert.ok(after.doc.eq(before), `${how}: the field's words are as they were before the paste`);
      assert.equal(PP.undoesPaste(tr, after.doc, before), false, `${how}: an edit, so the texts the paste made stay`);
    }
    // The editor's own undo (the Edit menu's, or its command) back to the same words: the paste taken back whole.
    let undoing = null;
    undo(pasted, (tr) => (undoing = tr));
    const undone = pasted.apply(undoing);
    assert.ok(undone.doc.eq(before));
    assert.equal(PP.undoesPaste(undoing, undone.doc, before), true);
    // And the editor's own undo that lands anywhere else is not the paste taken back.
    const typed = pasted.apply(closeHistory(pasted.tr.insertText("!", 2)));
    let back = null;
    undo(typed, (tr) => (back = tr));
    assert.equal(PP.undoesPaste(back, typed.apply(back).doc, before), false);
  });

  test("the line is said from the field's own words once the editor has taken the paste: in a list's item or a block of code it never says more than the field holds", () => {
    const places = [
      ["a paragraph", [{ type: "p", runs: [{ text: "Words here" }] }], 11],
      ["a list's item", [{ type: "ul", items: [{ runs: [{ text: "An item" }] }, { runs: [{ text: "Another" }] }] }], 10],
      ["a block of code", [{ type: "code", lang: "", text: "x = 1" }], 4],
    ];
    let fewer = 0;
    for (const [name] of [...SOURCES, ["hostile.html"]]) {
      for (const [where, there, at] of places) {
        const state = startOf(PROSE, D.proseToEditor(there), at);
        const plan = M.planPaste(read(name), { ...TEXT, cap: L.proseChars }, null);
        if (plan.into.length === 0) continue;
        const before = D.proseOut(state.doc.toJSON(), L.proseChars);
        const taken = state.apply(PP.pasteInto(state, PP.pastedSlice(state.schema, D.proseToEditor(plan.into))));
        // The field's own document after the paste, read back as a week's words: what the line is held against.
        const after = D.proseOut(taken.doc.toJSON(), L.proseChars);
        const words = M.pasteWordsTaken(plan, before, after);
        const said = keptSaid(words);
        const headings = plan.parts.headings;
        const had = M.countsIn(before, headings);
        const has = M.countsIn(after, headings);
        for (const kind of ["lists", "tables", "links", "code", "headingsAsBold"]) {
          assert.ok((said[kind] ?? 0) <= Math.max(0, has[kind] - had[kind]), `${name} into ${where}: says ${said[kind]} ${kind}, the field took ${has[kind] - had[kind]} (${words})`);
        }
        if (words !== plan.words) fewer += 1;
      }
    }
    assert.ok(fewer > 0, "somewhere the editor took less than the plan, and the line said less");
  });

  test("a link is counted once however its words are marked: a stretch of words with one address is one link", () => {
    const html = '<meta charset="utf-8"><p>See <a href="https://example.org/one">a link <b>partly bold</b> in it</a> and <a href="https://example.org/two">another</a>.</p>';
    assert.equal(M.planPaste(M.readPastedHtml(html), TEXT, ROOM).words, "Pasted from a web page. Kept: 2 links.");
    assert.equal(M.countsIn([{ type: "p", runs: [{ text: "a", href: "https://example.org/one" }, { text: "b", bold: true, href: "https://example.org/one" }, { text: "c", href: "https://example.org/two" }] }], []).links, 2);
  });

  /** A view the plugins can be asked with: its state, its changes, and the field round it, which takes every paste it is told of. */
  const viewOf = (start) => {
    const view = {
      state: start,
      said: [],
      dispatch: (tr) => (view.state = view.state.apply(tr)),
      dom: { dispatchEvent: (event) => (view.said.push(event.detail), event.preventDefault(), false) },
    };
    return view;
  };

  test("code copied from a code editor is left to the editor, whose code block keeps it as one block of code, every space kept", () => {
    // Made by hand in the shape a code editor puts on a clipboard: the words, coloured HTML, and its own type naming the language.
    const clip = JSON.parse(fixture("code-editor.json"));
    const event = { clipboardData: { getData: (type) => clip[type] ?? "" } };
    const [plugin] = PP.pasteExtension().config.addProseMirrorPlugins.call({});
    const view = viewOf(startOf(PROSE, D.proseToEditor([{ type: "p", runs: [{ text: "Before" }] }]), 7));
    assert.equal(plugin.props.handlePaste(view, event), false, "left to the editor");
    assert.deepEqual(view.said, [], "the field is not told of it");
    // The editor's own code block, next in line, as the field's schema has it.
    const [own] = CodeBlock.config.addProseMirrorPlugins.call({ name: "codeBlock", type: PROSE.nodes.codeBlock, options: {}, editor: { isActive: () => false } });
    assert.equal(own.props.handlePaste(view, event), true);
    const code = D.proseOut(view.state.doc.toJSON(), L.proseChars).find((p) => p.type === "code");
    assert.equal(code?.text, clip["text/plain"], "one block of code, its indentation exactly");
    assert.match(code.text, /^ {12}return True$/m);
    // Read as a document instead, the same clipboard would have lost it: its lines would be paragraphs, their spaces folded.
    assert.ok(!M.planPaste(M.readPastedHtml(clip["text/html"]), TEXT, ROOM).into.some((p) => p.type === "code"));
  });

  test("a code editor's mark that names no language the way a code editor writes it is read like any other paste, and nothing throws", () => {
    const clip = JSON.parse(fixture("code-editor.json"));
    const [plugin] = PP.pasteExtension().config.addProseMirrorPlugins.call({});
    const eventOf = (mark) => ({ clipboardData: { getData: (type) => ({ ...clip, "vscode-editor-data": mark })[type] ?? "" } });
    const fresh = () => viewOf(startOf(PROSE, D.proseToEditor([{ type: "p", runs: [{ text: "Before" }] }]), 7));
    for (const mark of ["not JSON", "{", "null", "[]", "{}", '{"mode":""}']) {
      const view = fresh();
      let taken;
      assert.doesNotThrow(() => (taken = plugin.props.handlePaste(view, eventOf(mark))), mark);
      assert.equal(taken, true, `${mark}: taken by the field`);
      assert.deepEqual(view.said, [{ html: clip["text/html"] }], `${mark}: read by the field like any paste`);
    }
    // Left to the editor, the code block's own reading of such a mark throws: what this keeps it from.
    const [own] = CodeBlock.config.addProseMirrorPlugins.call({ name: "codeBlock", type: PROSE.nodes.codeBlock, options: {}, editor: { isActive: () => false } });
    assert.throws(() => own.props.handlePaste(fresh(), eventOf("not JSON")), SyntaxError);
  });

  test("cells copied from a spreadsheet and pasted into a table's cell are left to the table, which spreads them across its cells", () => {
    const cellOf = (text) => ({ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    const table = D.proseToEditor([{ type: "table", header: [{ runs: [{ text: "h" }] }], rows: [{ cells: [{ runs: [{ text: "c" }] }] }] }]);
    const view = viewOf(startOf(PROSE, table, 4));
    const pasteOf = (html) => ({ clipboardData: { getData: (type) => (type === "text/html" ? html : "") } });
    const cells = '<meta charset="utf-8"><google-sheets-html-origin><table><tbody><tr><td>1</td><td>2</td></tr></tbody></table></google-sheets-html-origin>';
    const [plugin] = PP.pasteExtension().config.addProseMirrorPlugins.call({});
    assert.equal(plugin.props.handlePaste(view, pasteOf(cells)), false, "left to the table");
    assert.deepEqual(view.said, []);
    assert.equal(plugin.props.handlePaste(view, pasteOf('<meta charset="utf-8"><p>Words</p>')), true, "words pasted into a cell are still read, as one line");
    const outside = viewOf(startOf(PROSE, D.proseToEditor([{ type: "p", runs: [{ text: "x" }] }]), 1));
    assert.equal(plugin.props.handlePaste(outside, pasteOf(cells)), true, "outside a table's cell, a table is read like any paste");
    // The table's own paste, next in line: the two cells across the row.
    const pasted = PROSE.nodeFromJSON({ type: "table", content: [{ type: "tableRow", content: [cellOf("1"), cellOf("2")] }] });
    assert.equal(tablePaste(view, null, new Slice(Fragment.from(pasted), 0, 0)), true);
    const [out] = D.proseOut(view.state.doc.toJSON(), L.proseChars);
    assert.deepEqual(
      [out.header.map((cell) => P.runsText(cell.runs)), out.rows.map((row) => row.cells.map((cell) => P.runsText(cell.runs)))],
      [["1", "2"], [["c", ""]]],
    );
  });
});

// ---------------------------------------------------------------------------
// 5. A heading in a Text, through the store and the Save
// ---------------------------------------------------------------------------

mock.timers.enable({ apis: ["Date"], now: NOW });
const w = await makeWeeksTabWorld("__weekEditorPaste");
const { world, draw, call, courseRoute } = w;
const EDIT = join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]");
const Page = (await w.loadTs(join(EDIT, "page.tsx"))).default;
const SAVE = await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save");
const store = await w.loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const SPRING = RUN.agiSpring;
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };

function seedWorld() {
  mock.timers.setTime(NOW.getTime());
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  seed[W1] = { ...syntheticWeekDoc({ weekNumber: 1, published: false }), title: "A made-up week", blocks: sectionedWeekBlocks() };
  w.reset(seed);
}
beforeEach(seedWorld);

async function openAs(who) {
  const page = await draw(who, Page, AT);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return store.openEditor(page.element.props.data.stored);
}

/** A paste into a Text as `ProseSlot` makes it: the plan, then the blocks with the new Texts, through the store. */
function pasteInto(state, blockId, html) {
  const room = M.pasteRoomOf(state.blocks, blockId);
  const plan = M.planPaste(M.readPastedHtml(html), TEXT, room);
  const block = state.blocks.flatMap((b) => [b, ...(b.type === "part" ? b.blocks : [])]).find((b) => b.id === blockId);
  const body = [...block.body, ...plan.into];
  const made = M.splitIntoTexts(state.blocks, blockId, body, plan.texts);
  return { plan, made, next: made ? store.editorReducer(state, { type: "replaceBlocks", blocks: made.blocks, select: blockId }) : state };
}

describe("5. a heading in a Text: new Texts straight after it, Undo, and the Save", () => {
  test("at the week's top: a heading and words for each heading, new ids, after the Text pasted into; Undo puts back blocks, ids and the block chosen", async () => {
    let state = await openAs("tess");
    state = store.editorReducer(state, { type: "select", id: "tx-s1" });
    const was = state;
    const { plan, made, next } = pasteInto(state, "tx-s1", fixture("google-docs.html"));
    assert.equal(plan.words, "Pasted from a Google Doc. Kept: 3 headings, each as a text of its own; 2 lists; 4 links. Left out: 2 pictures.");
    assert.equal(made.ids.length, 3);
    for (const id of made.ids) {
      assert.match(id, /^tx-[a-z0-9]{10}$/);
      assert.ok(!was.blocks.some((b) => b.id === id), "a new id");
    }
    assert.deepEqual(
      next.blocks.map((b) => b.id),
      ["tx-s1", ...made.ids, ...was.blocks.slice(1).map((b) => b.id)],
    );
    assert.deepEqual(
      next.blocks.slice(1, 4).map((b) => [b.type, b.role, b.heading, b.time]),
      [
        ["text", "section", "A first heading", ""],
        ["text", "section", "A second heading", ""],
        ["text", "section", "A third heading", ""],
      ],
    );
    assert.equal(next.selected, "tx-s1", "the Text pasted into stays chosen");
    assert.equal(next.unsaved, true);
    // Undo: the page as it was before the paste.
    const undone = store.editorReducer(next, { type: "replaceBlocks", blocks: was.blocks, select: was.selected });
    assert.equal(undone.blocks, was.blocks, "the very blocks, ids and all");
    assert.equal(undone.selected, "tx-s1");
    assert.equal(undone.unsaved, false);
  });

  test("in a section: plain Texts with the heading as their small heading, in the same section, straight after", () => {
    const blocks = sectionedWeekBlocks();
    const inPart = { id: "tx-p1", type: "text", role: "plain", heading: "", time: "", body: [{ type: "p", runs: [{ text: "Words in a section." }] }] };
    blocks[1] = { ...blocks[1], blocks: [blocks[1].blocks[0], inPart, blocks[1].blocks[1]] };
    let n = 0;
    const plan = M.planPaste(read("word.html"), TEXT, M.pasteRoomOf(blocks, "tx-p1"));
    assert.deepEqual(M.pasteRoomOf(blocks, "tx-p1"), { place: { section: 1 }, room: L.maxPartBlocks - 3 });
    const made = M.splitIntoTexts(blocks, "tx-p1", [...inPart.body, ...plan.into], plan.texts, (prefix) => `${prefix}-made${++n}`);
    assert.deepEqual(
      made.blocks[1].blocks.map((b) => b.id),
      ["src-s1", "tx-p1", "tx-made1", "src-s2"],
    );
    assert.deepEqual(made.blocks[1].blocks[2].role, "plain");
    assert.equal(made.blocks[1].blocks[2].heading, "A heading in the document");
    assert.equal(made.blocks[1].blocks[1].body.length, 2, "the words before the heading go into the Text pasted into");
    assert.equal(blocks[1].blocks.length, 3, "the blocks handed in are not changed");
    assert.equal(M.splitIntoTexts(blocks, "src-s1", [], plan.texts), null, "only a Text is split after");
  });

  test("a split that would pass a section's block limit is not made: the headings are bold words, and the line says why", () => {
    const blocks = sectionedWeekBlocks();
    const inPart = { id: "tx-p1", type: "text", role: "plain", heading: "", time: "", body: [{ type: "p", runs: [{ text: "Words." }] }] };
    const filler = Array.from({ length: L.maxPartBlocks - 1 }, (_, i) => ({ id: `tx-f${i}`, type: "text", role: "plain", heading: "", time: "", body: [{ type: "p", runs: [{ text: `Filler ${i}` }] }] }));
    blocks[2] = { ...blocks[2], blocks: [inPart, ...filler] };
    const room = M.pasteRoomOf(blocks, "tx-p1");
    assert.deepEqual(room, { place: { section: 2 }, room: 0 });
    const plan = M.planPaste(read("google-docs.html"), TEXT, room);
    assert.deepEqual(plan.texts, []);
    assert.equal(plan.words, "Pasted from a Google Doc. Kept: 3 headings, as bold words, because section 2 has room for no more blocks; 2 lists; 4 links. Left out: 2 pictures.");
    const one = M.planPaste(read("google-docs.html"), TEXT, { place: "week", room: 1 });
    assert.match(one.words, /3 headings, as bold words, because the week has room for only 1 more block;/);
  });

  test("a new Text past a limit of a week's words: the paste is not made, and the field says which limit", () => {
    const many = Array.from({ length: L.maxProseParagraphs + 1 }, (_, i) => `<p>Line ${i}</p>`).join("");
    const plan = M.planPaste(M.readPastedHtml(`<meta charset="utf-8"><h2>A heading</h2>${many}`), TEXT, ROOM);
    assert.deepEqual(plan.refusal, { limit: "blocks", count: L.maxProseParagraphs + 1, max: L.maxProseParagraphs });
  });

  test("Save stores the split, as the intake's lead and as an admin", async () => {
    for (const who of ["tess", "zach"]) {
      seedWorld();
      const state = await openAs(who);
      const { made, next } = pasteInto(state, "tx-s1", fixture("google-docs.html"));
      const built = store.saveBodyOf(next);
      assert.ok(built.ok, JSON.stringify(built));
      const answer = await call(who, SAVE.PUT, AT, { body: built.body, course: true });
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
      const stored = world.db.read(W1).blocks;
      const texts = stored.filter((b) => b.type === "text" && b.role === "section");
      assert.deepEqual(
        texts.map((b) => b.heading),
        ["A first heading", "A second heading", "A third heading"],
        `${who}: the new Texts stored`,
      );
      assert.deepEqual(texts[0].body, next.blocks.find((b) => b.id === made.ids[0]).body, `${who}: their words stored as pasted`);
      assert.ok(!JSON.stringify(stored).includes("<"), `${who}: no markup stored`);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Where it is wired
// ---------------------------------------------------------------------------

describe("6. where it is wired", () => {
  const read_ = (...parts) => readFileSync(join(SRC, ...parts), "utf8");
  test("the field reads a paste's HTML only through the paste module, puts it in through the converter's document, and says what it did under the field with Undo", () => {
    const slot = read_("features", "courses", "weekEditor", "ProseSlot.tsx");
    assert.match(slot, /slot\.addEventListener\(PASTE_EVENT, pasted\);/);
    assert.match(slot, /pasteFromDocument\(\(event as CustomEvent<PasteDetail>\)\.detail\.html\);/);
    assert.match(slot, /readPastedHtml\(html\)/);
    assert.match(slot, /runsToEditor\(first\?\.type === "p" \? first\.runs : \[\]\) : proseToEditor\(plan\.into\)/);
    assert.match(slot, /<CalmNotice words=\{notice\.words\} action=\{notice\.undo \? \{ label: PASTE_WORDS\.undo, onPress: notice\.undo \} : null\} \/>/);
    assert.match(slot, /const NOTICE_STAYS_MS = 60_000;/);
    assert.match(slot, /if \(noticeRef\.current\?\.contains\(document\.activeElement\)\) return;/, "never while it has the focus");
    assert.match(slot, /setNotTaken\(null\);\s*setNotice\(null\);/, "the next change takes the line away");
    // Only the editor's own undo back to the words before a paste that made texts takes the texts away.
    assert.match(slot, /onUpdate: \(\{ editor: typed, transaction \}\) =>/);
    assert.match(slot, /pasted\.blocks === blocksNow\.current && undoesPaste\(transaction, typed\.state\.doc, pasted\.before\)\) \{/);
    assert.doesNotMatch(slot, /\.eq\(pasted\.before\)/, "never the words alone");
    // A paste refused before it was read to its end says only that it is more than the most.
    assert.match(slot, /setNotTaken\(plan\.refusal\.moreThan \? PASTE_WORDS\.moreChars\(plan\.refusal\.max\) : refusalWords\(plan\.refusal\)\);/);
  });

  test("a Text hands its words the split, and draws the Texts one paste made as one selection", () => {
    const text = read_("features", "courses", "weekEditor", "kinds", "text.tsx");
    assert.match(text, /paste=\{\{ blockId: block\.id, blocks: ctx\.blocks, selected: ctx\.selected, replaceBlocks: ctx\.replaceBlocks \}\}/);
    assert.match(text, /<PastedTogether id=\{block\.id\} className=\{blockStyles\.section\}>/);
    // No other kind hands a split: a heading pasted anywhere else is bold words.
    for (const kind of ["section.tsx", "task.tsx", "writtenAnswer.tsx"]) assert.ok(!/\bpaste=\{/.test(read_("features", "courses", "weekEditor", "kinds", kind)), kind);
  });
});

// ---------------------------------------------------------------------------
// 7. A hostile paste, from the clipboard to what is stored and drawn
// ---------------------------------------------------------------------------

describe("7. a hostile paste: from the clipboard to what is stored and drawn", () => {
  const HOSTILE = fixture("hostile.html");

  /** The clipboard as the editor's paste extension takes it: what it hands the field. */
  function fromTheClipboard(html) {
    const [plugin] = PP.pasteExtension().config.addProseMirrorPlugins.call({});
    const handed = [];
    const view = { dom: { dispatchEvent: (event) => (handed.push(event.detail.html), event.preventDefault(), false) } };
    assert.equal(plugin.props.handlePaste(view, { clipboardData: { getData: (type) => (type === "text/html" ? html : "") } }), true);
    assert.equal(handed.length, 1);
    return handed[0];
  }

  /** Every link mark in the editor's document, as the editor draws it. */
  function editorLinks(prose) {
    const doc = PROSE.nodeFromJSON(D.proseToEditor(prose));
    const drawn = [];
    doc.descendants((node) => {
      for (const mark of node.marks) if (mark.type.name === "link") drawn.push(mark.type.spec.toDOM(mark, true));
    });
    return drawn;
  }

  test("a script, an event attribute, a script for an address and a picture's address: none reaches the plan, the editor, the store or the page", async () => {
    const handed = fromTheClipboard(HOSTILE);
    const plan = M.planPaste(M.readPastedHtml(handed), TEXT, ROOM);
    assert.equal(
      plan.words,
      "Pasted from a web page. Kept: 1 heading, as a text of its own; 1 link. Left out: 3 pictures; 1 drawing; 2 videos or embeds; 7 links left as words.",
    );
    const made = JSON.stringify(plan);
    for (const never of ["window.pasted = 'a", "javascript:", "JAVASCRIPT", "data:text", "pixel.gif", "track.png", "secret@", "no-scheme", "Hidden words", "Template words", "Words nobody sees", "Words in a drawing", "A button", "typed", "elsewhere"])
      assert.ok(!made.includes(never), `the plan holds ${never}`);
    assert.deepEqual(
      P.proseLines(plan.texts[0].body).flat().filter((run) => run.href).map((run) => run.href),
      ["https://example.org/kept"],
      "the one link kept is the https one",
    );
    // Markup written as words stays words.
    assert.equal(P.runsText(plan.texts[0].body[1].runs), "Type <script>window.pasted = 1</script> to see it.");

    // The editor draws only the kept address, through its own link mark.
    for (const prose of [plan.into, plan.texts[0].body]) {
      for (const spec of editorLinks(prose)) {
        assert.equal(spec[0], "a");
        assert.equal(spec[1].href, "https://example.org/kept");
        assert.ok(!Object.keys(spec[1]).some((key) => /^on/i.test(key)), JSON.stringify(spec[1]));
      }
    }

    // Through the store and the Save, as the intake's lead.
    const state = await openAs("tess");
    const { next } = pasteInto(state, "tx-s1", handed);
    const built = store.saveBodyOf(next);
    assert.ok(built.ok, JSON.stringify(built));
    const answer = await call("tess", SAVE.PUT, AT, { body: built.body, course: true });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const stored = world.db.read(W1).blocks;
    const text = stored.find((b) => b.type === "text" && b.heading === "A heading with a link in it");
    assert.ok(text, "the heading stored as a text of its own, its link left as words");
    assert.deepEqual(text.body, plan.texts[0].body, "stored as planned");
    const storedText = JSON.stringify(stored);
    for (const never of ["javascript:", "onerror", "onclick", "onmouseover", "pixel.gif", "<img", "srcdoc"]) assert.ok(!storedText.includes(never), `stored: ${never}`);

    // Drawn on the member's page: the words escaped, one link, nothing that runs or loads.
    const html = renderToStaticMarkup(createElement(MemberProse, { prose: text.body }));
    assert.deepEqual(weekWordsProblems(text.body), []);
    assert.ok(html.includes("Type &lt;script&gt;window.pasted = 1&lt;/script&gt; to see it."));
    assert.deepEqual([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]), ["https://example.org/kept"]);
  });

  test("a paste nested thousands deep is read without running out of room, what lies below the depth kept is counted, and past a thousand open elements nothing is taken and the field says so", () => {
    const deep = (n, tag = "div") => `<meta charset="utf-8">${`<${tag}>`.repeat(n)}Deep words${`</${tag}>`.repeat(n)}<p>After</p>`;
    for (const [n, tag] of [
      [300, "div"],
      [900, "span"],
      [5_000, "div"],
      [100_000, "span"],
      [20_000, "li"],
      [5_000, "td"],
    ]) {
      assert.doesNotThrow(() => M.planPaste(M.readPastedHtml(deep(n, tag)), TEXT, ROOM), `${n} ${tag}`);
    }
    // Deeper than the tree is made, words are still words, and a script there is still passed over.
    const below = M.planPaste(M.readPastedHtml(`<meta charset="utf-8">${"<div>".repeat(300)}<script>window.pasted = 1</script><b>Deep words</b>${"</div>".repeat(300)}`), TEXT, ROOM);
    assert.deepEqual(below.into, [{ type: "p", runs: [{ text: "Deep words" }] }]);
    assert.deepEqual(P.proseLines(M.planPaste(M.readPastedHtml(deep(900, "span")), TEXT, ROOM).into).flat().map((run) => run.text), ["Deep words", "After"]);
    // What a week cannot hold, below the depth kept, is counted as left out; a drawing's own words are not words there either.
    const parts = '<p>Words <a href="https://example.org/deep">a link</a> <img src="https://example.org/a.png"><hr><svg><text>Drawn words</text></svg><iframe></iframe><blockquote>Quoted</blockquote><a href="https://example.org/empty"> </a></p>';
    const counted = M.planPaste(M.readPastedHtml(`<meta charset="utf-8">${"<div>".repeat(100)}${parts}${"</div>".repeat(100)}`), TEXT, ROOM);
    assert.equal(counted.words, "Pasted from a web page. Left out: 1 picture; 1 drawing; 1 video or embed; 1 link left as words; 1 quote left as words; 1 dividing line.");
    assert.ok(!JSON.stringify(counted.into).includes("Drawn words"));
    assert.match(P.runsText(counted.into[0].runs), /^Words a link\s?Quoted$/);
    assert.equal(
      M.planPaste(M.readPastedHtml(`<meta charset="utf-8">${parts}`), TEXT, ROOM).words,
      "Pasted from a web page. Kept: 1 link. Left out: 1 picture; 1 drawing; 1 video or embed; 1 quote left as words; 1 dividing line.",
      "the same parts said above the depth kept, where the link is kept as a link",
    );
    // Past a thousand open, reading stops: nothing is put in, and the field says nothing could be taken.
    const stopped = M.planPaste(M.readPastedHtml(deep(1_500)), TEXT, ROOM);
    assert.deepEqual([stopped.into, stopped.texts, stopped.refusal, stopped.nothing], [[], [], null, true]);
    // So does a paste that holds nothing a week's words can.
    const empty = M.planPaste(M.readPastedHtml('<meta charset="utf-8"><script>window.pasted = 1</script><p> </p>'), TEXT, ROOM);
    assert.deepEqual([empty.into, empty.words, empty.nothing], [[], null, true]);
    assert.equal(M.planPaste(read("plain-words.html"), TEXT, ROOM).nothing, false);
  });

  test("a paste built to be huge: read only as far as a field could hold, refused with the field's own limit and nothing put in, in time that does not grow with it", () => {
    const caps = D.capsFor(L.proseChars);
    const none = D.measureProse([]);
    // Each shape at ten parts in ten (`k` 10), and a tenth of it for the cost's growth (`k` 1).
    const shapes = {
      rows: (k) => `<meta charset="utf-8"><table>${"<tr><td>a</td><td>b</td></tr>".repeat(20_000 * k)}</table>`,
      stairs: (k) => `<meta charset="utf-8"><table>${'<tr><td rowspan="100000">x</td></tr>'.repeat(500 * k)}</table>`,
      many: (k) => `<meta charset="utf-8">${"<p>Some words in a line.</p>".repeat(5_000 * k)}`,
      long: (k) => `<meta charset="utf-8"><p>${"word ".repeat(60_000 * k)}</p>`,
      items: (k) => `<meta charset="utf-8"><ul><ul>${"<li>a</li>".repeat(20_000 * k)}</ul></ul>`,
      spans: (k) => `<meta charset="utf-8"><p>${"<span>word </span>".repeat(20_000 * k)}</p>`,
      // A first row ten thousand cells wide over seven and a half thousand rows: read in full, 75 million cells.
      wideThenLong: (k) => `<meta charset="utf-8"><table><tr>${"<td>a</td>".repeat(1_000 * k)}</tr>${"<tr><td>b</td></tr>".repeat(750 * k)}</table>`,
      // A megabyte of words bold and plain by turns, which nothing can join into fewer runs as it is read.
      marks: (k) => `<meta charset="utf-8"><p>${"<b>a</b> <i>b</i> ".repeat(5_550 * k)}</p>`,
      // The same, a word bold and a space by turns: the reader of weeks joins each pair, and here they are joined as read.
      pairs: (k) => `<meta charset="utf-8"><p>${"<b>a</b> ".repeat(11_100 * k)}</p>`,
      // Tables of 61 rows of eight cells each spanning down every row after it: each row is drawn eight places
      // further right than the one above, 488 wide, some 30,000 cells from about 11 KB of HTML. A megabyte of them.
      spansDown: (k) => `<meta charset="utf-8">${`<table>${`<tr>${'<td rowspan="61"></td>'.repeat(8)}</tr>`.repeat(61)}</table>`.repeat(9 * k)}`,
    };
    const plan = (html, field) => M.planPaste(M.readPastedHtml(html), field, field === TEXT ? ROOM : null);
    for (const [name, shape] of Object.entries(shapes)) {
      const html = shape(10);
      for (const field of [TEXT, ANSWER, ONE_LINE]) {
        let made;
        assert.doesNotThrow(() => (made = plan(html, field)), name);
        // Refused by the plan (nothing put in) or by the field's limits as it takes the words (the field says which).
        if (made.refusal) assert.deepEqual([made.into, made.texts], [[], []], `${name}: nothing put in`);
        else assert.ok(D.refusedBy(none, D.measureProse(made.into), field.line ? D.capsFor(L.inlineChars) : caps), `${name}: refused`);
      }
      const tenth = costOf(() => plan(shape(1), TEXT));
      assertCostInStep({ ...costOf(() => plan(html, TEXT)), tenth }, 1000, 30, `${name}, read into a Text's words`);
    }
    // The ones the field refused only after reading them in full are refused as they are read, with the field's own
    // limit. A table longer than the rows read says its rows, every one counted (how wide the rows not read would be
    // drawn is not known); words past the most say only that they are more than it, because reading stopped there.
    assert.deepEqual(plan(shapes.wideThenLong(10), TEXT).refusal, { limit: "rows", count: 7_500, max: L.maxProseTableRows });
    assert.deepEqual(plan(shapes.marks(10), TEXT).refusal, { limit: "chars", count: L.proseChars + L.textHeading + 1, max: L.proseChars, moreThan: true });
    assert.equal(plan(shapes.marks(10), ONE_LINE).refusal.max, L.inlineChars, "the most said is the field's own");
    // A paste short enough to be read to its end is refused by the field as it takes it, with its true count.
    const short = plan(`<meta charset="utf-8"><p>${"word ".repeat(1_700)}</p>`, TEXT);
    assert.equal(short.refusal, null, "read to its end");
    assert.deepEqual(D.refusedBy(none, D.measureProse(short.into), caps), { limit: "chars", count: 1_700 * 5 - 1, max: L.proseChars }, "every character, spaces too");
    // Cells that span down are drawn as the converter draws them, and the table is refused before any of it is built.
    const spanning = shapes.spansDown(1).slice(0, shapes.spansDown(1).indexOf("</table>") + "</table>".length);
    assert.deepEqual(plan(spanning, TEXT).refusal, { limit: "columns", count: 488, max: L.maxProseTableColumns });
    const stair = (n) => `<meta charset="utf-8"><table>${'<tr><td rowspan="61">x</td></tr>'.repeat(n)}</table>`;
    const drawn = plan(stair(L.maxProseTableColumns), TEXT);
    assert.equal(drawn.refusal, null, "each row one place further right: as wide as a week's table holds, it fits");
    assert.equal(drawn.into.find((block) => block.type === "table")?.header.length, L.maxProseTableColumns, "and is drawn that wide");
    assert.deepEqual(plan(stair(L.maxProseTableColumns + 1), TEXT).refusal, { limit: "columns", count: L.maxProseTableColumns + 1, max: L.maxProseTableColumns });
    // The most a table that fits can be drawn from its HTML: one cell spanning seven places down every row and a cell
    // of each row's own, 488 cells from about a kilobyte. A megabyte of them is built in full, in time that grows with it.
    const densest = (k) => `<meta charset="utf-8">${`<table><tr><td colspan="7" rowspan="61"></td><td></td></tr>${"<tr><td></td></tr>".repeat(60)}</table>`.repeat(90 * k)}`;
    assert.equal(plan(densest(1), TEXT).into.filter((block) => block.type === "table").length > 0, true);
    assert.deepEqual(M.readPastedHtml(densest(1)).pieces[0].prose[0].header.length, L.maxProseTableColumns);
    assertCostInStep({ ...costOf(() => plan(densest(10), TEXT)), tenth: costOf(() => plan(densest(1), TEXT)) }, 1000, 30, "the densest tables that fit");
    // Rows are counted as the converter reads them: a row with no cell is not one, so it cannot make a table too long.
    const fits = `<meta charset="utf-8"><table>${"<tr><td>a</td></tr>".repeat(L.maxProseTableRows + 1)}${"<tr></tr>".repeat(5)}</table>`;
    assert.equal(plan(fits, TEXT).refusal, null, "a header and the most rows a week's table holds, with empty rows between, fit");
    assert.equal(plan(fits.replace("<tr></tr>", "<tr><td>b</td></tr>"), TEXT).refusal?.limit, "rows", "one row with a cell more does not");
    // A span is not drawn out: a cell written a hundred million wide is a table too wide, at once.
    assert.deepEqual(plan('<meta charset="utf-8"><table><tr><td colspan="100000000">x</td></tr></table>', ANSWER).refusal, {
      limit: "columns",
      count: L.maxProseTableColumns + 1,
      max: L.maxProseTableColumns,
    });
    // Bold words with spaces between, joined as read, are what the reader of weeks makes of them.
    const raw = Array.from({ length: 1_000 }, () => [{ text: "a", bold: true }, { text: " " }]).flat();
    assert.deepEqual(plan(`<meta charset="utf-8"><p>${"<b>a</b> ".repeat(1_000)}</p>`, TEXT).into, [{ type: "p", runs: P.canonicalRuns(raw, L.proseChars) }]);
    // With a heading: the new Text past a limit is refused by the plan itself.
    const headed = M.planPaste(M.readPastedHtml(`<meta charset="utf-8"><h2>A heading</h2>${"<p>Some words in a line.</p>".repeat(1_000)}`), TEXT, ROOM);
    assert.equal(headed.refusal?.limit, "chars");
    // Many headings: no room for them all, so each is bold words and the line says why.
    const headings = M.planPaste(M.readPastedHtml(`<meta charset="utf-8">${"<h2>H</h2><p>w</p>".repeat(5_000)}`), TEXT, { place: "week", room: 30 });
    assert.deepEqual(headings.texts, []);
    assert.match(headings.words, /^Pasted from a web page\. Kept: 5000 headings, as bold words, because the week has room for only 30 more blocks\.$/);
  });
});
