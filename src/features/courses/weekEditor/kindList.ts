"use client";

import type { ComponentType } from "react";
import type { BlockType } from "@/lib/courses/weekBlocks/model";
import GoFurtherKind from "./kinds/goFurther";
import InTheSessionKind from "./kinds/inTheSession";
import LinkBoxKind from "./kinds/linkBox";
import OtherKind from "./kinds/other";
import OutcomesKind from "./kinds/outcomes";
import ReadingKind from "./kinds/reading";
import ReflectionKind from "./kinds/reflection";
import SectionKind from "./kinds/section";
import TaskKind from "./kinds/task";
import TextKind from "./kinds/text";
import WrittenAnswerKind from "./kinds/writtenAnswer";
import type { KindProps } from "./kinds/types";
import GoFurtherPanel, { HAS_FORM as GO_FURTHER_FORM } from "./panels/goFurther";
import InTheSessionPanel, { HAS_FORM as IN_THE_SESSION_FORM } from "./panels/inTheSession";
import LinkBoxPanel, { HAS_FORM as LINK_BOX_FORM } from "./panels/linkBox";
import OtherPanel, { HAS_FORM as OTHER_FORM } from "./panels/other";
import OutcomesPanel, { HAS_FORM as OUTCOMES_FORM } from "./panels/outcomes";
import ReadingPanel, { HAS_FORM as READING_FORM } from "./panels/reading";
import ReflectionPanel, { HAS_FORM as REFLECTION_FORM } from "./panels/reflection";
import SectionPanel, { HAS_FORM as SECTION_FORM } from "./panels/section";
import TaskPanel, { HAS_FORM as TASK_FORM } from "./panels/task";
import TextPanel, { HAS_FORM as TEXT_FORM } from "./panels/text";
import WrittenAnswerPanel, { HAS_FORM as WRITTEN_ANSWER_FORM } from "./panels/writtenAnswer";
import type { PanelProps } from "./panels/types";

/**
 * THE ONE LIST OF THE KINDS THE EDITOR DRAWS FROM A FILE OF THEIR OWN: for
 * each, the file that draws it on the page (`kinds/<kind>.tsx`), the file of
 * its panel (`panels/<kind>.tsx`), and whether that panel has a form yet
 * (the panel file's own `HAS_FORM`). Every other kind is drawn read only by
 * `kinds/other.tsx` with `panels/other.tsx`.
 *
 * A kind given a form of its own: its two files are replaced and its
 * panel's `HAS_FORM` set true, and nothing here changes. A kind that has no
 * file of its own yet gets one: one line here and its two files.
 *
 * The page draws a block through `editorKindOf` (`EditorBlock.tsx`) and its
 * panel through the same (`Panel.tsx`); what may be added, and every guard
 * that asks which kinds have a form, asks `kindHasForm`.
 */
export type EditorKind = {
  Kind: ComponentType<KindProps<never>>;
  Panel: ComponentType<PanelProps<never>>;
  /** Its panel has a form of its own. */
  hasForm: boolean;
};

export const EDITOR_KINDS: Partial<Record<BlockType, EditorKind>> = {
  part: { Kind: SectionKind, Panel: SectionPanel, hasForm: SECTION_FORM },
  text: { Kind: TextKind, Panel: TextPanel, hasForm: TEXT_FORM },
  source: { Kind: ReadingKind, Panel: ReadingPanel, hasForm: READING_FORM },
  reflection: { Kind: ReflectionKind, Panel: ReflectionPanel, hasForm: REFLECTION_FORM },
  task: { Kind: TaskKind, Panel: TaskPanel, hasForm: TASK_FORM },
  linkBox: { Kind: LinkBoxKind, Panel: LinkBoxPanel, hasForm: LINK_BOX_FORM },
  writtenAnswer: { Kind: WrittenAnswerKind, Panel: WrittenAnswerPanel, hasForm: WRITTEN_ANSWER_FORM },
  outcomes: { Kind: OutcomesKind, Panel: OutcomesPanel, hasForm: OUTCOMES_FORM },
  inTheSession: { Kind: InTheSessionKind, Panel: InTheSessionPanel, hasForm: IN_THE_SESSION_FORM },
  goFurther: { Kind: GoFurtherKind, Panel: GoFurtherPanel, hasForm: GO_FURTHER_FORM },
};

/** Every kind with no file of its own. */
export const OTHER_KIND: EditorKind = { Kind: OtherKind, Panel: OtherPanel, hasForm: OTHER_FORM };

/** How a block of this kind is drawn and set. */
export function editorKindOf(type: BlockType): EditorKind {
  return EDITOR_KINDS[type] ?? OTHER_KIND;
}

/** Whether a kind has a form of its own in the panel. */
export function kindHasForm(type: BlockType): boolean {
  return editorKindOf(type).hasForm;
}
