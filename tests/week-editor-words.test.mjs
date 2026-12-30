/**
 * Words typed on the week editor's page: the converter between a week's words
 * and the text editor's document, the editor's schema and its limits, typing
 * through the store to the Save and the member's drawing, a Text drawn where
 * it stands, and what a Text is (its panel).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. THE CONVERTER, PURE (`src/lib/courses/weekEditor/proseDoc.ts`): each
 *     shape both ways; bold, italic and a link together; a list; a table;
 *     code kept exactly; a link `safeLinkUrl` refuses stays as words; typed
 *     `<b>` is four characters; nothing it returns is markup.
 *  2. THE EDITOR'S SCHEMA (`proseSchema.ts`, the extensions `ProseSlot`
 *     makes the editor with): every shape of a week's words goes in and comes
 *     out the same through the editor's own model; a one-line field holds no
 *     list and no table; a field that holds no table has none; the field
 *     stops taking more at a limit, and words over a limit can be cut.
 *  3. TYPING, THROUGH THE STORE: what a field hands back (`proseOut`, as
 *     `ProseSlot` calls it) changes the store's block; Save, through the real
 *     route as the intake's lead and as an admin, stores it unchanged; the
 *     member's renderer draws it.
 *  4. A TEXT, DRAWN WHERE IT STANDS: each role drawn with the member page's
 *     words, its heading typed in place only where it is a heading and words
 *     or a small heading in a section, Before the session's time never typed.
 *  5. WHAT A TEXT IS: the panel's three choices, one Why this week in a
 *     week, a text in a section, and its fields declared.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { walkSource } from "./lib/functionScan.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { NOW, RUN, makeWeeksTabWorld, textOf, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
globalThis.__weekEditorWordsUi = { h: createElement };
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
const { loadTs } = createLoader({
  stubs: [
    ["server-only", "export {};"],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__weekEditorWordsUi.h('a', { href, ...rest }, children); }"],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ],
});

const D = await loadTs(join("lib", "courses", "weekEditor", "proseDoc.ts"));
const P = await loadTs(join("lib", "courses", "weekBlocks", "prose.ts"));
const { WEEK_BLOCK_LIMITS: L } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const S = await loadTs(join("features", "courses", "weekEditor", "proseSchema.ts"));
const { getSchema } = await import("@tiptap/react");
const { Fragment, Node: PMNode, Slice } = await import("@tiptap/pm/model");
const { addColumnAfter, addRowAfter } = await import("@tiptap/pm/tables");
const { EditorState, TextSelection } = await import("@tiptap/pm/state");
const W = await loadTs(join("lib", "courses", "weekEditor", "words", "text.ts"));
const T = await loadTs(join("lib", "courses", "weekEditor", "textBlock.ts"));
const MemberProse = (await loadTs(join("features", "courses", "weekBlocks", "Prose.tsx"))).default;
const Slot = await loadTs(join("features", "courses", "weekEditor", "ProseSlot.tsx"));

const CLASSES = { list: "list", link: "inlineLink", code: "code" };
const schemaOf = (shape) => getSchema(S.proseExtensions(shape, shape.line ? L.inlineChars : L.proseChars, CLASSES));
const PROSE = schemaOf({ line: false, lists: true, table: true, offersLists: true });
const PLAIN = schemaOf({ line: false, lists: false, table: false, offersLists: false });
const LINE = schemaOf({ line: true, lists: false, table: false, offersLists: false });

const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });
const doc = (...content) => ({ type: "doc", content });
const para = (...content) => ({ type: "paragraph", content });
const text = (value, ...marks) => (marks.length ? { type: "text", text: value, marks } : { type: "text", text: value });

/** What the editor holds for some words, through its own model, read back. */
function throughEditor(schema, json) {
  return PMNode.fromJSON(schema, json).toJSON();
}

// ---------------------------------------------------------------------------
// 1. The converter, pure
// ---------------------------------------------------------------------------

