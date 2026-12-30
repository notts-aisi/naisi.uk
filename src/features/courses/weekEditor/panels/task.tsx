"use client";

import { useId, useState } from "react";
import { ChoiceOfFew, PanelHint, PanelPart } from "@/components/ui/EditorParts";
import { Field, Input } from "@/components/ui/Input";
import Switch from "@/components/ui/Switch";
import { TASK_CLOSES, closesWithAnswer, closesWithLink, type TaskBlock, type TaskCloses } from "@/lib/courses/weekBlocks/model";
import {
  ASKS_NOTHING,
  rememberAsks,
  storedTaskOf,
  taskStopsAsking,
  withNullMinutes,
  withTaskCloses,
  withTaskWords,
  type TaskAsks,
} from "@/lib/courses/weekEditor/tasksAndAnswers";
import { TASK_WORDS } from "@/lib/courses/weekEditor/words/task";
import { MinutesField } from "./reading";
import styles from "./tasksAndAnswers.module.css";
import type { PanelProps } from "./types";
import { WordRangeFields } from "./writtenAnswer";

/**
 * Whether this kind has a form of its own in the panel. The list of kinds
 * (`kindList.ts`) and every guard that asks which kinds have a form read it
 * from here.
 */
export const HAS_FORM = true;

/**
 * THE PANEL FOR A CHOSEN TASK (its title and what to do are typed on the
 * page): its minutes; what closes it, one of four; with a link, the label on
 * its link box and the switch "Google Drive or Docs only"; with a short
 * answer, its question and "Fewest words" and "Most words", either left
 * empty.
 *
 * Closed another way, a part it no longer asks for is emptied (a task keeps
 * none), and comes back as it was if it is asked for again, typed or stored;
 * the switch is left as it is. On a task people have left a link or a short
 * answer in (the page's counts, people never named):
 *  - a line under the choice says the Save asks first once it no longer asks
 *    for what they left (the Save's one question; what they left is kept);
 *  - a line under the label and under the question says, before either is
 *    changed, that what they left stays and sits under the new words.
 *    Nothing is refused and nothing more is stored.
 */
export default function TaskPanel({ block, stored, setBlock, readOnly, counts, limits }: PanelProps<TaskBlock>) {
  const id = useId();
  const before = storedTaskOf(stored, block.id);
  // What each part held, kept aside by block: so a part asked for again comes back.
  const [kept, setKept] = useState<{ blockId: string; asks: TaskAsks } | null>(null);
  const keptNow = rememberAsks(kept?.blockId === block.id ? kept.asks : before ? rememberAsks(ASKS_NOTHING, before) : ASKS_NOTHING, block);
  const set = (next: TaskBlock) => setBlock(block.id, next);
  const close = (closes: TaskCloses) => {
    if (closes === block.closes) return;
    setKept({ blockId: block.id, asks: keptNow });
    set(withTaskCloses(block, closes, keptNow));
  };

  return (
    <>
      <PanelPart>
        <MinutesField
          id={`${id}-minutes`}
          blockId={block.id}
          label={TASK_WORDS.minutes}
          word={TASK_WORDS.min}
          minutes={block.minutes ?? undefined}
          max={limits.maxBlockMinutes}
          readOnly={readOnly}
          onMinutes={(minutes) => set(withNullMinutes(block, minutes))}
        />
      </PanelPart>
      <PanelPart>
        <div className={styles.fields}>
          <ChoiceOfFew<TaskCloses>
            label={TASK_WORDS.closes}
            options={TASK_CLOSES.map((closes) => ({ value: closes, label: TASK_WORDS.closesChoice[closes] }))}
            value={block.closes}
            onChange={close}
            stacked
            disabled={readOnly}
          />
          {counts.answers > 0 && taskStopsAsking(before, block) && <PanelHint>{TASK_WORDS.stopsAsking(counts.answers)}</PanelHint>}
          {closesWithLink(block.closes) && (
            <div className={styles.part}>
              <Field id={`${id}-link`} label={TASK_WORDS.linkLabel}>
                <Input id={`${id}-link`} value={block.linkLabel} maxLength={limits.taskLinkLabel} readOnly={readOnly} onChange={(event) => set({ ...block, linkLabel: event.target.value })} />
              </Field>
              {counts.answers > 0 && <PanelHint>{TASK_WORDS.labelReworded(counts.answers)}</PanelHint>}
              <Switch id={`${id}-drive`} checked={block.driveOnly} label={TASK_WORDS.driveOnly} disabled={readOnly} onChange={(driveOnly) => set({ ...block, driveOnly })} />
            </div>
          )}
          {closesWithAnswer(block.closes) && (
            <div className={styles.part}>
              <Field id={`${id}-question`} label={TASK_WORDS.question}>
                <Input id={`${id}-question`} value={block.question} maxLength={limits.taskQuestion} readOnly={readOnly} onChange={(event) => set({ ...block, question: event.target.value })} />
              </Field>
              {counts.answers > 0 && <PanelHint>{TASK_WORDS.questionReworded(counts.answers)}</PanelHint>}
              <WordRangeFields
                id={`${id}-words`}
                blockId={block.id}
                fewest={block.answerFewest ?? null}
                most={block.answerWords}
                cap={limits.maxTaskAnswerWords}
                readOnly={readOnly}
                onRange={(fewest, most) => set(withTaskWords(block, fewest, most))}
              />
            </div>
          )}
        </div>
      </PanelPart>
    </>
  );
}
