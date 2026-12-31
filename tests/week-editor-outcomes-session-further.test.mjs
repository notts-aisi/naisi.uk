/**
 * THE WEEK EDITOR'S FORMS FOR THE OUTCOMES, IN THE SESSION AND GO FURTHER.
 * Run with `npm test` (no emulator, no credentials).
 *
 * The forms are drawn by hand (React's hooks drawn by `tests/lib/
 * handRenderer.mjs`) inside the editor's own panel (`Panel.tsx`), over the
 * page's own store (`store.ts`), the list's drag file and the words slot
 * stood in by their names (each brings a React of its own). Every Save goes
 * through the real Save route, as the intake's lead and as an admin, each
 * first sent by the lead of the term's other intake and by a member of the
 * course's group and refused for both with nothing written. What is stored is
 * held to what a paste of the same week stores: written out as Markdown and
 * read back, it is the same blocks, ids and all.
 *
 *  1. ADDING THEM: the add menu offers the outcomes at the top only, In the
 *     session and Go further at the top and in a section; each starts empty
 *     with new ids, and the editor's gate is unchanged for everybody else.
 *  2. THE OUTCOMES: the heading and each line typed on the page; the lines
 *     added (the focus on the new line's place on the page), dragged into
 *     order and saved; the count near the most, Add off at it; outcomes with
 *     no words said before a Save, and stopped by the page's own check; the
 *     quiet public marker follows the public page.
 *  3. IN THE SESSION: its words and what to do before coming typed on the
 *     page, its minutes in the panel ("No minutes yet" until set), at the
 *     top and in a section, saved; the part of the panel under the minutes
 *     draws nothing yet.
 *  4. GO FURTHER: pieces added in the panel (the focus on the new piece's
 *     link), each piece's settings (its link first, refused when it is not
 *     https, then a reading's fields with no ticks or minutes), dragged into
 *     order with its settings following it, saved; its heading and opening
 *     words typed on the page; a piece's link drawn on the page and in
 *     "Open it" only as an https address built where it is drawn.
 *  5. EACH KIND DRAWN IN THE MEMBER'S WORDS, with the member's page's own
 *     drawing read for the same words.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { account } from "./lib/hubAttendanceWorld.mjs";
import { COURSE_TWO, RUN_TWO, TERM, termDoc } from "./lib/perCourseTermWorld.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { sectionedWeekBlocks, syntheticWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { COURSE, NOW, RUN, makeWeeksTabWorld, textOf, weeksTabSeed } from "./lib/weeksTabWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__weekEditorFurther");
const { world, draw, call, courseRoute, loadTs } = w;

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const EDITOR = join("features", "courses", "weekEditor");
const EDIT = join("app", "(app)", "edit", "[runId]", "weeks", "[weekId]");
const Page = (await loadTs(join(EDIT, "page.tsx"))).default;
const Layout = (await loadTs(join(EDIT, "layout.tsx"))).default;
const R = { save: await courseRoute("runs", "[runId]", "weeks", "[weekId]", "save") };
const store = await loadTs(join("lib", "courses", "weekEditor", "store.ts"));
const moves = await loadTs(join("lib", "courses", "weekEditor", "moves.ts"));
const { publicMarksOf } = await loadTs(join("lib", "courses", "weekEditor", "publicMarks.ts"));
const { cardsOf, railOf } = await loadTs(join("lib", "courses", "weekEditor", "outline.ts"));
const { OUTCOMES_WORDS, OUTCOMES_HEADING } = await loadTs(join("lib", "courses", "weekEditor", "words", "outcomes.ts"));
const { IN_THE_SESSION_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "inTheSession.ts"));
const { GO_FURTHER_WORDS, GO_FURTHER_HEADING } = await loadTs(join("lib", "courses", "weekEditor", "words", "goFurther.ts"));
const { READING_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "reading.ts"));
const { WEEK_BLOCK_LIMITS } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const { weekToMarkdown } = await loadTs(join("lib", "courses", "weekBlocks", "markdownWrite.ts"));
const { readPastedWeek } = await loadTs(join("lib", "courses", "weekBlocks", "paste.ts"));
const { NOT_COUNTED, itemsWords } = await loadTs(join("lib", "courses", "memberPageWords.ts"));
const M = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { kindHasForm } = await loadTs(join(EDITOR, "kindList.ts"));
const KINDS = {
  outcomes: (await loadTs(join(EDITOR, "kinds", "outcomes.tsx"))).default,
  inTheSession: (await loadTs(join(EDITOR, "kinds", "inTheSession.tsx"))).default,
  goFurther: (await loadTs(join(EDITOR, "kinds", "goFurther.tsx"))).default,
};

const SPRING = RUN.agiSpring;
const SPRING_GROUP = "agi-spring-2027-tuesdays__grp00009";
const W1 = `courseRuns/${SPRING}/weeks/w01`;
const AT = { runId: SPRING, weekId: "w01" };
const IDS = { runId: SPRING, weekId: "w01", weekNumber: 1 };
const NONE = { ticks: 0, answers: 0, sent: 0 };
const L = WEEK_BLOCK_LIMITS;
const p = (text) => ({ type: "p", runs: [{ text }] });

/** The editor's world: Autumn as the Weeks tab's suites have it, and Spring 2027 beside it, its week 1 in sections. */
function seed(blocks = sectionedWeekBlocks()) {
  const docs = weeksTabSeed();
  docs[`admissionRounds/${TERM}`] = termDoc();
  docs[`courses/${COURSE_TWO}`] = { title: "Alignment Research", status: "published", kind: "incubator", colour: "alignment" };
  docs[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: COURSE_TWO, courseTitle: "Alignment Research", label: "Spring 2027", status: "draft", startDate: "2027-02-08" });
  docs[`courseRuns/${SPRING}`] = { ...docs[`courseRuns/${SPRING}`], startDate: "2027-02-08" };
  docs["users/nadia"] = userDoc(session("nadia", "committee", true, "Nadia Hassan"));
  docs["users/fern"] = account("fern", "Fern Adler");
  docs["users/mo"] = account("mo", "Mo Lindgren");
  docs[`courseGroups/${SPRING_GROUP}`] = groupDoc({
    runId: SPRING,
    name: "Spring Tuesdays",
    facilitatorUids: ["fern"],
    session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 120, location: "Room S1", meetingUrl: null, notes: "" },
  });
  docs[`courseEnrolments/${SPRING}__mo`] = {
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
  docs[W1] = { ...syntheticWeekDoc({ weekNumber: 1, published: false }), title: "Looking inside a made-up model", blocks };
  return docs;
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset(seed());
});

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const allOf = (blocks) => blocks.flatMap((block) => [block, ...(block.type === "part" ? block.blocks : [])]);
const storedBlock = (id) => allOf(world.db.read(W1).blocks).find((block) => block.id === id) ?? null;

