"use client";

import { NearLimit } from "@/components/ui/EditorParts";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import { REFLECT, REFLECTION_PLACEHOLDER } from "@/lib/courses/memberPageWords";
import type { ReflectionBlock } from "@/lib/courses/weekBlocks/model";
import { nearLimit, withQuestionText } from "@/lib/courses/weekEditor/sectionsAndReadings";
import { REFLECTION_WORDS } from "@/lib/courses/weekEditor/words/reflection";
import LineSlot from "../LineSlot";
import { PARTICIPANT_LINES } from "./participant";
import type { KindFields, KindProps } from "./types";

/** Where each of a reflection's own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<ReflectionBlock> = {
  prompts: { place: "page", why: "each question typed in place where a participant reads it; one or two of them is chosen in the panel" },
  minutes: { place: "panel", why: "a whole number in the panel, or none (no key)" },
};

/**
 * A REFLECTION ON THE EDITOR'S PAGE, drawn as the member's stop draws it for
 * a participant with nothing written (`ReflectStop`, in the member page's own
 * classes): "Reflect", each question typed in place where the participant
 * reads it, its box under it drawn and inert, and on the week's first
 * reflection who reads them. How many questions, and its minutes, are set in
 * its panel (`panels/reflection.tsx`). The limit of a question is said only
 * when it is near.
 */
export default function ReflectionKind({ block, ctx }: KindProps<ReflectionBlock>) {
  const max = ctx.limits.reflectionPrompt;
  const readers = block.id === ctx.firstStopId ? PARTICIPANT_LINES.reflections : null;
  return (
    <section className={blockStyles.reflect} aria-label={REFLECT}>
      <p className={blockStyles.reflectLabel} aria-hidden="true">
        {REFLECT}
      </p>
      {block.prompts.map((prompt, index) => (
        <div key={prompt.id} className={blockStyles.prompt}>
          <LineSlot
            value={prompt.text}
            onChange={(text) => ctx.setBlock(block.id, withQuestionText(block, prompt.id, text))}
            label={REFLECTION_WORDS.questionLabel(index + 1)}
            max={max}
            readOnly={ctx.readOnly}
            placeholder={REFLECTION_WORDS.questionPlaceholder}
            className={blockStyles.promptLabel}
            wraps
          />
          {nearLimit(prompt.text, max) && <NearLimit words={REFLECTION_WORDS.upTo(max)} />}
          <div inert>
            <textarea className={blockStyles.box} value="" rows={3} placeholder={REFLECTION_PLACEHOLDER} readOnly aria-label={prompt.text} />
          </div>
          <p className={blockStyles.boxStatus} />
        </div>
      ))}
      {readers && (
        <div className={blockStyles.readers}>
          <p className={blockStyles.readersLine}>{readers.access}</p>
          {readers.readOut && <p className={blockStyles.readersLine}>{readers.readOut}</p>}
        </div>
      )}
    </section>
  );
}
