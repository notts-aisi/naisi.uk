"use client";

import { useId } from "react";
import { PanelPart } from "@/components/ui/EditorParts";
import type { LinkBoxBlock } from "@/lib/courses/weekBlocks/model";
import { withNullMinutes } from "@/lib/courses/weekEditor/tasksAndAnswers";
import { LINK_BOX_WORDS } from "@/lib/courses/weekEditor/words/linkBox";
import { MinutesField } from "./reading";
import type { PanelProps } from "./types";

/**
 * Whether this kind has a form of its own in the panel. The list of kinds
 * (`kindList.ts`) and every guard that asks which kinds have a form read it
 * from here.
 */
export const HAS_FORM = true;

/**
 * THE PANEL FOR A CHOSEN LINK BOX: its minutes (a whole number, or none). Its
 * label and the line under it are typed on the page. Whether only a Google
 * Drive or Docs link is taken is not set here yet: the page shows the line a
 * participant reads under the box while it is on.
 */
export default function LinkBoxPanel({ block, setBlock, readOnly, limits }: PanelProps<LinkBoxBlock>) {
  const id = useId();
  return (
    <PanelPart>
      <MinutesField
        id={`${id}-minutes`}
        blockId={block.id}
        label={LINK_BOX_WORDS.minutes}
        word={LINK_BOX_WORDS.min}
        minutes={block.minutes ?? undefined}
        max={limits.maxBlockMinutes}
        readOnly={readOnly}
        onMinutes={(minutes) => setBlock(block.id, withNullMinutes(block, minutes))}
      />
    </PanelPart>
  );
}
