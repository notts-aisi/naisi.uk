/**
 * START HERE'S DATES IN THE EDITOR: a date from the course is put in from the
 * toolbar, drawn as a chip of what a participant reads now, and leaves the
 * editor as its name in braces, never the date the chip shows.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The page's world is `tests/lib/intakeHubWorld.mjs` (Spring 2027's AGI
 * Strategy intake names the AGI course's Spring run; Tess leads it).
 *
 * Held:
 *  1. THE CONVERTER: each slot in the stored words (the opening, a heading,
 *     a list, a table's cell, with its marks; never code) is a node of its own
 *     in the editor's document and its name in braces again out of it, as
 *     written.
 *  2. THE SCHEMA: the node is one inline piece; a copy of it is its name in
 *     braces; its name typed by hand or pasted becomes one in the same
 *     change, never in code; the menu's change puts one in with the marks of
 *     the words there; taking out its one position takes it away whole, and
 *     so do the keymap's own Backspace and Delete when it is chosen; in a
 *     heading its marks go and the slot stays. The editor registers the
 *     plugins that do this, and the one that keeps a heading's words plain.
 *  3. THE ROUND TRIP (a property, over pages made at random from a fixed
 *     seed): what leaves the editor is the words that went in, with a chip
 *     drawn for each slot and each slot's name where its chip was; the
 *     converter is handed the words alone, so it adds no date.
 *  4. THE TOOLBAR AND THE MENU: Heading, then "Date from the course", after
 *     one rule; the menu's five, each with what a participant reads now.
 *  5. THE PAGE hands the editor each date as the member's page fills it, from
 *     the run and its course, and nothing about any person.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { startHereDoc } from "./lib/guideFixture.mjs";
import { SPRING, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { COURSE, makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__startHereDatesEditor");
const { loadTs, draw } = w;

const C = await loadTs(join("lib", "courses", "weekEditor", "coursePageDoc.ts"));
const S = await loadTs(join("features", "courses", "weekEditor", "coursePageSchema.ts"));
const Slots = await loadTs(join("lib", "courses", "guide", "slots.ts"));
const { COURSE_PAGE_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "coursePages.ts"));
const { DATE_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "startHereDates.ts"));
const { dateChips } = await loadTs(join("features", "courses", "weekEditor", "coursePage", "StartHereWords.tsx"));
const EditorPage = (await loadTs(join("app", "(app)", "edit", "[runId]", "pages", "[page]", "page.tsx"))).default;
const { getSchema } = await import("@tiptap/react");
const { EditorState, NodeSelection, TextSelection } = await import("@tiptap/pm/state");
const { baseKeymap } = await import("@tiptap/pm/commands");

const CLASSES = { list: "list", link: "inlineLink", code: "code", heading: "heading", staffLine: "staffLine", slot: "dateChip" };
/** Made-up facts: Wed 7 May 2031 to Tue 3 Jun, work due at 4:30pm. */
const FACTS = Slots.startHereFacts(
  { startDate: "2031-05-07", weekPlan: [1, 2, 3, 4].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })) },
  { dayBeforeTime: "16:30" },
);
const CHIPS = dateChips(FACTS);
const EXTENSIONS = S.pageExtensions(CLASSES, COURSE_PAGE_WORDS.reflectionsLine, CHIPS);
const SCHEMA = getSchema(EXTENSIONS);

const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });
const DATED = {
  lead: [p(run("We start on "), run("{first day}", { bold: true }), run(" and end on {last day}."))],
  sections: [
    { heading: "Weeks from {week starts}", level: 2, body: [{ type: "ul", items: [{ runs: [run("Each ends on {week ends}.")] }] }] },
    {
      heading: "When work is due",
      level: 3,
      body: [
        { type: "table", header: [{ runs: [run("When")] }, { runs: [run("What")] }], rows: [{ cells: [{ runs: [run("{Due Time}")] }, { runs: [run("The written answer", { italic: true })] }] }] },
        { type: "code", lang: "", text: "{first day} in code is words" },
      ],
    },
  ],
};

/** Every node of a document, in order, with what it is in. */
function nodesIn(json, parent = null, out = []) {
  for (const node of json.content ?? []) {
    out.push({ node, parent: parent?.type ?? null });
    nodesIn(node, node, out);
  }
  return out;
}
const slotsIn = (json) => nodesIn(json).filter(({ node }) => node.type === C.SLOT_NODE);

// ---------------------------------------------------------------------------
// 1. The converter
// ---------------------------------------------------------------------------

