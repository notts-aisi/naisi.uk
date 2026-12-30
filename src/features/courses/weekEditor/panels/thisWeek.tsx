"use client";

import { PanelHead, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import { partsOf } from "@/lib/courses/weekBlocks/model";
import { weekMinutesWords } from "@/lib/courses/weekEditor/outline";
import { THIS_WEEK_WORDS } from "@/lib/courses/weekEditor/words/section";
import styles from "./forms.module.css";
import { SectionDue } from "./section";
import type { ThisWeekPanelProps } from "./types";

/** Whether This week's panel has a form of its own: the step that gave it one set it true here, in this file alone. */
export const HAS_FORM = true;

/**
 * THE PANEL WITH THIS WEEK CHOSEN. This week writes itself from the
 * sections, so the one thing chosen here is when each section is due: the
 * same field as the section's own panel sets, through the same function
 * (`SectionDue`, `withSectionDue`), each named by its number and title. Then
 * the week's minutes in all, added up from the sections as the panel at rest
 * says them.
 */
export default function ThisWeekPanel({ blocks, setBlock, countsOf, readOnly }: ThisWeekPanelProps) {
  const sections = partsOf(blocks);
  return (
    <>
      <PanelHead title={THIS_WEEK_WORDS.title} kindName="" />
      <PanelPart>
        <PanelHint>{THIS_WEEK_WORDS.writesItself}</PanelHint>
      </PanelPart>
      {sections.length > 0 && (
        <PanelPart title={THIS_WEEK_WORDS.due}>
          <div className={styles.dues}>
            {sections.map((part, index) => (
              <SectionDue
                key={part.id}
                part={part}
                label={THIS_WEEK_WORDS.sectionLabel(index + 1, part.title)}
                setBlock={setBlock}
                countsOf={countsOf}
                readOnly={readOnly}
              />
            ))}
          </div>
        </PanelPart>
      )}
      <PanelPart>
        <div className={styles.inAll}>
          <p className={styles.inAllWords}>{THIS_WEEK_WORDS.inAll}</p>
          <p className={styles.value}>{weekMinutesWords(blocks)}</p>
        </div>
      </PanelPart>
    </>
  );
}
