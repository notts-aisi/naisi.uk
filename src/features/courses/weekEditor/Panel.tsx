"use client";

import type { ComponentType } from "react";
import { PanelHead, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import type { BlockType, WeekBlock } from "@/lib/courses/weekBlocks/model";
import { blockById, kindOf, titleOf, weekMinutesWords } from "@/lib/courses/weekEditor/outline";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import LinkBoxPanel from "./panels/linkBox";
import OtherPanel from "./panels/other";
import ReadingPanel from "./panels/reading";
import ReflectionPanel from "./panels/reflection";
import SectionPanel from "./panels/section";
import TaskPanel from "./panels/task";
import TextPanel from "./panels/text";
import WrittenAnswerPanel from "./panels/writtenAnswer";
import type { PanelProps } from "./panels/types";
import styles from "./weekEditor.module.css";

/**
 * THE PANEL BESIDE THE WEEK: it shows one thing. With a block chosen: its
 * head (its title or first words, and its kind) and that kind's own panel
 * (`panels/<kind>.tsx`), nothing else. With nothing chosen: the week's
 * minutes in all, added up from the sections, and how to choose something.
 */
const PANELS: Partial<Record<BlockType, ComponentType<PanelProps<never>>>> = {
  part: SectionPanel,
  text: TextPanel,
  source: ReadingPanel,
  reflection: ReflectionPanel,
  task: TaskPanel,
  linkBox: LinkBoxPanel,
  writtenAnswer: WrittenAnswerPanel,
};

export default function Panel({
  blocks,
  selected,
  setBlock,
  readOnly,
}: {
  blocks: readonly WeekBlock[];
  selected: string | null;
  setBlock: (id: string, next: WeekBlock) => void;
  readOnly: boolean;
}) {
  const block = blockById(blocks, selected);
  if (block) {
    const KindPanel = (PANELS[block.type] ?? OtherPanel) as ComponentType<PanelProps>;
    return (
      <aside className={styles.panel} aria-label={EDITOR_WORDS.panelLabel}>
        <PanelHead title={titleOf(block)} kindName={kindOf(block.type)} />
        <KindPanel block={block} setBlock={setBlock} readOnly={readOnly} />
      </aside>
    );
  }
  return (
    <aside className={styles.panel} aria-label={EDITOR_WORDS.panelLabel}>
      <PanelPart title={EDITOR_WORDS.minutesInAll}>
        <p className={styles.panelValue}>{weekMinutesWords(blocks)}</p>
        <PanelHint>{EDITOR_WORDS.addedUp}</PanelHint>
      </PanelPart>
      <PanelPart>
        <PanelHint>{EDITOR_WORDS.chooseAnything}</PanelHint>
      </PanelPart>
    </aside>
  );
}
