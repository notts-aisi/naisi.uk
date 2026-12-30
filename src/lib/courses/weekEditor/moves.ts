import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import {
  COVERABLE_TYPES,
  ID_PREFIX,
  PART_CHILD_TYPES,
  TOP_LEVEL_TYPES,
  allBlocks,
  newWeekItemId,
  partsOf,
  weekItems,
  type BlockType,
  type PartBlock,
  type PartChild,
  type WeekBlock,
  type When,
} from "../weekBlocks/model";
import { settleWeekBlocks } from "../weekBlocks/settle";
import type { BlockCounts } from "../weekEdit/counts";
import { titleOf } from "./outline";
import { ADD_GROUPS, KIND_LINES, MOVE_WORDS, NEAR_LIMIT_WITHIN } from "./words/moves";
import { GO_FURTHER_HEADING } from "./words/goFurther";
import { OUTCOMES_HEADING } from "./words/outcomes";
import { KIND_NAMES } from "./words/page";

/**
 * ADDING, MOVING, DUPLICATING AND REMOVING BLOCKS IN THE WEEK AS TYPED: each
 * one a pure function from the week's blocks to the next list, which the
 * page hands its store (`replaceBlocks`) whole. Nothing is sent until Save.
 *
 * Where a kind may sit is the model's own two lists (`TOP_LEVEL_TYPES`,
 * `PART_CHILD_TYPES`), with the two rules the model holds about a block in
 * a place beyond its kind: a Text inside a section is plain, and a Cases
 * block with cases in it sits in a section of its own at the top. A plain
 * Text at the top never comes after a section. A section holds at most
 * `maxPartBlocks`, the week's top `maxWeekBlocks`.
 *
 * IDS KEEP EVERYBODY'S WORK. A move keeps every id, so what people did with
 * a block moves with it. A duplicate takes a new id for the block and for
 * everything inside it a person ticks or answers, so nobody's work comes
 * with it. A block taken out keeps its place in the week as stored, which
 * is how "Put it back" puts it back exactly: same ids, same place. Pointers
 * inside the week (This week's covers, a talk's pack) never name something
 * the week no longer has: a removal takes them off, and putting the block
 * back puts them back as the week was stored.
 *
 * Pure: no reads, no clock. New ids come from `newWeekItemId`.
 */

/** The two places a block can sit: the week's top, or inside a section. */
export type Where = "top" | "section";

/** A place in a list: the section it is in (null at the week's top), and its place there. */
export type Place = { sectionId: string | null; index: number };

/** A block, where it sits, and the list it sits in. */
type Found = { block: WeekBlock; sectionId: string | null; index: number; list: readonly WeekBlock[] };

/** Find a block by id, at the top or inside a section. */
export function findBlock(blocks: readonly WeekBlock[], id: string): Found | null {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.id === id) return { block, sectionId: null, index, list: blocks };
    if (block.type === "part") {
      const at = block.blocks.findIndex((child) => child.id === id);
      if (at >= 0) return { block: block.blocks[at], sectionId: block.id, index: at, list: block.blocks };
    }
  }
  return null;
}

function sectionOf(blocks: readonly WeekBlock[], sectionId: string): PartBlock | null {
  return (blocks.find((block) => block.type === "part" && block.id === sectionId) as PartBlock | undefined) ?? null;
}

/** A section's number among the week's sections, from 1; 0 for none. */
export function sectionNumberOf(blocks: readonly WeekBlock[], sectionId: string): number {
  return partsOf(blocks).findIndex((part) => part.id === sectionId) + 1;
}

// ---------------------------------------------------------------------------
// What may sit where
// ---------------------------------------------------------------------------

/** Whether a kind may sit there, by the model's own lists. */
export function kindFits(type: BlockType, where: Where): boolean {
  return (where === "top" ? TOP_LEVEL_TYPES : PART_CHILD_TYPES).includes(type);
}

/**
 * Whether this block, as it is, may sit there: its kind, a Text inside a
 * section being plain (the reader keeps no other there), and a Cases block
 * with cases in it staying at the top (the checks refuse it in a section).
 */