describe("1. the converter, pure", () => {
  const SHAPES = [
    [p(run("Plain words."))],
    [p(run("Some "), run("bold", { bold: true }), run(", "), run("italic", { italic: true }), run(" and "), run("all three", { bold: true, italic: true, href: "https://example.org/a" }), run("."))],
    [{ type: "ul", items: [{ runs: [run("One")] }, { runs: [run("Two", { bold: true })] }] }, { type: "ol", items: [{ runs: [run("First")] }] }],
    [
      {
        type: "table",
        header: [{ runs: [run("The check")] }, { runs: [run("What it catches")] }],
        rows: [{ cells: [{ runs: [run("Read it", { italic: true })] }, { runs: [] }] }, { cells: [{ runs: [run("Ask")] }, { runs: [run("a link", { href: "mailto:someone@example.org" })] }] }],
      },
    ],
    [{ type: "code", lang: "python", text: "for x in range(3):\n    print(x)\n\n# kept as written  " }],
    [{ type: "table", header: [{ runs: [run("Only a header")] }], rows: [] }],
  ];

  test("each shape both ways: the editor's document and back is the same words, and the reader keeps them unchanged", () => {
    for (const prose of SHAPES) {
      const back = D.proseFromEditor(D.proseToEditor(prose));
      assert.deepEqual(back, prose);
      assert.deepEqual(P.sanitizeProse(back), prose);
    }
    const line = [run("A note with "), run("a link", { href: "https://example.org/note" }), run(" and "), run("bold", { bold: true })];
    assert.deepEqual(D.runsFromEditor(D.runsToEditor(line)), line);
    assert.deepEqual(P.sanitizeRuns(D.runsFromEditor(D.runsToEditor(line))), line);
  });

  test("nothing written is one empty paragraph, and reads back as nothing", () => {
    assert.deepEqual(D.proseToEditor([]), doc({ type: "paragraph" }));
    assert.deepEqual(D.proseFromEditor(doc({ type: "paragraph" }, { type: "paragraph" })), []);
    assert.deepEqual(D.runsFromEditor(D.runsToEditor([])), []);
  });

  test("bold, italic and a link together on one stretch, in any order the editor keeps its marks", () => {
    const typed = doc(para(text("Read "), text("this", { type: "link", attrs: { href: "https://example.org/x", target: "_blank", rel: "noopener" } }, { type: "italic" }, { type: "bold" }), text(" now.")));
    assert.deepEqual(D.proseFromEditor(typed), [p(run("Read "), run("this", { bold: true, italic: true, href: "https://example.org/x" }), run(" now."))]);
  });

  test("a link the reader of weeks refuses stays as words, with no address", () => {
    for (const href of ["javascript:alert(1)", "http://example.org/plain", "data:text/html,x", "https://user:pw@example.org/"]) {
      const typed = doc(para(text("Click "), text("here", { type: "link", attrs: { href } }), text(".")));
      assert.deepEqual(D.proseOut(typed, L.proseChars), [p(run("Click here."))], href);
      assert.deepEqual(D.runsOut(typed, L.inlineChars), [run("Click here.")], href);
    }
  });

  test("typed markup is words: `<b>` is four characters both ways, and nothing returned is a string holding markup as markup", () => {
    const typed = doc(para(text("<b>not bold</b> & <a href=\"x\">no link</a>")), { type: "codeBlock", attrs: { language: "html" }, content: [text("<script>kept as text</script>")] });
    const prose = D.proseOut(typed, L.proseChars);
    assert.deepEqual(prose, [p(run("<b>not bold</b> & <a href=\"x\">no link</a>")), { type: "code", lang: "html", text: "<script>kept as text</script>" }]);
    assert.deepEqual(D.proseFromEditor(D.proseToEditor(prose)), prose);
    // Every key is a week's own: no `html`, no markup field, no element names.
    const keys = new Set();
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object") return;
      for (const [key, value] of Object.entries(node)) {
        keys.add(key);
        walk(value);
      }
    };
    walk(prose);
    for (const key of keys) assert.ok(["type", "runs", "text", "lang", "items", "header", "rows", "cells", "bold", "italic", "href"].includes(key), key);
    // Drawn by the member's renderer, the markup typed is text on the page.
    const html = renderToStaticMarkup(createElement(MemberProse, { prose }));
    assert.ok(html.includes("&lt;b&gt;not bold&lt;/b&gt;"));
    assert.ok(!html.includes("<b>") && !html.includes("<script>"));
  });

  test("code is kept exactly: every space and line inside it, its language", () => {
    const code = "  indented\n\n\ttabbed   spaced\nlast";
    const typed = doc({ type: "codeBlock", attrs: { language: "bash" }, content: [text(code)] });
    assert.deepEqual(D.proseOut(typed, L.proseChars), [{ type: "code", lang: "bash", text: code }]);
    assert.deepEqual(D.proseFromEditor(doc({ type: "codeBlock", attrs: { language: null }, content: [text("x = 1")] })), [{ type: "code", lang: "", text: "x = 1" }]);
  });

  test("spaces fold and the ends of a line are trimmed, as the reader of weeks keeps a line", () => {
    const typed = doc(para(text("  two   spaces "), text(" bold ", { type: "bold" }), text("  end  ")));
    assert.deepEqual(D.proseFromEditor(typed), [p(run("two spaces "), run("bold", { bold: true }), run(" end"))]);
  });

  test("a one-line field reads every block's words as one line: no list, no table", () => {
    const typed = doc(para(text("First")), { type: "bulletList", content: [{ type: "listItem", content: [para(text("an item"))] }] });
    assert.deepEqual(D.runsOut(typed, L.inlineChars), [run("First an item")]);
  });

  test("a list inside an item, or a cell spanning columns, reads as a week's words can hold them", () => {
    const nested = doc({
      type: "bulletList",
      content: [{ type: "listItem", content: [para(text("Outer")), { type: "bulletList", content: [{ type: "listItem", content: [para(text("Inner"))] }] }] }],
    });
    assert.deepEqual(D.proseFromEditor(nested), [{ type: "ul", items: [{ runs: [run("Outer")] }, { runs: [run("Inner")] }] }]);
    const spanned = doc({
      type: "table",
      content: [
        { type: "tableRow", content: [{ type: "tableHeader", attrs: { colspan: 2 }, content: [para(text("Both"))] }] },
        { type: "tableRow", content: [{ type: "tableCell", content: [para(text("a"))] }, { type: "tableCell", content: [para(text("b"))] }] },
      ],
    });
    assert.deepEqual(D.proseFromEditor(spanned), [
      { type: "table", header: [{ runs: [run("Both")] }, { runs: [] }], rows: [{ cells: [{ runs: [run("a")] }, { runs: [run("b")] }] }] },
    ]);
  });

  test("a table with cells merged down rows keeps every word in its own column", () => {
    const cell = (type, words, attrs = {}) => ({ type, attrs, content: [para(...(words ? [text(words)] : []))] });
    const merged = doc({
      type: "table",
      content: [
        { type: "tableRow", content: [cell("tableHeader", "Who"), cell("tableHeader", "What"), cell("tableHeader", "When")] },
        { type: "tableRow", content: [cell("tableCell", "Both", { rowspan: 2 }), cell("tableCell", "read"), cell("tableCell", "Mon")] },
        { type: "tableRow", content: [cell("tableCell", "write"), cell("tableCell", "Tue")] },
      ],
    });
    const words = (cells) => cells.map((c) => P.runsText(c.runs));
    const [table] = D.proseFromEditor(merged);
    assert.deepEqual(words(table.header), ["Who", "What", "When"]);
    assert.deepEqual(table.rows.map((row) => words(row.cells)), [
      ["Both", "read", "Mon"],
      ["", "write", "Tue"],
    ]);
  });

  test("an address that is not a link says why, by its reason", () => {
    assert.equal(Slot.linkRefusalWords("http://example.org/a"), "A link starts https:// or mailto:.");
    assert.equal(Slot.linkRefusalWords("example.org"), "A link starts https:// or mailto:.");
    assert.equal(Slot.linkRefusalWords(`https://example.org/${"a".repeat(L.linkUrl)}`), "A link holds at most 500 characters.");
    assert.equal(Slot.linkRefusalWords("https://someone:secret@example.org/"), "That address cannot be a link.");
    assert.equal(D.whyNotALink("https://example.org/fine"), null);
    assert.equal(D.whyNotALink("mailto:someone@example.org"), null);
  });

  test("the limits: a change is taken inside every limit, refused past one, and words past a limit can always be cut", () => {
    const caps = D.capsFor(10);
    const m = (chars, extra = {}) => ({ ...D.measureRuns([run("x".repeat(chars))]), ...extra });
    assert.equal(D.takesChange(m(9), m(10), caps), true);
    assert.equal(D.takesChange(m(10), m(11), caps), false);
    assert.equal(D.takesChange(m(14), m(12), caps), true, "cutting words over the limit");
    assert.equal(D.takesChange(m(5, { blocks: L.maxProseParagraphs }), m(5, { blocks: L.maxProseParagraphs + 1 }), caps), false);
    assert.equal(D.capOf(true), L.inlineChars);
    assert.equal(D.capOf(false), L.proseChars);
    assert.equal(D.capOf(false, 600), 600);
  });

  test("a limit that is near is said from nine tenths of it, before it is reached", () => {
    assert.equal(D.limitIsNear(1799, 2000), false);
    assert.equal(D.limitIsNear(1800, 2000), true);
    assert.equal(W.FIELD_WORDS.nearLimit(7250, 8000), "7,250 of 8,000 characters");
  });
});

