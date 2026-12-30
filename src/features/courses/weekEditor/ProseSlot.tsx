"use client";

import Prose from "@/features/courses/weekBlocks/Prose";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { Prose as ProseData } from "@/lib/courses/weekBlocks/prose";

/**
 * WORDS WITH MARKS, WHERE THEY STAND: a text's words, a section's framing.
 * In this step it draws them read only, through the member page's own
 * renderer (`Prose`) with the member page's classes, so they read exactly as
 * a participant reads them. The step that makes words typeable in place
 * makes this component typeable, and no caller changes.
 *
 * Props:
 *  - `value`: the words as stored (`Prose`); `onChange(next)` hands back the
 *    words as typed (never called while it only draws).
 *  - `label`: its name to assistive technology.
 *  - `holds`: what the field may hold beyond paragraphs and marks: `lists`,
 *    `table`.
 *  - `readOnly`: somebody else holds the week.
 *  - `className`: the class of the words' box, the member page's `body` when
 *    none is given (`lede` for Why this week).
 */
export default function ProseSlot({
  value,
  className,
}: {
  value: ProseData;
  onChange?: (next: ProseData) => void;
  label: string;
  holds?: { lists?: boolean; table?: boolean };
  readOnly?: boolean;
  className?: string;
}) {
  return (
    <Prose
      prose={value}
      className={className ?? blockStyles.body}
      listClassName={blockStyles.list}
      linkClassName={blockStyles.inlineLink}
      tableClassName={blockStyles.table}
      codeClassName={blockStyles.code}
    />
  );
}