export function blockFits(block: WeekBlock, where: Where): boolean {
  if (!kindFits(block.type, where)) return false;
  if (where === "section" && block.type === "text" && block.role !== "plain") return false;
  if (where === "section" && block.type === "cases" && block.groups.length > 0) return false;
  return true;
}

/** How many plain Texts sit at the top after a section: the checks refuse each. A drop is held to it too (`drag.ts`). */
export function plainAfterSection(blocks: readonly WeekBlock[]): number {
  let seen = false;
  let count = 0;
  for (const block of blocks) {
    if (block.type === "part") seen = true;
    else if (seen && block.type === "text" && block.role === "plain") count += 1;
  }
  return count;
}

/** How full a place is, and whether that is near its most or at it. */
export type Room = { count: number; max: number; near: boolean; full: boolean };

/** How full a section is (`sectionId`), or the week's top (null); null for a section the week does not hold. */
export function roomIn(blocks: readonly WeekBlock[], sectionId: string | null): Room | null {
  const list = sectionId === null ? blocks : sectionOf(blocks, sectionId)?.blocks;
  if (!list) return null;
  const max = sectionId === null ? L.maxWeekBlocks : L.maxPartBlocks;
  return { count: list.length, max, near: list.length >= max - NEAR_LIMIT_WITHIN, full: list.length >= max };
}

/** The list a place names changed by `edit`, the rest of the week as it was. */
function withList(blocks: readonly WeekBlock[], sectionId: string | null, edit: (list: WeekBlock[]) => WeekBlock[]): WeekBlock[] {
  if (sectionId === null) return edit([...blocks]);
  return blocks.map((block) => (block.type === "part" && block.id === sectionId ? { ...block, blocks: edit([...block.blocks]) as PartChild[] } : block));
}

/** A block put in at a place, the rest of the week as it was. */
export function insertAt(blocks: readonly WeekBlock[], place: Place, block: WeekBlock): WeekBlock[] {
  return withList(blocks, place.sectionId, (list) => {
    list.splice(Math.max(0, Math.min(place.index, list.length)), 0, block);
    return list;
  });
}

// ---------------------------------------------------------------------------
// Adding
// ---------------------------------------------------------------------------

/**
 * WHAT EACH KIND STARTS AS when it is added: new ids, empty, each then
 * filled in its own form. A kind with no entry here is never offered.
 *  - A reading: read, and nothing else yet.
 *  - A reflection: one empty question.
 *  - A task: closed by a tick.
 *  - A link box: nothing yet.
 *  - A written answer: one box, no range of words, due as its section is,
 *    or before the session where the section says nothing.
 *  - A Text: inside a section, a heading and words (plain, the only Text a
 *    section holds); at the top, a heading and words too (a section of the
 *    week's own, which the top holds anywhere), so a second Why this week or
 *    Before the session is never added.
 *  - Outcomes (at the top only): headed "After this week you can", no lines.
 *  - In the session: no words, no minutes.
 *  - Go further: headed "Go further (optional)" (the heading the week's
 *    Markdown writes for it, so a week a paste stores and one added here hold
 *    the same), no opening words, no pieces. Its pieces hold no ids.
 */
const STARTS: Partial<Record<BlockType, (where: Where, section: PartBlock | null) => WeekBlock>> = {
  source: () => ({ id: newWeekItemId(ID_PREFIX.source), type: "source", kind: "read", lead: "", title: "", url: "", by: "", date: "", time: "", compute: "", note: [] }),
  reflection: () => ({ id: newWeekItemId(ID_PREFIX.reflection), type: "reflection", prompts: [{ id: newWeekItemId(ID_PREFIX.prompt), text: "" }] }),
  task: () => ({
    id: newWeekItemId(ID_PREFIX.task),
    type: "task",
    title: "",
    what: [],
    closes: "tick",
    linkLabel: "",
    question: "",
    answerWords: null,
    driveOnly: false,
    minutes: null,
  }),
  linkBox: () => ({ id: newWeekItemId(ID_PREFIX.linkBox), type: "linkBox", label: "", hint: "", driveOnly: false, minutes: null }),
  writtenAnswer: (_where, section) => ({
    id: newWeekItemId(ID_PREFIX.writtenAnswer),
    type: "writtenAnswer",
    prompt: [],
    boxes: [],
    guidance: [],
    words: null,
    due: section?.due ?? "before",
  }),
  text: (where) => ({ id: newWeekItemId(ID_PREFIX.text), type: "text", role: where === "section" ? "plain" : "section", heading: "", time: "", body: [] }),
  outcomes: () => ({ id: newWeekItemId(ID_PREFIX.outcomes), type: "outcomes", heading: OUTCOMES_HEADING, items: [] }),
  inTheSession: () => ({ id: newWeekItemId(ID_PREFIX.inTheSession), type: "inTheSession", body: [], beforeYouCome: [] }),
  goFurther: () => ({ id: newWeekItemId(ID_PREFIX.goFurther), type: "goFurther", heading: GO_FURTHER_HEADING, intro: [], items: [] }),
};