// ---------------------------------------------------------------------------
// 2. The editor's schema
// ---------------------------------------------------------------------------

describe("2. the editor's schema: what it may hold, and its limits", () => {
  test("every shape of a week's words goes into the editor's own model and comes out the same", () => {
    for (const blocks of [syntheticWeekBlocks(), sectionedWeekBlocks()]) {
      for (const prose of everyProse(blocks)) {
        assert.deepEqual(D.proseFromEditor(throughEditor(PROSE, D.proseToEditor(prose))), prose);
      }
      for (const runs of everyLine(blocks)) assert.deepEqual(D.runsFromEditor(throughEditor(LINE, D.runsToEditor(runs))), runs);
    }
  });

  test("it holds no heading, quote, strike, underline, inline code, rule or line break; marks are bold, italic and a link", () => {
    for (const schema of [PROSE, PLAIN, LINE]) {
      for (const node of ["heading", "blockquote", "horizontalRule", "hardBreak", "image"]) assert.equal(schema.nodes[node], undefined, node);
      assert.deepEqual(Object.keys(schema.marks).sort(), ["bold", "italic", "link"]);
    }
  });

  test("a one-line field holds one paragraph: no list, no table, no code", () => {
    for (const node of ["bulletList", "orderedList", "listItem", "table", "codeBlock"]) assert.equal(LINE.nodes[node], undefined, node);
    assert.throws(() => PMNode.fromJSON(LINE, doc(para(text("a")), para(text("b")))).check());
    PMNode.fromJSON(LINE, D.runsToEditor([run("one line")])).check();
  });

  test("a field that holds no list or table has none; a list item and a table cell are one line", () => {
    for (const node of ["bulletList", "orderedList", "table"]) assert.equal(PLAIN.nodes[node], undefined, node);
    assert.ok(PLAIN.nodes.codeBlock, "code a week already holds is kept in any field of paragraphs");
    assert.equal(PROSE.nodes.listItem.spec.content, "paragraph");
    assert.equal(PROSE.nodes.tableCell.spec.content, "paragraph");
    assert.equal(PROSE.nodes.tableHeader.spec.content, "paragraph");
    assert.throws(() =>
      PMNode.fromJSON(PROSE, doc({ type: "bulletList", content: [{ type: "listItem", content: [para(text("a")), para(text("b"))] }] })).check(),
    );
  });

  test("a link is only an address the reader of weeks keeps", () => {
    const link = PROSE.marks.link;
    assert.ok(link);
    const [extension] = S.proseExtensions({ line: false, lists: false, table: false, offersLists: false }, 100, CLASSES);
    const options = extension.options.link;
    assert.equal(options.autolink, false);
    assert.equal(options.linkOnPaste, false);
    assert.equal(options.openOnClick, false);
    assert.equal(options.isAllowedUri("https://example.org/a"), true);
    assert.equal(options.isAllowedUri("mailto:someone@example.org"), true);
    for (const href of ["javascript:alert(1)", "http://example.org", "ftp://example.org"]) assert.equal(options.isAllowedUri(href), false, href);
  });

  test("the field stops taking more at its limit, takes words put in from outside, and lets words over a limit be cut", () => {
    const plugin = S.limitPlugin(10, false);
    const start = EditorState.create({ schema: PLAIN, doc: PMNode.fromJSON(PLAIN, D.proseToEditor([p(run("abcdefghi"))])), plugins: [plugin] });
    const end = start.doc.content.size - 1;
    const one = start.applyTransaction(start.tr.insertText("j", end));
    assert.equal(one.state.doc.textContent, "abcdefghij", "the tenth character is taken");
    const two = one.state.applyTransaction(one.state.tr.insertText("k", end + 1));
    assert.equal(two.state.doc.textContent, "abcdefghij", "the eleventh is not");
    // Spaces that fold away cost nothing: the count is the words as they will be stored.
    const outside = one.state.applyTransaction(one.state.tr.insertText("klm", end + 1).setMeta(S.VALUE_META, true));
    assert.equal(outside.state.doc.textContent, "abcdefghijklm", "the stored words put in from outside are always taken");
    const cut = outside.state.applyTransaction(outside.state.tr.delete(2, 3));
    assert.equal(cut.state.doc.textContent, "acdefghijklm", "words over a limit can be cut");
    const more = cut.state.applyTransaction(cut.state.tr.insertText("z", 2));
    assert.equal(more.state.doc.textContent, "acdefghijklm", "and not added to");
    // Bold on words already typed adds no characters, and is taken at the limit.
    const sel = one.state.apply(one.state.tr.setSelection(TextSelection.create(one.state.doc, 1, 4)));
    const bold = sel.applyTransaction(sel.tr.addMark(1, 4, PLAIN.marks.bold.create()));
    assert.deepEqual(D.proseFromEditor(bold.state.doc.toJSON()), [p(run("abc", { bold: true }), run("defghij"))]);
  });
});

