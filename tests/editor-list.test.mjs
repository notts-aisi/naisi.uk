/**
 * THE EDITOR'S LIST OF THINGS INSIDE A BLOCK (`src/components/ui/EditorList.tsx`).
 * Run with `npm test` (no emulator, no credentials).
 *
 *  1. ITS ORDER, PURE (`editorListOrder.ts`): a row moved, taken out and
 *     added, each with where every row came from; the rows' own keys follow
 *     them; the place a row stands after a change; when a count is near.
 *  2. THE LIST, drawn by hand (React's hooks drawn by `tests/lib/
 *     handRenderer.mjs`) inside a page that holds its rows, its drag file
 *     stood in by its name (a package with React of its own cannot run under
 *     hand-drawn hooks): every row named, its handle and its menu named by
 *     it; Add, Move up, Move down and Remove each hand back the rows whole
 *     and leave the focus in the list, and each change is said; a drag let
 *     go over another row moves it there, keys and all, and the words said
 *     while it drags are the caller's; the count near the most, and Add off
 *     at it with why; read only, nothing moves, and a row's settings still
 *     open to be read.
 *  3. ITS DRAG, drawn by hand with the package stood in by its name, as the
 *     week editor's drag surface's own suite does: a pointer starts a drag
 *     after 4px, the keyboard by the package's sortable keys; what is said is
 *     the list's; a row let go over another moves from its place to that
 *     one's, and nothing else moves anything; off, no handle answers.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);

const plain = createLoader({ stubs: new Map([...sheets].map((specifier) => [specifier, CLASS_NAMES])) });
const order = await plain.loadTs(join("components", "ui", "editorListOrder.ts"));

// ---------------------------------------------------------------------------
// 1. Its order, pure
// ---------------------------------------------------------------------------

describe("1. the list's order, pure", () => {
  const rows = ["a", "b", "c", "d"];

  test("a row moved: every other row keeps its order, and each says where it came from", () => {
    assert.deepEqual(order.moveRow(rows, 3, 1), { items: ["a", "d", "b", "c"], from: [0, 3, 1, 2] });
    assert.deepEqual(order.moveRow(rows, 0, 3), { items: ["b", "c", "d", "a"], from: [1, 2, 3, 0] });
    assert.deepEqual(order.moveRow(rows, 1, 2), { items: ["a", "c", "b", "d"], from: [0, 2, 1, 3] });
    for (const [from, to] of [[1, 1], [-1, 0], [0, 4], [4, 0], [0.5, 1]]) assert.equal(order.moveRow(rows, from, to), null, `${from} to ${to}`);
    assert.deepEqual(rows, ["a", "b", "c", "d"], "the rows handed in are not changed");
  });

  test("a row taken out, and one added at the end up to the most", () => {
    assert.deepEqual(order.removeRow(rows, 1), { items: ["a", "c", "d"], from: [0, 2, 3] });
    assert.deepEqual(order.removeRow(["a"], 0), { items: [], from: [] });
    assert.equal(order.removeRow(rows, 4), null);
    assert.deepEqual(order.addRow(rows, "e", 5), { items: ["a", "b", "c", "d", "e"], from: [0, 1, 2, 3, -1] });
    assert.equal(order.addRow(rows, "e", 4), null, "at the most, nothing is added");
  });

  test("the rows' own keys follow them, a new row gets a fresh one; two rows with the same words keep two keys", () => {
    let n = 0;
    const fresh = () => `new${n++}`;
    const same = ["x", "x", "y"];
    const keys = ["k0", "k1", "k2"];
    const moved = order.moveRow(same, 0, 2);
    assert.deepEqual(order.keysAfter(keys, moved.from, fresh), ["k1", "k2", "k0"]);
    const added = order.addRow(same, "x", 8);
    assert.deepEqual(order.keysAfter(keys, added.from, fresh), ["k0", "k1", "k2", "new0"]);
    assert.deepEqual(order.keysAfter(keys, order.removeRow(same, 0).from, fresh), ["k1", "k2"]);
  });

  test("where a row stands after a change, or null once it is taken out; a count near its most", () => {
    assert.equal(order.placeAfter([0, 3, 1, 2], 3), 1);
    assert.equal(order.placeAfter([0, 2, 3], 1), null);
    assert.equal(order.placeAfter([0, 1], null), null);
    assert.equal(order.nearMost(4, 8, 3), false);
    assert.equal(order.nearMost(5, 8, 3), true);
    assert.equal(order.nearMost(8, 8, 3), true);
  });
});

// ---------------------------------------------------------------------------
// 2. The list, drawn by hand
// ---------------------------------------------------------------------------

const HAND = "__editorListHand";
/** What the stand-in for the list's drag file was last handed. */
const drag = { last: null };
globalThis.__editorListDrag = drag;
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    [
      "./EditorListDrag",
      "const D = () => globalThis.__editorListDrag;\n" +
        "export default function EditorListDrag(p) { D().last = p; return p.children; }\n" +
        "export function useListRow(id, off) { return { setNodeRef() {}, handleRef() {}, handleProps: off ? {} : { 'data-drag': id }, style: undefined, dragging: false }; }",
    ],
    // The kit's button draws a link with Next's own when handed an address; none here is.
    ["next/link", "export default function Link() { return null; }"],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const { default: EditorList } = await hand.loadTs(join("components", "ui", "EditorList.tsx"));