/** Whether a kind has a shape to start from when it is added. */
export function hasStart(type: BlockType): boolean {
  return Object.hasOwn(STARTS, type);
}

/** A new block of this kind for that place, empty, with new ids; null for a kind never added there. */
export function startingBlock(type: BlockType, where: Where, section: PartBlock | null = null): WeekBlock | null {
  const make = STARTS[type];
  return make && kindFits(type, where) ? make(where, section) : null;
}

/** One kind the add menu offers: its kind, its name and its line. */
export type AddOffer = { type: BlockType; name: string; line: string };
/** One group of the add menu, with only what it offers in that place. */
export type AddGroup = { name: string; column: 1 | 2; offers: AddOffer[] };

/**
 * Whether adding a kind at a place would give the week a second of a kind
 * it holds once (`heldOnce`, of the block it would start as): only when the
 * week already holds a block of that kind, so nothing is made otherwise.
 */
function addsASecond(blocks: readonly WeekBlock[], type: BlockType, where: Where): boolean {
  if (!allBlocks(blocks).some((each) => each.type === type && heldOnce(each))) return false;
  const start = startingBlock(type, where);
  return start !== null && holdsOneAlready(blocks, start);
}

/**
 * The kinds the add menu offers in a place of a week (`blocks`, the week as
 * it is now): those that may sit there (the model's lists), whose panel has
 * a form (`hasForm`, the kinds' own list), that have a shape to start from,
 * and that would not be a second of a kind the week holds once (its
 * outcomes). A kind with no form is never offered: it could only be added
 * empty, and not filled.
 */
export function offeredKinds(where: Where, hasForm: (type: BlockType) => boolean, blocks: readonly WeekBlock[] = []): BlockType[] {
  return ADD_GROUPS.flatMap((group) => group.kinds).filter((type) => kindFits(type, where) && hasForm(type) && hasStart(type) && !addsASecond(blocks, type, where));
}

/** The add menu for a place of a week, grouped, every group with nothing to offer there left out. */
export function addMenuOf(where: Where, hasForm: (type: BlockType) => boolean, blocks: readonly WeekBlock[] = []): AddGroup[] {
  const offered = new Set(offeredKinds(where, hasForm, blocks));
  return ADD_GROUPS.map((group) => ({
    name: group.name,
    column: group.column,
    offers: group.kinds.filter((type) => offered.has(type)).map((type) => ({ type, name: KIND_NAMES[type], line: KIND_LINES[type] ?? "" })),
  })).filter((group) => group.offers.length > 0);
}

/** A new block of a kind added at a place, and its id; null when it cannot go there, the place is full, or the week already holds the one of it it holds once. */
export function addBlock(blocks: readonly WeekBlock[], place: Place, type: BlockType): { blocks: WeekBlock[]; id: string } | null {
  const section = place.sectionId === null ? null : sectionOf(blocks, place.sectionId);
  if (place.sectionId !== null && !section) return null;
  const room = roomIn(blocks, place.sectionId);
  if (!room || room.full) return null;
  const block = startingBlock(type, section ? "section" : "top", section);
  if (!block || holdsOneAlready(blocks, block)) return null;
  return { blocks: insertAt(blocks, place, block), id: block.id };
}

