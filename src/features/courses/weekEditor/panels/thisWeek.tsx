"use client";

import { PanelHead, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import type { ThisWeekPanelProps } from "./types";

/**
 * THE PANEL WITH THIS WEEK CHOSEN: This week is worked out from the
 * sections, never typed. The step that sets each section's due day from
 * here replaces this file; until then it says where it comes from.
 */
export default function ThisWeekPanel(_props: ThisWeekPanelProps) {
  return (
    <>
      <PanelHead title={EDITOR_WORDS.thisWeek} kindName={EDITOR_WORDS.thisWeek} />
      <PanelPart>
        <PanelHint>{EDITOR_WORDS.writesItselfFromSections}</PanelHint>
      </PanelPart>
    </>
  );
}