describe("1. the converter: a slot is a node of its own in the editor, and its name in braces out of it", () => {
  test("each slot in the stored words is a node, with its marks and as written; code keeps its words", () => {
    const json = C.startHereToEditor(DATED);
    const slots = slotsIn(json).map(({ node, parent }) => [parent, node.attrs.name, (node.marks ?? []).map((mark) => mark.type).join(",")]);
    assert.deepEqual(slots, [
      ["paragraph", "first day", "bold"],
      ["paragraph", "last day", ""],
      ["heading", "week starts", ""],
      ["paragraph", "week ends", ""],
      ["paragraph", "Due Time", ""],
    ]);
    const code = nodesIn(json).find(({ node }) => node.type === "codeBlock").node;
    assert.deepEqual(code.content, [{ type: "text", text: "{first day} in code is words" }]);
  });

  test("out of the editor, the same words: every slot its name in braces, as written", () => {
    const json = C.startHereToEditor(DATED);
    assert.deepEqual(C.startHereFromEditor(json), DATED);
    assert.deepEqual(C.startHereOut(json), DATED);
    // Through the editor's own schema: a document it holds, and the same words back.
    const node = SCHEMA.nodeFromJSON(json);
    node.check();
    assert.deepEqual(C.startHereOut(node.toJSON()), DATED);
  });

  test("words with no slot go in and come out exactly as they did", () => {
    const page = { lead: startHereDoc().lead, sections: startHereDoc().sections };
    assert.ok(slotsIn(C.startHereToEditor(page)).length === 0);
    assert.deepEqual(C.startHereOut(C.startHereToEditor(page)), page);
  });

  test("a paste's words: each slot it holds is a node too", () => {
    const pasted = C.pastedPageDoc([p(run("Pasted: {first day}."))], [{ heading: "From {last day}", body: [p(run("Under it."))] }]);
    assert.deepEqual(slotsIn(pasted).map(({ node, parent }) => [parent, node.attrs.name]), [["paragraph", "first day"], ["heading", "last day"]]);
  });
});

// ---------------------------------------------------------------------------
// 2. The schema
// ---------------------------------------------------------------------------

