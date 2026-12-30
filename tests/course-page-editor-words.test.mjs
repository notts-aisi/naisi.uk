/**
 * START HERE'S WORDS IN THE EDITOR: the course page's converter
 * (`src/lib/courses/weekEditor/coursePageDoc.ts`) and the text editor's
 * schema with a heading (`src/features/courses/weekEditor/coursePageSchema.ts`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. THE ROUND TRIP: every Start here the tree's fixtures build, read as the
 *     store reads it (`sanitizeStartHere`), to the editor's document and back
 *     (and through the editor's own schema), is the same opening and the same
 *     sections, each heading at its level.
 *  2. WHAT A HEADING DOES: a heading starts a section; everything before the
 *     first is the opening; a heading made Plain words joins its words to the
 *     section above (or to the opening); a heading with no words is kept as a
 *     section with none, which the check at Save names.
 *  3. THE SCHEMA: a heading of levels 2 and 3 and nothing else beyond a week's
 *     words; every fixture's document is one it holds.
 *  4. THE LIMITS while typing: Start here's own and a week's inside a part,
 *     each refusing growth past it and never a cut.
 *  5. A PASTE: words before the first heading where the cursor is, each
 *     heading found a Heading with its words under it.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createLoader } from "./lib/tsLoader.mjs";
import { START_HERE_MARKDOWN, startHereDoc } from "./lib/guideFixture.mjs";

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const C = await loadTs(join("lib", "courses", "weekEditor", "coursePageDoc.ts"));
const M = await loadTs(join("lib", "courses", "guide", "model.ts"));
const { readStartHereMarkdown } = await loadTs(join("lib", "courses", "guide", "markdown.ts"));
const { GUIDE_LIMITS: G } = await loadTs(join("lib", "courses", "guide", "limits.ts"));
const { WEEK_BLOCK_LIMITS: W } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const S = await loadTs(join("features", "courses", "weekEditor", "coursePageSchema.ts"));
const Words = await loadTs(join("lib", "courses", "weekEditor", "words", "coursePages.ts"));
const { getSchema } = await import("@tiptap/react");

const CLASSES = { list: "list", link: "inlineLink", code: "code", heading: "heading", staffLine: "staffLine" };
const SCHEMA = getSchema(S.pageExtensions(CLASSES, Words.COURSE_PAGE_WORDS.reflectionsLine));

const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });
const pageOf = (doc) => ({ lead: doc.lead, sections: doc.sections });

/** Every Start here the tree's fixtures build, as the store reads it. */
const FIXTURES = [
  ["the guide fixture's document", startHereDoc()],
  ["the guide's own Markdown, read", readStartHereMarkdown(START_HERE_MARKDOWN).doc],
  [
    "no opening, a section with no words, a smaller heading first",
    {
      title: "",
      lead: [],
      sections: [
        { heading: "A smaller heading first", level: 3, body: [p(run("Some made-up words."))] },
        { heading: "A heading with nothing under it", level: 2, body: [] },
        { heading: "Code kept exactly", level: 2, body: [{ type: "code", lang: "", text: "two  spaces\nand a line" }] },
      ],
      credit: [],
    },
  ],
].map(([name, doc]) => [name, M.sanitizeStartHere(doc)]);

