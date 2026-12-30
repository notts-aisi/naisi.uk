"use client";

import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { PartBlock } from "@/lib/courses/weekBlocks/model";
import type { Prose } from "@/lib/courses/weekBlocks/prose";
import { minutesOf } from "@/lib/courses/weekBlocks/sections";
import { sectionTimeWords } from "@/lib/courses/weekBlocks/sectionWords";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import LineSlot from "../LineSlot";
import ProseSlot from "../ProseSlot";
import styles from "../weekEditor.module.css";
import type { KindProps } from "./types";

/**
 * A SECTION ON THE EDITOR'S PAGE: its eyebrow ("Section 2 · 30 min": its
 * minutes added up, or the time it was written with, short), its title typed
 * in place, its framing (handed to the store as typed, once it can be
 * typed), then its blocks, each in its frame with the space where a block
 * can be added between two and at the foot (`ctx.renderSectionBlocks`).
 * Drawn with the member page's own classes.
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
        holds={{ lists: true, table: true }}
        readOnly={ctx.readOnly}
      />
      {ctx.renderSectionBlocks(block)}
    </div>
  );
}
