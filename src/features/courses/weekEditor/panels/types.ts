import type { WeekBlock } from "@/lib/courses/weekBlocks/model";

/** What each kind's panel is handed: the chosen block, the store's way to change it, and whether it can be changed. */
export type PanelProps<B extends WeekBlock = WeekBlock> = {
  block: B;
  setBlock: (id: string, next: WeekBlock) => void;
  readOnly: boolean;
};