describe("2. the node, its copy, and the changes that make and take it", () => {
  const plugins = () => [S.plainHeadingsPlugin(), S.typedSlotsPlugin()];
  const stateOf = (content) => EditorState.create({ schema: SCHEMA, doc: SCHEMA.nodeFromJSON({ type: "doc", content }), plugins: plugins() });
  const para = (text, marks) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
  const outOf = (state) => C.startHereOut(state.doc.toJSON());

  test("one inline piece; a copy of it is its name in braces, never the date its chip shows", () => {
    const type = SCHEMA.nodes[C.SLOT_NODE];
    assert.ok(type && type.isInline && type.isAtom && type.spec.selectable);
    const node = type.create({ name: "first day" });
    assert.deepEqual(type.spec.toDOM(node), ["span", { "data-date-slot": "first day" }, "{first day}"]);
    assert.equal(type.spec.toText({ node }), "{first day}");
    assert.ok(!JSON.stringify(type.spec.toDOM(node)).includes(FACTS["first day"]));
  });

  test("its name in braces typed by hand becomes one in the same change, with the words' marks; never in code", () => {
    const start = stateOf([para("Starts ", [{ type: "italic" }]), { type: "codeBlock", content: [{ type: "text", text: "code " }] }]);
    const typedAt = start.apply(start.tr.setSelection(TextSelection.create(start.doc, 8)));
    const typed = typedAt.applyTransaction(typedAt.tr.insertText("{first day}")).state;
    const slots = slotsIn(typed.doc.toJSON());
    assert.deepEqual(slots.map(({ node }) => [node.attrs.name, (node.marks ?? []).map((mark) => mark.type).join(",")]), [["first day", "italic"]]);
    const codeAt = typed.doc.firstChild.nodeSize + 6;
    const inCode = typed.applyTransaction(typed.tr.insertText("{last day}", codeAt)).state;
    assert.equal(slotsIn(inCode.doc.toJSON()).length, 1, "code keeps its words");
    assert.deepEqual(outOf(inCode).lead, [p(run("Starts {first day}", { italic: true })), { type: "code", lang: "", text: "code {last day}" }]);
  });

  test("a name it does not know, typed, stays words", () => {
    const start = stateOf([para("From ")]);
    const typed = start.applyTransaction(start.tr.insertText("{first week}", 6)).state;
    assert.equal(slotsIn(typed.doc.toJSON()).length, 0);
  });

  test("the menu's change puts one in where the cursor is, with the marks there; taking out its one position takes it away whole", () => {
    const start = stateOf([para("Bold words", [{ type: "bold" }])]);
    const at = start.apply(start.tr.setSelection(TextSelection.create(start.doc, 6)));
    const put = at.applyTransaction(at.tr.replaceSelectionWith(SCHEMA.nodes[C.SLOT_NODE].create({ name: "due time" }), true)).state;
    assert.deepEqual(outOf(put).lead, [p(run("Bold {due time}words", { bold: true }))]);
    const gone = put.applyTransaction(put.tr.delete(6, 7)).state;
    assert.deepEqual(outOf(gone).lead, [p(run("Bold words", { bold: true }))]);
    assert.equal(slotsIn(gone.doc.toJSON()).length, 0);
  });

  test("Backspace and Delete through the keymap's own commands: a chip chosen goes whole, the words and marks beside it kept", () => {
    // The keymap's own Backspace and Delete (ProseMirror's base keymap, which the editor's keymap runs the same
    // three commands of), on a page whose chip sits between two words.
    const chipped = stateOf([{ type: "paragraph", content: [{ type: "text", text: "Due ", marks: [{ type: "bold" }] }, { type: C.SLOT_NODE, attrs: { name: "due time" }, marks: [{ type: "bold" }] }, { type: "text", text: " then", marks: [{ type: "bold" }] }] }]);
    const press = (state, key) => {
      let next = null;
      const handled = baseKeymap[key](state, (tr) => {
        next = state.applyTransaction(tr).state;
      });
      return { handled, next };
    };
    // The caret just after the chip: the arrows choose it first (a chip is one selectable piece), so a press of
    // either key meets it chosen.
    for (const key of ["Backspace", "Delete"]) {
      const chosen = chipped.apply(chipped.tr.setSelection(NodeSelection.create(chipped.doc, 5)));
      assert.equal(chosen.selection.node?.type.name, C.SLOT_NODE, `${key}: the chip is what is chosen`);
      const { handled, next } = press(chosen, key);
      assert.equal(handled, true, `${key}: the keymap takes the press`);
      assert.equal(slotsIn(next.doc.toJSON()).length, 0, `${key}: the chip is gone`);
      assert.equal(next.doc.textContent, "Due  then", `${key}: whole, and nothing else with it`);
      // Stored as the words always are, their spaces folded, the marks kept.
      assert.deepEqual(outOf(next).lead, [p(run("Due then", { bold: true }))], key);
    }
    // Not chosen, with the caret just after it, the keymap leaves the press to the editor's view (its rule for a
    // piece before the caret takes that piece's one position, the change held in the test above): nothing half done.
    const after = chipped.apply(chipped.tr.setSelection(TextSelection.create(chipped.doc, 6)));
    assert.equal(press(after, "Backspace").handled, false);
  });

  test("in a heading the slot stays and its marks go, as a heading's words are plain", () => {
    const start = stateOf([{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "From " }, { type: C.SLOT_NODE, attrs: { name: "first day" } }] }]);
    const marked = start.applyTransaction(start.tr.addMark(1, start.doc.firstChild.nodeSize - 1, SCHEMA.marks.bold.create())).state;
    assert.deepEqual(slotsIn(marked.doc.toJSON()).map(({ node }) => node.marks ?? []), [[]]);
    assert.equal(outOf(marked).sections[0].heading, "From {first day}");
  });

  test("the editor registers its plugins: the limits, the staff line, a heading's plain words and the typed slots", () => {
    const keys = EXTENSIONS.find((extension) => extension.name === "coursePageKeys");
    const made = keys.config.addProseMirrorPlugins.call({ editor: { isDestroyed: true } });
    assert.deepEqual(made.map((plugin) => plugin.key.replace(/\$\d*$/, "")), ["coursePageLimits", "coursePageReflections", "coursePagePlainHeadings", "coursePageTypedSlots"]);
  });
});

// ---------------------------------------------------------------------------
// 3. No date is stored by the editor
// ---------------------------------------------------------------------------