async function dataFor(who) {
  const page = await draw(who, Page, AT);
  assert.equal(page.to, null, `${who} was sent to ${page.to}`);
  return page.element.props.data;
}

const REFUSED = [
  ["nadia", "the lead of the term's other intake"],
  ["mo", "a member placed in the course's group"],
];

/** A Save of the store's week through the real route, as `who`, first refused for each caller it must refuse. */
async function saveAs(who, state) {
  const built = store.saveBodyOf(state);
  assert.ok(built.ok, JSON.stringify(built));
  for (const [refused, what] of REFUSED) {
    const before = everything();
    const answer = await call(refused, R.save.PUT, AT, { body: built.body, course: true });
    assert.equal(answer.status, 403, `${what}: ${JSON.stringify(answer.body)}`);
    assert.equal(everything(), before, `${what}: nothing written`);
  }
  const answer = await call(who, R.save.PUT, AT, { body: built.body, course: true });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return answer;
}

/** The id a block added in the editor is stored under: a new block's id is given by the Save (`reminted`, "notHere"). */
function idAfter(answer, id) {
  const entry = (answer.body.reminted ?? []).find((each) => each.from === id);
  assert.ok(entry, `${id}: a new block's id is given by the Save`);
  return entry.to;
}

/** The stored week, written out as Markdown and read back as a paste reads it: the same blocks, ids and all. */
function assertAPasteStoresTheSame() {
  const stored = world.db.read(W1);
  const markdown = weekToMarkdown({ weekNumber: 1, title: stored.title, blocks: stored.blocks });
  const again = readPastedWeek({ markdown, weekNumber: 1, stored: stored.blocks, dayBeforeTime: null });
  assert.deepEqual(again.problems, []);
  assert.deepEqual(again.blocks, stored.blocks);
}

// ---------------------------------------------------------------------------
// The forms, drawn by hand inside the editor's own panel, over the page's store
// ---------------------------------------------------------------------------

const HAND = "__weekEditorFurtherHand";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
/** What the stand-in for the list's drag file was last handed, by the list's id prefix of its rows. */
const drag = { lists: [] };
globalThis.__weekEditorFurtherBrowser = { h, drag };
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__weekEditorFurtherBrowser.h('a', { href, ...rest }, children); }"],
    ["next/navigation", "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} }; }\nexport function usePathname() { return '/edit'; }"],
    ["@/lib/firebase/client", "export function getClientDb() { throw new Error('the editor reached the browser database'); }"],
    // Words with marks, typeable: the slot's own editor brings a React of its own, so one box that hands back what is typed.
    [
      "../ProseSlot",
      "export default function ProseSlot(p) { return globalThis.__weekEditorFurtherBrowser.h('textarea', { 'aria-label': p.label, 'data-line': p.line ? 'line' : 'prose', value: JSON.stringify(p.value), readOnly: p.readOnly, onChange: (e) => p.onChange(JSON.parse(e.target.value)) }); }",
    ],
    // The list's drag: a package with React of its own. It keeps what it is handed, so a test can let a drag go.
    [
      "./EditorListDrag",
      "const B = () => globalThis.__weekEditorFurtherBrowser;\n" +
        "export default function EditorListDrag(p) { B().drag.lists.push(p); return p.children; }\n" +
        "export function useListRow() { return { setNodeRef() {}, handleRef() {}, handleProps: {}, style: undefined, dragging: false }; }",
    ],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const HandPanel = (await hand.loadTs(join(EDITOR, "Panel.tsx"))).default;
const HandKinds = {
  outcomes: (await hand.loadTs(join(EDITOR, "kinds", "outcomes.tsx"))).default,
  inTheSession: (await hand.loadTs(join(EDITOR, "kinds", "inTheSession.tsx"))).default,
  goFurther: (await hand.loadTs(join(EDITOR, "kinds", "goFurther.tsx"))).default,
};
const handInTheSession = await hand.loadTs(join(EDITOR, "panels", "inTheSession.tsx"));

const live = { state: null, dispatch: null };

/** The page as the editor draws it for these three kinds: each of them on the page, and the panel for what is chosen. */
function Editor({ data, readOnly = false }) {
  const hooks = globalThis[HAND];
  // A section chosen to start, so the panel draws a block's form and never the resting panel (whose tools are the page's).
  const [state, dispatch] = hooks.useReducer(store.editorReducer, null, () => ({ ...store.openEditor(data.stored), selected: data.stored.blocks.find((block) => block.type === "part")?.id ?? null }));
  live.state = state;
  live.dispatch = dispatch;
  const countsOf = (id) => data.counts[id] ?? NONE;
  const setBlock = (id, next) => dispatch({ type: "setBlock", id, next });
  const replaceBlocks = (next, select) => dispatch({ type: "replaceBlocks", blocks: next, select });
  const select = (id) => dispatch({ type: "select", id });
  const chooseReading = (id, choice) => dispatch({ type: "chooseReading", id, choice });
  const ctx = {
    ...IDS,
    readOnly,
    selected: state.selected,
    select,
    setBlock,
    blocks: state.blocks,
    stored: state.stored.blocks,
    replaceBlocks,
    publicIds: new Set(),
    countsOf,
    readings: state.readings,
    chooseReading,
    firstStopId: null,
    firstSourceId: null,
    sectionTitleMax: L.partTitle,
    limits: L,
    renderBlock: () => null,
    renderSectionBlocks: () => null,
  };
  const shown = allOf(state.blocks).filter((block) => block.type in HandKinds);
  return h(
    "div",
    null,
    ...shown.map((block) => h(HandKinds[block.type], { key: block.id, block, ctx })),
    h(HandPanel, { blocks: state.blocks, stored: state.stored.blocks, selected: state.selected, setBlock, replaceBlocks, select, readOnly, countsOf, readings: state.readings, chooseReading, ids: IDS, limits: L, tools: {} }),
  );
}

async function editor(data, readOnly = false) {
  live.state = null;
  drag.lists.length = 0;
  const renderer = makeHandRenderer(HAND);
  await renderer.mount(h(Editor, { data, readOnly }));
  return renderer;
}

