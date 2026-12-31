import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { allBlocks, sanitizeWeekBlocks, weekBlocksProblems, weekItems, type WeekBlock } from "../weekBlocks/model";
import { missingOf } from "./missing";
import { withFreshIds } from "./moves";
import { BRING_IN_WORDS as W } from "./words/bringIn";

/**
 * WHAT A DOCUMENT BROUGHT IN MAKES OF THE WEEK AS TYPED: the blocks the read
 * made (`bringIn.ts`, answered by the route), fitted to the week as the
 * editor's page holds it, before "Add these to week N" puts them in. Pure,
 * and in the page, because only the page holds the week as typed.
 *
 * NOTHING IS REPLACED. The blocks go after everything the week holds, in the
 * order the document has them. The week's title is set from the document's
 * title line only when the week has none; otherwise the week keeps its own,
 * and that is said.
 *
 * WHAT ONLY THE DOCUMENT CAUSES IS RESOLVED, AND SAID (each a thing to check):
 *  - a This week table is left out: a week in sections writes its own This
 *    week from its sections, and the Save refuses one brought onto it;
 *  - a second Why this week (the week has one, or the document has two) is
 *    added as a text with a heading, its words as they were;
 *  - a second After this week you can is left out.
 * Every id is the read's own (new); any that the week as typed or as stored
 * already uses is given another, with everything inside its block
 * (`withFreshIds`).
 *
 * WHAT STOPS IT. The week as it would be, held to the model's own checks
 * (`weekBlocksProblems`): any problem the week as typed does not already have
 * keeps Add off, said with the model's words; passing the most blocks or the
 * most characters a week holds is said as a limit. So is a title longer than
 * a week's title holds, where the title would be set.
 *
 * WHAT TO CHECK THAT NAMES A BLOCK: what each block brought in still lacks
 * before the week can be ready (`missingOf`, the one list the panel and
 * "Mark as ready" read), each naming the block "Go to it" chooses.
 */

/** The longest paste with HTML read, in characters: well past a week's document with all its formatting. */
export const MAX_BRING_IN_HTML = 2_000_000;

/**
 * The longest paste of plain words read: the Weeks tab's paste's own
 * (`MAX_PASTE_CHARS`, which this page cannot import: its module reads
 * Markdown, on the server). A test holds the two equal.
 */
export const MAX_BRING_IN_TEXT = 200_000;

/** A thing to check, and the block it names (null when it names none). */
export type FitCheck = { words: string; blockId: string | null };

export type Fitted = {
  /** The week's blocks with what was brought in after them. */
  blocks: WeekBlock[];
  /** The top-level blocks brought in, in order. */
  added: string[];
  /** The week's title once added: the document's where the week has none, else the week's own. */
  title: string;
  /** What fitting changed or left out, then what each block brought in still lacks. */
  checks: FitCheck[];
  /** What keeps Add off: empty when it can be added. */
  problems: string[];
};

