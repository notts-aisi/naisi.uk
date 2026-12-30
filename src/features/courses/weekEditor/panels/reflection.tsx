"use client";

import { useId } from "react";
import { ChoiceOfFew, FieldWithWord, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import { Input } from "@/components/ui/Input";
import type { ReflectionBlock } from "@/lib/courses/weekBlocks/model";
import { minutesShown, minutesTyped, withMinutes, withQuestionCount } from "@/lib/courses/weekEditor/sectionsAndReadings";
import { REFLECTION_WORDS } from "@/lib/courses/weekEditor/words/reflection";
import styles from "./forms.module.css";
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
 * there, and keeps what they wrote. One to two adds an empty question with
 * a new id; the first, and what people wrote to it, are untouched.
 */
export default function ReflectionPanel({ block, setBlock, readOnly, limits }: PanelProps<ReflectionBlock>) {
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
          onChange={(count) => setBlock(block.id, withQuestionCount(block, count === "two" ? 2 : 1))}
          disabled={readOnly}
        />
        <PanelHint>{REFLECTION_WORDS.twoIsMost}</PanelHint>
      </PanelPart>
      <PanelPart>
        <FieldWithWord id={`${id}-minutes`} label={REFLECTION_WORDS.minutes} word={REFLECTION_WORDS.min}>
          <Input
            id={`${id}-minutes`}
            className={styles.minutes}
            inputMode="numeric"
            value={minutesShown(block.minutes)}
            readOnly={readOnly}
            onChange={(event) => setBlock(block.id, withMinutes(block, minutesTyped(event.target.value, limits.maxBlockMinutes)))}
          />
        </FieldWithWord>
      </PanelPart>
    </>
  );
}
