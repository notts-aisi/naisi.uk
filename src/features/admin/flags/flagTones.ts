import type { ChipTone } from "@/components/ui/Chip";
import type { FlagKind } from "@/lib/firestore/memberConductFlags";

/**
 * Each kind's pill: Prioritise in the accent, Deprioritise in the warning
 * colour, For the record plain. The words say the kind; the colour only
 * repeats it.
 */
export const FLAG_TONES: Record<FlagKind, ChipTone> = {
  prioritise: "accent",
  deprioritise: "warning",
  record: "neutral",
};
