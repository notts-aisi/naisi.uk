"use client";

import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import styles from "./AddLine.module.css";

/**
 * THE SPACE WHERE A BLOCK CAN BE ADDED: between two blocks, and at the foot
 * of a section and of a run of blocks at the week's top. It is what spaces
 * the blocks apart, and it is where adding a block will be offered: the step
 * that adds blocks fills it (pointed at, a line and a button; open, the menu
 * of what fits there). Here it draws the space alone.
 *
 * Props: `sectionId` (the section it sits in, or null at the week's top);
 * `index` (the place a block added here takes: in the section's blocks, or
 * in the week's own list at the top); `at` ("between" two blocks, or the
 * "foot"); `blocks` (the week as typed); `replaceBlocks(next, select?)` (the
 * store's: the new list, and the block to choose after it); `select(id)`;
 * `readOnly`.
 */
export default function AddLine({
  at,
}: {
  sectionId: string | null;
  index: number;
  at: "between" | "foot";
  blocks: readonly WeekBlock[];
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  select: (id: string) => void;
  readOnly: boolean;
}) {
  return <div className={at === "foot" ? styles.foot : styles.between} aria-hidden="true" />;
}
