"use client";

import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { PartBlock } from "@/lib/courses/weekBlocks/model";
import { minutesOf } from "@/lib/courses/weekBlocks/sections";
import { sectionTimeWords } from "@/lib/courses/weekBlocks/sectionWords";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import AddLine from "../AddLine";
import LineSlot from "../LineSlot";
import ProseSlot from "../ProseSlot";
import styles from "../weekEditor.module.css";
import type { KindProps } from "./types";

/**
 * A SECTION ON THE EDITOR'S PAGE: its eyebrow ("Section 1 · 45 min": its
 * minutes added up, or the time it was written with, short), its title typed
 * in place, its framing, then each of its blocks with the space between two
 * blocks. Drawn with the member page's own classes.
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
      {block.framing.length > 0 && <ProseSlot value={block.framing} label={EDITOR_WORDS.framingLabel(n)} holds={{ lists: true, table: true }} />}
      {block.blocks.map((child, index) => (
        <div key={child.id}>
          {index > 0 && <AddLine sectionId={block.id} index={index} readOnly={ctx.readOnly} />}
          {ctx.renderBlock(child)}
        </div>
      ))}
    </div>
  );
}
