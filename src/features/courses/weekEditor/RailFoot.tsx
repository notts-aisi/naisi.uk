"use client";

import type { WeekBlock } from "@/lib/courses/weekBlocks/model";

/**
 * THE FOOT OF THE RAIL, where a section is added. The step that adds
 * sections draws it; here it draws nothing.
 *
 * Props: `blocks` (the week as typed), `replaceBlocks(next)` (the store's),
 * `readOnly`.
 */
export default function RailFoot(_props: { blocks: readonly WeekBlock[]; replaceBlocks: (next: WeekBlock[]) => void; readOnly: boolean }) {
  return null;
}
