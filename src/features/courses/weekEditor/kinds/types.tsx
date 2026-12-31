import type { ReactNode } from "react";
import type { WEEK_BLOCK_LIMITS } from "@/lib/courses/weekBlocks/limits";
import type { PartBlock, WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { BlockCounts } from "@/lib/courses/weekEdit/counts";
import type { ReadingChoice } from "@/lib/courses/weekEdit/model";

/**
 * WHAT EVERY KIND'S FILE IS HANDED. One file draws one kind of block on the
 * editor's page (`kinds/<kind>.tsx`); a later step replaces a kind's file with
 * one that edits it, and nothing outside that file changes: everything a
 * kind needs to draw, type into and count is here.
 *
 * Every change goes through the page's store (`setBlock` for one block,
 * `replaceBlocks` for the list); nothing is sent until Save.
 */
/** The most every field of a block holds, as the reader of weeks keeps them. */
export type WeekBlockLimits = typeof WEEK_BLOCK_LIMITS;

export type KindContext = {
  runId: string;
  weekId: string;
  weekNumber: number;
  /** Somebody else holds the week, or a Save is on its way: nothing can be typed. */
  readOnly: boolean;
  /** The chosen block's id, This week (`THIS_WEEK`), or none. */
  selected: string | null;
  select: (id: string) => void;
  /** One block, at the top or in a section, replaced where it stands (the store's `setBlock`). */
  setBlock: (id: string, next: WeekBlock) => void;
  /** The week's blocks as typed. */
  blocks: readonly WeekBlock[];
  /** The week's blocks as stored (opened, or last saved): what a block was before it was changed or taken out. */
  stored: readonly WeekBlock[];
  /** The whole list replaced, and optionally a block of the new list chosen (the store's `replaceBlocks`). */
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  /** The blocks the course's public page shows too, worked out from the week as typed. */
  publicIds: ReadonlySet<string>;
  /** How many people have ticked, answered or sent a block (`countsFor`: none for a block nobody has). */
  countsOf: (blockId: string) => BlockCounts;
  /** For each reading whose link changed, by id: said to be the same reading at a new address, or a different one. */
  readings: Readonly<Record<string, ReadingChoice>>;
  /** Say which it is (null takes it back): sent with the next Save as its `readings` (the store's `chooseReading`). */
  chooseReading: (id: string, choice: ReadingChoice | null) => void;
  /** The first reflection and the first reading of the week: the member's page says who reads them there. */
  firstStopId: string | null;
  firstSourceId: string | null;
  /** The most a section's title holds. */
  sectionTitleMax: number;
  /** The course's time for work due the day before a session ("12:00"), or null for the end of that day (`dayBeforeDueTime`). */
  dayBeforeTime: string | null;
  /** The most every field of a block holds, as the reader of weeks keeps them. */
  limits: WeekBlockLimits;
  /** A block inside a section, drawn with its frame (the page's own dispatch). */
  renderBlock: (block: WeekBlock) => ReactNode;
  /**
   * A section's blocks, each in its frame, with the space between two of them
   * and at the section's foot where a block can be added (`AddLine`): what a
   * section's file draws under its title and framing.
   */
  renderSectionBlocks: (section: PartBlock) => ReactNode;
};

export type KindProps<B extends WeekBlock = WeekBlock> = {
  block: B;
  ctx: KindContext;
  /** A section's number among the week's sections; null for anything else. */
  sectionNumber?: number | null;
  /** The block sits inside a section (a text there is drawn with a small heading). */
  inSection?: boolean;
};

/** Where each of a kind's own fields is set: typed on the page, set in the panel, worked out from others, or not settable yet. */
export type FieldPlace = "page" | "panel" | "worked out" | "not settable yet";

/**
 * A kind's fields, each accounted for: every key of its block's type but
 * `id` and `type`, each with where it is set and why. A kind's file exports
 * one as `FIELDS` once its panel has a form (`export const FIELDS:
 * KindFields<TextBlock> = { … }`), and the compiler holds it to the type: a
 * key left out, or one the type no longer has, fails the typecheck.
 */
export type KindFields<B extends WeekBlock> = {
  readonly [K in Exclude<keyof B, "id" | "type">]-?: { readonly place: FieldPlace; readonly why: string };
};

/** The id a block's frame carries on the page, so the rail can bring it into view. */
export function frameIdOf(blockId: string): string {
  return `editor-block-${blockId}`;
}

/** The id of the press that chooses a block, inside its frame: what is focused when the block is chosen from the rail. */
export function chooseIdOf(blockId: string): string {
  return `editor-choose-${blockId}`;
}
