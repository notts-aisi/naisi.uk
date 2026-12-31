import { allBlocks, blockMinutes, takesTime, type PartBlock, type PartChild, type WeekBlock } from "../weekBlocks/model";
import { minutesWords } from "../weekBlocks/sectionWords";
import { blockFits, dueRulesOf, findBlock, insertAt, plainAfterSection, roomIn, sectionNumberOf, type Place } from "./moves";
import { kindOf, railOf, sectionMinutesWords, titleOf } from "./outline";
import { DRAG_WORDS } from "./words/moves";
import { EDITOR_WORDS } from "./words/page";

/**
 * DRAGGING A BLOCK OR A SECTION IN THE WEEK AS TYPED: where it may land, and
 * the week once it has. A drag and the block's menu ask the same rules of
 * `moves.ts`, so the two can never differ: a block lands only where it may sit
 * (`blockFits`: a section never inside a section, a kind that sits only at the
 * top never inside one), never in a place that is full (`roomIn`), never so a
 * plain Text sits at the top after a section, and a written answer people
 * have sent never so it is due another way than they sent it against (read as
 * a Save writes it). Every id is kept, so what people did moves with it.
 *
 * A PLACE is a gap in a list (`Place`): the week's top, or one section's
 * blocks, at an index from 0 (before the first) to its length (after the
 * last), counted in the week as it stands with the block still in it. The
 * two gaps either side of the block are its own place: dropping there puts it
 * back.
 *
 * Pure: no reads, no clock.
 */

/** One key for a place, the same on the page and in the rail. */
export function placeKey(place: Place): string {
  return `${place.sectionId ?? "top"}:${place.index}`;
}

/** Every gap of the week, in the order the page draws them: the top's, with each section's own after the gap before it. */
export function gapsOf(blocks: readonly WeekBlock[]): Place[] {
  const out: Place[] = [];
  blocks.forEach((block, index) => {
    out.push({ sectionId: null, index });
    if (block.type === "part") for (let at = 0; at <= block.blocks.length; at += 1) out.push({ sectionId: block.id, index: at });
  });
  out.push({ sectionId: null, index: blocks.length });
  return out;
}

/** Whether a place is where the block already stands: just before it or just after it in its own list. */
export function isOwnPlace(blocks: readonly WeekBlock[], id: string, place: Place): boolean {
  const found = findBlock(blocks, id);
  return found !== null && found.sectionId === place.sectionId && (place.index === found.index || place.index === found.index + 1);
}

/** The week with a block taken out of its list, every id kept and nothing else touched. */
function without(blocks: readonly WeekBlock[], id: string, sectionId: string | null): WeekBlock[] {
  if (sectionId === null) return blocks.filter((block) => block.id !== id);
  return blocks.map((block) => (block.type === "part" && block.id === sectionId ? { ...block, blocks: block.blocks.filter((child) => child.id !== id) as PartChild[] } : block));
}

/**
 * The week with a block or a section dropped at a place, every id kept; null
 * when it may not land there, or the place is its own. `sentOf(id)` is how
 * many people have sent a written answer.
 */
export function dropAt(blocks: readonly WeekBlock[], id: string, place: Place, sentOf: (id: string) => number): WeekBlock[] | null {
  const found = findBlock(blocks, id);
  if (!found || isOwnPlace(blocks, id, place)) return null;
  const room = roomIn(blocks, place.sectionId);
  if (!room || place.index < 0 || place.index > room.count || !Number.isInteger(place.index)) return null;
  if (!blockFits(found.block, place.sectionId === null ? "top" : "section")) return null;
  const sameList = place.sectionId === found.sectionId;
  if (!sameList && room.full) return null;
  const index = sameList && place.index > found.index ? place.index - 1 : place.index;
  const next = insertAt(without(blocks, id, found.sectionId), { sectionId: place.sectionId, index }, found.block);
  if (plainAfterSection(next) > plainAfterSection(blocks)) return null;
  const sent = allBlocks([found.block]).filter((block) => block.type === "writtenAnswer" && sentOf(block.id) > 0);
  if (sent.length > 0) {
    const before = dueRulesOf(blocks);
    const after = dueRulesOf(next);
    if (sent.some((answer) => after.get(answer.id) !== before.get(answer.id))) return null;
  }
  return next;
}

/** Every place a block or a section may land, in the page's order; never its own place. */
export function placesFor(blocks: readonly WeekBlock[], id: string, sentOf: (id: string) => number): Place[] {
  return gapsOf(blocks).filter((place) => dropAt(blocks, id, place, sentOf) !== null);
}

