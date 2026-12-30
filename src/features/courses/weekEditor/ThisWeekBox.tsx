"use client";

import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import { THIS_WEEK } from "@/lib/courses/memberPageWords";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { sectionListLineWords, sectionTimeWords } from "@/lib/courses/weekBlocks/sectionWords";
import { thisWeekRows } from "@/lib/courses/weekBlocks/thisWeekRows";
import { DUE_CHOICE } from "@/lib/courses/weekEdit/pageWords";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import styles from "./weekEditor.module.css";

/**
 * THIS WEEK, WORKED OUT FROM THE SECTIONS, as the member's page draws it for
 * a week in sections: one row a section (and a case study at the week's
 * top), with its number, its title, its time and when it is due. Worked out
 * by the one reader every page asks (`thisWeekRows`), from the week as typed,
 * so it follows a section's new title at once; never typed. Drawn only for a
 * week in sections: a week with a This week of its author's own draws that
 * one as a block of its own.
 */
export const THIS_WEEK_ID = "editor-this-week";

export default function ThisWeekBox({ blocks }: { blocks: readonly WeekBlock[] }) {
  const read = thisWeekRows(blocks);
  if (read.shape !== "sections") return null;
  return (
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
                  ) : (
                    <span className={`${blockStyles.taskMeta} ${styles.missing}`}>{EDITOR_WORDS.noMinutesYet}</span>
                  )}
                </span>
                <span className={styles.thisWeekWhen}>{DUE_CHOICE[row.when]}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
