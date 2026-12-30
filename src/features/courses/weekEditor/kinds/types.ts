import type { ReactNode } from "react";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";

/**
 * WHAT EVERY KIND'S FILE IS HANDED. One file draws one kind of block on the
 * editor's page (`kinds/<kind>.tsx`); a later step replaces a kind's file with
 * one that edits it, and nothing outside that file changes.
 */
export type KindContext = {
  runId: string;
  weekId: string;
  weekNumber: number;
  /** Somebody else holds the week: nothing can be typed. */
  readOnly: boolean;
  /** The chosen block's id, or none. */
  selected: string | null;
  select: (id: string) => void;
  /** One block, at the top or in a section, replaced where it stands (the store's `setBlock`). */
  setBlock: (id: string, next: WeekBlock) => void;
  /** The blocks the course's public page shows too. */
  publicIds: ReadonlySet<string>;
  /** The first reflection and the first reading of the week: the member's page says who reads them there. */
  firstStopId: string | null;
  firstSourceId: string | null;
  /** The most a section's title holds. */
  sectionTitleMax: number;
  /** A block inside a section, drawn with its frame (the page's own dispatch). */
  renderBlock: (block: WeekBlock) => ReactNode;
};

export type KindProps<B extends WeekBlock = WeekBlock> = {
  block: B;
  ctx: KindContext;
  /** A section's number among the week's sections; null for anything else. */
  sectionNumber?: number | null;
  /** The block sits inside a section (a text there is drawn with a small heading). */
  inSection?: boolean;
};

/** The id a block's frame carries on the page, so the rail can bring it into view. */
export function frameIdOf(blockId: string): string {
  return `editor-block-${blockId}`;
}
