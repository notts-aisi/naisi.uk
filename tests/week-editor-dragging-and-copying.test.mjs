/**
 * DRAGGING A BLOCK OR A SECTION, AND COPYING A BLOCK TO ANOTHER WEEK, ON THE
 * WEEK EDITOR'S PAGE: the pure rules (`src/lib/courses/weekEditor/drag.ts`,
 * `copy.ts`), and the handle and the lines drawn and pressed.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *  1. A DRAG AND THE MENU AGREE, over every week fixture in the tree
 *     (`tests/lib/weekBlocksFixture.mjs`, read as the moves' own suite reads
 *     them), each also with every section given a Due and every written
 *     answer sent, and with its first section filled to the most: every
 *     block and section dropped at every place of the week. A drop is
 *     accepted exactly when none of the menu's own reasons refuses it (the
 *     kind cannot sit there, `blockFits`; the place is full, `roomIn`; a
 *     plain Text would sit at the top after a section; a sent answer would be
 *     due another way), both ways; an accepted drop keeps every id once and
 *     gives a week the model accepts. Dropped at a section's end it is the
 *     menu's Move to, exactly, and offered exactly where Move to offers that
 *     section; dropped one place up or down it is the menu's Move up or Move
 *     down, exactly, and refused exactly where they are off.
 *  2. THE PAGE AND THE RAIL: every place of the week is drawn by exactly one
 *     spot in the rail, which drops at the place of its own nearest the row
 *     after it that the drag accepts, and the block lands exactly there.
 *     Where a pointer aims (`aimAt`): the spot nearest it by height in the
 *     view it is over, and nothing over neither (letting go puts it back;
 *     which view is under the pointer is the browser's, held in the browser
 *     journey).
 *  3. THE KEYBOARD: the stops are its own place and every accepted place, in
 *     the page's order; what is said of each.
 *  4. THE PAGE'S HALF OF THE DRAG, DRAWN AND TOLD (React's hooks drawn by
 *     hand, the drag package's file stood in by its name, as the page's
 *     suites stand it in): the handle's name and description, what starts a
 *     drag from a handle (a pointer and the keyboard) and from a row (a
 *     pointer), all off while read only; a drag begun by the keyboard is said,
 *     the arrows step through the stops, each said, and putting it down is
 *     the store's one way (the same list as `dropAt`), the block chosen; let
 *     go on its own place, or put back, nothing changes; a pointer's drag
 *     lands on the spot it is over, on the page or in the rail, and over
 *     nothing it is put back; the card it drags says the block's kind, title
 *     and minutes; the line is drawn on the page and in the rail at once, and
 *     nowhere a drop is refused. Only that one file holds the package.
 * 4b. THE DRAG SURFACE'S OWN HALF (`DragSurface.tsx` drawn with React's hooks
 *     drawn by hand, the package stood in by its name, recording what the
 *     surface hands it, and driven through that): a pointer starts past 6px;
 *     Space or Enter picks up and puts down, Escape and Tab put back, Tab
 *     never drops; every arrow, Left and Right too, asks the page for the
 *     place one on, prevents the page's own scroll, brings that place into
 *     view and hands the package a move, so its line is said once, and at
 *     either end said again; a person's Escape is taken from the page and the
 *     Escape made up to put the drag back is heard by the package alone,
 *     never on the window; put back on the window losing the focus, a press
 *     during a keyboard drag, a second pointer and the page turning read only;
 *     nothing listens once it is down; a pointer's drag says nothing until it
 *     is let go, and only the page's words are said. The package's own half
 *     (the 6px start measured, the keys reaching it, a hidden tab, the card
 *     following the pointer) is the browser journey's
 *     (`tests/e2e-emulators/editor.spec.mjs`).
 *  5. COPYING: the copy has a new id for everything inside it and lands at
 *     the end of the section chosen (due as that section is) or of the week;
 *     a week that cannot hold it says why before anything is sent.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import * as FIXTURES from "./lib/weekBlocksFixture.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader();
const M = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const { WEEK_BLOCK_LIMITS: L } = await loadTs(join("lib", "courses", "weekBlocks", "limits.ts"));
const { readPastedWeek } = await loadTs(join("lib", "courses", "weekBlocks", "paste.ts"));
const moves = await loadTs(join("lib", "courses", "weekEditor", "moves.ts"));
const drag = await loadTs(join("lib", "courses", "weekEditor", "drag.ts"));
const copying = await loadTs(join("lib", "courses", "weekEditor", "copy.ts"));
const { DRAG_WORDS, COPY_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "moves.ts"));
const { titleOf, kindOf, sectionMinutesWords } = await loadTs(join("lib", "courses", "weekEditor", "outline.ts"));
const { minutesWords } = await loadTs(join("lib", "courses", "weekBlocks", "sectionWords.ts"));

// ---------------------------------------------------------------------------
// The fixtures
// ---------------------------------------------------------------------------

/** Every week fixture in the tree, each export read as a week, as the moves' own suite reads them. */
function fixtureWeeks() {
  const out = [];
  for (const [name, make] of Object.entries(FIXTURES)) {
    const made = typeof make === "function" ? make() : make;
    if (Array.isArray(made)) out.push([name, made]);
    else if (made && Array.isArray(made.blocks)) out.push([name, made.blocks]);
    else if (typeof made === "string") out.push([`${name}, pasted`, readPastedWeek({ markdown: made, weekNumber: 3, stored: null }).blocks]);
    else throw new Error(`${name}: an export of the week fixtures this suite cannot read as a week`);
  }
  return out;
}

const NO_SENT = () => 0;
/** Every section given a Due in turn (the first none), every written answer sent. */
function dueAndSent(blocks) {
  let n = 0;
  const week = blocks.map((block) => {
    if (block.type !== "part") return block;
    const due = n === 0 ? undefined : M.WHENS[(n - 1) % M.WHENS.length];
    n += 1;
    const part = { ...block };
    if (due) part.due = due;
    else delete part.due;
    return part;
  });
  const sent = new Set(M.allBlocks(week).filter((block) => block.type === "writtenAnswer").map((block) => block.id));
  return [week, (id) => (sent.has(id) ? 1 : 0)];
}
/** The first section filled to the most with readings. */
function firstFull(blocks) {
  let done = false;
  return blocks.map((block) => {
    if (done || block.type !== "part") return block;
    done = true;
    const more = [];
    for (let at = block.blocks.length; at < L.maxPartBlocks; at += 1) {
      more.push({ id: `src-fill${at}`, type: "source", kind: "read", lead: "", title: `A filler piece ${at}`, url: `https://example.com/filler-${at}`, by: "", date: "", time: "", compute: "", note: [] });
    }
    return { ...block, blocks: [...block.blocks, ...more] };
  });
}
const WEEKS = fixtureWeeks().flatMap(([name, blocks]) => {
  const [due, sentOf] = dueAndSent(blocks);
  return [
    [name, blocks, NO_SENT],
    [`${name}, every section due and every answer sent`, due, sentOf],
    ...(M.partsOf(blocks).length > 0 ? [[`${name}, its first section full`, firstFull(blocks), NO_SENT]] : []),
  ];
});