/** A block added from the add menu at `place`, and chosen, as the add line does it. */
async function addFromMenu(r, place, type) {
  const offered = moves.addMenuOf(place.sectionId === null ? "top" : "section", kindHasForm, live.state.blocks).flatMap((group) => group.offers.map((offer) => offer.type));
  assert.ok(offered.includes(type), `${type} is offered there`);
  const made = moves.addBlock(live.state.blocks, place, type);
  live.dispatch({ type: "replaceBlocks", blocks: made.blocks, select: made.id });
  await r.settle();
  return made.id;
}

const wordsIn = (node) => (typeof node === "string" ? node : (node.children ?? []).map(wordsIn).join(" "));
const named = (r, label) => {
  const found = r.elements().filter((el) => (el.type === "input" || el.type === "textarea") && el.props["aria-label"] === label);
  assert.equal(found.length, 1, `one field named ${label}`);
  return found[0];
};
const fieldLabelled = (r, words) => {
  const labels = r.elements().filter((el) => el.type === "label" && wordsIn(el).trim() === words);
  assert.equal(labels.length, 1, `one field labelled ${words}`);
  return r.elements().find((el) => (el.type === "input" || el.type === "select") && el.props.id === labels[0].props.htmlFor);
};
const buttons = (r, words) => r.elements().filter((el) => el.type === "button" && wordsIn(el).replace(/\s+/g, " ").trim() === words);
const typeInto = async (r, field, value) => {
  field.props.onChange({ target: { value }, currentTarget: { value } });
  await r.settle();
};
const prose = (text) => JSON.stringify([p(text)]);
const blockIn = (id) => allOf(live.state.blocks).find((block) => block.id === id);
const lastDrag = () => drag.lists.at(-1);

/**
 * A press whose panel then moves the focus and says something: a stand-in
 * page records which element by id was given the focus (or the field inside
 * it), once the page is drawn again, and what was said to a screen reader.
 */
async function pressWatched(r, element) {
  const focused = [];
  const said = [];
  const later = [];
  const appended = new Map();
  const page = {
    window: { setTimeout: (fn) => later.push(fn) },
    document: {
      getElementById: (id) =>
        appended.get(id) ??
        (r.elements().some((el) => el.props?.id === id) ? { focus: () => focused.push(id), querySelector: (what) => ({ focus: () => focused.push(`${id} ${what}`) }) } : null),
      createElement: () => ({
        setAttribute() {},
        set textContent(words) {
          if (words) said.push(words);
        },
      }),
      body: { appendChild: (el) => appended.set(el.id, el) },
    },
  };
  const was = { window: Object.getOwnPropertyDescriptor(globalThis, "window"), document: Object.getOwnPropertyDescriptor(globalThis, "document") };
  const install = () => Object.assign(globalThis, page);
  const restore = () => {
    for (const name of ["window", "document"]) {
      if (was[name]) Object.defineProperty(globalThis, name, was[name]);
      else delete globalThis[name];
    }
  };
  install();
  try {
    element.props.onClick({ stopPropagation() {}, preventDefault() {} });
  } finally {
    restore();
  }
  await r.settle();
  install();
  try {
    while (later.length > 0) later.shift()();
  } finally {
    restore();
  }
  return { focused, said };
}

// ---------------------------------------------------------------------------
// 1. Adding them
// ---------------------------------------------------------------------------