// ---------------------------------------------------------------------------
// 2b. A change not taken at a limit says so, and leaves what was there
// ---------------------------------------------------------------------------

describe("2b. a change not taken at a limit says so at that moment, and what was there stays", () => {
  /** A field holding `start`, the cursor at `at`, and the limit plugin reporting to a list, as the slot's does. */
  function fieldWith(schema, start, at, cap = L.proseChars, line = false) {
    const said = [];
    const plugin = S.limitPlugin(cap, line, (refusal) => said.push(refusal));
    let state = EditorState.create({ schema, doc: PMNode.fromJSON(schema, start), plugins: [plugin] });
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
    return { state, said };
  }
  /** A paste of these nodes where the cursor is, as the editor makes one. */
  function paste(field, schema, nodes) {
    const slice = new Slice(Fragment.fromArray(nodes.map((node) => PMNode.fromJSON(schema, node))), 0, 0);
    return field.state.applyTransaction(field.state.tr.replaceSelection(slice).setMeta("uiEvent", "paste")).state;
  }
  const said = (field, words) => {
    assert.equal(field.said.length, 1, JSON.stringify(field.said));
    assert.equal(Slot.refusalWords(field.said[0]), words);
  };
  const empty = doc({ type: "paragraph" });
  const tableOf = (columns, rows) =>
    doc({
      type: "table",
      content: Array.from({ length: rows + 1 }, (_, r) => ({
        type: "tableRow",
        content: Array.from({ length: columns }, (_, c) => ({ type: r === 0 ? "tableHeader" : "tableCell", content: [para(text(`r${r}c${c}`))] })),
      })),
    });
  /** Inside the first cell's words. */
  const IN_CELL = 4;

  test("a paste past the field's characters", () => {
    const field = fieldWith(PLAIN, empty, 1);
    const after = paste(field, PLAIN, [para(text("x".repeat(L.proseChars + 1)))]);
    assert.ok(after.doc.eq(field.state.doc), "nothing of the paste is put in");
    said(field, "Not added: that would make 8,001 characters; the most is 8,000.");
  });

  test("a paste past a one-line field's characters", () => {
    const field = fieldWith(LINE, D.runsToEditor([run("A note")]), 7, L.inlineChars, true);
    const after = paste(field, LINE, [para(text(" more".repeat(199)))]);
    assert.ok(after.doc.eq(field.state.doc));
    said(field, "Not added: that would make 1,001 characters; the most is 1,000.");
  });

  test("a paste of more paragraphs than a field holds", () => {
    const field = fieldWith(PLAIN, empty, 1);
    const after = paste(field, PLAIN, Array.from({ length: L.maxProseParagraphs + 1 }, (_, i) => para(text(`Line ${i}`))));
    assert.ok(after.doc.eq(field.state.doc));
    said(field, "Not added: that would make 41 paragraphs, lists, tables and code blocks; the most is 40.");
  });

  test("a paste of a list longer than a list holds", () => {
    const field = fieldWith(PROSE, empty, 1);
    const items = Array.from({ length: L.maxProseListItems + 1 }, (_, i) => ({ type: "listItem", content: [para(text(`Item ${i}`))] }));
    const after = paste(field, PROSE, [{ type: "bulletList", content: items }]);
    assert.ok(after.doc.eq(field.state.doc));
    said(field, "Not added: that would make 41 items in a list; the most is 40.");
  });

  test("a column past a table's columns, and a row past its rows", () => {
    const wide = fieldWith(PROSE, tableOf(L.maxProseTableColumns, 1), IN_CELL);
    let next = wide.state;
    addColumnAfter(wide.state, (tr) => (next = wide.state.applyTransaction(tr).state));
    assert.ok(next.doc.eq(wide.state.doc));
    said(wide, "Not added: that would make 9 columns in a table; the most is 8.");
    const long = fieldWith(PROSE, tableOf(2, L.maxProseTableRows), IN_CELL);
    next = long.state;
    addRowAfter(long.state, (tr) => (next = long.state.applyTransaction(tr).state));
    assert.ok(next.doc.eq(long.state.doc));
    said(long, "Not added: that would make 61 rows in a table under its headings; the most is 60.");
  });

  test("a paste past one cell's characters", () => {
    const field = fieldWith(PROSE, tableOf(2, 1), IN_CELL);
    const after = field.state.applyTransaction(field.state.tr.insertText("y".repeat(L.inlineChars), IN_CELL).setMeta("uiEvent", "paste")).state;
    assert.ok(after.doc.eq(field.state.doc));
    said(field, "Not added: that would make 1,004 characters in one cell of a table; the most is 1,000.");
  });

  test("a paste past a line's changes of style, and past a block of code's characters", () => {
    const styled = fieldWith(PLAIN, empty, 1);
    const runs = Array.from({ length: L.maxRuns + 1 }, (_, i) => (i % 2 ? text("b", { type: "bold" }) : text("a")));
    const after = paste(styled, PLAIN, [para(...runs)]);
    assert.ok(after.doc.eq(styled.state.doc));
    said(styled, "Not added: that would make 201 changes of style in one line; the most is 200.");
    const code = fieldWith(PLAIN, empty, 1);
    const pasted = paste(code, PLAIN, [{ type: "codeBlock", attrs: { language: null }, content: [text("x".repeat(L.codeChars + 1))] }]);
    assert.ok(pasted.doc.eq(code.state.doc));
    said(code, "Not added: that would make 4,001 characters in one block of code; the most is 4,000.");
  });

  test("a change inside every limit is taken and says nothing", () => {
    const field = fieldWith(PROSE, empty, 1);
    const after = paste(field, PROSE, [para(text("A short paste."))]);
    assert.ok(!after.doc.eq(field.state.doc));
    assert.deepEqual(field.said, []);
  });

  test("the line is tied to the field: always drawn, a status, named by the field's description; the near line too", () => {
    const source = readFileSync(join(SRC, "features", "courses", "weekEditor", "ProseSlot.tsx"), "utf8");
    assert.match(source, /"aria-describedby": describedBy,/);
    assert.match(source, /const describedBy = `\$\{nearId\} \$\{notTakenId\}`;/);
    assert.match(source, /<p id=\{notTakenId\} className=\{styles\.notTaken\} role="status">\s*\{notTaken\}\s*<\/p>/);
    assert.match(source, /<div id=\{nearId\}>/);
    assert.match(source, /slot\.addEventListener\(LIMIT_EVENT, refused\);/);
    // A change taken clears the line.
    assert.match(source, /onUpdate: \(\{ editor: typed, transaction \}\) => \{\s*\/\/[^\n]*\n\s*setNotTaken\(null\);/);
  });
});

// ---------------------------------------------------------------------------
// 3. Typing, through the store to the Save and the member's drawing
// ---------------------------------------------------------------------------

mock.timers.enable({ apis: ["Date"], now: NOW });
const w = await makeWeeksTabWorld("__weekEditorWords");
const { world, draw, call, courseRoute } = w;
const EDIT = join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]");
const Page = (await w.loadTs(join(EDIT, "page.tsx"))).default;
const SAVE = await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save");
const store = await w.loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const SPRING = RUN.agiSpring;
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  const seed = weeksTabSeed();
  seed[`admissionRounds/${TERM}`] = termDoc();
  seed[`courseRuns/${SPRING}`] = { ...seed[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  seed[W1] = { ...syntheticWeekDoc({ weekNumber: 1, published: false }), title: "A made-up week", blocks: sectionedWeekBlocks() };
  w.reset(seed);
});