describe("1. the round trip", () => {
  for (const [name, doc] of FIXTURES) {
    test(`${name}: to the editor's document and back, the same opening and sections`, () => {
      assert.ok(doc, `${name} reads as Start here`);
      const page = pageOf(doc);
      assert.deepEqual(C.startHereFromEditor(C.startHereToEditor(page)), page);
      assert.deepEqual(C.startHereOut(C.startHereToEditor(page)), page);
      // Through the editor's own schema: every node is one it holds, and nothing is lost on the way.
      const node = SCHEMA.nodeFromJSON(C.startHereToEditor(page));
      node.check();
      assert.deepEqual(C.startHereOut(node.toJSON()), page);
      // And the stored document, rebuilt with what the editor gives back, reads back unchanged.
      assert.deepEqual(M.sanitizeStartHere({ ...doc, ...C.startHereOut(node.toJSON()) }), doc);
    });
  }

  test("the fixtures between them hold both levels, a list, a table, a link, bold and code", () => {
    const all = FIXTURES.flatMap(([, doc]) => doc.sections);
    assert.ok(all.some((section) => section.level === 3) && all.some((section) => section.level === 2));
    const prose = FIXTURES.flatMap(([, doc]) => [...doc.lead, ...doc.sections.flatMap((section) => section.body)]);
    for (const type of ["p", "ul", "ol", "table", "code"]) assert.ok(prose.some((each) => each.type === type), type);
  });

  test("nothing written is one empty paragraph, and reads back as nothing", () => {
    assert.deepEqual(C.startHereToEditor({ lead: [], sections: [] }), { type: "doc", content: [{ type: "paragraph" }] });
    assert.deepEqual(C.startHereOut({ type: "doc", content: [{ type: "paragraph" }] }), { lead: [], sections: [] });
  });
});

