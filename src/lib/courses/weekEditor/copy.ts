import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { COVERABLE_TYPES, allBlocks, partsOf, sanitizeWeekBlocks, weekBlocksProblems, weekItems, type PartChild, type WeekBlock } from "../weekBlocks/model";
import { hasSections } from "../weekBlocks/sections";
import { weekShape } from "../weekBlocks/thisWeekRows";
import { blockFits, heldOnce, insertAt, roomIn, withFreshIds } from "./moves";
import { titleOf } from "./outline";
import { COPY_WORDS } from "./words/moves";

/**
 * COPYING A BLOCK TO ANOTHER WEEK OF THE COURSE: the copy, and the other
 * week's blocks once it is in, or why that week cannot hold it there. Asked
 * before anything is sent; the other week's own Save then stores it.
 *
 * The copy is the block as the page holds it now, typed and unsaved
 * included, with a new id for it and for everything inside it a person ticks
 * or answers (`withFreshIds`), so nobody's work comes with it. It goes at the
 * end of the section chosen; a block that sits only at the top, or any block
 * in a week with no sections that may sit at the top, goes at the end of the
 * week. A pointer inside it at something of this week (a talk's pack, This
 * week's covers) points at nothing there.
 *
 * Pure: no reads, no clock. New ids come from `newWeekItemId`.
 */

/** One section of the other week, as the dialog offers it. */
export type CopySection = { id: string; number: number; title: string };

/** The other week's sections, by number and title. */
export function copySectionsOf(blocks: readonly WeekBlock[]): CopySection[] {
  return partsOf(blocks).map((part, at) => ({ id: part.id, number: at + 1, title: part.title.trim() }));
}

/** Whether the dialog asks for a section: the other week has some, and the block may sit in one. */
export function asksForSection(target: readonly WeekBlock[], block: WeekBlock): boolean {
  return partsOf(target).length > 0 && blockFits(block, "section");
}

/** A copy's pointers at anything the other week does not hold, taken off. */
function pointingHome(copy: WeekBlock, target: readonly WeekBlock[]): WeekBlock {
  const has = new Set(weekItems(target).map((item) => item.id));
  const coverable = new Set(allBlocks(target).filter((block) => COVERABLE_TYPES.includes(block.type)).map((block) => block.id));
  if (copy.type === "cases") return { ...copy, groups: copy.groups.map((group) => (group.packId !== null && !has.has(group.packId) ? { ...group, packId: null } : group)) };
  if (copy.type === "thisWeek") return { ...copy, rows: copy.rows.map((row) => (row.type === "task" ? { ...row, covers: row.covers.filter((id) => coverable.has(id)) } : row)) };
  return copy;
}

/** Whether the other week already holds the one of this kind a week holds once. */
function holdsOneAlready(target: readonly WeekBlock[], block: WeekBlock): boolean {
  if (!heldOnce(block)) return false;
  return allBlocks(target).some((each) => each.type === block.type && (block.type !== "text" || (each.type === "text" && each.role === block.role)));
}

export type CopyResult = { ok: true; blocks: WeekBlock[]; id: string } | { ok: false; why: string };

/**
 * The other week's blocks with a copy of `block` at the end of `sectionId`
 * (null: at the end of the week), or why it cannot hold it there, in words
 * that follow "Week N can’t hold this here:".
 */
export function copyInto(target: readonly WeekBlock[], block: WeekBlock, sectionId: string | null): CopyResult {
  if (block.type === "part") return { ok: false, why: COPY_WORDS.notInASection };
  if (holdsOneAlready(target, block)) return { ok: false, why: COPY_WORDS.heldOnce };
  let copy = pointingHome(withFreshIds(block), target);
  if (sectionId !== null) {
    const section = partsOf(target).find((part) => part.id === sectionId);
    if (!section) return { ok: false, why: COPY_WORDS.sectionGone };
    if (!blockFits(copy, "section")) return { ok: false, why: COPY_WORDS.notInASection };
    if (roomIn(target, sectionId)?.full) return { ok: false, why: COPY_WORDS.sectionFull };
    // A written answer in a section with a Due is due as its section is: the Save writes it so anyway.
    if (copy.type === "writtenAnswer" && section.due) copy = { ...copy, due: section.due };
    return checked(target, insertAt(target, { sectionId, index: section.blocks.length }, copy as PartChild), copy.id);
  }
  if (!blockFits(copy, "top")) return { ok: false, why: partsOf(target).length > 0 ? COPY_WORDS.notInASection : COPY_WORDS.onlyInASection };
  if (roomIn(target, null)?.full) return { ok: false, why: COPY_WORDS.topFull };
  return checked(target, insertAt(target, { sectionId: null, index: target.length }, copy), copy.id);
}

/**
 * The other week as its editor read answered it, and the copy of `block`
 * into it at the end of `sectionId` (null: of the week); or why it cannot
 * take it, said before anything is sent, for each reason its own Save would
 * refuse: written the older way, no title yet, or what `copyInto` says.
 */
export function copyIntoWeek(week: { title: string; olderWay: boolean; blocks: readonly WeekBlock[] }, block: WeekBlock, sectionId: string | null): CopyResult {
  if (week.olderWay) return { ok: false, why: COPY_WORDS.olderWay };
  if (!week.title.trim()) return { ok: false, why: COPY_WORDS.noTitle };
  return copyInto(week.blocks, block, sectionId);
}

/**
 * Whether a copy sent into the other week is there now, after an answer that
 * never came back: the list it went to (`sectionId`, null for the week's
 * top) holds what it held when the copy was sent (`before`, every id kept)
 * and one block more at its end, of the copy's kind and title. The Save gives
 * a new block an id of its own, so its id is not what is asked.
 */
export function copyLanded(before: readonly WeekBlock[], after: readonly WeekBlock[], copy: WeekBlock, sectionId: string | null): boolean {
  const listOf = (blocks: readonly WeekBlock[]): readonly WeekBlock[] | null => (sectionId === null ? blocks : partsOf(blocks).find((part) => part.id === sectionId)?.blocks ?? null);
  const was = listOf(before);
  const now = listOf(after);
  if (!was || !now || now.length !== was.length + 1 || was.some((each, at) => each.id !== now[at].id)) return false;
  const added = now[now.length - 1];
  return added.type === copy.type && titleOf(added) === titleOf(copy);
}

/** The week's own checks, asked of it with the copy in: only what the copy brings stops it, as the Save refuses only those. */
function checked(target: readonly WeekBlock[], next: WeekBlock[], id: string): CopyResult {
  // The author's own This week, into a week whose This week is worked out from its sections: the Save refuses it.
  if (hasSections(next) && weekShape(next) === "table" && weekShape(target) !== "table") return { ok: false, why: COPY_WORDS.thisWeekFromSections };
  const already = new Set(weekBlocksProblems(target));
  const problem = weekBlocksProblems(next).find((each) => !already.has(each));
  if (problem) return { ok: false, why: COPY_WORDS.aProblem(problem) };
  if (JSON.stringify(sanitizeWeekBlocks(next)).length > L.maxWeekBlocksChars) return { ok: false, why: COPY_WORDS.tooLong };
  return { ok: true, blocks: next, id };
}