/** A new section, empty and with no title yet, after the week's last section (at the end of a week with none); null when the top is full. */
export function addSection(blocks: readonly WeekBlock[]): { blocks: WeekBlock[]; id: string } | null {
  const room = roomIn(blocks, null);
  if (!room || room.full) return null;
  const section: PartBlock = { id: newWeekItemId(ID_PREFIX.part), type: "part", title: "", time: "", framing: [], blocks: [] };
  let last = -1;
  blocks.forEach((block, index) => {
    if (block.type === "part") last = index;
  });
  const index = last === -1 ? blocks.length : last + 1;
  return { blocks: insertAt(blocks, { sectionId: null, index }, section), id: section.id };
}

// ---------------------------------------------------------------------------
// Moving
// ---------------------------------------------------------------------------

/** A section a block can be moved to, and why it is off when it is: full, or due another way than its sent answers. */
export type MoveTarget = { sectionId: string; number: number; off: null | "full" | "due" };

/**
 * Every other section a block in a section can be moved to, in order; null
 * when "Move to" is not offered for it (a section; a block at the week's
 * top, which the menu moves only up and down, so a move is never one way; a
 * block that cannot sit in a section; a week with no other section). `sentOf(id)` is how many people
 * have sent a written answer: one that anybody sent can only go to a section
 * that leaves it due as it was sent against. Which rule an answer is due by
 * is read off the week as a Save writes it (`settleWeekBlocks`: its
 * section's Due where its section has one, its own otherwise); the Save
 * refuses such a move itself as well.
 */
export function moveTargets(blocks: readonly WeekBlock[], id: string, sentOf: (id: string) => number): MoveTarget[] | null {
  const found = findBlock(blocks, id);
  if (!found || found.sectionId === null || found.block.type === "part" || !blockFits(found.block, "section")) return null;
  const sent = allBlocks([found.block]).filter((block) => block.type === "writtenAnswer" && sentOf(block.id) > 0).map((block) => block.id);
  const before = sent.length > 0 ? dueRulesOf(blocks) : null;
  const targets = partsOf(blocks)
    .map((part, at) => ({ part, number: at + 1 }))
    .filter(({ part }) => part.id !== found.sectionId)
    .map(({ part, number }): MoveTarget => {
      if (part.blocks.length >= L.maxPartBlocks) return { sectionId: part.id, number, off: "full" };
      const moved = before ? moveToSection(blocks, id, part.id) : null;
      if (before && moved) {
        const after = dueRulesOf(moved);
        if (sent.some((answerId) => after.get(answerId) !== before.get(answerId))) return { sectionId: part.id, number, off: "due" };
      }
      return { sectionId: part.id, number, off: null };
    });
  return targets.length > 0 ? targets : null;
}

/** The rule each written answer of a week is due by, as a Save writes it. A drop is held to it too (`drag.ts`). */
export function dueRulesOf(blocks: readonly WeekBlock[]): Map<string, When> {
  const out = new Map<string, When>();
  for (const block of allBlocks(settleWeekBlocks(blocks, blocks))) if (block.type === "writtenAnswer") out.set(block.id, block.due);
  return out;
}

/** A block moved to the end of another section, every id kept; null when it cannot go there. */
export function moveToSection(blocks: readonly WeekBlock[], id: string, sectionId: string): WeekBlock[] | null {
  const found = findBlock(blocks, id);
  const target = sectionOf(blocks, sectionId);
  if (!found || !target || found.sectionId === sectionId || found.block.type === "part") return null;
  if (!blockFits(found.block, "section") || target.blocks.length >= L.maxPartBlocks) return null;
  const without = withList(blocks, found.sectionId, (list) => list.filter((block) => block.id !== id));
  return withList(without, sectionId, (list) => [...list, found.block]);
}

/**
 * A block moved one place up (`step` -1) or down (+1), every id kept; null
 * at an end. Inside a section it changes places with its neighbour there. A
 * section changes places with the section before or after it, the rest of
 * the top staying where it is. Any other block at the top changes places
 * with its neighbour, unless that would put a plain Text after a section.
 */