describe("1. adding them", () => {
  test("each of the three has a form, and the add menu offers it where the model lets it sit and only there", () => {
    for (const type of ["outcomes", "inTheSession", "goFurther"]) assert.equal(kindHasForm(type), true, type);
    const offered = (where) => moves.addMenuOf(where, kindHasForm).flatMap((group) => group.offers.map((offer) => offer.type));
    for (const type of ["outcomes", "inTheSession", "goFurther"]) assert.ok(offered("top").includes(type), `${type} at the top`);
    for (const type of ["inTheSession", "goFurther"]) assert.ok(offered("section").includes(type), `${type} in a section`);
    assert.ok(!offered("section").includes("outcomes"), "the outcomes sit at the top only");
    assert.equal(moves.startingBlock("outcomes", "section"), null);
  });

  test("each starts empty with a new id: the outcomes headed “After this week you can” with no lines; In the session with no minutes; Go further headed “Go further (optional)” with no pieces", () => {
    const outcomes = moves.startingBlock("outcomes", "top");
    assert.match(outcomes.id, /^oc-[a-z0-9]{10}$/);
    assert.deepEqual({ ...outcomes, id: "x" }, { id: "x", type: "outcomes", heading: OUTCOMES_HEADING, items: [] });
    assert.equal(OUTCOMES_HEADING, "After this week you can");
    const session = moves.startingBlock("inTheSession", "section");
    assert.match(session.id, /^is-[a-z0-9]{10}$/);
    assert.deepEqual({ ...session, id: "x" }, { id: "x", type: "inTheSession", body: [], beforeYouCome: [] }, "no minutes key");
    const further = moves.startingBlock("goFurther", "top");
    assert.match(further.id, /^gf-[a-z0-9]{10}$/);
    assert.deepEqual({ ...further, id: "x" }, { id: "x", type: "goFurther", heading: GO_FURTHER_HEADING, intro: [], items: [] }, "headed as the week's Markdown heads it");
    assert.notEqual(moves.startingBlock("goFurther", "top").id, further.id, "each its own id");
  });

  test("a block added above another at the week's top is listed by the rail where the page draws it: one order, the page's cards", () => {
    /** The blocks in the order the page draws them, its cards flattened; and the rail's rows' blocks, This week worked out set aside. */
    const pageOrder = (blocks) => cardsOf(blocks).flatMap((card) => (card.kind === "section" ? [card.block.id, ...card.block.blocks.map((b) => b.id)] : card.blocks.map(({ block }) => block.id)));
    const railOrder = (blocks) => railOf(blocks).flatMap((row) => (row.blockId === null ? [] : [row.blockId]));
    const outcomes = { id: "oc-rail00001", type: "outcomes", heading: OUTCOMES_HEADING, items: ["A made-up line."] };
    const week = [outcomes, ...sectionedWeekBlocks()];
    assert.deepEqual(railOrder(week), pageOrder(week));
    // Go further added at the very top, above the outcomes, as the add line there does it.
    const added = moves.addBlock(week, { sectionId: null, index: 0 }, "goFurther");
    assert.ok(added, "Go further is offered at the top");
    assert.equal(added.blocks[0].id, added.id, "the page draws it first");
    assert.deepEqual(railOrder(added.blocks), pageOrder(added.blocks), "and the rail lists it first too");
    assert.deepEqual(railOrder(added.blocks).slice(0, 2), [added.id, outcomes.id]);
    // In the session above Why this week: the same.
    const why = { id: "tx-rail00001", type: "text", role: "why", heading: "", time: "", body: [p("A made-up reason.")] };
    const session = moves.addBlock([why, outcomes, ...sectionedWeekBlocks()], { sectionId: null, index: 0 }, "inTheSession");
    assert.deepEqual(railOrder(session.blocks).slice(0, 3), [session.id, why.id, outcomes.id]);
    // Every fixture week: the rail and the page agree.
    for (const blocks of [syntheticWeekBlocks(), sectionedWeekBlocks(), [...sectionedWeekBlocks(), outcomes]]) assert.deepEqual(railOrder(blocks), pageOrder(blocks));
    // One place: the page draws the cards the rail lists, and defines none of its own.
    const editorSource = readFileSync(join(SRC, EDITOR, "WeekEditor.tsx"), "utf8");
    assert.match(editorSource, /import \{ cardsOf \} from "@\/lib\/courses\/weekEditor\/outline";/);
    assert.doesNotMatch(editorSource, /function cardsOf\b/);
  });

  test("the editor's gate is as it was: the lead of another intake and a member are sent away, by the layout and the page, nothing written", async () => {
    const before = everything();
    for (const [who, what] of REFUSED) {
      assert.equal((await draw(who, Layout, AT, { children: "the page" })).to, "/learn", `${who} (${what}): layout`);
      assert.equal((await draw(who, Page, AT)).to, "/learn", `${who} (${what}): page`);
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 2. The outcomes
// ---------------------------------------------------------------------------

describe("2. the outcomes", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} adds them at the top, adds two lines from the panel, types them on the page, drags them into order and saves`, async () => {
      const r = await editor(await dataFor(who));
      const id = await addFromMenu(r, { sectionId: null, index: 0 }, "outcomes");
      assert.equal(named(r, OUTCOMES_WORDS.headingLabel).props.value, OUTCOMES_HEADING);
      assert.ok(r.text().includes(OUTCOMES_WORDS.needsALine), "no line yet: said before a Save");
      assert.equal(store.saveBodyOf(live.state).ok, false, "and the page's own check stops a Save");
      // Add a line: the focus goes to the new line's place on the page, and it is said.
      let page = await pressWatched(r, buttons(r, OUTCOMES_WORDS.list.add)[0]);
      assert.deepEqual(page, { focused: [`editor-outcome-${id}-0 input`], said: ["Line 1 added."] });
      await pressWatched(r, buttons(r, OUTCOMES_WORDS.list.add)[0]);
      await typeInto(r, named(r, OUTCOMES_WORDS.line(1)), "Sort the made-up cards by colour.");
      await typeInto(r, named(r, OUTCOMES_WORDS.line(2)), "Write one made-up rule of thumb.");
      await typeInto(r, named(r, OUTCOMES_WORDS.headingLabel), "By the end of the week you can");
      assert.ok(!r.text().includes(OUTCOMES_WORDS.needsALine));
      // The panel's rows are named by the lines; a drag let go over the first row puts the second first.
      assert.equal(buttons(r, OUTCOMES_WORDS.list.add).length, 1);
      assert.ok(r.elements().some((el) => el.props?.["aria-label"] === "Drag Write one made-up rule of thumb."));
      lastDrag().onMove(1, 0);
      await r.settle();
      assert.deepEqual(blockIn(id), { id, type: "outcomes", heading: "By the end of the week you can", items: ["Write one made-up rule of thumb.", "Sort the made-up cards by colour."] });
      const saved = idAfter(await saveAs(who, live.state), id);
      assert.deepEqual(storedBlock(saved), { id: saved, type: "outcomes", heading: "By the end of the week you can", items: ["Write one made-up rule of thumb.", "Sort the made-up cards by colour."] });
      assert.equal(world.db.read(W1).blocks[0].id, saved, "at the top, where it was added");
      // (The week's Markdown knows the outcomes by their own heading, so a week whose outcomes are headed otherwise
      // is held to a paste in the next test, with the heading they start with.)
    });
  }

  test("a line left with no words is left out when the week is saved; the others keep their order", async () => {
    w.reset(seed([{ id: "oc-kept", type: "outcomes", heading: OUTCOMES_HEADING, items: ["One."] }, ...sectionedWeekBlocks()]));
    const r = await editor(await dataFor("tess"));
    live.dispatch({ type: "select", id: "oc-kept" });
    await r.settle();
    await pressWatched(r, buttons(r, OUTCOMES_WORDS.list.add)[0]);
    await pressWatched(r, buttons(r, OUTCOMES_WORDS.list.add)[0]);
    await typeInto(r, named(r, OUTCOMES_WORDS.line(3)), "Three.");
    // Dragged: the last line first. A block already stored keeps its id through every edit and move.
    lastDrag().onMove(2, 0);
    await r.settle();
    const answer = await saveAs("tess", live.state);
    assert.deepEqual(answer.body.reminted, []);
    assert.deepEqual(storedBlock("oc-kept").items, ["Three.", "One."]);
    assertAPasteStoresTheSame();
  });

  test("the count is said near the most; at eight lines Add a line is off and says why", async () => {
    const lines = (n) => Array.from({ length: n }, (_, at) => `Line of mine ${at + 1}.`);
    w.reset(seed([{ id: "oc-full", type: "outcomes", heading: OUTCOMES_HEADING, items: lines(5) }, ...sectionedWeekBlocks()]));
    let r = await editor(await dataFor("tess"));
    live.dispatch({ type: "select", id: "oc-full" });
    await r.settle();
    assert.ok(r.text().includes("5 of 8 lines"));
    w.reset(seed([{ id: "oc-full", type: "outcomes", heading: OUTCOMES_HEADING, items: lines(8) }, ...sectionedWeekBlocks()]));
    r = await editor(await dataFor("tess"));
    live.dispatch({ type: "select", id: "oc-full" });
    await r.settle();
    assert.ok(r.text().includes("Up to 8 lines"));
    assert.equal(buttons(r, OUTCOMES_WORDS.list.add)[0].props.disabled, true);
    assert.equal(L.maxOutcomes, 8);
  });

  test("the quiet marker follows the public page: marked once they have a line, on a week the public page draws", () => {
    const blocks = [{ id: "oc-pub", type: "outcomes", heading: OUTCOMES_HEADING, items: ["Sort the made-up cards by colour."] }, ...sectionedWeekBlocks()];
    assert.ok(publicMarksOf({ drawsWeeks: true }, true, blocks).includes("oc-pub"));
    assert.ok(!publicMarksOf({ drawsWeeks: false }, true, blocks).includes("oc-pub"), "a course whose public page draws no weeks");
    assert.ok(!publicMarksOf({ drawsWeeks: true }, false, blocks).includes("oc-pub"), "a week not published");
  });
});

// ---------------------------------------------------------------------------
// 3. In the session
// ---------------------------------------------------------------------------

describe("3. in the session", () => {
  for (const [who, where] of [
    ["tess", "in section 1"],
    ["zach", "at the top"],
  ]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} adds it ${where}, types its words and what to do before coming on the page, sets its minutes in the panel, and saves`, async () => {
      const r = await editor(await dataFor(who));
      const place = where === "at the top" ? { sectionId: null, index: 0 } : { sectionId: "pt-s1", index: 0 };
      const id = await addFromMenu(r, place, "inTheSession");
      assert.ok(r.text().includes(IN_THE_SESSION_WORDS.noMinutes), "no minutes yet, said");
      await typeInto(r, named(r, IN_THE_SESSION_WORDS.bodyLabel), prose("We swap made-up notes, then tidy them."));
      await typeInto(r, named(r, IN_THE_SESSION_WORDS.beforeLabel), prose("Before you come, read the made-up page."));
      await typeInto(r, fieldLabelled(r, IN_THE_SESSION_WORDS.minutes), "17");
      assert.ok(!r.text().includes(IN_THE_SESSION_WORDS.noMinutes));
      assert.deepEqual(blockIn(id), { id, type: "inTheSession", body: [p("We swap made-up notes, then tidy them.")], beforeYouCome: [p("Before you come, read the made-up page.")], minutes: 17 });
      const saved = idAfter(await saveAs(who, live.state), id);
      assert.deepEqual(storedBlock(saved), { id: saved, type: "inTheSession", body: [p("We swap made-up notes, then tidy them.")], beforeYouCome: [p("Before you come, read the made-up page.")], minutes: 17 });
      if (where === "in section 1") assert.equal(world.db.read(W1).blocks.find((block) => block.id === "pt-s1").blocks[0].id, saved);
      assertAPasteStoresTheSame();
    });
  }

  test("minutes emptied keep no key; what to do before coming that does not start “Before you come” is stopped before a Save, in the model's own words", async () => {
    const r = await editor(await dataFor("tess"));
    const id = await addFromMenu(r, { sectionId: "pt-s1", index: 0 }, "inTheSession");
    await typeInto(r, fieldLabelled(r, IN_THE_SESSION_WORDS.minutes), "13");
    await typeInto(r, fieldLabelled(r, IN_THE_SESSION_WORDS.minutes), "");
    assert.equal("minutes" in blockIn(id), false);
    await typeInto(r, named(r, IN_THE_SESSION_WORDS.bodyLabel), prose("We compare notes."));
    await typeInto(r, named(r, IN_THE_SESSION_WORDS.beforeLabel), prose("Read the made-up page."));
    const built = store.saveBodyOf(live.state);
    assert.equal(built.ok, false);
    assert.ok(built.problems.some((problem) => problem.includes("starts with a line that begins “Before you come”")), JSON.stringify(built.problems));
  });

  /** The words drawn after a field on the page, in the same part as it: what is said under it. */
  const under = (r, label) => {
    const isField = (el) => typeof el !== "string" && el.type === "textarea" && el.props["aria-label"] === label;
    const part = r.elements().find((el) => (el.children ?? []).some(isField));
    const kids = part.children.filter((el) => typeof el !== "string");
    return kids.slice(kids.findIndex(isField) + 1).map((el) => wordsIn(el).replace(/\s+/g, " ").trim());
  };

  test("what to do before coming says the rule it is held to under its slot, from the one words entry; read only, nothing is said there", async () => {
    assert.equal(IN_THE_SESSION_WORDS.beforeRule, "Start with a sentence, not a list, that begins “Before you come”.");
    const r = await editor(await dataFor("tess"));
    await addFromMenu(r, { sectionId: "pt-s1", index: 0 }, "inTheSession");
    assert.deepEqual(under(r, IN_THE_SESSION_WORDS.beforeLabel), [IN_THE_SESSION_WORDS.beforeRule], "said before anything is typed");
    // Written in one place: nothing else under src holds the line.
    const holding = [...walkSource(SRC)].filter((file) => readFileSync(file, "utf8").includes("Start with a sentence, not a list, that begins"));
    assert.deepEqual(holding.map((file) => file.slice(SRC.length + 1).split("\\").join("/")), ["lib/courses/weekEditor/words/inTheSession.ts"]);
    w.reset(seed([{ id: "is-held", type: "inTheSession", body: [p("We compare notes.")], beforeYouCome: [p("Read the made-up page.")] }, ...sectionedWeekBlocks()]));
    const held = await editor(await dataFor("tess"), true);
    assert.deepEqual(under(held, IN_THE_SESSION_WORDS.beforeLabel), [], "read only: no rule and no refusal");
  });

  test("the check's own refusal is said at the slot the moment the words break the rule, and goes once they keep to it; the slot follows the check both ways", async () => {
    const r = await editor(await dataFor("tess"));
    const id = await addFromMenu(r, { sectionId: "pt-s1", index: 0 }, "inTheSession");
    await typeInto(r, named(r, IN_THE_SESSION_WORDS.bodyLabel), prose("We compare notes."));
    await typeInto(r, named(r, IN_THE_SESSION_WORDS.beforeLabel), prose("Read the made-up page."));
    const [rule, ...refused] = under(r, IN_THE_SESSION_WORDS.beforeLabel);
    assert.equal(rule, IN_THE_SESSION_WORDS.beforeRule);
    assert.equal(refused.length, 1, JSON.stringify(refused));
    assert.ok(refused[0].endsWith("what to do before you come starts with a line that begins “Before you come”."), refused[0]);
    assert.deepEqual(refused, M.weekBlocksProblems([blockIn(id)]), "the model's own words for this block, nothing of the slot's own");
    const built = store.saveBodyOf(live.state);
    assert.equal(built.ok, false, "and the Save is still refused, as before");
    // Kept to: the refusal goes at once. The check takes the words in any case, so the slot does too.
    for (const words of ["Before you come, read the made-up page.", "before you come, read the made-up page."]) {
      await typeInto(r, named(r, IN_THE_SESSION_WORDS.beforeLabel), prose(words));
      assert.deepEqual(under(r, IN_THE_SESSION_WORDS.beforeLabel), [IN_THE_SESSION_WORDS.beforeRule], words);
      assert.deepEqual(M.weekBlocksProblems([blockIn(id)]), [], words);
    }
    // Emptied: nothing to hold to the rule.
    await typeInto(r, named(r, IN_THE_SESSION_WORDS.beforeLabel), "[]");
    assert.deepEqual(under(r, IN_THE_SESSION_WORDS.beforeLabel), [IN_THE_SESSION_WORDS.beforeRule]);
    // What the rest of the block says wrong is not said at this slot: In the session with nothing in it at all.
    await typeInto(r, named(r, IN_THE_SESSION_WORDS.bodyLabel), "[]");
    assert.ok(M.weekBlocksProblems([blockIn(id)]).length > 0, "the block is refused for being empty");
    assert.deepEqual(under(r, IN_THE_SESSION_WORDS.beforeLabel), [IN_THE_SESSION_WORDS.beforeRule], "but not at what to do before coming");
  });

  test("the part of the panel under the minutes, for how the session runs, draws its switches (held in full in the switches' own suite)", async () => {
    assert.equal(typeof handInTheSession.SessionRuns, "function");
    const r = await editor(await dataFor("tess"));
    await addFromMenu(r, { sectionId: null, index: 0 }, "inTheSession");
    const panelText = r.text();
    assert.ok(panelText.includes(IN_THE_SESSION_WORDS.minutes));
    assert.ok(panelText.indexOf(IN_THE_SESSION_WORDS.pairs) > panelText.indexOf(IN_THE_SESSION_WORDS.minutes), "under the minutes");
  });
});

// ---------------------------------------------------------------------------
// 4. Go further
// ---------------------------------------------------------------------------

describe("4. go further", () => {
  for (const [who, where] of [
    ["tess", "in section 2"],
    ["zach", "at the top"],
  ]) {
    test(`${who === "tess" ? "the intake's lead" : "an admin"} adds it ${where}, adds two pieces and sets each, drags them into order and saves`, async () => {
      const r = await editor(await dataFor(who));
      const place = where === "at the top" ? { sectionId: null, index: 0 } : { sectionId: "pt-s2", index: 0 };
      const id = await addFromMenu(r, place, "goFurther");
      assert.ok(r.text().includes(GO_FURTHER_WORDS.needsAPiece));
      assert.equal(named(r, GO_FURTHER_WORDS.headingLabel).props.value, GO_FURTHER_HEADING);
      assert.equal(named(r, GO_FURTHER_WORDS.headingLabel).props.placeholder, GO_FURTHER_WORDS.headingPlaceholder, "emptied, it shows what the member's page reads");
      await typeInto(r, named(r, GO_FURTHER_WORDS.introLabel), prose("More to look at, if you like."));
      // Add a piece: its settings open, the focus on its link, said.
      let page = await pressWatched(r, buttons(r, GO_FURTHER_WORDS.list.add)[0]);
      const link = () => fieldLabelled(r, GO_FURTHER_WORDS.link);
      assert.deepEqual(page, { focused: [link().props.id], said: ["Piece 1 added."] });
      assert.ok(r.text().includes(GO_FURTHER_WORDS.restIsAReading));
      await typeInto(r, link(), "http://example.com/plain");
      assert.ok(r.text().includes(GO_FURTHER_WORDS.linkRefused), "an address that is not https is said");
      await typeInto(r, link(), "https://example.com/tidy-desks");
      assert.ok(!r.text().includes(GO_FURTHER_WORDS.linkRefused));
      await typeInto(r, fieldLabelled(r, READING_WORDS.title), "A made-up piece on tidy desks");
      await typeInto(r, fieldLabelled(r, READING_WORDS.by), "A made-up writer");
      await typeInto(r, fieldLabelled(r, READING_WORDS.date), "2019");
      await typeInto(r, named(r, GO_FURTHER_WORDS.why), JSON.stringify([{ text: "For anybody curious about desks." }]));
      // A second piece, a talk to listen to.
      page = await pressWatched(r, buttons(r, GO_FURTHER_WORDS.list.add)[0]);
      assert.deepEqual(page.said, ["Piece 2 added."]);
      await typeInto(r, link(), "https://example.org/trains");
      await typeInto(r, fieldLabelled(r, READING_WORDS.title), "A made-up talk about trains");
      await typeInto(r, fieldLabelled(r, READING_WORDS.whatItIs), "listen");
      await typeInto(r, fieldLabelled(r, GO_FURTHER_WORDS.time), "17 min");
      // The second piece dragged first: its settings stay open with it.
      lastDrag().onMove(1, 0);
      await r.settle();
      assert.equal(fieldLabelled(r, READING_WORDS.title).props.value, "A made-up talk about trains", "the open piece moved, and is still the one open");
      const open = r.elements().filter((el) => el.type === "button" && el.props["aria-pressed"] !== undefined);
      assert.deepEqual(open.map((el) => el.props["aria-pressed"]), [true, false]);
      const pieces = [
        { kind: "listen", lead: "", title: "A made-up talk about trains", url: "https://example.org/trains", by: "", date: "", time: "17 min", compute: "", why: [] },
        { kind: "read", lead: "", title: "A made-up piece on tidy desks", url: "https://example.com/tidy-desks", by: "A made-up writer", date: "2019", time: "", compute: "", why: [{ text: "For anybody curious about desks." }] },
      ];
      assert.deepEqual(blockIn(id), { id, type: "goFurther", heading: GO_FURTHER_HEADING, intro: [p("More to look at, if you like.")], items: pieces });
      // On the page, each piece's title is its link, built as an https address where it is drawn; in the panel, Open it.
      const links = r.elements().filter((el) => el.type === "a").map((el) => el.props.href);
      assert.ok(links.includes("https://example.org/trains") && links.includes("https://example.com/tidy-desks"), JSON.stringify(links));
      const saved = idAfter(await saveAs(who, live.state), id);
      assert.deepEqual(storedBlock(saved), { id: saved, type: "goFurther", heading: GO_FURTHER_HEADING, intro: [p("More to look at, if you like.")], items: pieces });
      assertAPasteStoresTheSame();
    });
  }

  test("a piece's link too long is told that alone, never also that links start https://; a short one that is not https is told that", async () => {
    const r = await editor(await dataFor("tess"));
    await addFromMenu(r, { sectionId: "pt-s2", index: 0 }, "goFurther");
    await pressWatched(r, buttons(r, GO_FURTHER_WORDS.list.add)[0]);
    const link = () => fieldLabelled(r, GO_FURTHER_WORDS.link);
    await typeInto(r, link(), `https://example.com/${"a".repeat(L.linkUrl)}`);
    assert.ok(r.text().includes(READING_WORDS.linkTooLong(L.linkUrl)), "too long, said");
    assert.ok(!r.text().includes(GO_FURTHER_WORDS.linkRefused), "and nothing untrue beside it");
    await typeInto(r, link(), `http://example.com/${"a".repeat(L.linkUrl)}`);
    assert.ok(r.text().includes(READING_WORDS.linkTooLong(L.linkUrl)));
    assert.ok(!r.text().includes(GO_FURTHER_WORDS.linkRefused), "too long is what to mend first");
    await typeInto(r, link(), "http://example.com/short");
    assert.ok(r.text().includes(GO_FURTHER_WORDS.linkRefused));
    assert.ok(!r.text().includes(READING_WORDS.linkTooLong(L.linkUrl)));
  });

  test("a piece's link is drawn only as an https address built where it is drawn: never what was typed, never another scheme", () => {
    const blocks = syntheticWeekBlocks();
    const gf = blocks.find((block) => block.type === "goFurther");
    const ctx = contextFor(blocks);
    const piece = (url) => ({ ...gf, items: [{ ...gf.items[0], url }] });
    const hrefs = (block) => [...renderToStaticMarkup(h(KINDS.goFurther, { block, ctx })).matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(hrefs(piece("https://example.com/a?b=1#c")), ["https://example.com/a?b=1#c"]);
    for (const typed of ["javascript:alert(1)", "http://example.com/plain", "data:text/html,hi", "//example.com/x", "example.com/x"]) {
      assert.deepEqual(hrefs(piece(typed)), [], typed);
    }
    for (const source of ["kinds/goFurther.tsx", "panels/goFurther.tsx"]) {
      const code = readFileSync(join(SRC, EDITOR, source), "utf8");
      assert.match(code, /return "https:\/\/" \+ url\.host \+ url\.pathname \+ url\.search \+ url\.hash;/, `${source} builds the address it draws`);
      assert.match(code, /href=\{href\}/, `${source} draws only that address`);
    }
  });

  test("the count is said near the most; at twenty pieces Add a piece is off and says why", async () => {
    const piece = (n) => ({ kind: "read", lead: "", title: `A made-up piece ${n}`, url: `https://example.com/p${n}`, by: "", date: "", time: "", compute: "", why: [] });
    const withPieces = (n) => [{ id: "gf-full", type: "goFurther", heading: "", intro: [], items: Array.from({ length: n }, (_, at) => piece(at + 1)) }, ...sectionedWeekBlocks()];
    w.reset(seed(withPieces(17)));
    let r = await editor(await dataFor("tess"));
    live.dispatch({ type: "select", id: "gf-full" });
    await r.settle();
    assert.ok(r.text().includes("17 of 20 pieces"));
    w.reset(seed(withPieces(20)));
    r = await editor(await dataFor("tess"));
    live.dispatch({ type: "select", id: "gf-full" });
    await r.settle();
    assert.ok(r.text().includes("Up to 20 pieces"));
    assert.equal(buttons(r, GO_FURTHER_WORDS.list.add)[0].props.disabled, true);
    assert.equal(L.maxGoFurther, 20);
  });

  test("while somebody else holds the week, nothing in the panel changes it, and a piece's settings still open to be read", async () => {
    w.reset(seed(syntheticWeekBlocks()));
    const r = await editor(await dataFor("tess"), true);
    live.dispatch({ type: "select", id: "gf-1" });
    await r.settle();
    const before = JSON.stringify(live.state.blocks);
    assert.equal(buttons(r, GO_FURTHER_WORDS.list.add)[0].props.disabled, true);
    assert.equal(fieldLabelled(r, GO_FURTHER_WORDS.link).props.readOnly, true);
    lastDrag().onMove(1, 0);
    await r.settle();
    assert.equal(JSON.stringify(live.state.blocks), before);
    const second = r.elements().filter((el) => el.type === "button" && el.props["aria-pressed"] !== undefined)[1];
    await (second.props.onClick({ stopPropagation() {}, preventDefault() {} }), r.settle());
    assert.equal(fieldLabelled(r, GO_FURTHER_WORDS.link).props.value, "", "the second piece's settings: it has no single link of its own");
  });
});

// ---------------------------------------------------------------------------
// 5. Each kind drawn in the member's words
// ---------------------------------------------------------------------------

function contextFor(blocks) {
  return {
    ...IDS,
    readOnly: false,
    selected: null,
    select() {},
    setBlock() {},
    blocks,
    stored: blocks,
    replaceBlocks() {},
    publicIds: new Set(),
    countsOf: () => NONE,
    readings: {},
    chooseReading() {},
    firstStopId: null,
    firstSourceId: null,
    sectionTitleMax: L.partTitle,
    limits: L,
    renderBlock: () => null,
    renderSectionBlocks: () => null,
  };
}

/** The words drawn, with what a field holds read as its words and what to write in an empty one left out. */
function wordsOf(html) {
  return tidy(textOf(html.replace(/<input[^>]*?\svalue="([^"]*)"[^>]*>/g, " $1 ").replace(/<input[^>]*>/g, " ")));
}
/** Space folded, and none before a comma or a full stop (a link's words end where the markup does). */
const tidy = (words) => words.replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
const runsText = (runs) => runs.map((run) => run.text).join("");
const proseText = (prose) => prose.map((block) => runsText(block.runs ?? [])).join(" ");

describe("5. each kind drawn in the member's words", () => {
  const blocks = syntheticWeekBlocks();
  const ctx = contextFor(blocks);
  const view = readFileSync(join(SRC, "features", "courses", "weekBlocks", "BlockWeek.tsx"), "utf8");
  const memberFunction = (name) => view.slice(view.indexOf(`function ${name}(`), view.indexOf("\n}\n", view.indexOf(`function ${name}(`)));

  test("the outcomes: their heading and each line, as the member's page draws them", () => {
    const block = blocks.find((each) => each.type === "outcomes");
    const drawn = wordsOf(renderToStaticMarkup(h(KINDS.outcomes, { block, ctx })));
    assert.equal(drawn, [block.heading, ...block.items].join(" "));
    assert.match(memberFunction("Outcomes"), /\{block\.heading \|\| "After this week you can"\}/);
    assert.match(memberFunction("Outcomes"), /block\.items\.map\(\(item, index\) => \(\s*<li key=\{index\}>\{item\}<\/li>/);
  });

  test("In the session: its heading, its words and what to do before coming, as the member's page draws them", () => {
    const block = blocks.find((each) => each.type === "inTheSession");
    const drawn = renderToStaticMarkup(h(KINDS.inTheSession, { block, ctx }));
    assert.match(drawn, /<h2[^>]*>In the session<\/h2>/);
    assert.match(memberFunction("InTheSession"), /className=\{styles\.h2\}>\s*In the session\s*<\/h2>/);
    assert.match(memberFunction("InTheSession"), /className=\{`\$\{styles\.body\} \$\{styles\.beforeYouCome\}`\}/);
    for (const words of [proseText(block.body), proseText(block.beforeYouCome)]) assert.ok(textOf(drawn).replace(/\s+/g, " ").includes(words), words);
  });

  test("Go further: its heading, the member's own count and line, and each piece's title, kind, time, who and when and its line on why", () => {
    const block = blocks.find((each) => each.type === "goFurther");
    const drawn = wordsOf(renderToStaticMarkup(h(KINDS.goFurther, { block, ctx })));
    const pieceWords = block.items.flatMap((item) => [
      item.title,
      M.SOURCE_KIND_LABEL[item.kind],
      item.time,
      [item.by, item.date].filter(Boolean).join(" · "),
      runsText(item.why),
      item.compute,
    ]);
    const expected = tidy([block.heading, itemsWords(block.items.length), proseText(block.intro), NOT_COUNTED, ...pieceWords].filter(Boolean).join(" "));
    assert.equal(drawn, expected);
    const member = memberFunction("GoFurther");
    for (const part of ["itemsWords(block.items.length)", "{NOT_COUNTED}", "SOURCE_KIND_LABEL[item.kind]", "item.time", "<Runs runs={item.why}", 'block.heading || "Go further (optional)"']) {
      assert.ok(member.includes(part), `the member's page draws ${part}`);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. One list of things inside a block, held of every panel
// ---------------------------------------------------------------------------

/**
 * The panels that draw a list of things inside a block that is put in order
 * of their own, outside the kit's one list (`EditorList`), each with why.
 * Held both ways: one that no longer does is taken off.
 */
const OWN_ORDERED_LISTS = {
  "writtenAnswer.tsx":
    "a written answer's labelled boxes, built before the kit's list: each box is two fields typed in the panel (its label and the line under it) with Move up and Move down beside them, where the kit's rows hold one name each",
};

const PANELS_DIR = join(SRC, EDITOR, "panels");
/** A source with its comments taken out, so a comment that names a press is not one. */
const codeOf = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
/** Whether a panel's source puts things inside a block in order itself: the drag package, or a Move up or Move down press of its own. */
const ordersItsOwn = (source) => /@dnd-kit|useSortable|arrayMove|\.moveUp\b|\.moveDown\b|"Move up"|"Move down"/.test(codeOf(source));

/** Every way the panels and the list of exceptions disagree, in words. */
function ownListProblems(panels, exceptions = OWN_ORDERED_LISTS) {
  const problems = [];
  for (const [name, source] of panels) {
    if (ordersItsOwn(source) && !(name in exceptions)) problems.push(`panels/${name} puts things inside a block in order with a list of its own: draw it through the kit's EditorList, or say why in OWN_ORDERED_LISTS`);
  }
  for (const [name, why] of Object.entries(exceptions)) {
    if (!panels.has(name)) problems.push(`OWN_ORDERED_LISTS lists panels/${name}, which is not a file`);
    else if (!ordersItsOwn(panels.get(name))) problems.push(`OWN_ORDERED_LISTS lists panels/${name}, which no longer orders a list of its own: take it off`);
    if (why.length < 40) problems.push(`OWN_ORDERED_LISTS: panels/${name} needs a written why`);
  }
  return problems;
}

describe("6. one list of things inside a block, held of every panel", () => {
  const panels = new Map(
    readdirSync(PANELS_DIR)
      .filter((name) => name.endsWith(".tsx"))
      .map((name) => [name, readFileSync(join(PANELS_DIR, name), "utf8")]),
  );

  test("no panel orders things inside a block with a list of its own outside the kit's list, but those listed with why", () => {
    assert.deepEqual(ownListProblems(panels), []);
  });

  test("the outcomes' lines and Go further's pieces are drawn through the kit's list", () => {
    for (const name of ["outcomes.tsx", "goFurther.tsx"]) assert.match(codeOf(panels.get(name)), /import EditorList from "@\/components\/ui\/EditorList";[\s\S]*<EditorList</, name);
  });

  test("its own self-test: a panel with a Move up of its own, the drag package, and a listed panel that no longer orders anything, each found", () => {
    const withOwn = new Map([...panels, ["quiz.tsx", 'export default function Quiz() { return <button onClick={move}>{MOVE_WORDS.moveUp}</button>; }']]);
    assert.ok(ownListProblems(withOwn).some((problem) => problem.startsWith("panels/quiz.tsx")));
    const withPackage = new Map([...panels, ["outcomes.tsx", `import { useSortable } from "@dnd-kit/sortable";\n${panels.get("outcomes.tsx")}`]]);
    assert.ok(ownListProblems(withPackage).some((problem) => problem.startsWith("panels/outcomes.tsx")));
    const commented = new Map([...panels, ["quiz.tsx", "// Move up and Move down are the list's\nexport default function Quiz() { return null; }"]]);
    assert.deepEqual(ownListProblems(commented), [], "a comment that names a press is not one");
    const stale = new Map([...panels, ["writtenAnswer.tsx", "export default function WrittenAnswerPanel() { return null; }"]]);
    assert.ok(ownListProblems(stale).some((problem) => problem.includes("no longer orders a list of its own")));
  });
});