/** The page's data as `who` opens it. */
async function dataFor(who) {
  const page = await draw(who, Page, AT);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return page.element.props.data;
}

/** What the editor hands back after a person typed `typed` into a field: `ProseSlot`'s own path. */
function handedBack(typed) {
  return D.proseOut(throughEditor(PROSE, typed), L.proseChars);
}

describe("3. typing, through the store to the Save and the member's drawing", () => {
  const typedFraming = doc(
    para(text("Read "), text("both pieces", { type: "bold" }), text(" before the "), text("session", { type: "link", attrs: { href: "https://example.org/session" } }), text(".")),
    { type: "bulletList", content: [{ type: "listItem", content: [para(text("the first"))] }, { type: "listItem", content: [para(text("the second", { type: "italic" }))] }] },
  );

  test("a section's framing and a Text's words, typed with marks, change the store's blocks; Save stores them unchanged, as the lead and as an admin", async () => {
    for (const who of ["tess", "zach"]) {
      const data = await dataFor(who);
      let state = store.openEditor(data.stored);
      const framing = handedBack(typedFraming);
      const section = state.blocks.find((block) => block.id === "pt-s1");
      state = store.editorReducer(state, { type: "setBlock", id: "pt-s1", next: { ...section, framing } });
      const why = state.blocks.find((block) => block.id === "tx-s1");
      const body = handedBack(doc(para(text("Why it matters: "), text(`${who} typed this`, { type: "italic" }))));
      state = store.editorReducer(state, { type: "setBlock", id: "tx-s1", next: { ...why, body } });
      assert.equal(state.unsaved, true);
      assert.deepEqual(state.blocks.find((block) => block.id === "pt-s1").framing, framing);
      const built = store.saveBodyOf(state);
      assert.ok(built.ok, JSON.stringify(built));
      const answer = await call(who, SAVE.PUT, AT, { body: built.body, course: true });
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
      const stored = world.db.read(W1).blocks;
      assert.deepEqual(stored.find((block) => block.id === "pt-s1").framing, framing, `${who}: the framing stored as typed`);
      assert.deepEqual(stored.find((block) => block.id === "tx-s1").body, body, `${who}: the words stored as typed`);
      // The member's renderer draws it: bold, a link opening beside the page, a list, italics.
      const html = renderToStaticMarkup(createElement(MemberProse, { prose: framing, linkClassName: "inlineLink", listClassName: "list" }));
      assert.match(html, /<strong>both pieces<\/strong>/);
      assert.match(html, /<a href="https:\/\/example.org\/session" class="inlineLink" target="_blank" rel="noopener noreferrer">session<\/a>/);
      assert.match(html, /<ul class="list"><li>the first<\/li><li><em>the second<\/em><\/li><\/ul>/);
    }
  });

  test("a one-line field (a reading's note) takes no list or table: its line is all that leaves it", () => {
    const typed = doc(para(text("A note, "), text("linked", { type: "link", attrs: { href: "https://example.org/n" } })));
    assert.deepEqual(D.runsOut(throughEditor(LINE, typed), L.inlineChars), [run("A note, "), run("linked", { href: "https://example.org/n" })]);
    assert.throws(() => throughEditor(LINE, doc({ type: "bulletList", content: [] })));
  });

  test("the editor's page draws each field's words as the member's page does before it is live, and asks nothing of a member", async () => {
    const page = await draw("tess", Page, AT);
    assert.ok(page.text.includes("A made-up week for the sectioned page."), "Why this week's words, drawn");
    assert.ok(!page.html.includes("<script"), "no markup handed to the page");
  });
});

