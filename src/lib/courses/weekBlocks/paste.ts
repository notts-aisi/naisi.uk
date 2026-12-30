import { facilitatorMaterialIn } from "../facilitatorGuide/recognise";
import { foundRows, thingsToCheck, type FoundRow } from "./found";
import { readWeekMarkdown } from "./markdownRead";
import { finishWeekBlocks, mergeWeekIds } from "./merge";
import { dayBeforeWords } from "./markdownWrite";
import { minutesWritten } from "./minutes";
import { settleWeekBlocks } from "./settle";
import { applyWhoChooses, whoChoosesRows, type WhoChoosesOverride, type WhoChoosesRow } from "./whoChooses";
import {
  newWeekItemId,
  sanitizeWeekBlocks,
  weekBlocksProblems,
  type IdPrefix,
  type WeekBlock,
  type WeekItem,
} from "./model";

/**
 * A PASTED WEEK, READ: the Markdown read
 * into blocks, its ids settled against the week as stored, its pointers
 * worked out, then the found list, the things to check, and what stops it
 * being saved. The loader's route asks this for "Read it" and again for
 * "Save", so what is saved is exactly what was read.
 *
 * WHO CHOOSES each Choose one and Cases block is read from the Markdown's
 * words, then changed where the author changed it in the check
 * (`whoChooses`, by the block's place: `./whoChooses.ts`), before the ids
 * are settled, so Read it and Save apply the same change to the same read.
 *
 * WHAT THE SERVER WRITES FROM NUMBERS is written here too, so Read it shows
 * what Save stores: the week is settled against the week as stored
 * (`settleWeekBlocks`: a section's time from its blocks' minutes where the
 * paste sets or changes one there, an answer's due from its section's).
 * Every time in words it writes, the check says.
 *
 * Pure: the route reads the stored week and counts the answers on what the
 * paste would take out (`removed`).
 */

/** The longest paste the loader reads, in characters: well past any week. */
export const MAX_PASTE_CHARS = 200_000;

export type PastedWeek = {
  /** The title from the Markdown's first line, or "" when it has none. */
  title: string;
  /** The blocks to store: ids settled, canonical. */
  blocks: WeekBlock[];
  found: FoundRow[];
  /** The board's "things to check": worth a look, never a reason to refuse. */
  checks: string[];
  /** What stops the week being saved. Empty when it can be. */
  problems: string[];
  /** What the week as stored has that this paste takes out. */
  removed: WeekItem[];
  kept: number;
  minted: number;
  /** Each Choose one and Cases block, who chooses it and why: the check's "Who chooses?". */
  whoChooses: WhoChoosesRow[];
};

export function readPastedWeek(input: {
  markdown: string;
  /** The number of the week being loaded. */
  weekNumber: number;
  /** The week's blocks as stored now, or none. */
  stored: readonly WeekBlock[] | null | undefined;
  /**
   * The course's setting for work due the day before a session ("12:00"),
   * or null for the end of the day. Held against what the Markdown says.
   */
  dayBeforeTime?: string | null;
  mint?: (prefix: IdPrefix) => string;
  /** The author's changes to who chooses, by place. None reads the week exactly as its words do. */
  whoChooses?: readonly WhoChoosesOverride[];
}): PastedWeek {
  const parsed = readWeekMarkdown(input.markdown);
  const chosen = applyWhoChooses(parsed.blocks, input.whoChooses ?? []);
  const merged = mergeWeekIds(input.stored, chosen.blocks, input.mint ?? newWeekItemId);
  const unsettled = finishWeekBlocks(merged.blocks);
  const finished = settleWeekBlocks(unsettled, input.stored ?? null);
  const problems = [...parsed.problems, ...chosen.problems, ...weekBlocksProblems(finished)];
  if (parsed.weekNumber !== null && parsed.weekNumber !== input.weekNumber) {
    problems.unshift(
      `This is week ${parsed.weekNumber}’s Markdown, and you’re loading week ${input.weekNumber}. Check the week, or change the first line.`,
    );
  }
  // Facilitator material (a session plan, a week's notes, an answer key) is
  // never written into a week: anyone signed in can read a week's document.
  // A session plan has no "Week 3:" title, so the check above cannot see it.
  const material = facilitatorMaterialIn(input.markdown);
  if (material) problems.unshift(material);
  // What is stored is what the read side gives back; for blocks with no
  // problem the two are the same list.
  const blocks = problems.length === 0 ? sanitizeWeekBlocks(finished) : finished;
  return {
    title: parsed.title,
    blocks,
    found: foundRows({ title: parsed.title, weekNumber: input.weekNumber, blocks }, parsed.packTables),
    checks: [
      ...thingsToCheck({ markdown: input.markdown, blocks, packTables: parsed.packTables, leftOut: parsed.leftOut }),
      ...dueCheck(parsed.dayBeforeSaid, input.dayBeforeTime ?? null),
      ...timesWorkedOut(unsettled, finished),
    ],
    problems: [...new Set(problems)],
    removed: merged.removed,
    kept: merged.kept,
    minted: merged.minted,
    whoChooses: whoChoosesRows({ read: finished, start: parsed.blocks, rules: parsed.choices, stored: input.stored }),
  };
}

