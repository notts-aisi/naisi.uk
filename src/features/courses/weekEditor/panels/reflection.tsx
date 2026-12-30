"use client";

import { PanelPart, PanelHint } from "@/components/ui/EditorParts";
import type { ReflectionBlock } from "@/lib/courses/weekBlocks/model";
import { PANEL_LINES } from "@/lib/courses/weekEditor/words/page";
import type { PanelProps } from "./types";

/**
 * THE PANEL FOR A CHOSEN REFLECTION. Its settings get a form of their own
 * in a later step, which replaces this file; until then one staff line says
 * where it is changed today.
 */
export default function ReflectionPanel(_props: PanelProps<ReflectionBlock>) {
  return (
    <PanelPart>
      <PanelHint>{PANEL_LINES.change}</PanelHint>
    </PanelPart>
  );
}