export function moveBy(blocks: readonly WeekBlock[], id: string, step: -1 | 1): WeekBlock[] | null {
  const found = findBlock(blocks, id);
  if (!found) return null;
  if (found.sectionId !== null) {
    const other = found.index + step;
    if (other < 0 || other >= found.list.length) return null;
    return withList(blocks, found.sectionId, (list) => swap(list, found.index, other));
  }
  if (found.block.type === "part") {
    const parts = blocks.flatMap((block, index) => (block.type === "part" ? [index] : []));
    const other = parts[parts.indexOf(found.index) + step];
    return other === undefined ? null : swap([...blocks], found.index, other);
  }
  const other = found.index + step;
  if (other < 0 || other >= blocks.length) return null;
  const moved = swap([...blocks], found.index, other);
  return plainAfterSection(moved) > plainAfterSection(blocks) ? null : moved;
}

function swap(list: WeekBlock[], a: number, b: number): WeekBlock[] {
  [list[a], list[b]] = [list[b], list[a]];
  return list;
}

// ---------------------------------------------------------------------------
// Duplicating
// ---------------------------------------------------------------------------

/** The kinds a week holds once: its This week, its outcomes, its Why this week and its Before the session. A copy to another week (`copy.ts`) and the add menu are held to it too. */
export function heldOnce(block: WeekBlock): boolean {
  return block.type === "thisWeek" || block.type === "outcomes" || (block.type === "text" && (block.role === "why" || block.role === "before"));
}

/** Whether a week already holds the one of this block's kind it holds once (a Text by its role); false for a kind it may hold many of. */
export function holdsOneAlready(blocks: readonly WeekBlock[], block: WeekBlock): boolean {
  if (!heldOnce(block)) return false;
  return allBlocks(blocks).some((each) => each.type === block.type && (block.type !== "text" || (each.type === "text" && each.role === block.role)));
}

/**
 * Why a block cannot be duplicated, or null when it can: a section (its
 * menu has no Duplicate), a kind a week holds once, or a place that is full.
 */
export function duplicateOff(blocks: readonly WeekBlock[], id: string): "section" | "heldOnce" | "full" | null {
  const found = findBlock(blocks, id);
  if (!found || found.block.type === "part") return "section";
  if (heldOnce(found.block)) return "heldOnce";
  return roomIn(blocks, found.sectionId)?.full ? "full" : null;
}

/** A copy of a block straight after it, with a new id for it and for everything inside it; null when it cannot be duplicated. */
export function duplicate(blocks: readonly WeekBlock[], id: string): { blocks: WeekBlock[]; id: string } | null {
  const found = findBlock(blocks, id);
  if (!found || duplicateOff(blocks, id) !== null) return null;
  const copy = withFreshIds(found.block);
  return { blocks: insertAt(blocks, { sectionId: found.sectionId, index: found.index + 1 }, copy), id: copy.id };
}

/**
 * A block with a new id, and a new id for everything inside it a person
 * ticks or answers (each prompt, pack, case, box and checklist item, and for
 * a section every block in it): a copy nobody has done anything with.
 */
export function withFreshIds<B extends WeekBlock>(block: B): B {
  return refreshed(structuredClone(block)) as B;
}

function refreshed(block: WeekBlock): WeekBlock {
  const id = newWeekItemId(ID_PREFIX[block.type]);
  switch (block.type) {
    case "reflection":
      return { ...block, id, prompts: block.prompts.map((prompt) => ({ ...prompt, id: newWeekItemId(ID_PREFIX.prompt) })) };
    case "chooseOne":
      return { ...block, id, packs: block.packs.map((pack) => ({ ...pack, id: newWeekItemId(ID_PREFIX.pack) })) };
    case "cases":
      return { ...block, id, groups: block.groups.map((group) => ({ ...group, cases: group.cases.map((each) => ({ ...each, id: newWeekItemId(ID_PREFIX.case) })) })) };
    case "fillIn":
      return { ...block, id, groups: block.groups.map((group) => ({ ...group, boxes: group.boxes.map((box) => ({ ...box, id: newWeekItemId(ID_PREFIX.box) })) })) };
    case "writtenAnswer":
      return { ...block, id, boxes: block.boxes.map((box) => ({ ...box, id: newWeekItemId(ID_PREFIX.answerBox) })) };
    case "checklist":
      return { ...block, id, items: block.items.map((item) => ({ ...item, id: newWeekItemId(ID_PREFIX.checkItem) })) };
    case "part":
      return { ...block, id, blocks: block.blocks.map((child) => refreshed(child) as PartChild) };
    default:
      return { ...block, id };
  }
}

