"use client";

import type { ComponentType } from "react";
import { PanelHead } from "@/components/ui/EditorParts";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { BlockCounts } from "@/lib/courses/weekEdit/counts";
import type { ReadingChoice } from "@/lib/courses/weekEdit/model";
import { blockById, kindOf, titleOf } from "@/lib/courses/weekEditor/outline";
import { THIS_WEEK } from "@/lib/courses/weekEditor/store";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { editorKindOf } from "./kindList";
import type { WeekBlockLimits } from "./kinds/types";
import RestingPanel from "./panels/resting";
import ThisWeekPanel from "./panels/thisWeek";
import type { PanelProps } from "./panels/types";
import type { ToolProps } from "./tools";
import styles from "./weekEditor.module.css";

/**
 * THE PANEL BESIDE THE WEEK: it shows one thing, each from a file of its
 * own. With a block chosen: its head (its title or first words, and its
 * kind) and that kind's own panel (`kindList.ts`). With This week chosen:
 * `panels/thisWeek.tsx`. With nothing chosen: `panels/resting.tsx`. This
 * file only chooses which, and hands each what it needs.
 */

/** The section a block is, or sits in, by its number among the week's sections; null at the week's top. */
function sectionNumberOf(blocks: readonly WeekBlock[], id: string): number | null {
  let number = 0;
  for (const block of blocks) {
    if (block.type !== "part") continue;
    number += 1;
    if (block.id === id || block.blocks.some((child) => child.id === id)) return number;
  }
  return null;
}

export default function Panel({
  blocks,
  stored,
  selected,
  setBlock,
  replaceBlocks,
  select,
  readOnly,
  countsOf,
  readings,
  chooseReading,
  ids,
  limits,
  tools,
}: {
  blocks: readonly WeekBlock[];
  stored: readonly WeekBlock[];
  selected: string | null;
  setBlock: (id: string, next: WeekBlock) => void;
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  select: (id: string) => void;
  readOnly: boolean;
  countsOf: (blockId: string) => BlockCounts;
  readings: Readonly<Record<string, ReadingChoice>>;
  chooseReading: (id: string, choice: ReadingChoice | null) => void;
  ids: { runId: string; weekId: string; weekNumber: number };
  limits: WeekBlockLimits;
  /** What the panel at rest is handed: what the top bar's tools are. */
  tools: ToolProps;
}) {
  const block = blockById(blocks, selected);
  const shown = () => {
    if (block) {
      const KindPanel = editorKindOf(block.type).Panel as ComponentType<PanelProps>;
      return (
        <>
          <PanelHead title={titleOf(block)} kindName={kindOf(block.type)} />
          <KindPanel
            block={block}
            blocks={blocks}
            stored={stored}
            setBlock={setBlock}
            replaceBlocks={replaceBlocks}
            select={select}
            readOnly={readOnly}
            counts={countsOf(block.id)}
            countsOf={countsOf}
            readings={readings}
            chooseReading={chooseReading}
            sectionNumber={sectionNumberOf(blocks, block.id)}
            ids={ids}
            limits={limits}
          />
        </>
      );
    }
    if (selected === THIS_WEEK) {
      return (
        <ThisWeekPanel
          blocks={blocks}
          stored={stored}
          setBlock={setBlock}
          replaceBlocks={replaceBlocks}
          select={select}
          readOnly={readOnly}
          countsOf={countsOf}
          readings={readings}
          chooseReading={chooseReading}
          ids={ids}
          limits={limits}
        />
      );
    }
    return <RestingPanel {...tools} />;
  };
  return (
    <aside className={styles.panel} aria-label={EDITOR_WORDS.panelLabel}>
      {shown()}
    </aside>
  );
}