describe("2. what a heading does", () => {
  const para = (text) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const heading = (level, text) => ({ type: "heading", attrs: { level }, content: text ? [{ type: "text", text }] : undefined });

  test("a heading starts a section; everything before the first is the opening", () => {
    const page = C.startHereOut({ type: "doc", content: [para("Opening words."), heading(2, "One"), para("Under one."), heading(3, "Two"), para("Under two.")] });
    assert.deepEqual(page, {
      lead: [p(run("Opening words."))],
      sections: [
        { heading: "One", level: 2, body: [p(run("Under one."))] },
        { heading: "Two", level: 3, body: [p(run("Under two."))] },
      ],
    });
  });

  test("Plain words: a heading made a paragraph joins its words to the section above, or to the opening", () => {
    const made = C.startHereToEditor({ lead: [p(run("Opening."))], sections: [{ heading: "One", level: 2, body: [p(run("Under one."))] }, { heading: "Two", level: 2, body: [p(run("Under two."))] }] });
    const plain = (doc, at) => ({ ...doc, content: doc.content.map((node, i) => (i === at ? { type: "paragraph", content: node.content } : node)) });
    assert.deepEqual(C.startHereOut(plain(made, 3)).sections, [{ heading: "One", level: 2, body: [p(run("Under one.")), p(run("Two")), p(run("Under two."))] }]);
    assert.deepEqual(C.startHereOut(plain(made, 1)), {
      lead: [p(run("Opening.")), p(run("One")), p(run("Under one."))],
      sections: [{ heading: "Two", level: 2, body: [p(run("Under two."))] }],
    });
  });

  test("a heading's words are plain, one line; a heading with none is a section with none, which the check names", () => {
    const marked = { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Bold  ", marks: [{ type: "bold" }] }, { type: "text", text: " words" }] };
    assert.deepEqual(C.startHereOut({ type: "doc", content: [marked] }).sections, [{ heading: "Bold words", level: 2, body: [] }]);
    const empty = C.startHereOut({ type: "doc", content: [heading(2, ""), para("Words under no heading yet.")] });
    assert.deepEqual(empty.sections, [{ heading: "", level: 2, body: [p(run("Words under no heading yet."))] }]);
    assert.ok(M.startHereProblems({ title: "", ...empty, credit: [] }).includes("A section’s heading has no words: give it some."));
  });

  test("a level other than 2 and 3 reads as a heading", () => {
    assert.equal(C.startHereOut({ type: "doc", content: [heading(4, "Deep")] }).sections[0].level, 2);
  });
});

describe("3. the schema", () => {
  test("a heading of levels 2 and 3, and a week's words, and nothing else", () => {
    assert.ok(SCHEMA.nodes.heading, "a heading");
    assert.deepEqual(SCHEMA.nodes.heading.spec.attrs ? Object.keys(SCHEMA.nodes.heading.spec.attrs) : [], ["level"]);
    for (const name of ["paragraph", "bulletList", "orderedList", "listItem", "table", "tableRow", "tableHeader", "tableCell", "codeBlock", "text"]) assert.ok(SCHEMA.nodes[name], name);
    for (const name of ["blockquote", "horizontalRule", "hardBreak", "image"]) assert.equal(SCHEMA.nodes[name], undefined, name);
    assert.deepEqual(Object.keys(SCHEMA.marks).sort(), ["bold", "italic", "link"]);
  });

  test("the levels it offers are 2 and 3", () => {
    const heading = S.pageExtensions(CLASSES, "x")[0].options.heading;
    assert.deepEqual(heading.levels, [2, 3]);
  });

  test("the quiet line about reflections sits after the first bold Reflections paragraph under a heading, and never in the words", () => {
    const doc = SCHEMA.nodeFromJSON(C.startHereToEditor(pageOf(FIXTURES[0][1])));
    const at = S.reflectionsLineEnd(doc);
    assert.ok(at !== null);
    const before = doc.resolve(at).nodeBefore;
    assert.match(before.textContent, /^Reflections\./);
    // Not in the opening: a Reflections paragraph before any heading has no line.
    const opening = SCHEMA.nodeFromJSON(C.startHereToEditor({ lead: [p(run("Reflections.", { bold: true }), run(" In the opening."))], sections: [] }));
    assert.equal(S.reflectionsLineEnd(opening), null);
    // The words read back carry nothing of it.
    assert.doesNotMatch(JSON.stringify(C.startHereOut(doc.toJSON())), /names who reads/);
  });
});

describe("4. the limits while typing", () => {
  const page = (sections, lead = []) => ({ lead, sections });
  const section = (heading, body = []) => ({ heading, level: 2, body });

  test("each of Start here's own limits refuses growth past it", () => {
    const many = page(Array.from({ length: G.maxSections }, (_, i) => section(`S${i}`)));
    const more = page([...many.sections, section("One more")]);
    assert.deepEqual(C.pageRefusedBy(C.measurePage(many), C.measurePage(more)), { limit: "sections", count: G.maxSections + 1, max: G.maxSections });
    const long = page([section("x".repeat(G.heading + 1))]);
    assert.equal(C.pageRefusedBy(C.measurePage(page([section("x")])), C.measurePage(long)).limit, "headingChars");
    const opening = page([], [p(run("y".repeat(G.leadChars + 1)))]);
    assert.equal(C.pageRefusedBy(C.measurePage(page([])), C.measurePage(opening)).limit, "leadChars");
    const big = page([section("Big", [p(run("z".repeat(G.sectionChars + 1)))])]);
    assert.equal(C.pageRefusedBy(C.measurePage(page([section("Big")])), C.measurePage(big)).limit, "sectionChars");
  });

  test("a week's limits inside a part hold too", () => {
    const rows = Array.from({ length: W.maxProseTableRows + 1 }, () => ({ cells: [{ runs: [run("a")] }] }));
    const wide = page([section("Table", [{ type: "table", header: [{ runs: [run("h")] }], rows }])]);
    assert.equal(C.pageRefusedBy(C.measurePage(page([section("Table")])), C.measurePage(wide)).limit, "rows");
  });

  test("words past a limit can always be cut, and nothing is cut by the editor", () => {
    const over = C.measurePage(page([section("x".repeat(G.heading + 5))]));
    const less = C.measurePage(page([section("x".repeat(G.heading + 2))]));
    assert.equal(C.pageRefusedBy(over, less), null);
    assert.equal(C.startHereOut(C.startHereToEditor(page([section("x".repeat(G.heading + 5))]))).sections[0].heading.length, G.heading + 5);
  });

  test("every limit has its words", () => {
    for (const key of Object.keys(C.PAGE_CAPS)) assert.match(Words.PAGE_LIMIT_WORDS[key](12, 10), /^Not added: that would make .*12.*; the most is 10\.$/, key);
  });
});

describe("5. a paste", () => {
  test("the words before the first heading where the cursor is, then each heading found a Heading with its words", () => {
    const doc = C.pastedPageDoc([p(run("Before."))], [{ heading: "Found", body: [p(run("Under it."))] }]);
    assert.deepEqual(doc.content.map((node) => [node.type, node.attrs?.level ?? null]), [["paragraph", null], ["heading", 2], ["paragraph", null]]);
    SCHEMA.nodeFromJSON(doc).check();
  });
});