// ---------------------------------------------------------------------------
// Removing, and putting back
// ---------------------------------------------------------------------------

/** Every id a block holds: its own, and everything inside it (a section's blocks too). */
function idsOf(block: WeekBlock): Set<string> {
  return new Set(weekItems([block]).map((item) => item.id));
}

/** This week's covers and a talk's pack, with every pointer at one of `gone` taken off. */
function withoutPointersTo(blocks: readonly WeekBlock[], gone: ReadonlySet<string>): WeekBlock[] {
  const tidy = (block: WeekBlock): WeekBlock => {
    if (block.type === "thisWeek" && block.rows.some((row) => row.type === "task" && row.covers.some((id) => gone.has(id)))) {
      return { ...block, rows: block.rows.map((row) => (row.type === "task" ? { ...row, covers: row.covers.filter((id) => !gone.has(id)) } : row)) };
    }
    if (block.type === "cases" && block.groups.some((group) => group.packId !== null && gone.has(group.packId))) {
      return { ...block, groups: block.groups.map((group) => (group.packId !== null && gone.has(group.packId) ? { ...group, packId: null } : group)) };
    }
    return block;
  };
  return blocks.map((block) => (block.type === "part" ? { ...block, blocks: block.blocks.map((child) => tidy(child) as PartChild) } : tidy(block)));
}

/** A block taken out of the week as typed, a section with every block in it, and every pointer at them taken off. */
export function remove(blocks: readonly WeekBlock[], id: string): WeekBlock[] {
  const found = findBlock(blocks, id);
  if (!found) return [...blocks];
  const without = withList(blocks, found.sectionId, (list) => list.filter((block) => block.id !== id));
  return withoutPointersTo(without, idsOf(found.block));
}

/**
 * Something the week as stored holds and the week as typed no longer does:
 * a section, or a block of a section the week still has. `back` is where
 * "Put it back" puts it (its place among what is still there from the week
 * as stored); `line` is the add line that says so: the one at `back`, or,
 * where the page draws none there, the nearest it does.
 */
export type TakenOut = { id: string; block: WeekBlock; back: Place; line: Place };

/** Where a stored item goes back: just after the nearest item before it in the stored list that the typed list still has. */
function backIndex(stored: readonly WeekBlock[], at: number, typed: readonly WeekBlock[]): number {
  for (let k = at - 1; k >= 0; k -= 1) {
    const index = typed.findIndex((block) => block.id === stored[k].id);
    if (index >= 0) return index + 1;
  }
  return 0;
}

/**
 * Every place the page draws an add line, in page order, as it draws them:
 * before a first card that is a section; between two blocks and at the foot
 * of each run of blocks at the top; between two blocks and at the foot of
 * each section; after each section with a card after it; and in an empty
 * week.
 */
export function addLinePlaces(blocks: readonly WeekBlock[]): (Place & { at: "between" | "foot" | "gap" })[] {
  if (blocks.length === 0) return [{ sectionId: null, index: 0, at: "gap" }];
  const out: (Place & { at: "between" | "foot" | "gap" })[] = [];
  if (blocks[0].type === "part") out.push({ sectionId: null, index: 0, at: "gap" });
  blocks.forEach((block, index) => {
    if (block.type === "part") {
      for (let at = 1; at < block.blocks.length; at += 1) out.push({ sectionId: block.id, index: at, at: "between" });
      out.push({ sectionId: block.id, index: block.blocks.length, at: "foot" });
      if (index + 1 < blocks.length) out.push({ sectionId: null, index: index + 1, at: "gap" });
      return;
    }
    const next = blocks[index + 1];
    out.push({ sectionId: null, index: index + 1, at: next && next.type !== "part" ? "between" : "foot" });
  });
  return out;
}

/** The add line that says where something was taken out: the one at its place, or the nearest the page draws. */
function lineFor(blocks: readonly WeekBlock[], back: Place): Place {
  if (addLinePlaces(blocks).some((place) => place.sectionId === back.sectionId && place.index === back.index)) return back;
  // Before a section's first block there is no line: the one after that block.
  if (back.sectionId !== null || back.index === 0) return { sectionId: back.sectionId, index: 1 };
  // After the week's last section there is no line: that section's foot.
  const last = blocks[blocks.length - 1] as PartBlock;
  return { sectionId: last.id, index: last.blocks.length };
}