/**
 * Where the arrows step, in the page's order: every place it may land, and
 * its own place among them (where it starts, and where Escape puts it back).
 * `own` is the index of its own place in `stops`.
 */
export function stopsFor(blocks: readonly WeekBlock[], id: string, sentOf: (id: string) => number): { stops: Place[]; own: number } {
  const found = findBlock(blocks, id);
  if (!found) return { stops: [], own: -1 };
  const ownPlace: Place = { sectionId: found.sectionId, index: found.index };
  const stops = gapsOf(blocks).filter((place) => placeKey(place) === placeKey(ownPlace) || dropAt(blocks, id, place, sentOf) !== null);
  return { stops, own: stops.findIndex((place) => placeKey(place) === placeKey(ownPlace)) };
}

// ---------------------------------------------------------------------------
// Where the rail draws each place
// ---------------------------------------------------------------------------

/**
 * One place in the rail a line can be drawn: before a row, or at the tree's
 * end. `places` are the week's gaps it stands for (the rows of This week,
 * Why this week and After this week you can, listed where the page draws
 * them, have no gap of their own: the gaps round them are drawn with the next
 * row the rail lists in the week's order). `indent` is a section's own gap,
 * drawn under it.
 */
export type RailSpot = { places: Place[]; indent: boolean };

/**
 * Every gap of the week, each drawn by exactly one rail spot: `before` by the
 * id of the row it comes before (a section's foot first, then the top's gap),
 * the rest at the tree's `end`.
 */
export function railSpotsOf(blocks: readonly WeekBlock[]): { before: Map<string, RailSpot[]>; end: RailSpot[] } {
  const rows = railOf(blocks);
  const flow = new Set(rows.flatMap((row) => (row.kind === "section" || (row.kind === "block" && !row.inSection) ? [row.blockId] : [])));
  const before = new Map<string, RailSpot[]>();
  let top: Place[] = [];
  let foot: RailSpot | null = null;
  const flush = (): RailSpot[] => {
    const spots: RailSpot[] = [];
    if (foot) spots.push(foot);
    if (top.length > 0) spots.push({ places: top, indent: false });
    foot = null;
    top = [];
    return spots;
  };
  blocks.forEach((block, index) => {
    top.push({ sectionId: null, index });
    if (!flow.has(block.id)) return;
    before.set(block.id, flush());
    if (block.type !== "part") return;
    block.blocks.forEach((child, at) => before.set(child.id, [{ places: [{ sectionId: block.id, index: at }], indent: true }]));
    foot = { places: [{ sectionId: block.id, index: block.blocks.length }], indent: true };
  });
  top.push({ sectionId: null, index: blocks.length });
  return { before, end: flush() };
}

/** The place a rail spot drops at: the last of its places a drag may land on (nearest the row after it), or null for none. */
export function spotPick(spot: RailSpot, allowed: ReadonlySet<string>): Place | null {
  for (let at = spot.places.length - 1; at >= 0; at -= 1) if (allowed.has(placeKey(spot.places[at]))) return spot.places[at];
  return null;
}

// ---------------------------------------------------------------------------
// What is said of it
// ---------------------------------------------------------------------------

/** How the page names a block: "Reading: A short piece", or its kind alone. */
export function nameOf(block: WeekBlock): string {
  return EDITOR_WORDS.frameLabel(kindOf(block.type), titleOf(block));
}

/** "A short piece was here": its title, or its kind where it has none. */
export function wasHereOf(block: WeekBlock): string {
  return DRAG_WORDS.wasHere(titleOf(block) || kindOf(block.type));
}

/** A block or a section named after "after": a section by its number in `blocks`. */
function otherName(blocks: readonly WeekBlock[], block: WeekBlock): string {
  return block.type === "part" ? DRAG_WORDS.sectionName(sectionNumberOf(blocks, block.id)) : nameOf(block);
}

/** Where it would land, for a screen reader, as the arrows choose: worked out from the week once it has. */
export function landingWords(blocks: readonly WeekBlock[], id: string, place: Place, sentOf: (id: string) => number): string {
  const found = findBlock(blocks, id);
  if (!found) return "";
  const title = nameOf(found.block);
  const next = dropAt(blocks, id, place, sentOf);
  if (!next) return DRAG_WORDS.staysPut(title);
  if (found.block.type === "part") return DRAG_WORDS.becomesSection(title, sectionNumberOf(next, id));
  const landed = findBlock(next, id);
  if (!landed) return "";
  const previous = landed.index > 0 ? landed.list[landed.index - 1] : null;
  if (landed.sectionId !== null) {
    const section = sectionNumberOf(next, landed.sectionId);
    return previous ? DRAG_WORDS.inSectionAfter(title, section, otherName(next, previous)) : DRAG_WORDS.inSectionFirst(title, section);
  }
  return previous ? DRAG_WORDS.atTopAfter(title, otherName(next, previous)) : DRAG_WORDS.atTopFirst(title);
}

