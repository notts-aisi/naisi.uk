"use client";

import type { WeekBlock } from "@/lib/courses/weekBlocks/model";

/**
 * THE FOOT OF THE RAIL, where a section is added. The step that adds
 * sections draws it; here it draws nothing.
 *
 * Props: `blocks` (the week as typed); `replaceBlocks(next, select?)` (the
 * store's: the new list, and the block to choose after it); `select(id)`;
 * `readOnly`.
 */
export default function RailFoot(_props: {
  blocks: readonly WeekBlock[];
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  select: (id: string) => void;
  readOnly: boolean;
}) {
  return null;
}
