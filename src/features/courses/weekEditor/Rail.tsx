"use client";

import { Fragment, type ReactNode } from "react";
import { RailRow } from "@/components/ui/EditorParts";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { railSpotsOf, type RailSpot } from "@/lib/courses/weekEditor/drag";
import { railOf, weekMinutesWords } from "@/lib/courses/weekEditor/outline";
import { THIS_WEEK } from "@/lib/courses/weekEditor/store";
import { DRAG_WORDS } from "@/lib/courses/weekEditor/words/moves";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import BlockHandle from "./BlockHandle";
import RailFoot from "./RailFoot";
import { DragRow, DropSpot, useWeekDrag } from "./WeekDrag";
import styles from "./weekEditor.module.css";

/**
 * WHAT IS IN THE WEEK, down the left: the week's number and its minutes,
 * then everything in the order the page draws it (`railOf`, from the page's
 * own cards): This week worked out first, then each block of the week's top
 * where it stands (Why this week and After this week you can named so), and
 * each section with its minutes or "No minutes yet", and under it each
 * block's kind and its title or first words (or what it still lacks). A row chooses its block (This
 * week's row chooses This week, or the author's own This week where a week
 * has one) and brings it into view; the chosen one is marked. Worked out
 * from the week as typed (`railOf`). Its foot is a file of its own.
 *
 * DRAGGING (`WeekDrag.tsx`): a section by its handle ("Drag section N"), a
 * block by its row with a pointer (a press still chooses it). While something is dragged,
 * its row lifts (a section's with its blocks), and a line shows where it
 * will land, as on the page: each gap of the week is drawn before the row it
 * comes before in the week's order (`railSpotsOf`).
 */
export default function Rail({
  weekNumber,
  blocks,
  selected,
  onPick,
  readOnly,
  replaceBlocks,
}: {
  weekNumber: number;
  blocks: readonly WeekBlock[];
  selected: string | null;
  /** Choose a block, or This week (`THIS_WEEK`), and bring it into view. */
  onPick: (id: string) => void;
  readOnly: boolean;
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
}) {
  const rows = railOf(blocks);
  const dragging = useWeekDrag()?.dragging ?? null;
  const spots = dragging ? railSpotsOf(blocks) : null;
  const spotsAt = (list: readonly RailSpot[] | undefined) => (list ?? []).map((spot, at) => <DropSpot key={at} view="rail" spot={spot} />);
  /** A row that moves when it is dragged, or with what is: lifted while it moves; a block's row dragged by a pointer. */
  const moving = (blockId: string, row: ReactNode, pressed: boolean) => (
    <Fragment key={blockId}>
      {spotsAt(spots?.before.get(blockId))}
      <DragRow blockId={blockId} drags={pressed && !readOnly}>
        {row}
      </DragRow>
    </Fragment>
  );
  return (
    <nav className={styles.rail} aria-label={EDITOR_WORDS.railLabel(weekNumber)} data-drag-view="rail">
      <div className={styles.railHead}>
        <h2 className={styles.railTitle}>{EDITOR_WORDS.weekHead(weekNumber)}</h2>
        <span className={styles.railMinutes}>{weekMinutesWords(blocks)}</span>
      </div>
      <div className={styles.tree}>
        {rows.map((row) => {
          switch (row.kind) {
            case "summary":
              return (
                <RailRow
                  key="this-week"
                  shape="plain"
                  title={EDITOR_WORDS.thisWeek}
                  end={row.writesItself ? EDITOR_WORDS.writesItself : null}
                  current={selected === (row.blockId ?? THIS_WEEK)}
                  onSelect={() => onPick(row.blockId ?? THIS_WEEK)}
                />
              );
            case "top":
              return <RailRow key={row.blockId} shape="plain" title={row.title} current={selected === row.blockId} onSelect={() => onPick(row.blockId)} />;
            case "section":
              return moving(
                row.blockId,
                <RailRow
                  shape="section"
                  title={EDITOR_WORDS.sectionRow(row.number, row.title)}
                  end={row.minutes}
                  missing={row.minutes === null ? EDITOR_WORDS.noMinutesYet : null}
                  current={selected === row.blockId}
                  handle={<BlockHandle blockId={row.blockId} label={DRAG_WORDS.dragSection(row.number)} readOnly={readOnly} where="rail" />}
                  onSelect={() => onPick(row.blockId)}
                />,
                false,
              );
            case "block":
              return moving(
                row.blockId,
                <RailRow
                  shape="block"
                  kindName={row.kindName}
                  title={row.title}
                  missing={row.missing}
                  current={selected === row.blockId}
                  onSelect={() => onPick(row.blockId)}
                />,
                true,
              );
          }
        })}
        {spotsAt(spots?.end)}
      </div>
      <div className={styles.railFoot}>
        <RailFoot blocks={blocks} replaceBlocks={replaceBlocks} select={onPick} readOnly={readOnly} />
      </div>
    </nav>
  );
}