/** What is said once it is put down, of the week as it now is. */
export function droppedWords(blocks: readonly WeekBlock[], id: string): string {
  const found = findBlock(blocks, id);
  if (!found) return "";
  const title = nameOf(found.block);
  if (found.block.type === "part") return DRAG_WORDS.nowSection(title, sectionNumberOf(blocks, id));
  return found.sectionId !== null ? DRAG_WORDS.droppedInSection(title, sectionNumberOf(blocks, found.sectionId)) : DRAG_WORDS.droppedAtTop(title);
}

/** The ids of everything that moves with a block: a section's blocks with it. */
export function movingIds(blocks: readonly WeekBlock[], id: string): Set<string> {
  const found = findBlock(blocks, id);
  if (!found) return new Set();
  return new Set(found.block.type === "part" ? [id, ...(found.block as PartBlock).blocks.map((child) => child.id)] : [id]);
}

/** A block's minutes, short ("20 min"), or a section's, for the card a pointer drags; null when it has none. */
export function draggedMinutesOf(block: WeekBlock): string | null {
  if (block.type === "part") return sectionMinutesWords(block);
  const minutes = takesTime(block) ? blockMinutes(block) : null;
  return minutes === null ? null : minutesWords(minutes);
}

// ---------------------------------------------------------------------------
// Where a pointer aims
// ---------------------------------------------------------------------------

/** Where a dragged block can land: on the page, or in the rail. */
export type DragView = "page" | "rail";

/**
 * The spot a pointer drag would land on now: of the view the pointer is over
 * (`over`: the rail, or the page's column, as the browser finds it under the
 * pointer), the spot nearest it by height; null when it is over neither (the
 * top bar, the panel, the margin between them, or off the window), so
 * letting go there puts the block back. `spots` are every spot drawn, by its
 * id, with the view it is in and the height it is drawn at.
 */
export function aimAt(y: number, over: DragView | null, spots: readonly { id: string; view: DragView; top: number; bottom: number }[]): string | null {
  if (over === null) return null;
  let best: string | null = null;
  let distance = Infinity;
  for (const spot of spots) {
    if (spot.view !== over) continue;
    const away = Math.abs(y - (spot.top + spot.bottom) / 2);
    if (away < distance) {
      distance = away;
      best = spot.id;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// The page's ids for what these draw
// ---------------------------------------------------------------------------

/** A dragged block's own place, as a spot names it: dropped there, it is put back. */
const OWN = "own";

/** What a drag starts from: a block's handle on the page, a section's handle in the rail, a block's row in the rail. */
export type DragSource = "page" | "rail" | "row";

/** The id a drag's source is known by: `page:<block id>`, `rail:<section id>`, `row:<block id>`. */
export function sourceIdOf(source: DragSource, blockId: string): string {
  return `${source}:${blockId}`;
}

/** The block a source id drags, and where it is dragged from; null for an id of no source. */
export function sourceOf(id: string): { source: DragSource; blockId: string } | null {
  const at = id.indexOf(":");
  const source = id.slice(0, at);
  return at > 0 && (source === "page" || source === "rail" || source === "row") ? { source, blockId: id.slice(at + 1) } : null;
}

/** The id a spot is known by: its view and the place it drops at (`page:top:2`), or its view's own place (`rail:own`). */
export function targetIdOf(view: DragView, place: Place | "own"): string {
  return `${view}:${place === OWN ? OWN : placeKey(place)}`;
}

/** The place a spot's id stands for (`own` for the dragged block's own place), or null for none. */
export function placeOfTarget(id: string | null, own: Place): Place | null {
  if (id === null) return null;
  const at = id.indexOf(":");
  const view = id.slice(0, at);
  if (at < 0 || (view !== "page" && view !== "rail")) return null;
  const key = id.slice(at + 1);
  if (key === OWN) return own;
  const last = key.lastIndexOf(":");
  const index = Number(key.slice(last + 1));
  const section = key.slice(0, last);
  return last > 0 && Number.isInteger(index) ? { sectionId: section === "top" ? null : section, index } : null;
}

/** A block's handle on the page. */
export function handleIdOf(blockId: string): string {
  return `editor-drag-${blockId}`;
}

/** A section's handle in the rail. */
export function railHandleIdOf(blockId: string): string {
  return `editor-rail-drag-${blockId}`;
}

/** The words every handle is described by, drawn once on the page. */
export const DRAG_HOW_ID = "editor-drag-how";
