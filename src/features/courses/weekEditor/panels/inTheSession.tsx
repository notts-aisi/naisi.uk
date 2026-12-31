"use client";

import { useId } from "react";
import { PanelHint, PanelPart } from "@/components/ui/EditorParts";
import Switch from "@/components/ui/Switch";
import { sessionSwitches, withSwitchesSet } from "@/lib/courses/pairs/model";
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
 * minutes, the part of the panel for how the session runs (`SessionRuns`):
 * whether people work in pairs, and whether each pair needs a laptop.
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
 * HOW THE SESSION RUNS: the panel's own part under the minutes. "People work
 * in pairs this week", and, only while it is on, "Bring a laptop" (a laptop is
 * asked only of a session in pairs). Each shows what the week does now, read
 * by the one reader the pairs page reads (`sessionSwitches`, which
 * `pairsAskOf` asks): on a block nobody has switched, what its words before
 * you come say, with a quiet line saying so. Changing either stores BOTH
 * (`withSwitchesSet`, which a paste's marks set through too), so from then on
 * the block's switches decide and its words never do; turning pairs off keeps
 * the laptop switch where it was, for turning them back on.
 * Nothing is saved by a switch: the editor's Save stores the week, and asks
 * its one question where people paired would stop being shown their pair.
 */
export function SessionRuns({ block, setBlock, readOnly }: PanelProps<InTheSessionBlock>) {
  const id = useId();
  const now = sessionSwitches(block);
  const set = (change: { pairs?: boolean; laptop?: boolean }) => setBlock(block.id, withSwitchesSet(block, change));
  return (
    <PanelPart>
      <Switch
        id={`${id}-pairs`}
        checked={now.pairs}
        label={IN_THE_SESSION_WORDS.pairs}
        description={IN_THE_SESSION_WORDS.pairsHint}
        disabled={readOnly}
        onChange={(pairs) => set({ pairs })}
      />
      {now.pairs && (
        <Switch
          id={`${id}-laptop`}
          checked={now.laptop}
          label={IN_THE_SESSION_WORDS.laptop}
          description={IN_THE_SESSION_WORDS.laptopHint}
          disabled={readOnly}
          onChange={(laptop) => set({ laptop })}
        />
      )}
      {!now.switched && <PanelHint>{IN_THE_SESSION_WORDS.byWords}</PanelHint>}
    </PanelPart>
  );
}