/** Everything taken out of the week as typed since it was stored, in the stored week's order. */
export function takenOut(blocks: readonly WeekBlock[], stored: readonly WeekBlock[]): TakenOut[] {
  const present = new Set(allBlocks(blocks).map((block) => block.id));
  const out: TakenOut[] = [];
  stored.forEach((item, at) => {
    if (!present.has(item.id)) {
      const back = { sectionId: null, index: backIndex(stored, at, blocks) };
      out.push({ id: item.id, block: item, back, line: lineFor(blocks, back) });
      return;
    }
    const typed = item.type === "part" ? sectionOf(blocks, item.id) : null;
    if (item.type !== "part" || !typed) return;
    item.blocks.forEach((child, index) => {
      if (present.has(child.id)) return;
      const back = { sectionId: item.id, index: backIndex(item.blocks, index, typed.blocks) };
      out.push({ id: child.id, block: child, back, line: lineFor(blocks, back) });
    });
  });
  return out;
}

/**
 * What was taken out put back, exactly as the week was stored: its ids, its
 * place, and the pointers at it. A section comes back without any of its
 * blocks that now sit elsewhere in the week. Null when it cannot come back:
 * nothing of that id was taken out, its place is full, or something now in
 * the week already uses one of its ids.
 */
export function putBack(blocks: readonly WeekBlock[], stored: readonly WeekBlock[], id: string): WeekBlock[] | null {
  const item = takenOut(blocks, stored).find((each) => each.id === id);
  if (!item) return null;
  const used = new Set(weekItems(blocks).map((each) => each.id));
  const clear = (block: WeekBlock) => [...idsOf(block)].every((each) => !used.has(each));
  let block = item.block;
  if (block.type === "part") block = { ...block, blocks: block.blocks.filter(clear) };
  if (!clear(block)) return null;
  const room = roomIn(blocks, item.back.sectionId);
  if (!room || room.full) return null;
  return withPointersBack(insertAt(blocks, item.back, block), stored, idsOf(block));
}

/**
 * This week's covers and a talk's pack put back as the week was stored, for
 * what has just been put back (`restored`): only pointers at something the
 * week holds again, a row's other covers kept as typed. Anything restored
 * that points at something the week no longer has points at nothing.
 */
function withPointersBack(blocks: readonly WeekBlock[], stored: readonly WeekBlock[], restored: ReadonlySet<string>): WeekBlock[] {
  const everything = allBlocks(blocks);
  const has = new Set(weekItems(blocks).map((each) => each.id));
  const coverable = new Set(everything.filter((block) => COVERABLE_TYPES.includes(block.type)).map((block) => block.id));
  const was = new Map(allBlocks(stored).map((block) => [block.id, block]));
  const fix = (block: WeekBlock): WeekBlock => {
    const then = was.get(block.id);
    if (block.type === "thisWeek") {
      return {
        ...block,
        rows: block.rows.map((row, index) => {
          if (row.type !== "task") return row;
          if (restored.has(block.id)) return { ...row, covers: row.covers.filter((each) => coverable.has(each)) };
          const old = then?.type === "thisWeek" ? then.rows[index] : undefined;
          if (!old || old.type !== "task" || old.what !== row.what) return row;
          const back = old.covers.filter((each) => restored.has(each) && coverable.has(each) && !row.covers.includes(each));
          if (back.length === 0) return row;
          return { ...row, covers: [...old.covers.filter((each) => row.covers.includes(each) || back.includes(each)), ...row.covers.filter((each) => !old.covers.includes(each))] };
        }),
      };
    }
    if (block.type === "cases") {
      return {
        ...block,
        groups: block.groups.map((group, index) => {
          if (restored.has(block.id)) return group.packId !== null && !has.has(group.packId) ? { ...group, packId: null } : group;
          const old = then?.type === "cases" ? then.groups[index] : undefined;
          return group.packId === null && old?.packId && old.name === group.name && restored.has(old.packId) ? { ...group, packId: old.packId } : group;
        }),
      };
    }
    return block;
  };
  return blocks.map((block) => (block.type === "part" ? { ...block, blocks: block.blocks.map((child) => fix(child) as PartChild) } : fix(block)));
}