const accepts = (blocks) => M.weekBlocksProblems(blocks).length === 0 && isDeepStrictEqual(M.sanitizeWeekBlocks(blocks), blocks);
const idsOf = (blocks) => M.weekItems(blocks).map((item) => `${item.kind}:${item.id}`).sort();
/** Everything that can be dragged: every block, every section. */
const draggable = (blocks) => M.allBlocks(blocks).map((block) => block.id);

/** The week with a block taken out and put at a place, nothing asked: what a drop would be with no rule at all. */
function rawDrop(blocks, id, place) {
  const found = moves.findBlock(blocks, id);
  const out = blocks
    .filter((block) => found.sectionId !== null || block.id !== id)
    .map((block) => (block.type === "part" && block.id === found.sectionId ? { ...block, blocks: block.blocks.filter((child) => child.id !== id) } : block));
  const index = place.sectionId === found.sectionId && place.index > found.index ? place.index - 1 : place.index;
  return moves.insertAt(out, { sectionId: place.sectionId, index }, found.block);
}

/** Why the menu's own rules refuse a drop, or null for none. */
function menuRefuses(blocks, id, place, sentOf) {
  const found = moves.findBlock(blocks, id);
  if (!moves.blockFits(found.block, place.sectionId === null ? "top" : "section")) return "kind";
  if (place.sectionId !== found.sectionId && moves.roomIn(blocks, place.sectionId).full) return "full";
  const next = rawDrop(blocks, id, place);
  if (moves.plainAfterSection(next) > moves.plainAfterSection(blocks)) return "plain";
  const before = moves.dueRulesOf(blocks);
  const after = moves.dueRulesOf(next);
  const sent = M.allBlocks([found.block]).filter((block) => block.type === "writtenAnswer" && sentOf(block.id) > 0);
  if (sent.some((answer) => after.get(answer.id) !== before.get(answer.id))) return "due";
  return null;
}

// ---------------------------------------------------------------------------
// 1. A drag and the menu agree
// ---------------------------------------------------------------------------

