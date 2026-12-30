"use client";

import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { PartBlock } from "@/lib/courses/weekBlocks/model";
import type { Prose } from "@/lib/courses/weekBlocks/prose";
import { minutesOf } from "@/lib/courses/weekBlocks/sections";
import { sectionTimeWords } from "@/lib/courses/weekBlocks/sectionWords";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { SECTION_WORDS } from "@/lib/courses/weekEditor/words/section";
import LineSlot from "../LineSlot";
import ProseSlot from "../ProseSlot";
import styles from "../weekEditor.module.css";
import type { KindFields, KindProps } from "./types";

/** Where each of a section's own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<PartBlock> = {
  title: { place: "page", why: "typed in place over the section, in the heading's own type" },
  time: { place: "worked out", why: "the server writes it from its blocks' minutes at each Save: nobody types a section's total" },
  framing: { place: "not in cut 1", why: "its opening words, drawn under the title through the one slot for words with marks, which only draws them until it can be typed" },
  blocks: { place: "page", why: "what is in it, drawn in place: each block is added, moved and set on the page and in its own panel" },
  due: { place: "panel", why: "chosen once, in the section's panel or This week's, through the one function that sets it" },
};

/**
 * A SECTION ON THE EDITOR'S PAGE: its eyebrow ("Section 2 · 30 min": its
 * minutes added up, or the time it was written with, short), its title typed
 * in place, its opening words (drawn through the words slot, and handed to the
 * store as typed once that slot can be typed), then its blocks, each in its frame with the space where a block
 * can be added between two and at the foot (`ctx.renderSectionBlocks`).
 * Drawn with the member page's own classes. Its minutes and its Due are in
 * its panel (`panels/section.tsx`); its title is never checked against what
 * is in it.
 */
export default function SectionKind({ block, ctx, sectionNumber = null }: KindProps<PartBlock>) {
  const n = sectionNumber ?? 0;
  const time = sectionTimeWords({ minutes: minutesOf(block), time: block.time });
  return (
    <div className={styles.section}>
      <p className={blockStyles.partEyebrow}>
        <span className={blockStyles.partNumber}>{EDITOR_WORDS.sectionEyebrow(n, time)}</span>
      </p>
      <h3 className={blockStyles.partTitle}>
        <LineSlot
          value={block.title}
          onChange={(title) => ctx.setBlock(block.id, { ...block, title })}
          label={EDITOR_WORDS.sectionTitleLabel(n)}
          max={ctx.sectionTitleMax}
          readOnly={ctx.readOnly}
        />
      </h3>
      <ProseSlot
        value={block.framing}
        onChange={(framing: Prose) => ctx.setBlock(block.id, { ...block, framing })}
        label={EDITOR_WORDS.framingLabel(n)}
        max={ctx.limits.proseChars}
        placeholder={SECTION_WORDS.framingPlaceholder}
        holds={{ lists: true, table: true }}
        readOnly={ctx.readOnly}
      />
      {ctx.renderSectionBlocks(block)}
    </div>
  );
}
