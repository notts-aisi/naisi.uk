"use client";

import { RailRow } from "@/components/ui/EditorParts";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { railOf, weekMinutesWords } from "@/lib/courses/weekEditor/outline";
import { THIS_WEEK } from "@/lib/courses/weekEditor/store";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import BlockHandle from "./BlockHandle";
import RailFoot from "./RailFoot";
import styles from "./weekEditor.module.css";

/**
 * WHAT IS IN THE WEEK, down the left: the week's number and its minutes,
 * This week, Why this week, After this week you can, then each section with
 * its minutes or "No minutes yet", and under it each block's kind and its
 * title or first words (or what it still lacks). A row chooses its block (This
 * week's row chooses This week, or the author's own This week where a week
 * has one) and brings it into view; the chosen one is marked. Worked out
 * from the week as typed (`railOf`). Its foot is a file of its own.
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
  return (
    <nav className={styles.rail} aria-label={EDITOR_WORDS.railLabel(weekNumber)}>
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
              return (
                <RailRow
                  key={row.blockId}
                  shape="section"
                  title={EDITOR_WORDS.sectionRow(row.number, row.title)}
                  end={row.minutes}
                  missing={row.minutes === null ? EDITOR_WORDS.noMinutesYet : null}
                  current={selected === row.blockId}
                  handle={<BlockHandle blockId={row.blockId} label={EDITOR_WORDS.frameLabel("Section", row.title)} readOnly={readOnly} />}
                  onSelect={() => onPick(row.blockId)}
                />
              );
            case "block":
              return (
                <RailRow
                  key={row.blockId}
                  shape="block"
                  kindName={row.kindName}
                  title={row.title}
                  missing={row.missing}
                  current={selected === row.blockId}
                  onSelect={() => onPick(row.blockId)}
                />
              );
          }
        })}
      </div>
      <div className={styles.railFoot}>
        <RailFoot blocks={blocks} replaceBlocks={replaceBlocks} select={onPick} readOnly={readOnly} />
      </div>
    </nav>
  );
}