// ---------------------------------------------------------------------------
// 4. A Text, drawn where it stands
// ---------------------------------------------------------------------------

const TextKind = (await loadTs(join("features", "courses", "weekEditor", "kinds", "text.tsx"))).default;
const { FIELDS } = await loadTs(join("features", "courses", "weekEditor", "kinds", "text.tsx"));
const panelModule = await loadTs(join("features", "courses", "weekEditor", "panels", "text.tsx"));
const TextPanel = panelModule.default;

function ctxFor(blocks, set = () => {}, extra = {}) {
  return {
    runId: "r",
    weekId: "w01",
    weekNumber: 1,
    readOnly: false,
    selected: null,
    select() {},
    setBlock: set,
    blocks,
    stored: blocks,
    replaceBlocks() {},
    publicIds: new Set(),
    countsOf: () => ({ ticks: 0, answers: 0, sent: 0 }),
    readings: {},
    chooseReading() {},
    firstStopId: null,
    firstSourceId: null,
    sectionTitleMax: L.partTitle,
    limits: L,
    renderBlock: () => null,
    renderSectionBlocks: () => null,
    ...extra,
  };
}

const textBlock = (role, over = {}) => ({ id: `tx-${role}`, type: "text", role, heading: "", time: "", body: [p(run("Words "), run("here", { bold: true }), run("."))], ...over });

