"use client";

import { BlockFrame } from "@/components/ui/EditorParts";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import { THIS_WEEK, taskWhenWords } from "@/lib/courses/memberPageWords";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { sectionListLineWords, sectionTimeWords } from "@/lib/courses/weekBlocks/sectionWords";
import { thisWeekRows } from "@/lib/courses/weekBlocks/thisWeekRows";
import { THIS_WEEK as THIS_WEEK_CHOSEN } from "@/lib/courses/weekEditor/store";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { chooseIdOf, frameIdOf } from "./kinds/types";
import styles from "./weekEditor.module.css";

/**
 * THIS WEEK, WORKED OUT FROM THE SECTIONS, as the member's page draws it for
 * a week in sections: one row a section (and a case study at the week's
 * top), with its number, its title, its time and when it is due. Worked out
 * by the one reader every page asks (`thisWeekRows`), from the week as typed,
 * so it follows a section's new title at once; never typed. Drawn only for a
 * week in sections: a week with a This week of its author's own draws that
 * one as a block of its own. In a frame of its own, so it can be chosen as a
 * block is: chosen, the panel shows This week's (`panels/thisWeek.tsx`).
 * When each row is due is worded by the participant's own function
 * (`taskWhenWords`, for staff), with the course's time for "the day before"
 * (`dayBeforeTime`): "By noon the day before the session" where it is noon.
 * A section's time is said as the participant's page says it; "No minutes
 * yet" only where its minutes are not known and it was written with no time,
 * never for a section whose blocks are given 0, which shows no time at all.
 */
export const THIS_WEEK_ID = "editor-this-week";

export default function ThisWeekBox({
  blocks,
  dayBeforeTime,
  selected,
  onSelect,
}: {
  blocks: readonly WeekBlock[];
  /** The course's time for work due the day before a session ("12:00"), or null for the end of that day. */
  dayBeforeTime: string | null;
  selected: boolean;
  onSelect: () => void;
}) {
  const read = thisWeekRows(blocks);
  if (read.shape !== "sections") return null;
  return (
    <BlockFrame
      id={frameIdOf(THIS_WEEK_CHOSEN)}
      chooseId={chooseIdOf(THIS_WEEK_CHOSEN)}
      kindName={EDITOR_WORDS.thisWeek}
      label={EDITOR_WORDS.thisWeek}
      chooseLabel={EDITOR_WORDS.chooseLabel(EDITOR_WORDS.thisWeek)}
      selected={selected}
      onSelect={onSelect}
    >
      <section id={THIS_WEEK_ID} className={blockStyles.thisWeek} aria-labelledby={`${THIS_WEEK_ID}-title`}>
        <div className={blockStyles.twHead}>
          <h2 id={`${THIS_WEEK_ID}-title`} className={blockStyles.h2}>
            {THIS_WEEK}
          </h2>
          <p className={styles.writesItself}>{EDITOR_WORDS.writesItselfFromSections}</p>
        </div>
        <ul className={blockStyles.tasks} role="list">
          {read.rows.map((row) => {
            if (row.from.kind !== "section") return null;
            const section = row.from.row;
            const time = sectionTimeWords(section);
            const notKnown = section.minutes === null && !section.time.trim();
            return (
              <li key={row.key} className={blockStyles.sectionItem}>
                <div className={`${blockStyles.sectionRow} ${styles.thisWeekRow}`}>
                  <span className={blockStyles.numberMark} aria-hidden="true">
                    {section.number ?? ""}
                  </span>
                  <span className={blockStyles.taskBody}>
                    <span className={blockStyles.taskWhat}>{section.title}</span>
                    {time ? (
                      <span className={blockStyles.taskMeta}>{sectionListLineWords(time, null)}</span>
                    ) : notKnown ? (
                      <span className={`${blockStyles.taskMeta} ${styles.missing}`}>{EDITOR_WORDS.noMinutesYet}</span>
                    ) : null}
                  </span>
                  <span className={styles.thisWeekWhen}>{taskWhenWords(row.when, null, { first: false, todayKey: "", dayBeforeTime, staff: true })}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </BlockFrame>
  );
}