/** A small fixed-seed generator, so a failure names a page that can be made again. */
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe("3. over pages made at random, what leaves the editor is the words that went in, each slot's name where its chip was", () => {
  const WORDS = ["the", "course", "week", "made", "up", "words", "lamp", "harbour"];
  const SLOT_NAMES = [...Slots.START_HERE_SLOTS, "First Day", "Week Ends"];
  const MARKS = [{}, { bold: true }, { italic: true }, { href: "https://example.org/made-up" }];

  function pageAt(seed) {
    const r = random(seed);
    const pick = (list) => list[Math.floor(r() * list.length)];
    const wanted = [];
    const line = () => {
      const runs = [];
      for (let i = 0, n = 1 + Math.floor(r() * 4); i < n; i += 1) {
        const marks = pick(MARKS);
        if (r() < 0.45) {
          const name = pick(SLOT_NAMES);
          wanted.push(`{${name}}`);
          runs.push(run(`${pick(WORDS)} {${name}} ${pick(WORDS)}`, marks));
        } else runs.push(run(`${pick(WORDS)} ${pick(WORDS)}`, marks));
      }
      return runs;
    };
    const prose = () => {
      const out = [];
      for (let i = 0, n = 1 + Math.floor(r() * 3); i < n; i += 1) {
        const shape = r();
        if (shape < 0.5) out.push(p(...line()));
        else if (shape < 0.75) out.push({ type: "ul", items: [{ runs: line() }, { runs: line() }] });
        else out.push({ type: "table", header: [{ runs: line() }, { runs: line() }], rows: [{ cells: [{ runs: line() }, { runs: line() }] }] });
      }
      return out;
    };
    const heading = () => {
      if (r() < 0.4) {
        const name = pick(SLOT_NAMES);
        wanted.push(`{${name}}`);
        return `${pick(WORDS)} {${name}}`;
      }
      return `${pick(WORDS)} ${pick(WORDS)}`;
    };
    const page = { lead: prose(), sections: Array.from({ length: 1 + Math.floor(r() * 3) }, () => ({ heading: heading(), level: r() < 0.5 ? 2 : 3, body: prose() })) };
    return { page: C.startHereOut(C.startHereToEditor(page)), wanted };
  }

  test("over 300 pages made at random: the same words back out, a chip for each slot, each slot left as its name, and the converter adds nothing of the course's dates", () => {
    // The last two checks hold the converter's own shape: it is handed the words alone, never the course's dates
    // or the chips' words, and the random words hold no date, so a converter that came to read the dates (to fill
    // a slot on the way out) would fail here. That a chip's drawn words never come back into the words is held by
    // the node's copy (section 2) and the browser's check of what is stored.
    const dates = Object.values(FACTS).filter(Boolean);
    for (let seed = 1; seed <= 300; seed += 1) {
      const { page, wanted } = pageAt(seed);
      const json = C.startHereToEditor(page);
      // The editor draws a chip for each slot.
      assert.equal(slotsIn(json).length, wanted.length, `seed ${seed}: a chip for each slot`);
      const node = SCHEMA.nodeFromJSON(json);
      node.check();
      const out = C.startHereOut(node.toJSON());
      assert.deepEqual(out, page, `seed ${seed}: the same words out`);
      const saved = JSON.stringify(out);
      for (const slot of wanted) assert.ok(saved.includes(slot), `seed ${seed}: ${slot} saved as its name`);
      for (const chip of Object.values(CHIPS)) assert.ok(!saved.includes(chip), `seed ${seed}: the converter added a chip's words`);
      for (const date of dates) assert.ok(!saved.includes(date), `seed ${seed}: the converter added the date ${date}`);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The toolbar and the menu
// ---------------------------------------------------------------------------

describe("4. the toolbar's two word presses, and the menu of the five", () => {
  test("Heading, then Date from the course, after one rule, each drawn as its words", async () => {
    const Toolbar = (await loadTs(join("components", "ui", "EditorToolbar.tsx"))).default;
    const tools = ["Bold", "Italic"].map((label, i) => ({ key: `k${i}`, label, icon: "bold", onPress: () => {} }));
    const html = renderToStaticMarkup(
      createElement(Toolbar, {
        label: "Text",
        tools,
        onLeave: () => {},
        choice: [
          { key: "heading", label: "Heading", current: "Plain words", expanded: false, onPress: () => {} },
          { key: "date", label: DATE_WORDS.menu, expanded: true, onPress: () => {} },
        ],
      }),
    );
    assert.deepEqual([...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]), ["Bold", "Italic", "Heading: Plain words", "Date from the course"]);
    assert.equal(html.match(/aria-hidden="true" class="[^"]*rule|class="[^"]*rule[^"]*" aria-hidden="true"/g)?.length, 1, "one rule");
    assert.match(html, /aria-label="Date from the course"[^>]*aria-expanded="true"[^>]*aria-haspopup="true"[^>]*><span>Date from the course<\/span>/);
  });

  test("the menu's five, each with what a participant reads now; the plain words before the course has a date", () => {
    assert.deepEqual(Object.values(CHIPS), [
      "First day: Wed 7 May",
      "Last day: Tue 3 Jun",
      "Day a week starts: Wednesday",
      "Day a week ends: Tuesday",
      "Time work is due the day before: 4:30pm",
    ]);
    const none = dateChips(Slots.startHereFacts({ startDate: "", weekPlan: [] }, null));
    assert.deepEqual(Object.values(none), [
      "First day: your first week",
      "Last day: your last week",
      "Day a week starts: the first day of each week",
      "Day a week ends: the last day of each week",
      "Time work is due the day before: the time your week’s page gives",
    ]);
  });

  test("the field offers the date in a heading and in a table, never in code; and its menu is the five in order", () => {
    const source = readFileSync(join(SRC, "features", "courses", "weekEditor", "coursePage", "StartHereWords.tsx"), "utf8");
    assert.match(source, /const dateChoice: EditorToolChoice = \{[\s\S]*?disabled: Boolean\(at\?\.code\),/);
    assert.match(source, /choice=\{\[headingChoice, dateChoice\]\}/);
    assert.match(source, /items=\{START_HERE_SLOTS\.map\(\(slot\) => \(\{ key: slot, label: chips\[slot\] \?\? DATE_WORDS\.names\[slot\], onPress: \(\) => putDate\(slot\) \}\)\)\}/);
    // Put in through the editor's own change: never words handed in as markup.
    assert.match(source, /view\.dispatch\(state\.tr\.replaceSelectionWith\(type\.create\(\{ name: slot \}\), true\)/);
  });

  test("a heading's words stay plain in the toolbar: no bold, italic or link, and the link's key opens nothing there", () => {
    const source = readFileSync(join(SRC, "features", "courses", "weekEditor", "coursePage", "StartHereWords.tsx"), "utf8");
    for (const key of ["bold", "italic"]) assert.match(source, new RegExp(`key: "${key}",[^\\n]*disabled: inHeading,`));
    assert.match(source, /key: "link",[^\n]*disabled: inHeading \|\| /);
    assert.match(source, /if \(!editor \|\| readOnly \|\| editor\.isActive\("heading"\)\) return;/, "Mod-k in a heading");
  });

  test("a paste's links: the line counts the links kept after the heading's plain words took theirs", () => {
    const source = readFileSync(join(SRC, "features", "courses", "weekEditor", "coursePage", "StartHereWords.tsx"), "utf8");
    assert.match(source, /const linksInto = countsIn\(plan\.into, headings\)\.links;/);
    assert.match(source, /const linksPlanned = linksInto \+ \(plan\.parts\?\.inTexts\.links \?\? 0\);/);
    assert.match(source, /linksKept: linksPlanned - linksInto \+ countsIn\(landed\.into, headings\)\.links/);
  });
});

// ---------------------------------------------------------------------------
// 5. The page
// ---------------------------------------------------------------------------

describe("5. the page hands the editor each date as the member's page fills it", () => {
  const RUN_PATH = `courseRuns/${SPRING}`;
  beforeEach(() => {
    mock.timers.setTime(NOW.getTime());
    const seed = intakeHubSeed();
    seed[RUN_PATH] = { ...seed[RUN_PATH], weekPlan: [1, 2, 3].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })), startHere: startHereDoc() };
    seed[`courses/${COURSE.agi}`] = { ...seed[`courses/${COURSE.agi}`], dayBeforeDueTime: "12:00" };
    w.reset(seed);
  });

  for (const who of ["tess", "zach"]) {
    test(`${who}: the run's own dates and the course's time, and the words of no person`, async () => {
      const page = await draw(who, EditorPage, { runId: SPRING, page: "start-here" });
      assert.equal(page.to, null);
      const { dates } = page.element.props.data;
      // The Spring run starts on its own Monday; three taught weeks, so its last day is the Sunday two weeks on.
      assert.deepEqual(dates, Slots.startHereFacts(w.world.db.read(RUN_PATH), { dayBeforeTime: "12:00" }));
      assert.equal(dates["due time"], "noon");
      assert.deepEqual(Object.keys(dates), [...Slots.START_HERE_SLOTS]);
    });
  }

  test("before the course has a start date: no dates, so each chip says its plain words", async () => {
    w.world.db.poke(RUN_PATH, { startDate: "" });
    const { dates } = (await draw("tess", EditorPage, { runId: SPRING, page: "start-here" })).element.props.data;
    assert.deepEqual(dates, { "first day": null, "last day": null, "week starts": null, "week ends": null, "due time": "noon" });
  });
});
