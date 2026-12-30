"use client";

import { PanelHint, PanelPart } from "@/components/ui/EditorParts";
import EditorList from "@/components/ui/EditorList";
import type { OutcomesBlock } from "@/lib/courses/weekBlocks/model";
import { OUTCOMES_WORDS } from "@/lib/courses/weekEditor/words/outcomes";
import { outcomeLineIdOf } from "../kinds/outcomes";
import type { PanelProps } from "./types";

/**
 * Whether this kind has a form of its own in the panel. The list of kinds
 * (`kindList.ts`) and every guard that asks which kinds have a form read it
 * from here.
 */
export const HAS_FORM = true;

/**
 * THE PANEL FOR "AFTER THIS WEEK YOU CAN": its lines as the kit's list of
 * things inside a block (`EditorList`): each dragged or moved by its menu
 * into its place, or taken out, and "Add a line" up to the most the week's
 * reader keeps, the count said once it is near. The lines' words and the
 * heading are typed on the page; a line added here hands the focus to its
 * place on the page. A line left with no words is left out when the week is
 * saved, and outcomes with no words at all are refused by the Save's own
 * check, so the panel says so first.
 */
export default function OutcomesPanel({ block, setBlock, readOnly, limits }: PanelProps<OutcomesBlock>) {
  const listId = `editor-outcomes-${block.id}`;
  return (
    <PanelPart>
      <EditorList<string>
        id={listId}
        words={OUTCOMES_WORDS.list}
        items={block.items}
        name={(item, at) => item.trim() || OUTCOMES_WORDS.line(at + 1)}
        onChange={({ items }) => setBlock(block.id, { ...block, items })}
        make={() => ""}
        max={limits.maxOutcomes}
        readOnly={readOnly}
        afterAdd={(at) => document.getElementById(outcomeLineIdOf(block.id, at))?.querySelector("input")?.focus()}
      />
      {!block.items.some((item) => item.trim()) && <PanelHint>{OUTCOMES_WORDS.needsALine}</PanelHint>}
    </PanelPart>
  );
}