// ---------------------------------------------------------------------------
// What the line where something was taken out says
// ---------------------------------------------------------------------------

/** Words for a title in a line: its first eighty characters. */
function shortTitle(title: string): string {
  return title.length > 80 ? `${title.slice(0, 79).trimEnd()}…` : title;
}

/** How many people did something with a block, as its kind counts it, in words; null for nobody. */
function answeredWords(type: BlockType, counts: BlockCounts): string | null {
  if (counts.ticks > 0) return MOVE_WORDS.ticked(counts.ticks);
  // A reflection's and fill-in boxes' answers are counted one per box written in, not one per person.
  if (type === "reflection" || type === "fillIn") return counts.answers > 0 ? MOVE_WORDS.writtenIn(counts.answers) : null;
  const people = Math.max(counts.answers, counts.sent);
  if (people === 0) return null;
  // A task is finished by a press, whatever it asks for: some only press it.
  return type === "task" ? MOVE_WORDS.startedOrFinished(people) : MOVE_WORDS.answered(people);
}

/**
 * The line where something was taken out, or null for none: a section
 * always (with the number of its blocks that come out with it, and that the
 * Save will ask when anybody did something with any of them); a block only
 * when people did something with it. Each ends by saying that what was
 * typed into it since the last Save is not kept: Put it back brings it back
 * as last saved.
 */
export function takenOutLine(item: TakenOut, blocks: readonly WeekBlock[], countsOf: (id: string) => BlockCounts): string | null {
  const block = item.block;
  if (block.type === "part") {
    const present = new Set(allBlocks(blocks).map((each) => each.id));
    const going = block.blocks.filter((child) => !present.has(child.id));
    const title = shortTitle(block.title.trim() || MOVE_WORDS.untitledSection);
    const answered = going.some((child) => answeredWords(child.type, countsOf(child.id)) !== null);
    const said = answered ? `${MOVE_WORDS.sectionTakenOut(title, going.length)} ${MOVE_WORDS.sectionAnswered}` : MOVE_WORDS.sectionTakenOut(title, going.length);
    return `${said} ${MOVE_WORDS.asLastSaved}`;
  }
  const answered = answeredWords(block.type, countsOf(block.id));
  return answered ? `${MOVE_WORDS.takenOut(shortTitle(titleOf(block) || KIND_NAMES[block.type]), answered)} ${MOVE_WORDS.asLastSaved}` : null;
}

/** Why Put it back is off, or null when it can be pressed: the place it goes back to is full. */
export function putBackOff(blocks: readonly WeekBlock[], item: TakenOut): string | null {
  if (!roomIn(blocks, item.back.sectionId)?.full) return null;
  return item.back.sectionId === null ? MOVE_WORDS.fullTop : MOVE_WORDS.fullSection;
}

/**
 * Where a block or a section is now, in words for a screen reader, once it
 * has moved (`how`: up, down, or to another section).
 */
export function movedWords(blocks: readonly WeekBlock[], id: string, how: "up" | "down" | "to"): string {
  const found = findBlock(blocks, id);
  if (!found) return "";
  if (found.block.type === "part") {
    const parts = partsOf(blocks);
    return MOVE_WORDS.movedSection(how === "down" ? "down" : "up", sectionNumberOf(blocks, id), parts.length);
  }
  const index = found.index + 1;
  const count = found.list.length;
  if (found.sectionId === null) return MOVE_WORDS.movedAtTop(how === "down" ? "down" : "up", index, count);
  const section = sectionNumberOf(blocks, found.sectionId);
  return how === "to" ? MOVE_WORDS.movedTo(section, index, count) : MOVE_WORDS.movedInSection(how, index, count, section);
}

// ---------------------------------------------------------------------------
// The page's ids for what these draw, so one press can give another the focus
// ---------------------------------------------------------------------------

/** The press that opens a block's menu. */
export function moreIdOf(blockId: string): string {
  return `editor-more-${blockId}`;
}

/** The line where something was taken out, holding its "Put it back". */
export function takenOutIdOf(blockId: string): string {
  return `editor-taken-out-${blockId}`;
}