describe("4. a Text, drawn where it stands", () => {
  const draws = (block) => renderToStaticMarkup(createElement(TextKind, { block, ctx: ctxFor([block]) }));
  const memberWords = (block) => textOf(renderToStaticMarkup(createElement(MemberProse, { prose: block.body })));

  test("Why this week: its own heading, never typed, and its words in the member page's lede", () => {
    const block = textBlock("why", { heading: "Why this week" });
    const html = draws(block);
    assert.match(html, /class="h2"[^>]*>Why this week</);
    assert.ok(!/<input/.test(html), "no heading typed");
    assert.match(html, /class="lede"/);
    assert.equal(textOf(html), `Why this week ${memberWords(block)}`);
  });

  test("Before the session: its own heading and its time as stored, neither typed", () => {
    const block = textBlock("before", { heading: "Before the session", time: "About 70 minutes" });
    const html = draws(block);
    assert.ok(!/<input/.test(html));
    assert.equal(textOf(html), `Before the session About 70 minutes ${memberWords(block)}`);
    // A stored text with no heading of its own reads as its role names it.
    assert.match(draws(textBlock("before")), />Before the session</);
  });

  test("a heading and words: its heading typed in place, over the member page's words", () => {
    const block = textBlock("section", { heading: "Some notes on the reading" });
    const html = draws(block);
    assert.match(html, /<h2 class="h2"><input[^>]*value="Some notes on the reading"/);
    assert.match(html, /aria-label="The text’s heading"/);
    assert.equal(textOf(html), memberWords(block));
    assert.match(draws(textBlock("section")), /placeholder="A heading for these words"/);
  });

  test("words at the top with no role of their own: no heading", () => {
    const html = draws(textBlock("plain"));
    assert.ok(!/<input|<h2/.test(html));
  });

  test("in a section: a small heading typed in place when it has one or is chosen", () => {
    const block = textBlock("plain", { id: "tx-in" });
    const bare = renderToStaticMarkup(createElement(TextKind, { block, ctx: ctxFor([]), inSection: true }));
    assert.ok(!/<input/.test(bare), "no empty heading drawn on a text nobody chose");
    const chosen = renderToStaticMarkup(createElement(TextKind, { block, ctx: ctxFor([], () => {}, { selected: "tx-in" }), inSection: true }));
    assert.match(chosen, /<h4 class="h4"><input[^>]*placeholder="A small heading, if it needs one"/);
    const headed = renderToStaticMarkup(createElement(TextKind, { block: { ...block, heading: "A note" }, ctx: ctxFor([]), inSection: true }));
    assert.match(headed, /value="A note"/);
  });

  test("a Text's heading and words are handed to the store as typed", () => {
    const block = textBlock("section", { heading: "Old" });
    const set = [];
    const element = TextKind({ block, ctx: ctxFor([block], (id, next) => set.push([id, next])) });
    const found = [];
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.forEach(walk);
      if (node.props?.onChange) found.push(node);
      walk(node.props?.children);
    };
    walk(element);
    const [headingSlot, wordsSlot] = found;
    headingSlot.props.onChange("New heading");
    wordsSlot.props.onChange([p(run("New words"))]);
    assert.deepEqual(set, [
      ["tx-section", { ...block, heading: "New heading" }],
      ["tx-section", { ...block, body: [p(run("New words"))] }],
    ]);
    assert.deepEqual(wordsSlot.props.holds, { lists: true, table: true });
    assert.equal(wordsSlot.props.placeholder, "What should people read here?");
  });

  test("its fields, each accounted for: the words and a heading on the page, the role in the panel, the time worked out", () => {
    assert.deepEqual(Object.keys(FIELDS).sort(), ["body", "heading", "role", "time"]);
    assert.deepEqual(
      Object.fromEntries(Object.entries(FIELDS).map(([key, field]) => [key, field.place])),
      { role: "panel", heading: "page", time: "worked out", body: "page" },
    );
    for (const field of Object.values(FIELDS)) assert.ok(field.why.length > 20);
  });
});

// ---------------------------------------------------------------------------
// 5. What a Text is: its panel
// ---------------------------------------------------------------------------