const { listWords } = await hand.loadTs(join("lib", "courses", "weekEditor", "words", "blockLists.ts"));

const WORDS = listWords({ title: "Lines", add: "Add a line", one: "line", many: "lines", full: "Up to 5 lines" });
const live = { items: null, changes: [], opened: [], added: [] };

/** A page that holds the rows and hands each change back to the list, as a panel does through the store. */
function Page({ start, max = 5, readOnly = false, withOpen = false, withAfterAdd = false }) {
  const hooks = globalThis[HAND];
  const [items, setItems] = hooks.useState(start);
  const [open, setOpen] = hooks.useState(withOpen ? 0 : null);
  live.items = items;
  return h(EditorList, {
    id: "test-list",
    words: WORDS,
    items,
    name: (item, at) => item || `Line ${at + 1}`,
    line: (item) => (item.startsWith("A") ? "first word A" : null),
    onChange: (change) => {
      live.changes.push(change);
      setItems(change.items);
    },
    make: () => "",
    max,
    readOnly,
    ...(withOpen
      ? {
          open,
          onOpen: (at) => {
            live.opened.push(at);
            setOpen(at);
          },
        }
      : {}),
    ...(withAfterAdd ? { afterAdd: (at) => live.added.push(at) } : {}),
  });
}

async function draw(props) {
  Object.assign(live, { items: null, changes: [], opened: [], added: [] });
  drag.last = null;
  const r = makeHandRenderer(HAND);
  await r.mount(h(Page, props));
  return r;
}

const wordsIn = (node) => (typeof node === "string" ? node : (node.children ?? []).map(wordsIn).join(" ").trim());
const pressNamed = (r, label) => r.elements().filter((el) => el.type === "button" && el.props["aria-label"] === label);
const pressSaying = (r, words) => r.elements().filter((el) => el.type === "button" && wordsIn(el).replace(/\s+/g, " ").trim() === words);
const press = async (r, element) => {
  element.props.onClick({ stopPropagation() {}, preventDefault() {} });
  await r.settle();
};

/**
 * A press whose list then moves the focus and says something: a stand-in page
 * (its `window` and `document`, there only while the press and what it left
 * to run after the drawing run) records which element by id was given the
 * focus and what was said from the page's one region for it.
 */
