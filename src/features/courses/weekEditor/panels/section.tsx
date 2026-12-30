"use client";

import { ChoiceOfFew, PanelHint, PanelPart, SetElsewhere } from "@/components/ui/EditorParts";
import { WHENS, type PartBlock, type WeekBlock, type When } from "@/lib/courses/weekBlocks/model";
import type { BlockCounts } from "@/lib/courses/weekEdit/counts";
import { sectionMinutesWords } from "@/lib/courses/weekEditor/outline";
import { holdsWrittenAnswer, sectionDueOf, sentInSection, withSectionDue } from "@/lib/courses/weekEditor/sectionsAndReadings";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { SECTION_WORDS } from "@/lib/courses/weekEditor/words/section";
import styles from "./forms.module.css";
import type { PanelProps } from "./types";

/**
 * Whether this kind has a form of its own in the panel. The list of kinds
 * (`kindList.ts`) and every guard that asks which kinds have a form read it
 * from here.
 */
export const HAS_FORM = true;

/**
 * ONE SECTION'S DUE, as its own panel and This week's panel both draw it:
 * the board's three choices, nothing chosen until somebody chooses (with one
 * quiet line saying what the page works out now), and under a section that
 * holds a written answer the line saying the answer takes it. Choosing sets
 * the section's Due through the one function that sets it
 * (`withSectionDue`). Once anybody has sent a written answer in the section,
 * the choice is words and a lock instead: the Save would refuse a change
 * anyway, and the page never offers one.
 */
export function SectionDue({
  part,
  label,
  setBlock,
  countsOf,
  readOnly,
}: {
  part: PartBlock;
  /** "Due" on the section's own panel; "1. title" on This week's. */
  label: string;
  setBlock: (id: string, next: WeekBlock) => void;
  countsOf: (blockId: string) => BlockCounts;
  readOnly: boolean;
}) {
  const { chosen, now, followsAnswer } = sectionDueOf(part);
  const sent = sentInSection(part, countsOf);
  if (sent > 0) {
    return <SetElsewhere label={label} value={SECTION_WORDS.dueChoice[chosen ?? now]} reason={SECTION_WORDS.lockedSent(sent)} />;
  }
  return (
    <div className={styles.due}>
      <ChoiceOfFew<When | "">
        label={label}
        options={WHENS.map((when) => ({ value: when, label: SECTION_WORDS.dueChoice[when] }))}
        value={chosen ?? ""}
        onChange={(when) => {
          if (when !== "") setBlock(part.id, withSectionDue(part, when));
        }}
        disabled={readOnly}
      />
      {chosen === null && <PanelHint>{SECTION_WORDS.notChosen(now, followsAnswer)}</PanelHint>}
      {holdsWrittenAnswer(part) && <PanelHint>{SECTION_WORDS.answerTakesIt}</PanelHint>}
    </div>
  );
}

/**
 * THE PANEL FOR A CHOSEN SECTION (its head, its title and "Section", is the
 * panel's own): its minutes, added up from its blocks as the rail says them
 * (nobody types a section's total), and when it is due. Its title and its
 * opening words are typed on the page; nothing else is set here.
 */
export default function SectionPanel({ block, setBlock, countsOf, readOnly }: PanelProps<PartBlock>) {
  return (
    <>
      <PanelPart title={SECTION_WORDS.minutes}>
        <p className={styles.value}>{sectionMinutesWords(block) ?? EDITOR_WORDS.noMinutesYet}</p>
        <PanelHint>{SECTION_WORDS.addedUp}</PanelHint>
      </PanelPart>
      <PanelPart>
        <SectionDue part={block} label={SECTION_WORDS.due} setBlock={setBlock} countsOf={countsOf} readOnly={readOnly} />
      </PanelPart>
    </>
  );
}