describe("5. what a Text is: its panel", () => {
  const panelProps = (block, blocks, set = () => {}) => ({
    block,
    blocks,
    stored: blocks,
    setBlock: set,
    replaceBlocks() {},
    select() {},
    readOnly: false,
    counts: { ticks: 0, answers: 0, sent: 0 },
    countsOf: () => ({ ticks: 0, answers: 0, sent: 0 }),
    readings: {},
    chooseReading() {},
    sectionNumber: null,
    ids: { runId: "r", weekId: "w01", weekNumber: 1 },
    limits: L,
  });
  const choiceIn = (element) => {
    let found = null;
    const walk = (node) => {
      if (!node || typeof node !== "object" || found) return;
      if (Array.isArray(node)) return node.forEach(walk);
      if (node.props?.options && node.props?.onChange) found = node;
      walk(node.props?.children);
    };
    walk(element);
    return found;
  };

  test("it has a form now, with its words", () => {
    assert.equal(panelModule.HAS_FORM, true);
    const block = textBlock("why", { heading: "Why this week" });
    const html = renderToStaticMarkup(createElement(TextPanel, panelProps(block, [block])));
    const words = textOf(html);
    for (const line of [
      "What it is",
      "Why this week",
      "Before the session",
      "A heading and words",
      "A week has one Why this week, and it is the only text that is public.",
      "Before the session’s time is never typed, and nothing fills it in by itself. Save writes it from the minutes set on the blocks due before the session, once every one of them has its minutes and one of those minutes has changed. Choose a block to see where its minutes are set.",
    ]) {
      assert.ok(words.includes(line), line);
    }
    assert.match(html, /role="radio" aria-checked="true"[^>]*>.*?Why this week/);
  });

  test("each role, chosen: Why this week and Before the session bring their own heading, a heading and words keeps one typed, only Before the session keeps a time", () => {
    const set = [];
    const block = textBlock("section", { heading: "Further notes" });
    const choice = choiceIn(TextPanel(panelProps(block, [block], (id, next) => set.push(next))));
    choice.props.onChange("before");
    choice.props.onChange("why");
    assert.deepEqual(set[0], { ...block, role: "before", heading: "Before the session", time: "" });
    assert.deepEqual(set[1], { ...block, role: "why", heading: "Why this week", time: "" });
    const fromBefore = T.withRole(textBlock("before", { heading: "Before the session", time: "About 1 hour" }), "section");
    assert.equal(fromBefore.heading, "", "a heading a role named is dropped");
    assert.equal(fromBefore.time, "", "and its time");
    assert.deepEqual(T.withRole(block, "section"), block);
    assert.deepEqual(fromBefore.body, block.body, "the words never change");
  });

  test("a week has one Why this week: on a second Text the choice is off, says why, and does nothing", () => {
    const why = textBlock("why", { id: "tx-why", heading: "Why this week" });
    const other = textBlock("section", { id: "tx-other", heading: "Notes" });
    const set = [];
    const element = TextPanel(panelProps(other, [why, other], (id, next) => set.push(next)));
    const choice = choiceIn(element);
    assert.equal(choice.props.options.find((option) => option.value === "why").off, "This week already has a Why this week.");
    choice.props.onChange("why");
    assert.deepEqual(set, []);
    const html = renderToStaticMarkup(createElement(TextPanel, panelProps(other, [why, other])));
    assert.match(html, /<button[^>]*role="radio" aria-checked="false" disabled=""[^>]*>.*?Why this week/);
    assert.ok(textOf(html).includes("This week already has a Why this week."));
    // The Why this week itself keeps its choice.
    assert.equal(choiceIn(TextPanel(panelProps(why, [why, other]))).props.options.find((option) => option.value === "why").off, null);
  });

  test("a text in a section is always words: no role to choose", () => {
    const inside = textBlock("plain", { id: "tx-in" });
    const section = { id: "pt-1", type: "part", title: "One", time: "", framing: [], blocks: [inside] };
    const html = renderToStaticMarkup(createElement(TextPanel, { ...panelProps(inside, [section]), sectionNumber: 1 }));
    assert.ok(!/role="radio"/.test(html));
    assert.ok(textOf(html).includes("A text in a section is words, with a small heading if it needs one."));
  });

  test("words at the top with no role of their own: none of the three is on until one is chosen", () => {
    const plain = textBlock("plain");
    assert.equal(choiceIn(TextPanel(panelProps(plain, [plain]))).props.value, null);
  });

  test("Before the session's line is what Save does: a Text made Before the session gets no minutes by itself; Save writes its time only once the blocks' minutes are all set and one changes", async () => {
    const { settleWeekBlocks } = await loadTs(join("lib", "courses", "weekBlocks", "settle.ts"));
    const { sanitizeWeekBlocks, takesTime } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
    const withMinutes = sanitizeWeekBlocks(sectionedWeekBlocks()).map((block) =>
      block.type === "part" ? { ...block, blocks: block.blocks.map((child) => (takesTime(child) ? { ...child, minutes: 10 } : child)) } : block,
    );
    const made = T.withRole(textBlock("section", { id: "tx-made", heading: "Notes" }), "before");
    assert.equal(made.time, "", "choosing the role fills in nothing");
    const typed = [withMinutes[0], made, ...withMinutes.slice(1)];
    assert.equal(settleWeekBlocks(typed, withMinutes).find((block) => block.id === "tx-made").time, "", "a Save that changes no minutes writes no time");
    const changed = structuredClone(typed);
    const timed = changed.find((block) => block.type === "part" && block.blocks.some(takesTime)).blocks.find(takesTime);
    timed.minutes = 15;
    assert.notEqual(settleWeekBlocks(changed, withMinutes).find((block) => block.id === "tx-made").time, "", "a Save that changes a minute writes it");
  });

  test("the two lines are true of the public page: Why this week is its only text, Before the session gives only its time", async () => {
    const { publicBlockWeek } = await loadTs(join("lib", "courses", "weekBlocks", "publicWeek.ts"));
    const before = textBlock("before", { heading: "Before the session", time: "About 1 hour", body: [p(run("Private framing"))] });
    const section = textBlock("section", { heading: "Notes", body: [p(run("Private notes"))] });
    const why = textBlock("why", { heading: "Why this week", body: [p(run("Public why"))] });
    const shown = JSON.stringify(publicBlockWeek([why, before, section]));
    assert.ok(shown.includes("Public why"));
    assert.ok(shown.includes("About 1 hour"));
    for (const hidden of ["Private framing", "Private notes", "Notes"]) assert.ok(!shown.includes(hidden), hidden);
  });
});

// ---------------------------------------------------------------------------

/** Every `Prose` in some blocks: any list of paragraphs, wherever it sits. */
function everyProse(blocks) {
  const out = [];
  const walk = (node) => {
    if (Array.isArray(node)) {
      if (node.length > 0 && node.every((item) => item && typeof item === "object" && ["p", "ul", "ol", "table", "code"].includes(item.type))) out.push(node);
      node.forEach(walk);
    } else if (node && typeof node === "object") Object.values(node).forEach(walk);
  };
  walk(blocks);
  return out;
}

/** Every line of `Run`s in some blocks that is not part of a `Prose`. */
function everyLine(blocks) {
  const out = [];
  const walk = (node, inProse) => {
    if (Array.isArray(node)) {
      const isProse = node.length > 0 && node.every((item) => item && typeof item === "object" && ["p", "ul", "ol", "table", "code"].includes(item.type));
      if (!inProse && !isProse && node.length > 0 && node.every((item) => item && typeof item === "object" && typeof item.text === "string" && Object.keys(item).every((key) => ["text", "bold", "italic", "href"].includes(key)))) out.push(node);
      node.forEach((item) => walk(item, inProse || isProse));
    } else if (node && typeof node === "object") Object.values(node).forEach((value) => walk(value, inProse));
  };
  walk(blocks, false);
  return out;
}
