"use client";

import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { BlockCounts } from "@/lib/courses/weekEdit/counts";

/**
 * "MORE FOR THIS BLOCK": the block's menu (move, duplicate, remove), in a
 * chosen block's frame. The step that moves and removes blocks draws it;
 * here it draws nothing.
 *
 * Props: `blockId`; `blocks` (the week as typed); `replaceBlocks(next,
 * select?)` (the store's: every move, copy and removal is one new list, and
 * the block to choose after it); `select(id)`; `countsOf(id)` (how many
 * people have done something with a block); `readOnly`.
 */
export default function BlockMenu(_props: {
  blockId: string;
  blocks: readonly WeekBlock[];
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  select: (id: string) => void;
  countsOf: (blockId: string) => BlockCounts;
  readOnly: boolean;
}) {
  return null;
}