export function fitBroughtIn(input: {
  /** The week's blocks as typed. */
  blocks: readonly WeekBlock[];
  /** The week's blocks as stored: their ids are the week's too, a block taken out and not saved yet included. */
  stored: readonly WeekBlock[];
  /** The week's title as typed. */
  title: string;
  /** The most a week's title holds. */
  titleMax: number;
  /** What the read made. */
  made: { title: string; blocks: readonly unknown[] };
}): Fitted {
  const checks: FitCheck[] = [];
  const problems: string[] = [];
  const taken = new Set([...weekItems(input.blocks), ...weekItems(input.stored)].map((item) => item.id));
  let why = input.blocks.some((block) => block.type === "text" && block.role === "why");
  let outcomes = input.blocks.some((block) => block.type === "outcomes");
  let thisWeekLeft = false;
  const added: WeekBlock[] = [];
  const renamed: string[] = [];
  for (const read of sanitizeWeekBlocks(input.made.blocks)) {
    let block = read;
    if (block.type === "thisWeek") {
      thisWeekLeft = true;
      continue;
    }
    if (block.type === "outcomes") {
      if (outcomes) {
        checks.push({ words: W.secondOutcomes, blockId: null });
        continue;
      }
      outcomes = true;
    }
    if (block.type === "text" && block.role === "why") {
      if (why) {
        block = { ...block, role: "section" };
        renamed.push(block.id);
      }
      why = true;
    }
    const ids = weekItems([block]).map((item) => item.id);
    if (ids.some((id) => taken.has(id))) {
      const was = block.id;
      block = withFreshIds(block);
      const at = renamed.indexOf(was);
      if (at >= 0) renamed[at] = block.id;
    }
    for (const item of weekItems([block])) taken.add(item.id);
    added.push(block);
  }
  if (thisWeekLeft) checks.unshift({ words: W.thisWeekLeftOut, blockId: null });
  for (const id of renamed) checks.push({ words: W.secondWhy, blockId: id });

  // The title: the document's only where the week has none.
  let title = input.title;
  const theirs = input.made.title.trim();
  if (theirs !== "" && theirs !== input.title.trim()) {
    if (input.title.trim() !== "") checks.unshift({ words: W.titleLeftOut(theirs), blockId: null });
    else if (theirs.length > input.titleMax) problems.push(W.cannotYet(W.titleTooLong(theirs.length, input.titleMax)));
    else title = theirs;
  }

  const blocks = [...input.blocks, ...added];
  // What the week would be: what only adding these causes keeps Add off.
  if (blocks.length > L.maxWeekBlocks) problems.push(W.wouldPass(W.limitBlocks, W.blocksWords(blocks.length, L.maxWeekBlocks)));
  const chars = JSON.stringify(blocks).length;
  if (chars > L.maxWeekBlocksChars) problems.push(W.wouldPass(W.limitChars, W.charsWords(chars, L.maxWeekBlocksChars)));
  const already = new Set(weekBlocksProblems(input.blocks));
  for (const problem of weekBlocksProblems(blocks)) {
    if (already.has(problem) || /^The week (?:has \d+ blocks|is \d+ characters stored)/.test(problem)) continue;
    problems.push(W.cannotYet(problem));
  }

  // What each block brought in still lacks, naming the block "Go to it" chooses.
  const inAdded = new Set(allBlocks(added).map((block) => block.id));
  for (const thing of missingOf(blocks)) if (inAdded.has(thing.blockId)) checks.push({ words: thing.words, blockId: thing.blockId });

  return { blocks, added: added.map((block) => block.id), title, checks, problems: [...new Set(problems)] };
}

/**
 * THE NOTICE AFTER ADD, AND ITS UNDO. Add hands the store the week with what
 * was brought in, the first block chosen, and the document's title where it
 * set one; the notice keeps the page as it was before (its blocks, title and
 * chosen block) for Undo, and the page Add left, for as long as it stands.
 * It stands while the week is exactly what Add left; any change takes it
 * away, and so does its close, which leaves the blocks in the page and takes
 * the Undo offer with it. Undo hands the store the page exactly as it was.
 */
export type AddNotice = {
  wasBlocks: readonly WeekBlock[];
  wasTitle: string;
  wasSelected: string | null;
  blocks: readonly WeekBlock[];
  title: string;
  /** How many blocks were added. */
  added: number;
  /** The week's title, when Add set it from the document (the week had none). */
  titleSet: string | null;
  checks: FitCheck[];
};

/** What the store is handed: the week's blocks, the block to choose, and the title to set (none when it stays). */
export type PageChange = { blocks: WeekBlock[]; select: string | null; title?: string };

/** The page as the store holds it, as far as Add and Undo need it. */
export type PageNow = { blocks: readonly WeekBlock[]; title: string; selected: string | null };

/** "Add these to week N": what the store is handed, and the notice it leaves. */
export function addFitted(page: PageNow, fitted: Fitted, checks: FitCheck[]): { change: PageChange; notice: AddNotice } {
  const titleSet = fitted.title !== page.title ? fitted.title : null;
  return {
    change: { blocks: fitted.blocks, select: fitted.added[0] ?? null, ...(titleSet !== null ? { title: titleSet } : {}) },
    notice: {
      wasBlocks: page.blocks,
      wasTitle: page.title,
      wasSelected: page.selected,
      blocks: fitted.blocks,
      title: fitted.title,
      added: fitted.added.length,
      titleSet,
      checks,
    },
  };
}

/** The notice while it stands: the week exactly as Add left it (the very list of blocks, and the title), else none. */
export function noticeStanding(notice: AddNotice | null, page: Pick<PageNow, "blocks" | "title">): AddNotice | null {
  return notice !== null && page.blocks === notice.blocks && page.title === notice.title ? notice : null;
}

/** Undo: the page exactly as it was before Add, its chosen block included. */
export function undoAdded(notice: AddNotice, page: Pick<PageNow, "title">): PageChange {
  return { blocks: [...notice.wasBlocks], select: notice.wasSelected, ...(notice.wasTitle !== page.title ? { title: notice.wasTitle } : {}) };
}