describe("1. a drag and the menu agree", () => {
  test("the fixtures are read, and each kind of refusal is met somewhere", () => {
    assert.ok(WEEKS.length >= 6, `expected the fixtures, read ${WEEKS.length}`);
    const met = new Set();
    for (const [, blocks, sentOf] of WEEKS) {
      for (const id of draggable(blocks)) {
        for (const place of drag.gapsOf(blocks)) if (!drag.isOwnPlace(blocks, id, place)) met.add(menuRefuses(blocks, id, place, sentOf) ?? "accepted");
      }
    }
    assert.deepEqual([...met].sort(), ["accepted", "due", "full", "kind", "plain"].filter((each) => met.has(each)).sort());
    for (const each of ["accepted", "due", "full", "kind"]) assert.ok(met.has(each), `no drop met: ${each}`);
  });

  test("every gap of the week, once each, in the page's order", () => {
    for (const [name, blocks] of WEEKS) {
      const gaps = drag.gapsOf(blocks);
      const lists = 1 + M.partsOf(blocks).length;
      assert.equal(gaps.length, blocks.length + 1 + M.partsOf(blocks).reduce((sum, part) => sum + part.blocks.length + 1, 0), name);
      assert.equal(new Set(gaps.map(drag.placeKey)).size, gaps.length, name);
      assert.equal(gaps.filter((place) => place.index === 0).length, lists, name);
    }
  });

  test("a drop is accepted exactly when none of the menu's own rules refuses it, both ways; an accepted drop keeps every id and gives a week the model accepts", () => {
    let accepted = 0;
    for (const [name, blocks, sentOf] of WEEKS) {
      const wasAccepted = accepts(blocks);
      for (const id of draggable(blocks)) {
        const offered = new Set(drag.placesFor(blocks, id, sentOf).map(drag.placeKey));
        for (const place of drag.gapsOf(blocks)) {
          const where = `${name}: ${id} at ${drag.placeKey(place)}`;
          const next = drag.dropAt(blocks, id, place, sentOf);
          assert.equal(offered.has(drag.placeKey(place)), next !== null, `${where}: offered exactly when accepted`);
          if (drag.isOwnPlace(blocks, id, place)) {
            assert.equal(next, null, `${where}: its own place puts it back`);
            continue;
          }
          const refused = menuRefuses(blocks, id, place, sentOf);
          assert.equal(next === null, refused !== null, `${where}: ${refused ?? "accepted"}`);
          if (!next) continue;
          accepted += 1;
          assert.deepEqual(next, rawDrop(blocks, id, place), `${where}: put exactly there`);
          assert.deepEqual(idsOf(next), idsOf(blocks), `${where}: every id kept, once`);
          if (wasAccepted) assert.ok(accepts(next), `${where}: the model accepts the week`);
        }
      }
    }
    assert.ok(accepted > 500, `only ${accepted} drops were accepted`);
  });

  test("dropped at the end of another section it is the menu's Move to, offered exactly where Move to offers that section", () => {
    for (const [name, blocks, sentOf] of WEEKS) {
      for (const block of M.allBlocks(blocks)) {
        const targets = moves.moveTargets(blocks, block.id, sentOf);
        if (!targets) continue;
        for (const target of targets) {
          const part = M.partsOf(blocks).find((each) => each.id === target.sectionId);
          const next = drag.dropAt(blocks, block.id, { sectionId: part.id, index: part.blocks.length }, sentOf);
          assert.equal(next !== null, target.off === null, `${name}: ${block.id} to section ${target.number} (${target.off})`);
          if (next) assert.deepEqual(next, moves.moveToSection(blocks, block.id, part.id));
        }
      }
    }
  });

  test("dropped one place up or down it is the menu's Move up or Move down, and refused exactly where they are off", () => {
    for (const [name, blocks, sentOf] of WEEKS) {
      for (const id of draggable(blocks)) {
        const found = moves.findBlock(blocks, id);
        if (found.block.type === "part") {
          // A section swaps with the section next to it: compared where nothing stands between them.
          for (const step of [-1, 1]) {
            const other = blocks[found.index + step];
            if (!other || other.type !== "part") continue;
            const place = { sectionId: null, index: step < 0 ? found.index - 1 : found.index + 2 };
            assert.deepEqual(drag.dropAt(blocks, id, place, sentOf), moves.moveBy(blocks, id, step), `${name}: section ${id} by ${step}`);
          }
          continue;
        }
        for (const step of [-1, 1]) {
          const index = step < 0 ? found.index - 1 : found.index + 2;
          if (index < 0 || index > found.list.length) {
            assert.equal(moves.moveBy(blocks, id, step), null, `${name}: ${id} at an end`);
            continue;
          }
          assert.deepEqual(drag.dropAt(blocks, id, { sectionId: found.sectionId, index }, sentOf), moves.moveBy(blocks, id, step), `${name}: ${id} by ${step}`);
        }
      }
    }
  });

  test("a section moves with every block in it, never into a section", () => {
    for (const [name, blocks, sentOf] of WEEKS) {
      for (const part of M.partsOf(blocks)) {
        for (const place of drag.placesFor(blocks, part.id, sentOf)) {
          assert.equal(place.sectionId, null, `${name}: ${part.id} only at the top`);
          const next = drag.dropAt(blocks, part.id, place, sentOf);
          assert.deepEqual(next.find((block) => block.id === part.id), part, `${name}: ${part.id} whole`);
        }
        assert.deepEqual([...drag.movingIds(blocks, part.id)].sort(), [part.id, ...part.blocks.map((child) => child.id)].sort());
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 2. The page and the rail
// ---------------------------------------------------------------------------

describe("2. the page and the rail", () => {
  test("every place of the week is drawn by exactly one rail spot, and a spot drops where the page would", () => {
    for (const [name, blocks, sentOf] of WEEKS) {
      const { before, end } = drag.railSpotsOf(blocks);
      const spots = [...[...before.values()].flat(), ...end];
      const drawn = spots.flatMap((spot) => spot.places.map(drag.placeKey)).sort();
      assert.deepEqual(drawn, drag.gapsOf(blocks).map(drag.placeKey).sort(), `${name}: once each`);
      for (const spot of spots) assert.equal(spot.indent, spot.places.some((place) => place.sectionId !== null), `${name}: a section's own gap is drawn under it`);
      // Every row the rail lists in the week's order is a row a spot can come before.
      for (const id of before.keys()) assert.ok(moves.findBlock(blocks, id), `${name}: ${id}`);
      for (const id of draggable(blocks).slice(0, 12)) {
        const allowed = new Set(drag.placesFor(blocks, id, sentOf).map(drag.placeKey));
        for (const spot of spots) {
          const pick = drag.spotPick(spot, allowed);
          if (!pick) {
            assert.ok(spot.places.every((place) => !allowed.has(drag.placeKey(place))), `${name}: a spot with somewhere to land picks it`);
            continue;
          }
          const at = spot.places.findIndex((place) => drag.placeKey(place) === drag.placeKey(pick));
          assert.ok(at >= 0, `${name}: a spot drops at one of its own places`);
          assert.ok(spot.places.slice(at + 1).every((place) => !allowed.has(drag.placeKey(place))), `${name}: the one nearest the row after it that the drag accepts`);
          // Where the page would put it: the block lands exactly at that place, in that list, before what stood there.
          const found = moves.findBlock(blocks, id);
          const next = drag.dropAt(blocks, id, pick, sentOf);
          assert.notEqual(next, null);
          const landed = moves.findBlock(next, id);
          assert.equal(landed.sectionId, pick.sectionId, `${name}: ${id} in the list the spot stands for`);
          assert.equal(landed.index, pick.sectionId === found.sectionId && pick.index > found.index ? pick.index - 1 : pick.index, `${name}: ${id} at the place the spot stands for`);
        }
      }
    }
  });
});

describe("2b. where a pointer aims", () => {
  const SPOTS = [
    { id: "rail:a", view: "rail", top: 150, bottom: 150 },
    { id: "rail:b", view: "rail", top: 180, bottom: 180 },
    { id: "page:a", view: "page", top: 300, bottom: 300 },
    { id: "page:b", view: "page", top: 500, bottom: 500 },
  ];

  test("over the rail, the rail's spot nearest by height; over the page's column, the page's", () => {
    assert.equal(drag.aimAt(170, "rail", SPOTS), "rail:b");
    assert.equal(drag.aimAt(90, "rail", SPOTS), "rail:a");
    // Level with a rail spot, but over the page: the page's spot, never the rail's.
    assert.equal(drag.aimAt(150, "page", SPOTS), "page:a");
    assert.equal(drag.aimAt(410, "page", SPOTS), "page:b");
    assert.equal(drag.aimAt(2000, "page", SPOTS), "page:b", "below the last spot, still the page's last");
    assert.equal(drag.aimAt(165, "rail", SPOTS), "rail:a", "halfway: the first drawn");
  });

  test("over neither (the top bar over them, the panel, a margin, off the window), nothing: letting go there puts it back", () => {
    for (const y of [0, 150, 300, 5000]) assert.equal(drag.aimAt(y, null, SPOTS), null, String(y));
    assert.equal(drag.aimAt(170, "rail", SPOTS.filter((spot) => spot.view === "page")), null, "a view with no spot drawn");
  });

  test("the ids a source and a spot are known by, read back", () => {
    assert.deepEqual(drag.sourceOf(drag.sourceIdOf("page", "src-1")), { source: "page", blockId: "src-1" });
    assert.deepEqual(drag.sourceOf(drag.sourceIdOf("rail", "pt-2")), { source: "rail", blockId: "pt-2" });
    assert.deepEqual(drag.sourceOf(drag.sourceIdOf("row", "src-3")), { source: "row", blockId: "src-3" });
    assert.equal(drag.sourceOf("src-1"), null);
    const own = { sectionId: "pt-2", index: 1 };
    for (const place of [{ sectionId: null, index: 0 }, { sectionId: "pt-2", index: 3 }]) {
      for (const view of ["page", "rail"]) assert.deepEqual(drag.placeOfTarget(drag.targetIdOf(view, place), own), place);
    }
    assert.deepEqual(drag.placeOfTarget(drag.targetIdOf("rail", "own"), own), own);
    assert.equal(drag.placeOfTarget(null, own), null);
    assert.equal(drag.placeOfTarget("elsewhere:top:1", own), null);
  });
});

// ---------------------------------------------------------------------------
// 3. The keyboard
// ---------------------------------------------------------------------------

describe("3. the keyboard", () => {
  test("the stops are its own place and every place it may land, in the page's order", () => {
    for (const [name, blocks, sentOf] of WEEKS) {
      const order = drag.gapsOf(blocks).map(drag.placeKey);
      for (const id of draggable(blocks)) {
        const { stops, own } = drag.stopsFor(blocks, id, sentOf);
        const found = moves.findBlock(blocks, id);
        assert.deepEqual(stops[own], { sectionId: found.sectionId, index: found.index }, `${name}: ${id}`);
        const keys = stops.map(drag.placeKey);
        assert.deepEqual(keys, [...keys].sort((a, b) => order.indexOf(a) - order.indexOf(b)), `${name}: in order`);
        assert.deepEqual(
          keys.filter((_, at) => at !== own),
          drag.placesFor(blocks, id, sentOf).map(drag.placeKey),
        );
      }
    }
  });

  test("what is said as it is picked up, moved, put down and put back", () => {
    const blocks = FIXTURES.sectionedWeekBlocks();
    const first = M.partsOf(blocks)[0];
    const second = M.partsOf(blocks)[1];
    const id = first.blocks[0].id;
    const name = drag.nameOf(first.blocks[0]);
    assert.equal(DRAG_WORDS.pickedUp(name), `Picked up ${name}.`);
    const last = second.blocks.at(-1);
    assert.equal(
      drag.landingWords(blocks, id, { sectionId: second.id, index: second.blocks.length }, NO_SENT),
      `${name} will land in section 2, after ${drag.nameOf(last)}.`,
    );
    assert.equal(drag.landingWords(blocks, id, { sectionId: second.id, index: 0 }, NO_SENT), `${name} will land at the start of section 2.`);
    assert.equal(drag.landingWords(blocks, id, { sectionId: first.id, index: 0 }, NO_SENT), `${name} will stay where it was.`);
    const next = drag.dropAt(blocks, id, { sectionId: second.id, index: 0 }, NO_SENT);
    assert.equal(drag.droppedWords(next, id), `${name} dropped in section 2.`);
    assert.equal(drag.landingWords(blocks, second.id, { sectionId: null, index: blocks.indexOf(first) }, NO_SENT), `${drag.nameOf(second)} will become section 1.`);
    assert.equal(drag.wasHereOf(first.blocks[0]), `${titleOf(first.blocks[0]) || kindOf(first.blocks[0].type)} was here`);
    assert.equal(drag.wasHereOf({ ...first.blocks[0], title: "" }).endsWith(" was here"), true);
    assert.equal(DRAG_WORDS.putBack, "Put back where it was.");
  });
});

// ---------------------------------------------------------------------------
// 4. The page's half of the drag, drawn and told
// ---------------------------------------------------------------------------

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const SHEETS = new Set();
for (const file of walkSource(SRC_DIR)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) SHEETS.add(specifier);
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const HAND = "__weekEditorDragHand";
/** What the stand-in for the drag package's file was last handed, and every source it was asked for. */
const surface = { last: null, sources: [] };
globalThis.__weekEditorDragSurface = surface;
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/navigation", "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} }; }"],
    ["@/components/ui/ConfirmDialog", "export default function ConfirmDialog() { return null; }"],
    // The drag package's file, by its name, as the page's suites stand it in: it keeps what the page hands it,
    // draws what it wraps and the card, and hands every source a press of each kind it would start.
    [
      "./DragSurface",
      "const S = () => globalThis.__weekEditorDragSurface;\n" +
        "export default function DragSurface(p) { S().last = p; return [p.children, p.overlay]; }\n" +
        "export function useDragSource(id, o) { S().sources.push({ id, ...o }); return { setNodeRef() {}, handlers: o.off ? {} : { onPointerDown() {}, ...(o.byKeyboard ? { onKeyDown() {} } : {}) } }; }\n" +
        "export function useDropTarget() { return () => {}; }",
    ],
    ...[...SHEETS].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const WeekDrag = await hand.loadTs(join("features", "courses", "weekEditor", "WeekDrag.tsx"));
const BlockHandle = (await hand.loadTs(join("features", "courses", "weekEditor", "BlockHandle.tsx"))).default;

describe("4. the page's half of the drag, drawn and told", () => {
  const kept = {};
  const browser = () => {
    for (const name of ["window", "document"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    globalThis.window = { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} };
    globalThis.document = { body: { classList: { add() {}, remove() {} } }, getElementById: () => null };
    surface.last = null;
    surface.sources = [];
  };
  const restore = () => {
    for (const name of ["window", "document"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  };
  const COPY = { runId: "r", weekId: "w04", weekNumber: 4, weeks: [], unsaved: false, leave: (go) => go() };

  async function drawn(blocks, id, { readOnly = false, spots = [], rows = [] } = {}) {
    const replaced = [];
    const renderer = makeHandRenderer(HAND);
    await renderer.mount(
      createElement(
        WeekDrag.default,
        { blocks, replaceBlocks: (next, select) => replaced.push({ next, select }), readOnly, sentOf: NO_SENT, copy: COPY },
        createElement(BlockHandle, { blockId: id, label: DRAG_WORDS.dragBlock, readOnly }),
        ...rows.map((blockId) => createElement(WeekDrag.DragRow, { key: `row-${blockId}`, blockId, drags: !readOnly }, blockId)),
        ...spots,
      ),
    );
    const handle = () => renderer.elements().find((el) => el.type === "button" && el.props.id === drag.handleIdOf(id));
    /** What the drag package's file was handed: the page's answers to what happens in a drag. */
    const told = () => surface.last.events;
    /** Tell the page something the package would, then let it draw. */
    const tell = async (what) => {
      const answer = what(told());
      await renderer.settle();
      return answer;
    };
    return { renderer, replaced, handle, tell };
  }

  test("the handle: its name, the way to drag without a pointer, a pointer and the keyboard start it (a row, a pointer only), and nothing while read only", async () => {
    browser();
    try {
      const blocks = FIXTURES.sectionedWeekBlocks();
      const id = M.partsOf(blocks)[0].blocks[0].id;
      const { renderer, handle } = await drawn(blocks, id, { rows: [id] });
      assert.equal(handle().props["aria-label"], "Drag this block");
      assert.equal(handle().props["aria-describedby"], drag.DRAG_HOW_ID);
      const how = renderer.elements().find((el) => el.props?.id === drag.DRAG_HOW_ID);
      assert.ok(JSON.stringify(how.children).includes(DRAG_WORDS.howTo));
      assert.equal(surface.last.howTo, DRAG_WORDS.howTo, "the same words for the package's own description");
      assert.equal(surface.last.off, false);
      assert.deepEqual(
        surface.sources.slice(-2).map(({ id: source, byKeyboard, off }) => [source, byKeyboard, off]),
        [
          [drag.sourceIdOf("page", id), true, false],
          [drag.sourceIdOf("row", id), false, false],
        ],
        "a handle by a pointer and the keyboard; a row by a pointer",
      );
      assert.equal(typeof handle().props.onKeyDown, "function");
      assert.equal(typeof handle().props.onPointerDown, "function");
      const off = await drawn(blocks, id, { readOnly: true, rows: [id] });
      assert.equal(off.handle().props["aria-disabled"], true);
      assert.equal(off.handle().props.onKeyDown, undefined);
      assert.equal(off.handle().props.onPointerDown, undefined);
      assert.ok(surface.sources.slice(-2).every((source) => source.off), "no source starts a drag");
      assert.equal(surface.last.off, true, "and one under way is put back");
    } finally {
      restore();
    }
  });

  test("by the keyboard: picked up and said, the arrows step through the stops saying each, put down through the store's one way, the same list as the drop, the block chosen", async () => {
    browser();
    try {
      const blocks = FIXTURES.sectionedWeekBlocks();
      const id = M.partsOf(blocks)[0].blocks[0].id;
      const { stops, own } = drag.stopsFor(blocks, id, NO_SENT);
      const { replaced, tell } = await drawn(blocks, id);
      const begun = await tell((e) => e.start(drag.sourceIdOf("page", id), "keyboard"));
      assert.deepEqual(begun, { target: drag.targetIdOf("page", "own"), said: DRAG_WORDS.pickedUp(drag.nameOf(moves.findBlock(blocks, id).block)) });
      let said = null;
      for (let n = 1; n <= 4; n += 1) {
        const place = stops[Math.min(stops.length - 1, own + n)];
        said = await tell((e) => e.step(1));
        assert.deepEqual(said, { target: drag.targetIdOf("page", place), said: drag.landingWords(blocks, id, place, NO_SENT) }, `step ${n}`);
      }
      const place = stops[Math.min(stops.length - 1, own + 4)];
      await tell((e) => e.step(-1));
      await tell((e) => e.step(1));
      const words = await tell((e) => e.end(true));
      assert.deepEqual(replaced, [{ next: drag.dropAt(blocks, id, place, NO_SENT), select: id }]);
      assert.equal(words, drag.droppedWords(replaced[0].next, id));
      // At the ends the arrows stay put.
      await tell((e) => e.start(drag.sourceIdOf("page", id), "keyboard"));
      for (let n = 0; n < stops.length + 2; n += 1) await tell((e) => e.step(-1));
      assert.equal((await tell((e) => e.step(-1))).target, own === 0 ? drag.targetIdOf("page", "own") : drag.targetIdOf("page", stops[0]), "the first stop");
    } finally {
      restore();
    }
  });

  test("put back, nothing changed: a drag the surface ends without a drop (`end(false)`: which keys and events end it so is the surface's own, section 4b), and one let go on its own place", async () => {
    browser();
    try {
      const blocks = FIXTURES.sectionedWeekBlocks();
      const id = M.partsOf(blocks)[1].blocks[0].id;
      const { replaced, tell } = await drawn(blocks, id);
      await tell((e) => e.start(drag.sourceIdOf("page", id), "keyboard"));
      await tell((e) => e.step(1));
      assert.equal(await tell((e) => e.end(false)), DRAG_WORDS.putBack);
      assert.deepEqual(replaced, []);
      await tell((e) => e.start(drag.sourceIdOf("page", id), "keyboard"));
      await tell((e) => e.step(1));
      assert.equal((await tell((e) => e.step(-1))).target, drag.targetIdOf("page", "own"), "back on its own place");
      assert.equal(await tell((e) => e.end(true)), DRAG_WORDS.putBack);
      assert.deepEqual(replaced, [], "let go on its own place");
    } finally {
      restore();
    }
  });

  test("by a pointer: nothing said until it is let go; it lands on the spot it is over, on the page or in the rail; over nothing, or over its own place, it is put back; the card says its kind, title and minutes", async () => {
    browser();
    try {
      const blocks = FIXTURES.sectionedWeekBlocks();
      const [first, second] = M.partsOf(blocks);
      const block = first.blocks[0];
      const id = block.id;
      const allowed = drag.placesFor(blocks, id, NO_SENT);
      const toSecond = allowed.find((place) => place.sectionId === second.id);
      assert.ok(toSecond, "a place in section 2 it may land");
      const { renderer, replaced, tell } = await drawn(blocks, id, { rows: [id] });
      const card = () => renderer.elements().filter((el) => /^overlay/.test(String(el.props?.className ?? ""))).map((el) => [el.props.className, JSON.stringify(el.children)]);
      assert.deepEqual(await tell((e) => e.start(drag.sourceIdOf("row", id), "pointer")), { target: null, said: undefined });
      const minutes = drag.draggedMinutesOf(block);
      assert.deepEqual(
        card().map(([name]) => name),
        ["overlay", "overlayKind", "overlayTitle", ...(minutes ? ["overlayMinutes"] : [])],
      );
      assert.ok(card()[1][1].includes(kindOf(block.type)) && card()[2][1].includes(titleOf(block) || kindOf(block.type)));
      // Over a spot in the rail, then over nothing: let go, it is put back.
      await tell((e) => e.over(drag.targetIdOf("rail", toSecond)));
      await tell((e) => e.over(null));
      assert.equal(await tell((e) => e.end(true)), DRAG_WORDS.putBack);
      assert.deepEqual(replaced, []);
      assert.deepEqual(card(), [], "the card goes with the drag");
      // Over its own place.
      await tell((e) => e.start(drag.sourceIdOf("page", id), "pointer"));
      await tell((e) => e.over(drag.targetIdOf("page", "own")));
      assert.equal(await tell((e) => e.end(true)), DRAG_WORDS.putBack);
      assert.deepEqual(replaced, []);
      // Over a spot on the page, and over one in the rail: it lands at the place each stands for.
      for (const view of ["page", "rail"]) {
        await tell((e) => e.start(drag.sourceIdOf(view === "page" ? "page" : "row", id), "pointer"));
        await tell((e) => e.over(drag.targetIdOf(view, toSecond)));
        const words = await tell((e) => e.end(true));
        const next = drag.dropAt(blocks, id, toSecond, NO_SENT);
        assert.deepEqual(replaced.at(-1), { next, select: id }, view);
        assert.equal(words, drag.droppedWords(next, id));
      }
      // A section's card says its minutes, when it has any.
      assert.equal(drag.draggedMinutesOf(second), sectionMinutesWords(second));
      const timed = M.allBlocks(blocks).find((each) => M.takesTime(each) && M.blockMinutes(each) !== null);
      if (timed) assert.equal(drag.draggedMinutesOf(timed), minutesWords(M.blockMinutes(timed)));
    } finally {
      restore();
    }
  });

  test("the line is drawn on the page and in the rail at once, where it would land, and no spot at all where a drop is refused", async () => {
    browser();
    try {
      const blocks = FIXTURES.sectionedWeekBlocks();
      const [first, second] = M.partsOf(blocks);
      const id = first.blocks[0].id;
      const { stops, own } = drag.stopsFor(blocks, id, NO_SENT);
      const target = stops[own + 1];
      const railSpot = [...drag.railSpotsOf(blocks).before.values()].flat().find((spot) => spot.places.some((place) => drag.placeKey(place) === drag.placeKey(target)));
      // A reading sits only in a section: no place at the week's top draws a spot for it.
      assert.equal(moves.blockFits(first.blocks[0], "top"), false);
      const refused = { sectionId: null, index: 0 };
      const spots = [
        createElement(WeekDrag.DropSpot, { key: "page", view: "page", place: target }),
        createElement(WeekDrag.DropSpot, { key: "rail", view: "rail", spot: railSpot }),
        createElement(WeekDrag.DropSpot, { key: "own", view: "page", place: { sectionId: first.id, index: 1 } }),
        createElement(WeekDrag.DropSpot, { key: "other", view: "page", place: { sectionId: second.id, index: 0 } }),
        createElement(WeekDrag.DropSpot, { key: "refused", view: "page", place: refused }),
      ];
      const { renderer, tell } = await drawn(blocks, id, { spots });
      const lines = () => renderer.elements().filter((el) => el.type === "span" && el.props.className === "line").length;
      const spotsDrawn = () => renderer.elements().filter((el) => el.props?.["data-drop-view"]);
      assert.equal(spotsDrawn().length, 0, "nothing drawn at rest");
      await tell((e) => e.start(drag.sourceIdOf("page", id), "keyboard"));
      assert.equal(lines(), 0, "picked up: no line yet");
      assert.deepEqual(
        spotsDrawn().map((el) => el.props["data-drop-place"]),
        [drag.placeKey(target), drag.placeKey(drag.spotPick(railSpot, new Set(drag.placesFor(blocks, id, NO_SENT).map(drag.placeKey)))), drag.placeKey({ sectionId: second.id, index: 0 })],
        "its own place draws no spot",
      );
      await tell((e) => e.step(1));
      assert.equal(lines(), 2, "the page's and the rail's");
      await tell((e) => e.end(false));
      assert.equal(spotsDrawn().length, 0);
    } finally {
      restore();
    }
  });

  test("only the drag surface holds the package in the week editor, so the page's suites stand in for that one file", () => {
    const users = [...walkSource(join(SRC_DIR, "features", "courses", "weekEditor"))]
      .filter((file) => /from\s+"@dnd-kit\//.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(file.lastIndexOf("/") + 1));
    assert.deepEqual(users, ["DragSurface.tsx"]);
  });
});

// ---------------------------------------------------------------------------
// 4b. The drag surface's own half, the package stood in by its name
// ---------------------------------------------------------------------------

/** What the stand-in for the drag package was last handed: the context's props, the sensors with their options, every source. */
const dnd = { context: null, sensors: [], draggables: [] };
globalThis.__weekEditorDndKit = dnd;
const SURFACE_HAND = "__weekEditorSurfaceHand";
const surfaceLoader = createLoader({
  stubs: new Map([
    ["react", stubSource(SURFACE_HAND)],
    // The drag package, by its name, as the page's suites stand in for the surface: it keeps what it is handed and
    // draws what the context wraps. Driving what it was handed is driving the surface as the package would.
    [
      "@dnd-kit/core",
      "const K = () => globalThis.__weekEditorDndKit;\n" +
        "export const PointerSensor = { sensor: 'pointer' };\n" +
        "export const KeyboardSensor = { sensor: 'keyboard' };\n" +
        "export function useSensor(sensor, options) { return { sensor, options }; }\n" +
        "export function useSensors(...sensors) { K().sensors = sensors; return sensors; }\n" +
        "export function DndContext(p) { K().context = p; return p.children; }\n" +
        "export function DragOverlay(p) { return p.children ?? null; }\n" +
        "export function useDraggable(o) { K().draggables.push(o); return { setNodeRef() {}, listeners: { onPointerDown() {}, onKeyDown() {} } }; }\n" +
        "export function useDroppable() { return { setNodeRef() {} }; }",
    ],
    ...[...SHEETS].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const Surface = await surfaceLoader.loadTs(join("features", "courses", "weekEditor", "DragSurface.tsx"));

/** An event as far as the surface reads one; the page's `KeyboardEvent` while these tests draw it. */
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

describe("4b. the drag surface's own half, the package stood in by its name", () => {
  const kept = {};
  let on;
  /**
   * A window and a document as far as the surface uses them. Listeners run in
   * the order they were added. An event handed to the document goes the way a
   * browser sends one whose target is the document: the window's capturing
   * listeners, the document's own, then, when it bubbles, the window's; each
   * stage only when nothing before it stopped it. A person's key or press on
   * the page passes the same three stages (`press`).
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
    globalThis.window = { ...listens("window"), setTimeout, clearTimeout };
    globalThis.document = { ...listens("document"), dispatchEvent: travel, elementFromPoint: () => null };
    globalThis.KeyboardEvent = FakeEvent;
    dnd.context = null;
    dnd.sensors = [];
    dnd.draggables = [];
    return travel;
  };
  const restore = () => {
    for (const name of ["window", "document", "KeyboardEvent"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  };
  const HOW = "Press Space to pick it up.";
  const LINE = "Reading: A short piece will land at the start of section 2.";

  /** The surface drawn round a page whose answers are recorded: the keyboard's pick up and each arrow say what `said` says. */
  async function drawn({ said = {} } = {}) {
    const told = [];
    const events = {
      start(source, via) {
        told.push(["start", source, via]);
        return via === "keyboard" ? { target: "page:own", said: said.start ?? "Picked up Reading: A short piece." } : { target: null, said: undefined };
      },
      step(by) {
        told.push(["step", by]);
        return { target: "page:spot", said: said.step ?? LINE };
      },
      over(target) {
        told.push(["over", target]);
      },
      end(drop) {
        told.push(["end", drop]);
        return drop ? "Reading: A short piece dropped in section 2." : "Put back where it was.";
      },
    };
    const renderer = makeHandRenderer(SURFACE_HAND);
    const host = {};
    function Host() {
      const [off, setOff] = globalThis[SURFACE_HAND].useState(false);
      host.setOff = setOff;
      return createElement(Surface.default, { events, overlay: null, off, howTo: HOW }, "the page");
    }
    await renderer.mount(createElement(Host));
    const scrolled = [];
    const spots = new Map([["page:spot", { node: { current: { scrollIntoView: (how) => scrolled.push(how) } } }]]);
    return {
      renderer,
      told,
      host,
      scrolled,
      said: () => dnd.context.accessibility.announcements,
      /** A drag begun as the package begins one: by the keyboard (a key on the handle) or a pointer. */
      start: (via) => dnd.context.onDragStart({ active: { id: "page:b1" }, activatorEvent: via === "keyboard" ? new FakeEvent("keydown", { code: "Space" }) : { type: "pointerdown", clientX: 4, clientY: 4 } }),
      /** An arrow, as the package's keyboard sensor asks the surface where it goes. */
      arrow: (code, at = { x: 40, y: 300 }) => {
        const event = new FakeEvent("keydown", { code, key: code, bubbles: true, isTrusted: true });
        const getter = dnd.sensors[1].options.coordinateGetter;
        return { event, moved: getter(event, { active: "page:b1", context: { droppableContainers: spots }, currentCoordinates: at }) };
      },
    };
  }
  /** What the package's two sensors hear: they listen for keys on the document from the start of a drag. */
  const sensorsHear = () => {
    const heard = [];
    document.addEventListener("keydown", (event) => heard.push(event));
    return heard;
  };

  test("the sensors: a pointer starts a drag past 6px, so a press still chooses; Space or Enter picks up and puts down, Escape and Tab put back, and Tab never drops (the package's own keys drop on Tab)", async () => {
    browser();
    try {
      await drawn();
      const [pointer, keyboard] = dnd.sensors;
      assert.deepEqual([pointer.sensor.sensor, pointer.options], ["pointer", { activationConstraint: { distance: 6 } }]);
      assert.equal(keyboard.sensor.sensor, "keyboard");
      assert.deepEqual(keyboard.options.keyboardCodes, { start: ["Space", "Enter"], cancel: ["Escape", "Tab"], end: ["Space", "Enter"] });
      assert.equal(keyboard.options.keyboardCodes.end.includes("Tab"), false, "Tab never drops");
      // A source: a handle by a pointer and the keyboard, a row by a pointer alone, nothing while read only.
      assert.deepEqual(Object.keys(Surface.useDragSource("page:b1", { byKeyboard: true, off: false }).handlers).sort(), ["onKeyDown", "onPointerDown"]);
      assert.deepEqual(Object.keys(Surface.useDragSource("row:b1", { byKeyboard: false, off: false }).handlers), ["onPointerDown"]);
      assert.deepEqual(Surface.useDragSource("page:b1", { byKeyboard: true, off: true }).handlers, {});
      assert.deepEqual(dnd.draggables.map((each) => [each.id, each.disabled]), [["page:b1", false], ["row:b1", false], ["page:b1", true]]);
    } finally {
      restore();
    }
  });

  test("every arrow, Up and Left as well as Down and Right, asks the page for the place one on, keeps the page from scrolling, brings that place into view, and hands the package a move one pixel aside and back; any other key is not the surface's", async () => {
    browser();
    try {
      const { told, scrolled, start, arrow } = await drawn();
      assert.equal(arrow("ArrowDown").moved, undefined, "no drag, no answer");
      start("keyboard");
      let at = { x: 40, y: 300 };
      const aside = [];
      for (const [code, by] of [["ArrowDown", 1], ["ArrowRight", 1], ["ArrowUp", -1], ["ArrowLeft", -1]]) {
        const { event, moved } = arrow(code, at);
        assert.equal(event.defaultPrevented, true, `${code}: the arrow's own scroll of the page never also happens`);
        assert.deepEqual(told.at(-1), ["step", by], code);
        assert.deepEqual(scrolled.at(-1), { block: "nearest", behavior: "smooth" }, `${code}: its place brought into view`);
        assert.equal(moved.y, at.y, code);
        aside.push(moved.x - at.x);
        at = moved;
      }
      assert.equal(scrolled.length, 4);
      assert.deepEqual(aside, [1, -1, 1, -1], "one pixel aside and back, so the drag's own box never drifts");
      const other = arrow("KeyA", at);
      assert.equal(other.moved, undefined);
      assert.equal(other.event.defaultPrevented, false);
    } finally {
      restore();
    }
  });

  test("only the page's words are said: the pick up, an arrow's line once as the package moves for it, at either end again, and where it ended; the package's description is the page's; a pointer's drag says nothing until it is let go", async () => {
    browser();
    try {
      const { told, said, start, arrow } = await drawn();
      assert.equal(dnd.context.accessibility.screenReaderInstructions.draggable, HOW);
      start("keyboard");
      assert.equal(said().onDragStart({}), "Picked up Reading: A short piece.");
      arrow("ArrowDown");
      assert.equal(said().onDragMove({}), LINE);
      assert.equal(said().onDragMove({}), undefined, "said once: the page scrolling under the drag says nothing more");
      assert.equal(said().onDragOver({}), undefined, "nor reaching the spot");
      // At either end the page answers the same place: the line is said again.
      arrow("ArrowDown");
      const again = said().onDragMove({});
      assert.notEqual(again, LINE, "the region is handed something new, so it speaks again");
      assert.equal(again.trim(), LINE, "in the same words");
      arrow("ArrowDown");
      assert.equal(said().onDragMove({}), LINE, "and the next time the plain words");
      dnd.context.onDragOver({ over: { id: "page:spot" } });
      assert.notDeepEqual(told.at(-1), ["over", "page:spot"], "the keyboard's place is the arrows', not what the package is over");
      dnd.context.onDragEnd({});
      assert.equal(said().onDragEnd({}), "Reading: A short piece dropped in section 2.");
      // A pointer.
      start("pointer");
      assert.equal(said().onDragStart({}), undefined);
      dnd.context.onDragOver({ over: { id: "page:spot" } });
      assert.deepEqual(told.at(-1), ["over", "page:spot"], "the page is told what the pointer is over");
      assert.equal(said().onDragMove({}), undefined);
      assert.equal(said().onDragOver({}), undefined);
      dnd.context.onDragCancel({});
      assert.equal(said().onDragCancel({}), "Put back where it was.");
      assert.deepEqual(told.at(-1), ["end", false]);
    } finally {
      restore();
    }
  });

  test("a person's Escape is taken from the page, and the drag put back by an Escape made up for the package alone: nothing on the window hears it, where the kit's dialog dismisses on any Escape", async () => {
    const press = browser();
    try {
      const { start } = await drawn();
      start("keyboard");
      const heard = sensorsHear();
      const onTheWindow = [];
      window.addEventListener("keydown", (event) => onTheWindow.push(event));
      const pressed = new FakeEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, isTrusted: true });
      press(pressed);
      assert.equal(pressed.defaultPrevented, true);
      assert.equal(pressed.stopped, true, "the page's own Escape never runs");
      assert.deepEqual(heard.map((event) => [event.key, event.code, event.isTrusted]), [["Escape", "Escape", false]], "the package hears one Escape, the made-up one");
      assert.deepEqual(onTheWindow, [], "nothing on the window hears either Escape");
      assert.equal(on.document.length, 1, "the stop is gone with it");
      // Any other key goes its own way.
      const arrow = new FakeEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true, isTrusted: true });
      press(arrow);
      assert.equal(arrow.stopped, false);
      assert.deepEqual(onTheWindow.map((event) => event.key), ["ArrowDown"]);
    } finally {
      restore();
    }
  });

  test("put back on the window losing the focus, on a press anywhere during a keyboard drag, and on a second pointer during a pointer drag; the pointer's own press is the drag's; nothing listens once it is down", async () => {
    const press = browser();
    try {
      const { start } = await drawn();
      const heard = sensorsHear();
      const escapes = () => heard.filter((event) => event.key === "Escape" && !event.isTrusted).length;
      start("keyboard");
      for (const each of on.window.filter((listener) => listener.type === "blur")) each.fn(new FakeEvent("blur"));
      assert.equal(escapes(), 1, "the window losing the focus");
      press(new FakeEvent("pointerdown", { isPrimary: true, bubbles: true, isTrusted: true }));
      assert.equal(escapes(), 2, "a press during a keyboard drag");
      dnd.context.onDragCancel({});
      assert.deepEqual(on.window, [], "nothing of the drag listens once it is down");
      start("pointer");
      press(new FakeEvent("pointerdown", { isPrimary: true, bubbles: true, isTrusted: true }));
      assert.equal(escapes(), 2, "the pointer's own press");
      press(new FakeEvent("pointerdown", { isPrimary: false, bubbles: true, isTrusted: true }));
      assert.equal(escapes(), 3, "a second finger");
      dnd.context.onDragEnd({});
      assert.deepEqual(on.window, []);
    } finally {
      restore();
    }
  });

  test("the page turning read only puts a drag under way back; at rest it puts nothing back", async () => {
    browser();
    try {
      const rest = await drawn();
      const heard = sensorsHear();
      rest.host.setOff(true);
      await rest.renderer.settle();
      assert.equal(heard.length, 0, "at rest");
      const { renderer, host, start } = await drawn();
      start("keyboard");
      host.setOff(true);
      await renderer.settle();
      assert.deepEqual(heard.map((event) => [event.key, event.isTrusted]), [["Escape", false]], "put back");
    } finally {
      restore();
    }
  });

  test("the Escape made up to put a drag back is heard on the document alone, where nothing else the editor's page is drawn from acts on a key but the search's own key", () => {
    // Every listener for keys on the document in the shell, the kit and the editor's own folders, each with why the
    // made-up Escape does nothing there. Checked both ways.
    const ON_THE_DOCUMENT = new Map([
      ["components/ui/EditorListDrag.tsx", "the panel list's own stop, added only while it hands the package the made-up Escape that puts a row back"],
      ["features/courses/weekEditor/DragSurface.tsx", "the surface's own stop, added only while it hands the package the made-up Escape"],
      ["features/search/PeopleSearch.tsx", "acts on the search's own key alone, never Escape, and never on a key already handled"],
      ["components/ui/RatingScale.tsx", "the rating scale, only where a page turns its keys on: the number keys 1 to 0 alone, never Escape, never in a box, never with Ctrl, Cmd or Alt, and never on a key already handled"],
      ["features/courses/coursework/desk/DeskPanel.tsx", "the reading view of a person's week on an intake: J and K only while the focus is not in a box, Ctrl or Cmd with Enter anywhere, never Escape, and never on a key already handled (deskKeyOf)"],
      ["features/courses/coursework/byQuestion/ByQuestionColumn.tsx", "reading by question: J and K alone move the outlined card, never Escape, never in a box, never with Ctrl, Cmd or Alt, and never on a key already handled"],
    ]);
    const folders = ["components", "layout", "hooks", join("features", "courses"), join("features", "applications", "weeks"), join("features", "search")];
    const found = folders
      .flatMap((folder) => [...walkSource(join(SRC_DIR, folder))])
      .filter((file) => /\bdocument\.addEventListener\(\s*["']keydown["']/.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(SRC_DIR.length + 1).split("\\").join("/"))
      .sort();
    assert.deepEqual(found, [...ON_THE_DOCUMENT.keys()].sort());
    for (const why of ON_THE_DOCUMENT.values()) assert.ok(why.length > 30);
  });
});

// ---------------------------------------------------------------------------
// 5. Copying to another week
// ---------------------------------------------------------------------------

describe("5. copying to another week", () => {
  const ids = (block) => M.weekItems([block]).map((item) => item.id);

  test("the copy: a new id for everything in it, at the end of the section chosen, due as that section is", () => {
    const here = FIXTURES.sectionedWeekBlocks();
    let copied = 0;
    for (const block of M.allBlocks(here).filter((each) => each.type !== "part")) {
      const there = FIXTURES.syntheticWeekBlocks();
      const sections = copying.copySectionsOf(there);
      const sectionId = copying.asksForSection(there, block) ? sections.at(-1).id : null;
      const made = copying.copyInto(there, block, sectionId);
      // Refused only for a kind a week holds once that the other week already has.
      const holdsOne = moves.heldOnce(block) && M.allBlocks(there).some((each) => each.type === block.type && (block.type !== "text" || each.role === block.role));
      assert.equal(made.ok, !holdsOne, `${block.id}: ${made.ok ? "copied" : made.why}`);
      if (!made.ok) {
        assert.equal(made.why, COPY_WORDS.heldOnce);
        continue;
      }
      copied += 1;
      const copy = moves.findBlock(made.blocks, made.id);
      assert.equal(copy.sectionId, sectionId, block.id);
      assert.equal(copy.index, copy.list.length - 1, `${block.id}: at the end`);
      for (const id of ids(copy.block)) assert.ok(!M.weekItems(here).some((item) => item.id === id) && !M.weekItems(there).some((item) => item.id === id), `${block.id}: ${id} is new`);
      assert.deepEqual(made.blocks.filter((each) => each.id !== sectionId), there.filter((each) => each.id !== sectionId), "nothing else of that week changes");
      if (copy.block.type === "writtenAnswer") {
        const section = M.partsOf(made.blocks).find((part) => part.id === sectionId);
        if (section.due) assert.equal(copy.block.due, section.due);
      }
    }
    assert.ok(copied >= 5, `only ${copied} blocks were copied`);
  });

  test("a week that cannot hold it says why, before anything is sent", () => {
    const here = FIXTURES.sectionedWeekBlocks();
    const reading = M.allBlocks(here).find((block) => block.type === "source");
    // A week with no sections, and a block that sits only in one.
    assert.deepEqual(copying.copyInto([], reading, null), { ok: false, why: COPY_WORDS.onlyInASection });
    assert.equal(copying.asksForSection([], reading), false);
    // A section at its most.
    const full = firstFull(FIXTURES.syntheticWeekBlocks());
    const fullId = M.partsOf(full)[0].id;
    assert.deepEqual(copying.copyInto(full, reading, fullId), { ok: false, why: COPY_WORDS.sectionFull });
    assert.equal(COPY_WORDS.cannotHold(3, COPY_WORDS.sectionFull), "Week 3 can’t hold this here: that section holds as many blocks as it can.");
    // A kind a week holds once, where that week has one.
    const why = here.find((block) => block.type === "text" && block.role === "why") ?? FIXTURES.syntheticWeekBlocks().find((block) => block.type === "text" && block.role === "why");
    if (why) {
      const there = FIXTURES.syntheticWeekBlocks().some((block) => block.type === "text" && block.role === "why") ? FIXTURES.syntheticWeekBlocks() : [why, ...FIXTURES.syntheticWeekBlocks()];
      assert.deepEqual(copying.copyInto(there, why, null), { ok: false, why: COPY_WORDS.heldOnce });
    }
    // A section is never copied.
    assert.equal(copying.copyInto(FIXTURES.syntheticWeekBlocks(), M.partsOf(here)[0], null).ok, false);
  });

  test("a pointer in the copy at something of this week points at nothing there", () => {
    const cases = M.allBlocks(FIXTURES.syntheticWeekBlocks()).find((block) => block.type === "cases" && block.groups.some((group) => group.packId));
    assert.ok(cases, "a fixture talk names a pack");
    const made = copying.copyInto([], cases, null);
    assert.ok(made.ok, JSON.stringify(made));
    const copy = moves.findBlock(made.blocks, made.id).block;
    assert.ok(copy.groups.every((group) => group.packId === null));
    assert.ok(cases.groups.some((group) => group.packId !== null), "the block on this page is untouched");
  });
});
