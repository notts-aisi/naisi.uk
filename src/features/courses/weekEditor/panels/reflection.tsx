"use client";

import { useId } from "react";
import { ChoiceOfFew, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import type { ReflectionBlock } from "@/lib/courses/weekBlocks/model";
import { storedReflectionOf, withMinutes, withQuestionCount } from "@/lib/courses/weekEditor/sectionsAndReadings";
import { REFLECTION_WORDS } from "@/lib/courses/weekEditor/words/reflection";
import { MinutesField } from "./reading";
import type { PanelProps } from "./types";

/**
 * Whether this kind has a form of its own in the panel. The list of kinds
 * (`kindList.ts`) and every guard that asks which kinds have a form read it
 * from here.
 */
export const HAS_FORM = true;

/**
 * THE PANEL FOR A CHOSEN REFLECTION: one question or two (its questions are
 * typed on the page), and its minutes. Two to one takes the second question
 * out, and nothing is asked here: the Save asks first when anybody wrote
 * there, and keeps what they wrote. One to two brings back the second
 * question as stored, when there was one, and otherwise adds an empty
 * question with a new id; the first, and what people wrote to it, are
 * untouched.
 */
export default function ReflectionPanel({ block, stored, setBlock, readOnly, limits }: PanelProps<ReflectionBlock>) {
  const id = useId();
  return (
    <>
      <PanelPart>
        <ChoiceOfFew<"one" | "two">
          label={REFLECTION_WORDS.questions}
          options={[
            { value: "one", label: REFLECTION_WORDS.one },
            { value: "two", label: REFLECTION_WORDS.two },
          ]}
          value={block.prompts.length >= 2 ? "two" : "one"}
          onChange={(count) => setBlock(block.id, withQuestionCount(block, count === "two" ? 2 : 1, storedReflectionOf(stored, block.id)))}
          disabled={readOnly}
        />
        <PanelHint>{REFLECTION_WORDS.twoIsMost}</PanelHint>
      </PanelPart>
      <PanelPart>
        <MinutesField
          id={`${id}-minutes`}
          blockId={block.id}
          label={REFLECTION_WORDS.minutes}
          word={REFLECTION_WORDS.min}
          minutes={block.minutes}
          max={limits.maxBlockMinutes}
          readOnly={readOnly}
          onMinutes={(minutes) => setBlock(block.id, withMinutes(block, minutes))}
        />
      </PanelPart>
    </>
  );
}
