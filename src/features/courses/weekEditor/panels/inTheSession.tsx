"use client";

import { useId } from "react";
import { PanelHint, PanelPart } from "@/components/ui/EditorParts";
import type { InTheSessionBlock } from "@/lib/courses/weekBlocks/model";
import { withMinutes } from "@/lib/courses/weekEditor/sectionsAndReadings";
import { IN_THE_SESSION_WORDS } from "@/lib/courses/weekEditor/words/inTheSession";
import { MinutesField } from "./reading";
import type { PanelProps } from "./types";

/**
 * Whether this kind has a form of its own in the panel. The list of kinds
 * (`kindList.ts`) and every guard that asks which kinds have a form read it
 * from here.
 */
export const HAS_FORM = true;

/**
 * THE PANEL FOR A CHOSEN IN THE SESSION: its minutes (a whole number, or
 * none, said as "No minutes yet"), which count toward the section that holds
 * it. Its words and what to do before coming are typed on the page. Under the
 * minutes, the part of the panel for how the session runs (`SessionRuns`),
 * empty for now.
 */
export default function InTheSessionPanel(props: PanelProps<InTheSessionBlock>) {
  const { block, setBlock, readOnly, limits } = props;
  const id = useId();
  return (
    <>
      <PanelPart>
        <MinutesField
          id={`${id}-minutes`}
          blockId={block.id}
          label={IN_THE_SESSION_WORDS.minutes}
          word={IN_THE_SESSION_WORDS.min}
          minutes={block.minutes}
          max={limits.maxBlockMinutes}
          readOnly={readOnly}
          onMinutes={(minutes) => setBlock(block.id, withMinutes(block, minutes))}
        />
        {block.minutes === undefined && <PanelHint>{IN_THE_SESSION_WORDS.noMinutes}</PanelHint>}
      </PanelPart>
      <SessionRuns {...props} />
    </>
  );
}

/**
 * HOW THE SESSION RUNS: the panel's own part under the minutes, for what is
 * switched on or off about the session itself. Nothing is set here yet, so
 * it draws nothing; it is handed everything the panel is.
 */
export function SessionRuns(props: PanelProps<InTheSessionBlock>) {
  void props;
  return null;
}
