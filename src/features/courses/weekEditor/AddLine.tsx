"use client";

import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { BlockCounts } from "@/lib/courses/weekEdit/counts";
import styles from "./AddLine.module.css";

/**
 * THE SPACE WHERE A BLOCK CAN BE ADDED: between two blocks, at the foot of
 * a section and of a run of blocks at the week's top, and in the gap after a
 * section's card. It is what spaces the blocks apart, and it is where adding
 * a block will be offered: the step that adds blocks fills it (pointed at, a
 * line and a button; open, the menu of what fits there). Here it draws the
 * space alone; in the gap between two cards it takes no room of its own.
 *
 * Props: `sectionId` (the section it sits in, or null at the week's top);
 * `index` (the place a block added here takes: in the section's blocks, or
 * in the week's own list at the top); `at` ("between" two blocks, the
 * "foot", or the "gap" before a first card that is a section, after a
 * section's card, or in an empty sheet); `blocks` (the week as typed);
 * `stored` (the week as stored: a block in it and not in `blocks` was taken
 * out here and not saved yet); `countsOf(id)` (how many people have done
 * something with a block); `replaceBlocks(next, select?)` (the
 * store's: the new list, and the block to choose after it); `select(id)`;
 * `readOnly`.
 */
export default function AddLine({
  at,
}: {
  sectionId: string | null;
  index: number;
  at: "between" | "foot" | "gap";
  blocks: readonly WeekBlock[];
  stored: readonly WeekBlock[];
  countsOf: (blockId: string) => BlockCounts;
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  select: (id: string) => void;
  readOnly: boolean;
}) {
  return <div className={styles[at]} aria-hidden="true" />;
}