/**
 * Every time in words the save writes from minutes, said, so none changes
 * unseen: a section's and Before the session's that give way to what they
 * add up to ("Part 2 said “About 25 minutes”; what it holds adds up to
 * “About 22 minutes”, which is its time now"), or that had none, and a
 * reading's or a pack's that give way to its own time mark. The week
 * editor's Save says the same lines for what it settles (`saveWeek.ts`),
 * naming a section by the editor's word (`noun`, "Section"); the paste keeps
 * the Markdown's own "Part".
 */
export function timesWorkedOut(read: readonly WeekBlock[], settled: readonly WeekBlock[], noun: "Part" | "Section" = "Part"): string[] {
  const out: string[] = [];
  let part = 0;
  const ownTimes = (block: WeekBlock, now: WeekBlock | undefined) => {
    if (block.type === "source" && now?.type === "source" && block.time && block.time !== now.time) {
      out.push(`The reading “${block.title}” said “${block.time}”; its time mark says ${minutesWritten(now.minutes ?? 0)}, so its time is “${now.time}” now.`);
    }
    if (block.type === "chooseOne" && now?.type === "chooseOne") {
      block.packs.forEach((pack, p) => {
        const after = now.packs[p];
        if (after && pack.time && pack.time !== after.time) {
          out.push(`The pack “${pack.name}” said “${pack.time}”; its time mark says ${minutesWritten(after.minutes ?? 0)}, so its time is “${after.time}” now.`);
        }
      });
    }
  };
  read.forEach((block, i) => {
    const now = settled[i];
    if (block.type === "part") part += 1;
    if (block.type === "part" && now?.type === "part") block.blocks.forEach((child, c) => ownTimes(child, now.blocks[c]));
    else ownTimes(block, now);
    if (!now || now.type !== block.type || !("time" in block) || !("time" in now) || block.time === now.time) return;
    if (block.type === "part") {
      out.push(
        block.time
          ? `${noun} ${part} said “${block.time}”; what it holds adds up to “${now.time}”, which is its time now.`
          : `${noun} ${part}’s time is now “${now.time}”, what it holds adds up to.`,
      );
    } else if (block.type === "text" && block.role === "before") {
      out.push(
        block.time
          ? `Before the session said “${block.time}”; the sections before the session add up to “${now.time}”, which is its time now.`
          : `Before the session’s time is now “${now.time}”, what the sections before the session add up to.`,
      );
    }
  });
  return out;
}

/**
 * When the Markdown says written work is due on the day before by a time the
 * course's setting does not: "by noon the day before" against a course due by
 * the end of the day. The site goes by the setting; this says so.
 */
function dueCheck(said: string | null, setting: string | null): string[] {
  if (said === null || said === (setting ?? "")) return [];
  return [
    `The Markdown says written work is due ${dayBeforeWords(said || null)} the session; this course’s setting says ${dayBeforeWords(setting)}. The site goes by the setting: change it in the course’s details, or change the Markdown.`,
  ];
}
