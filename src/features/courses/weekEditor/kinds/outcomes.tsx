"use client";

import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { OutcomesBlock } from "@/lib/courses/weekBlocks/model";
import { OUTCOMES_WORDS } from "@/lib/courses/weekEditor/words/outcomes";
import LineSlot from "../LineSlot";
import type { KindFields, KindProps } from "./types";

/** Where each of the outcomes' own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<OutcomesBlock> = {
  heading: { place: "page", why: "typed in place where a participant reads it, starting as “After this week you can”" },
  items: {
    place: "page",
    why: "each line typed in place where a participant reads it; lines are added, put in order and taken out in the panel's list",
  },
};

/** The id of the element round one line on the page: what the panel's Add a line hands the focus to. */
export function outcomeLineIdOf(blockId: string, index: number): string {
  return `editor-outcome-${blockId}-${index}`;
}

/**
 * "AFTER THIS WEEK YOU CAN" ON THE EDITOR'S PAGE, drawn as the member's page
 * draws it (the member's own classes): its heading, then its lines as a list
 * with dots, each typed in place where a participant reads it. Adding a
 * line, putting the lines in order and taking one out are the panel's
 * (`panels/outcomes.tsx`). The frame round it says "Also on the public page"
 * where the course's public page draws it.
 */
export default function OutcomesKind({ block, ctx }: KindProps<OutcomesBlock>) {
  const setLine = (index: number, words: string) => ctx.setBlock(block.id, { ...block, items: block.items.map((item, at) => (at === index ? words : item)) });
  return (
    <div className={blockStyles.outcomes}>
      <h3 className={blockStyles.h3}>
        <LineSlot
          value={block.heading}
          onChange={(heading) => ctx.setBlock(block.id, { ...block, heading })}
          label={OUTCOMES_WORDS.headingLabel}
          max={ctx.limits.textHeading}
          readOnly={ctx.readOnly}
          placeholder={OUTCOMES_WORDS.headingPlaceholder}
        />
      </h3>
      <ul className={blockStyles.dots} role="list">
        {block.items.map((item, index) => (
          <li key={index} id={outcomeLineIdOf(block.id, index)}>
            <LineSlot
              value={item}
              onChange={(words) => setLine(index, words)}
              label={OUTCOMES_WORDS.line(index + 1)}
              max={ctx.limits.outcome}
              readOnly={ctx.readOnly}
              placeholder={OUTCOMES_WORDS.linePlaceholder}
              wraps
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