async function pressWatched(r, element) {
  const focused = [];
  const said = [];
  const later = [];
  const appended = new Map();
  const page = {
    window: { setTimeout: (fn) => later.push(fn) },
    document: {
      getElementById: (id) => appended.get(id) ?? (r.elements().some((el) => el.props?.id === id) ? { focus: () => focused.push(id) } : null),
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

/** A row's menu opened, then one of its presses. */
async function fromMenu(r, name, item) {
  await press(r, pressNamed(r, WORDS.more(name))[0]);
  const found = pressSaying(r, item);
  assert.equal(found.length, 1, `one ${item} in the open menu`);
  return pressWatched(r, found[0]);
}
const moreId = (r, name) => pressNamed(r, WORDS.more(name))[0].props.id;

describe("2. the list, drawn by hand", () => {
  test("each row is named by its words, or what to call it while it has none; its handle and its menu are named by it; the list is named", async () => {
    const r = await draw({ start: ["A first line", "", "A third"] });
    const list = r.elements().find((el) => el.type === "ol");
    const title = r.elements().find((el) => el.props?.id === list.props["aria-labelledby"]);
    assert.equal(wordsIn(title), "Lines");
    assert.deepEqual(
      r.elements().filter((el) => el.type === "li").map((li) => wordsIn(li).replace(/\s+/g, " ").trim()),
      ["A first line first word A", "Line 2", "A third first word A"],
    );
    for (const name of ["A first line", "Line 2", "A third"]) {
      assert.equal(pressNamed(r, `Drag ${name}`).length, 1, name);
      assert.equal(pressNamed(r, `More for ${name}`).length, 1, name);
    }
    assert.deepEqual(drag.last.ids, ["r0", "r1", "r2"], "each row its own key, to the drag");
    assert.equal(drag.last.howTo, WORDS.howTo);
    assert.equal(drag.last.off, false);
  });

  test("Add: the rows handed back whole with the new one at the end; the focus on the new row (or where the caller says); said", async () => {
    let r = await draw({ start: ["One", "Two"] });
    let page = await pressWatched(r, pressSaying(r, "Add a line")[0]);
    assert.deepEqual(live.items, ["One", "Two", ""]);
    assert.deepEqual(live.changes.at(-1).from, [0, 1, -1]);
    assert.deepEqual(page, { focused: [moreId(r, "Line 3")], said: ["Line 3 added."] });
    r = await draw({ start: ["One"], withOpen: true });
    page = await pressWatched(r, pressSaying(r, "Add a line")[0]);
    assert.deepEqual(page.focused, ["test-list-r1-open"], "a list whose rows open: the new row's own press");
    r = await draw({ start: ["One"], withAfterAdd: true });
    page = await pressWatched(r, pressSaying(r, "Add a line")[0]);
    assert.deepEqual([live.added, page.focused, page.said], [[1], [], ["Line 2 added."]], "the caller's afterAdd, after the drawing");
  });

  test("Move up and Move down from a row's menu: each row keeps its key, the focus stays on the moved row's menu, the new place said; off at either end", async () => {
    const r = await draw({ start: ["One", "Two", "Three"] });
    let page = await fromMenu(r, "Three", "Move up");
    assert.deepEqual(live.items, ["One", "Three", "Two"]);
    assert.deepEqual(drag.last.ids, ["r0", "r2", "r1"], "the keys follow the rows");
    assert.deepEqual(page, { focused: [moreId(r, "Three")], said: ["Moved. Now line 2 of 3."] });
    page = await fromMenu(r, "One", "Move down");
    assert.deepEqual(live.items, ["Three", "One", "Two"]);
    assert.deepEqual(page.said, ["Moved. Now line 2 of 3."]);
    // The first row's Move up and the last's Move down are off, and say so to assistive technology.
    await press(r, pressNamed(r, WORDS.more("Three"))[0]);
    assert.equal(pressSaying(r, "Move up")[0].props["aria-disabled"], true);
    await press(r, pressNamed(r, WORDS.more("Three"))[0]);
    await press(r, pressNamed(r, WORDS.more("Two"))[0]);
    assert.equal(pressSaying(r, "Move down")[0].props["aria-disabled"], true);
  });

  test("Remove: the focus on the row before, or the row now first, or Add once none is left; said with what is left", async () => {
    const r = await draw({ start: ["One", "Two", "Three"] });
    let page = await fromMenu(r, "Two", "Remove");
    assert.deepEqual(live.items, ["One", "Three"]);
    assert.deepEqual(page, { focused: [moreId(r, "One")], said: ["Line 2 removed. 2 lines left."] });
    page = await fromMenu(r, "One", "Remove");
    assert.deepEqual(page, { focused: [moreId(r, "Three")], said: ["Line 1 removed. 1 line left."] });
    page = await fromMenu(r, "Three", "Remove");
    assert.deepEqual(live.items, []);
    assert.deepEqual(page, { focused: ["test-list-add"], said: ["Line 1 removed. 0 lines left."] });
    assert.equal(r.elements().some((el) => el.type === "ol"), false, "no rows, no list");
  });

  test("a drag let go over another row moves it to that row's place, keys and all; what is said while it drags is the caller's words", async () => {
    const r = await draw({ start: ["One", "Two", "Three", "Four"] });
    const said = drag.last.say;
    assert.equal(said.pickedUp("r3"), "Picked up Four.");
    assert.equal(said.over("r3", "r1"), "Four will go to line 2 of 4.");
    assert.equal(said.dropped("r3", "r1"), "Four is now line 2 of 4.");
    assert.equal(said.dropped("r3", null), WORDS.putBack);
    assert.equal(said.putBack("r3"), WORDS.putBack);
    drag.last.onMove(3, 1);
    await r.settle();
    assert.deepEqual(live.items, ["One", "Four", "Two", "Three"]);
    assert.deepEqual(live.changes.at(-1).from, [0, 3, 1, 2]);
    assert.deepEqual(drag.last.ids, ["r0", "r3", "r1", "r2"]);
  });

  test("the count is said when the most is near; at the most, Add is off and says why", async () => {
    let r = await draw({ start: ["One"], max: 5 });
    assert.ok(!r.text().includes("of 5 lines"), "far from the most: no count");
    r = await draw({ start: ["One", "Two"], max: 5 });
    assert.ok(r.text().includes("2 of 5 lines"));
    assert.equal(pressSaying(r, "Add a line")[0].props.disabled, false);
    r = await draw({ start: ["1", "2", "3", "4", "5"], max: 5 });
    assert.ok(r.text().includes("Up to 5 lines"));
    assert.equal(pressSaying(r, "Add a line")[0].props.disabled, true);
  });

  test("read only: no row is dragged, moved or taken out, nothing is added; a row's settings still open to be read", async () => {
    const r = await draw({ start: ["One", "Two"], readOnly: true, withOpen: true });
    assert.equal(drag.last.off, true);
    assert.equal(pressNamed(r, "Drag One")[0].props.disabled, true);
    assert.equal(pressNamed(r, "Drag One")[0].props["data-drag"], undefined, "the handle answers nothing");
    assert.equal(pressNamed(r, WORDS.more("One"))[0].props.disabled, true);
    assert.equal(pressSaying(r, "Add a line")[0].props.disabled, true);
    const second = r.elements().find((el) => el.props?.id === "test-list-r1-open");
    assert.equal(second.props.disabled, false);
    await press(r, second);
    assert.deepEqual(live.opened, [1]);
    assert.equal(r.elements().find((el) => el.props?.id === "test-list-r1-open").props["aria-pressed"], true, "marked open, not by colour alone");
    drag.last.onMove(1, 0);
    await r.settle();
    assert.deepEqual(live.changes, [], "a drag handed in while read only moves nothing");
  });
});

describe("2b. the list on a phone", () => {
  test("every press in a row is at least 44px wherever the row's own menu is (up to 48rem), never only below 36rem", () => {
    const css = readFileSync(join(SRC, "components", "ui", "EditorList.module.css"), "utf8");
    const menu = readFileSync(join(SRC, "components", "ui", "EditorMenu.module.css"), "utf8");
    const widths = (sheet) => [...sheet.matchAll(/@media \(max-width: ([\d.]+rem)\)/g)].map((m) => m[1]);
    assert.ok(widths(menu).includes("48rem"), "the row's own menu turns at 48rem");
    assert.deepEqual(widths(css), ["48rem"], "the list turns at the same width, and only there");
    const phone = css.slice(css.indexOf("@media (max-width: 48rem)"));
    for (const rule of [".row {\n    min-height: 2.75rem;", ".handle,\n  button.name {\n    min-height: 2.75rem;", ".handle {\n    width: 2.75rem;"]) {
      assert.ok(phone.includes(rule), rule);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Its drag, the package stood in by its name
// ---------------------------------------------------------------------------

const DRAG_HAND = "__editorListDragHand";
const dnd = { context: null, sensors: [], sortables: [], sortableContext: null };
globalThis.__editorListDndKit = dnd;
const dragLoader = createLoader({
  stubs: new Map([
    ["react", stubSource(DRAG_HAND)],
    [
      "@dnd-kit/core",
      "const K = () => globalThis.__editorListDndKit;\n" +
        "export const PointerSensor = { sensor: 'pointer' };\n" +
        "export const KeyboardSensor = { sensor: 'keyboard' };\n" +
        "export const closestCenter = 'closestCenter';\n" +
        "export function useSensor(sensor, options) { return { sensor, options }; }\n" +
        "export function useSensors(...sensors) { K().sensors = sensors; return sensors; }\n" +
        "export function DndContext(p) { K().context = p; return p.children; }",
    ],
    [
      "@dnd-kit/sortable",
      "const K = () => globalThis.__editorListDndKit;\n" +
        "export const sortableKeyboardCoordinates = 'sortableKeyboardCoordinates';\n" +
        "export const verticalListSortingStrategy = 'vertical';\n" +
        "export function SortableContext(p) { K().sortableContext = p; return p.children; }\n" +
        "export function useSortable(o) { K().sortables.push(o); return { attributes: { role: 'button' }, listeners: { onPointerDown() {}, onKeyDown() {} }, setNodeRef() {}, setActivatorNodeRef() {}, transform: { x: 0, y: 12.4 }, transition: 'transform 200ms', isDragging: false }; }",
    ],
  ]),
});
const Drag = await dragLoader.loadTs(join("components", "ui", "EditorListDrag.tsx"));

/** An event as far as the list's drag reads one; the page's `KeyboardEvent` while these tests draw it. */
class FakeEvent {
  constructor(type, init = {}) {
    Object.assign(this, { type, bubbles: false, isTrusted: false, defaultPrevented: false, stopped: false }, init);
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
  stopPropagation() {
    this.stopped = true;
  }
}

describe("3. the list's drag, the package stood in by its name", () => {
  const kept = {};
  let on;
  /**
   * A window and a document as far as the drag uses them, as the week's drag
   * surface's own suite draws them. Listeners run in the order they were
   * added. An event handed to the document goes the way a browser sends one
   * whose target is the document: the window's capturing listeners, the
   * document's own, then, when it bubbles, the window's; each stage only when
   * nothing before it stopped it. A person's key on the page passes the same
   * three stages (what this returns), as the page's own handler is reached
   * through the document, where React listens.
   */
  const browser = () => {
    for (const name of ["window", "document", "KeyboardEvent"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    on = { window: [], document: [] };
    const capturing = (options) => options === true || options?.capture === true;
    const listens = (where) => ({
      addEventListener(type, fn, options) {
        on[where].push({ type, fn, capture: capturing(options) });
      },
      removeEventListener(type, fn, options) {
        const at = on[where].findIndex((each) => each.type === type && each.fn === fn && each.capture === capturing(options));
        if (at >= 0) on[where].splice(at, 1);
      },
    });
    const travel = (event) => {
      for (const stage of [() => on.window.filter((each) => each.capture), () => on.document, () => (event.bubbles ? on.window.filter((each) => !each.capture) : [])]) {
        for (const each of stage().filter((listener) => listener.type === event.type)) each.fn(event);
        if (event.stopped) break;
      }
      return !event.defaultPrevented;
    };
    globalThis.window = listens("window");
    globalThis.document = {
      ...listens("document"),
      dispatchEvent: (event) => {
        event.target ??= globalThis.document;
        return travel(event);
      },
    };
    globalThis.KeyboardEvent = FakeEvent;
    return travel;
  };
  const restore = () => {
    for (const name of ["window", "document", "KeyboardEvent"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  };

  const moved = [];
  const say = {
    pickedUp: (id) => `up ${id}`,
    over: (id, over) => `${id} over ${over}`,
    dropped: (id, over) => `${id} let go over ${over}`,
    putBack: (id) => `${id} back`,
  };
  async function drawDrag(off = false) {
    moved.length = 0;
    Object.assign(dnd, { context: null, sensors: [], sortables: [], sortableContext: null });
    const r = makeHandRenderer(DRAG_HAND);
    await r.mount(h(Drag.default, { ids: ["r0", "r1", "r2"], off, howTo: "How to drag", say, onMove: (from, to) => moved.push([from, to]), children: "rows" }));
    return r;
  }

  test("a pointer after 4px, the keyboard by the sortable keys; Escape and Tab put back, and Tab never drops; the rows in order; only the list's words are said", async () => {
    await drawDrag();
    assert.deepEqual(dnd.sensors, [
      { sensor: { sensor: "pointer" }, options: { activationConstraint: { distance: 4 } } },
      {
        sensor: { sensor: "keyboard" },
        options: { keyboardCodes: { start: ["Space", "Enter"], cancel: ["Escape", "Tab"], end: ["Space", "Enter"] }, coordinateGetter: "sortableKeyboardCoordinates" },
      },
    ]);
    assert.equal(dnd.sensors[1].options.keyboardCodes.end.includes("Tab"), false, "Tab never drops (the package's own keys drop on Tab)");
    assert.deepEqual(dnd.sortableContext.items, ["r0", "r1", "r2"]);
    assert.equal(dnd.sortableContext.strategy, "vertical");
    assert.equal(dnd.sortableContext.disabled, false);
    const { announcements, screenReaderInstructions } = dnd.context.accessibility;
    assert.equal(screenReaderInstructions.draggable, "How to drag");
    assert.equal(announcements.onDragStart({ active: { id: "r1" } }), "up r1");
    assert.equal(announcements.onDragOver({ active: { id: "r1" }, over: { id: "r2" } }), "r1 over r2");
    assert.equal(announcements.onDragOver({ active: { id: "r1" }, over: null }), undefined);
    assert.equal(announcements.onDragEnd({ active: { id: "r1" }, over: { id: "r0" } }), "r1 let go over r0");
    assert.equal(announcements.onDragEnd({ active: { id: "r1" }, over: null }), "r1 let go over null");
    assert.equal(announcements.onDragCancel({ active: { id: "r1" } }), "r1 back");
  });

  test("let go over another row: from its place to that one's; over itself, over nothing, or while off: nothing", async () => {
    await drawDrag();
    dnd.context.onDragEnd({ active: { id: "r2" }, over: { id: "r0" } });
    dnd.context.onDragEnd({ active: { id: "r1" }, over: { id: "r1" } });
    dnd.context.onDragEnd({ active: { id: "r1" }, over: null });
    dnd.context.onDragEnd({ active: { id: "gone" }, over: { id: "r0" } });
    assert.deepEqual(moved, [[2, 0]]);
    await drawDrag(true);
    assert.equal(dnd.sortableContext.disabled, true);
    dnd.context.onDragEnd({ active: { id: "r2" }, over: { id: "r0" } });
    assert.deepEqual(moved, []);
  });

  test("while a row is dragged, a person's Escape is the drag's alone: the page never hears it, the drag is put back by an Escape made up for the package, and at rest the page hears Escape as before", async () => {
    const press = browser();
    try {
      // The page's own Escape: the editor's handler on its column, which drops the chosen block (and so the panel
      // and this list). It hears a key pressed on the page, never one handed to the document itself.
      const pageHeard = [];
      document.addEventListener("keydown", (event) => event.key === "Escape" && event.target !== document && pageHeard.push(event.key));
      // The list drawn inside a page that can take it away again.
      Object.assign(dnd, { context: null, sensors: [], sortables: [], sortableContext: null });
      const host = {};
      function Host() {
        const [shown, setShown] = globalThis[DRAG_HAND].useState(true);
        host.hide = () => setShown(false);
        return shown ? h(Drag.default, { ids: ["r0", "r1", "r2"], off: false, howTo: "How to drag", say, onMove: (from, to) => moved.push([from, to]), children: "rows" }) : null;
      }
      const r = makeHandRenderer(DRAG_HAND);
      await r.mount(h(Host));
      const escape = () => new FakeEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, isTrusted: true, target: "a row's handle" });
      // At rest: as before.
      press(escape());
      assert.deepEqual(pageHeard, ["Escape"], "no drag: the page's Escape runs");
      assert.deepEqual(on.window, [], "nothing of the drag listens at rest");
      // A drag by the keyboard: the package listens on the document from its start.
      dnd.context.onDragStart({ active: { id: "r1" }, activatorEvent: new FakeEvent("keydown", { code: "Space" }) });
      const heard = [];
      document.addEventListener("keydown", (event) => heard.push(event));
      // Listening on the window (where the kit's dialog, toast and popover listen) BEFORE the Escape is pressed, so
      // what it hears includes the person's Escape and the made-up one handed to the document.
      const onTheWindow = [];
      window.addEventListener("keydown", (event) => onTheWindow.push(event));
      const pressed = escape();
      press(pressed);
      assert.equal(pressed.stopped, true, "taken before the page");
      assert.equal(pressed.defaultPrevented, true);
      assert.deepEqual(pageHeard, ["Escape"], "the page's Escape never runs while a row is dragged");
      assert.deepEqual(heard.map((event) => [event.key, event.code, event.isTrusted]), [["Escape", "Escape", false]], "the package hears one Escape, the made-up one, and puts the row back");
      assert.deepEqual(onTheWindow, [], "neither the person's Escape nor the made-up one reached anything on the window");
      press(new FakeEvent("keydown", { key: "ArrowUp", code: "ArrowUp", bubbles: true, isTrusted: true, target: "a row's handle" }));
      assert.deepEqual(onTheWindow.map((event) => event.key), ["ArrowUp"], "any other key goes its own way");
      // Put back (the package says so): nothing listens any more, and the page hears Escape again.
      dnd.context.onDragCancel({ active: { id: "r1" } });
      assert.deepEqual(on.window.filter((each) => each.capture), [], "nothing of the drag listens once it is down");
      press(escape());
      assert.deepEqual(pageHeard, ["Escape", "Escape"], "after the drag: the page's Escape runs again");
      // The same for a drag let go, and by a pointer; and nothing is left listening when the list goes.
      dnd.context.onDragStart({ active: { id: "r1" }, activatorEvent: { type: "pointerdown" } });
      press(escape());
      assert.deepEqual(pageHeard, ["Escape", "Escape"], "a pointer's drag: the page never hears it either");
      dnd.context.onDragEnd({ active: { id: "r1" }, over: null });
      assert.deepEqual(on.window.filter((each) => each.capture), []);
      dnd.context.onDragStart({ active: { id: "r1" }, activatorEvent: new FakeEvent("keydown", { code: "Space" }) });
      assert.equal(on.window.filter((each) => each.capture).length, 1);
      host.hide();
      await r.settle();
      assert.deepEqual(on.window.filter((each) => each.capture), [], "the list gone: nothing of it listens");
    } finally {
      restore();
    }
  });

  /**
   * The list's Escape guard is a second copy of the week's drag surface's (the
   * kit must not import from a feature, and the surface is not changed here):
   * the keys a handle's drag answers to, the put back by a made-up Escape
   * stopped at the document, and the watch's Escape taken at the window. Held
   * together word for word, so a mend to one that is not made to the other
   * fails here. The surface also puts back on the window's blur and a second
   * press; the list does not, and nothing here asks it to.
   */
  const guardOf = (source, file) => {
    const keys = /\nconst KEYS = (\{[^\n]*\});\n/.exec(source);
    const putBack = /\nfunction putBack\(\): void \{\n([\s\S]*?)\n\}\n/.exec(source);
    const onKey = /const onKey = \(event: KeyboardEvent\) => \{\n([\s\S]*?)\n\s*\};\n/.exec(source);
    assert.ok(keys && putBack && onKey, `${file}: its KEYS, putBack and the watch's onKey are found`);
    const plain = (text) => text.replace(/\s+/g, " ").trim();
    return { keys: plain(keys[1]), putBack: plain(putBack[1]), onKey: plain(onKey[1]) };
  };
  const LIST_DRAG = join("components", "ui", "EditorListDrag.tsx");
  const SURFACE = join("features", "courses", "weekEditor", "DragSurface.tsx");

  test("the list's Escape guard is the week's drag surface's, word for word: the keys, the put back, and the watch's Escape", () => {
    const list = guardOf(readFileSync(join(SRC, LIST_DRAG), "utf8"), LIST_DRAG);
    const surface = guardOf(readFileSync(join(SRC, SURFACE), "utf8"), SURFACE);
    assert.deepEqual(list, surface);
    assert.match(list.putBack, /event\.stopPropagation\(\)/, "the made-up Escape is stopped at the document");
    assert.match(list.onKey, /^if \(!event\.isTrusted \|\| event\.key !== "Escape"\) return;/, "only a person's Escape is taken");
  });

  test("its own self-test: a put back changed in one copy alone, or the keys changed in one alone, are found", () => {
    const real = readFileSync(join(SRC, LIST_DRAG), "utf8");
    const surface = guardOf(readFileSync(join(SRC, SURFACE), "utf8"), SURFACE);
    const changed = real.replace("const stop = (event: Event) => event.stopPropagation();", "const stop = (event: Event) => event.preventDefault();");
    assert.notEqual(changed, real);
    assert.notDeepEqual(guardOf(changed, LIST_DRAG), surface);
    const keys = real.replace('cancel: ["Escape", "Tab"]', 'cancel: ["Escape"]');
    assert.notEqual(keys, real);
    assert.notDeepEqual(guardOf(keys, LIST_DRAG), surface);
  });

  test("a row's handle answers the package while on and nothing while off; a moving row is drawn where it is dragged to", async () => {
    let row = null;
    const Row = ({ off }) => {
      row = Drag.useListRow("r1", off);
      return null;
    };
    const r = makeHandRenderer(DRAG_HAND);
    await r.mount(h(Row, { off: false }));
    assert.deepEqual(Object.keys(row.handleProps).sort(), ["onKeyDown", "onPointerDown", "role"]);
    assert.deepEqual(row.style, { transform: "translate3d(0px, 12px, 0)", transition: "transform 200ms" });
    assert.deepEqual(dnd.sortables.at(-1), { id: "r1", disabled: false });
    await r.mount(h(Row, { off: true }));
    assert.deepEqual(row.handleProps, {});
    assert.deepEqual(dnd.sortables.at(-1), { id: "r1", disabled: true });
  });
});
