"use client";

import Prose, { Runs } from "@/features/courses/weekBlocks/Prose";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { Prose as ProseData, Run } from "@/lib/courses/weekBlocks/prose";

/**
 * WORDS WITH MARKS, WHERE THEY STAND: a text's words, a section's framing, a
 * reading's note. In this step it draws them read only, through the member
 * page's own renderer (`Prose`, or `Runs` for one line) with the member
 * page's classes, so they read exactly as a participant reads them. The step
 * that makes words typeable in place makes this component typeable, and no
 * caller changes: every caller already hands it the words, the way to hand
 * back what is typed, and whether anything can be typed.
 *
 * Props:
 *  - `value` and `onChange(next)`: the words as the store holds them, and
 *    the way to hand back the words as typed (the store's `setBlock`; never
 *    called while it only draws). With `line`, one line of `Run`s (a
 *    reading's note); without, `Prose` (paragraphs, lists, a table).
 *  - `label`: its name to assistive technology.
 *  - `readOnly`: somebody else holds the week, or a Save is on its way.
 *  - `max`: the most it holds, in characters, from the limits the reader of
 *    weeks keeps (none: the week's own limit alone).
 *  - `placeholder`: what to write, when nothing is.
 *  - `holds`: what the field may hold beyond paragraphs and marks: `lists`,
 *    `table` (never with `line`).
 *  - `className`: the class of the words' box, the member page's `body`
 *    when none is given (`lede` for Why this week).
 *
 * With nothing written it draws nothing here, as the member's page draws
 * nothing for no words.
 */
export default function ProseSlot(
  props: {
    label: string;
    readOnly: boolean;
    max?: number;
    placeholder?: string;
    className?: string;
  } & (
    | { line?: false; value: ProseData; onChange: (next: ProseData) => void; holds?: { lists?: boolean; table?: boolean } }
    | { line: true; value: Run[]; onChange: (next: Run[]) => void; holds?: never }
  ),
) {
  if (props.value.length === 0) return null;
  if (props.line) {
    return (
      <span className={props.className}>
        <Runs runs={props.value} linkClassName={blockStyles.inlineLink} />
      </span>
    );
  }
  return (
    <Prose
      prose={props.value}
      className={props.className ?? blockStyles.body}
      listClassName={blockStyles.list}
      linkClassName={blockStyles.inlineLink}
      tableClassName={blockStyles.table}
      codeClassName={blockStyles.code}
    />
  );
}
