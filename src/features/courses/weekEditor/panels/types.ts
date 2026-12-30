import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { BlockCounts } from "@/lib/courses/weekEdit/counts";
import type { ReadingChoice } from "@/lib/courses/weekEdit/model";
import type { WeekBlockLimits } from "../kinds/types";

/**
 * WHAT EACH KIND'S PANEL IS HANDED (`panels/<kind>.tsx`): the chosen block,
 * the week as typed, the store's ways to change it, how many people have
 * done something with the block, the ids its routes and its words need, and
 * the limits its fields hold. A later step replaces a kind's panel file, and
 * nothing outside that file changes.
 */
export type PanelProps<B extends WeekBlock = WeekBlock> = {
  block: B;
  /** The week's blocks as typed. */
  blocks: readonly WeekBlock[];
  /** The week's blocks as stored (opened, or last saved): what a block was before it was changed or taken out. */
  stored: readonly WeekBlock[];
  /** One block replaced where it stands (the store's `setBlock`). */
  setBlock: (id: string, next: WeekBlock) => void;
  /** The whole list replaced, and optionally a block of the new list chosen (the store's `replaceBlocks`). */
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  /** Choose a block, or This week, and bring it into view ("Go to it"). */
  select: (id: string) => void;
  /** Somebody else holds the week, or a Save is on its way: nothing can be changed. */
  readOnly: boolean;
  /** How many people have ticked, answered or sent this block: numbers only. */
  counts: BlockCounts;
  /** Any block's counts, by id (a section adding up what its blocks hold). */
  countsOf: (blockId: string) => BlockCounts;
  /** For each reading whose link changed, by id: said to be the same reading at a new address, or a different one. */
  readings: Readonly<Record<string, ReadingChoice>>;
  /** Say which it is (null takes it back): sent with the next Save as its `readings` (the store's `chooseReading`). */
  chooseReading: (id: string, choice: ReadingChoice | null) => void;
  /** The section the block is, or sits in, by its number among the week's sections; null at the week's top. */
  sectionNumber: number | null;
  /** The run, the week and its number: what a route or a sentence about the block needs. */
  ids: { runId: string; weekId: string; weekNumber: number };
  /** The most every field of a block holds. */
  limits: WeekBlockLimits;
};

/**
 * WHAT THE PANEL FOR THIS WEEK IS HANDED (`panels/thisWeek.tsx`): the week
 * as typed (This week is worked out from its sections), the store's ways to
 * change it and to go to a section, how many people have done something with
 * each block, the ids, and the limits.
 */
export type ThisWeekPanelProps = Omit<PanelProps, "block" | "counts" | "sectionNumber">;
