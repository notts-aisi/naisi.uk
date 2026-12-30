"use client";

import { useId, useState } from "react";
import { ChoiceOfFewWithOff } from "@/components/ui/EditorChoice";
import { afterTheDraw, announce } from "@/components/ui/EditorMenu";
import { ChoiceOfFew, FieldWithWord, NearLimit, PanelHint, PanelPart, SetElsewhere } from "@/components/ui/EditorParts";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { Field, Input } from "@/components/ui/Input";
import { WHENS, type WeekBlock, type When, type WrittenAnswerBlock } from "@/lib/courses/weekBlocks/model";
import { SAVE_WORDS } from "@/lib/courses/weekEdit/words";
import { withMinutes } from "@/lib/courses/weekEditor/sectionsAndReadings";
import {
  KEPT_NOTHING,
  answerDueOf,
  boxWithoutLabel,
  fewestOverMost,
  rememberShape,
  shapeOf,
  storedAnswerOf,
  storedBoxTakenOut,
  withAnswerShape,
  withAnswerWords,
  withBoxAdded,
  withBoxChanged,
  withBoxMoved,
  withBoxRemoved,
  wordsShown,
  wordsTyped,
  type AnswerKept,
  type AnswerShape,
} from "@/lib/courses/weekEditor/tasksAndAnswers";
import { NEAR_LIMIT_WITHIN } from "@/lib/courses/weekEditor/words/moves";
import { SECTION_WORDS } from "@/lib/courses/weekEditor/words/section";
import { WORD_RANGE_WORDS, WRITTEN_ANSWER_WORDS } from "@/lib/courses/weekEditor/words/writtenAnswer";
import { MinutesField } from "./reading";
import styles from "./tasksAndAnswers.module.css";
import type { PanelProps } from "./types";

/**
 * Whether this kind has a form of its own in the panel. The list of kinds
 * (`kindList.ts`) and every guard that asks which kinds have a form read it
 * from here.
 */
export const HAS_FORM = true;

/**
 * THE PANEL FOR A CHOSEN WRITTEN ANSWER (its question and what a strong
 * answer does are typed on the page):
 *
 *  - ON AN ANSWER PEOPLE HAVE WRITTEN IN (the page's counts, people never
 *    named), a line at the top, before anything is changed: its question is
 *    typed on the page, and rewording it keeps their words, which then sit
 *    under the new question. Over the labelled boxes, the same for a box's
 *    label. Nothing is refused and nothing more is stored.
 *  - PEOPLE ANSWER IN one box or in labelled boxes. Once anybody has written
 *    in it (the page's counts), the other way is off, with the Save's own
 *    sentence: their words fit the way it was asked, and the Save refuses
 *    the change anyway. Changed back and forth before then, what each way
 *    held comes back (its boxes, its range), typed or stored.
 *  - With one box, "Fewest words" and "Most words", either left empty. With
 *    labelled boxes, no range, and the boxes as a list: each its label and
 *    the line under it, moved up or down, taken out (never the last: one box
 *    is the other choice), and "Add a box" up to the model's most, the count
 *    said when it is near. Each of Add, a move and Remove is said to a screen
 *    reader and leaves the focus in the list (the new box's label; the press
 *    that moved, or the other way once it is off at an end; the label of the
 *    box before the one taken out). A box taken out of an answer people have
 *    written in is asked about at Save, which keeps their words.
 *  - DUE: set on its section where the section has a Due of its own (words
 *    and a lock), otherwise its own choice of three; once anybody has sent
 *    it, words and a lock, as the Save refuses a change.
 *  - Its minutes.
 */
export default function WrittenAnswerPanel({ block, blocks, stored, setBlock, readOnly, counts, limits }: PanelProps<WrittenAnswerBlock>) {
  const id = useId();
  const before = storedAnswerOf(stored, block.id);
  // What each way of answering held, kept aside by block: so switching back brings it back.
  const [kept, setKept] = useState<{ blockId: string; kept: AnswerKept } | null>(null);
  const keptNow = rememberShape(kept?.blockId === block.id ? kept.kept : before ? rememberShape(KEPT_NOTHING, before) : KEPT_NOTHING, block);
  const shape = shapeOf(block);
  const set = (next: WrittenAnswerBlock) => setBlock(block.id, next);
  const reshape = (to: AnswerShape) => {
    if (to === shape) return;
    setKept({ blockId: block.id, kept: keptNow });
    set(withAnswerShape(block, to, keptNow));
  };
  // Anybody written in it, as stored: only the way it was stored stays on.
  const locked = counts.answers > 0 && before !== null;
  const offFor = (value: AnswerShape) => (locked && before !== null && value !== shapeOf(before) ? SAVE_WORDS.answerReshaped(counts.answers) : null);

  return (
    <>
      <PanelPart>
        <div className={styles.fields}>
          {counts.answers > 0 && <PanelHint>{WRITTEN_ANSWER_WORDS.questionReworded(counts.answers)}</PanelHint>}
          <ChoiceOfFewWithOff<AnswerShape>
            label={WRITTEN_ANSWER_WORDS.answerIn}
            options={[
              { value: "one", label: WRITTEN_ANSWER_WORDS.oneBox, off: offFor("one") },
              { value: "boxes", label: WRITTEN_ANSWER_WORDS.labelledBoxes, off: offFor("boxes") },
            ]}
            value={shape}
            onChange={reshape}
            disabled={readOnly}
          />
          {shape === "one" ? (
            <WordRangeFields
              id={`${id}-words`}
              blockId={block.id}
              fewest={block.words?.min ?? null}
              most={block.words?.max ?? null}
              cap={limits.maxAnswerWords}
              readOnly={readOnly}
              onRange={(fewest, most) => set(withAnswerWords(block, fewest, most))}
            />
          ) : (
            <>
              <PanelHint>{WRITTEN_ANSWER_WORDS.noRangeInBoxes}</PanelHint>
              {counts.answers > 0 && <PanelHint>{WRITTEN_ANSWER_WORDS.boxLabelReworded(counts.answers)}</PanelHint>}
              <AnswerBoxes id={`${id}-boxes`} block={block} set={set} readOnly={readOnly} max={limits.maxAnswerBoxes} limits={limits} />
            </>
          )}
          {counts.answers > 0 && storedBoxTakenOut(before, block) && <PanelHint>{WRITTEN_ANSWER_WORDS.boxTakenOut(counts.answers)}</PanelHint>}
        </div>
      </PanelPart>
      <PanelPart>
        <AnswerDue block={block} blocks={blocks} sent={counts.sent} setBlock={setBlock} readOnly={readOnly} />
      </PanelPart>
      <PanelPart>
        <MinutesField
          id={`${id}-minutes`}
          blockId={block.id}
          label={WRITTEN_ANSWER_WORDS.minutes}
          word={WRITTEN_ANSWER_WORDS.min}
          minutes={block.minutes}
          max={limits.maxBlockMinutes}
          readOnly={readOnly}
          onMinutes={(minutes) => set(withMinutes(block, minutes))}
        />
      </PanelPart>
    </>
  );
}

/** The labelled boxes as a list: each its label and the line under it, moved, taken out; and "Add a box". */
function AnswerBoxes({
  id,
  block,
  set,
  readOnly,
  max,
  limits,
}: {
  id: string;
  block: WrittenAnswerBlock;
  set: (next: WrittenAnswerBlock) => void;
  readOnly: boolean;
  max: number;
  limits: PanelProps["limits"];
}) {
  const count = block.boxes.length;
  const full = count >= max;
  const labelId = (boxId: string) => `${id}-${boxId}-label`;
  const moveId = (boxId: string, by: -1 | 1) => `${id}-${boxId}-${by < 0 ? "up" : "down"}`;
  // Once the page has drawn the list again: the focus where the press leaves it, and what changed said.
  const afterwards = (focusId: string, said: string) =>
    afterTheDraw(() => {
      document.getElementById(focusId)?.focus();
      announce(said);
    });
  const add = () => {
    const next = withBoxAdded(block, max);
    if (next === block) return;
    set(next);
    afterwards(labelId(next.boxes[next.boxes.length - 1].id), WRITTEN_ANSWER_WORDS.boxAdded(next.boxes.length));
  };
  const move = (boxId: string, by: -1 | 1) => {
    const next = withBoxMoved(block, boxId, by);
    if (next === block) return;
    const at = next.boxes.findIndex((box) => box.id === boxId);
    // The press stays with its box; one now off at the first or the last place hands the focus to the other way.
    const stillOn = by < 0 ? at > 0 : at < next.boxes.length - 1;
    const other: -1 | 1 = by < 0 ? 1 : -1;
    set(next);
    afterwards(moveId(boxId, stillOn ? by : other), WRITTEN_ANSWER_WORDS.boxMoved(at + 1, next.boxes.length));
  };
  const takeOut = (boxId: string) => {
    const at = block.boxes.findIndex((box) => box.id === boxId);
    const next = withBoxRemoved(block, boxId);
    if (next === block) return;
    // The box before it, or for the first, the box now first: never the last box, so one is always left.
    const near = next.boxes[Math.max(0, at - 1)];
    set(next);
    afterwards(labelId(near.id), WRITTEN_ANSWER_WORDS.boxRemoved(at + 1, next.boxes.length));
  };
  return (
    <>
      <ol className={styles.boxes}>
        {block.boxes.map((box, index) => (
          <li key={box.id}>
            <fieldset className={styles.box}>
              <legend className={styles.boxName}>{WRITTEN_ANSWER_WORDS.box(index + 1)}</legend>
              <Field id={labelId(box.id)} label={WRITTEN_ANSWER_WORDS.boxLabel}>
                <Input
                  id={labelId(box.id)}
                  value={box.label}
                  maxLength={limits.answerBoxLabel}
                  readOnly={readOnly}
                  onChange={(event) => set(withBoxChanged(block, box.id, { label: event.target.value }))}
                />
              </Field>
              <Field id={`${id}-${box.id}-hint`} label={WRITTEN_ANSWER_WORDS.boxHint}>
                <Input
                  id={`${id}-${box.id}-hint`}
                  value={box.hint}
                  maxLength={limits.answerBoxHint}
                  readOnly={readOnly}
                  onChange={(event) => set(withBoxChanged(block, box.id, { hint: event.target.value }))}
                />
              </Field>
              <div className={styles.boxTools}>
                <HydratedUiButton id={moveId(box.id, -1)} type="button" variant="secondary" size="md" disabled={readOnly || index === 0} onClick={() => move(box.id, -1)}>
                  {WRITTEN_ANSWER_WORDS.moveUp}
                </HydratedUiButton>
                <HydratedUiButton id={moveId(box.id, 1)} type="button" variant="secondary" size="md" disabled={readOnly || index === count - 1} onClick={() => move(box.id, 1)}>
                  {WRITTEN_ANSWER_WORDS.moveDown}
                </HydratedUiButton>
                {count > 1 && (
                  <HydratedUiButton type="button" variant="secondary" size="md" disabled={readOnly} onClick={() => takeOut(box.id)}>
                    {WRITTEN_ANSWER_WORDS.remove}
                  </HydratedUiButton>
                )}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      {boxWithoutLabel(block) && <PanelHint>{WRITTEN_ANSWER_WORDS.boxNeedsLabel}</PanelHint>}
      <div className={styles.add}>
        {count >= max - NEAR_LIMIT_WITHIN && <NearLimit words={WRITTEN_ANSWER_WORDS.boxesNear(count, max)} />}
        <HydratedUiButton type="button" variant="secondary" size="md" disabled={readOnly || full} onClick={add}>
          {WRITTEN_ANSWER_WORDS.addBox}
        </HydratedUiButton>
      </div>
    </>
  );
}

/**
 * WHEN A WRITTEN ANSWER IS DUE, in its panel: set on its section, as words
 * and a lock, where the section has a Due of its own; otherwise its own
 * choice of three. Once anybody has sent it, words and a lock: the rule it
 * was sent against stays, and the Save refuses a change anyway.
 */
function AnswerDue({
  block,
  blocks,
  sent,
  setBlock,
  readOnly,
}: {
  block: WrittenAnswerBlock;
  blocks: readonly WeekBlock[];
  sent: number;
  setBlock: (id: string, next: WeekBlock) => void;
  readOnly: boolean;
}) {
  const { setBy, due } = answerDueOf(blocks, block);
  const lock = sent > 0 ? SECTION_WORDS.lockedSent(sent) : null;
  if (setBy === "section") return <SetElsewhere label={WRITTEN_ANSWER_WORDS.due} value={WRITTEN_ANSWER_WORDS.setOnSection(due)} reason={lock} />;
  if (lock) return <SetElsewhere label={WRITTEN_ANSWER_WORDS.due} value={SECTION_WORDS.dueChoice[due]} reason={lock} />;
  return (
    <ChoiceOfFew<When>
      label={WRITTEN_ANSWER_WORDS.due}
      options={WHENS.map((when) => ({ value: when, label: SECTION_WORDS.dueChoice[when] }))}
      value={due}
      onChange={(when) => setBlock(block.id, { ...block, due: when })}
      disabled={readOnly}
    />
  );
}

/**
 * "FEWEST WORDS" AND "MOST WORDS", as a written answer's panel and a task's
 * draw them: each a whole number from 1 to `cap`, or empty for no such end.
 * Anything else typed is not taken: the field keeps what it had and says
 * why. A fewest over the most is taken as typed and said under both (the
 * Save refuses it until it is put right), so lowering the most a digit at a
 * time never sticks. Both lines sit in one status region under the pair,
 * always drawn and named by both fields as their description, so a screen
 * reader hears a refused keystroke and a range the wrong way round.
 */
export function WordRangeFields({
  id,
  blockId,
  fewest,
  most,
  cap,
  readOnly,
  onRange,
}: {
  id: string;
  /** The block the fields set: what they said about the last typing belongs to that block alone. */
  blockId: string;
  fewest: number | null;
  most: number | null;
  cap: number;
  readOnly: boolean;
  onRange: (fewest: number | null, most: number | null) => void;
}) {
  // Which block's fields last refused what was typed: what they say belongs to that block alone.
  const [refused, setRefused] = useState<string | null>(null);
  const saidId = `${id}-said`;
  const typed = (end: "fewest" | "most", text: string) => {
    const read = wordsTyped(text, cap);
    if (read === "refused") {
      setRefused(blockId);
      return;
    }
    setRefused(null);
    if (end === "fewest") onRange(read.words, most);
    else onRange(fewest, read.words);
  };
  return (
    <div className={styles.range}>
      <div className={styles.pair}>
        <FieldWithWord id={`${id}-fewest`} label={WORD_RANGE_WORDS.fewest} word={WORD_RANGE_WORDS.words}>
          <Input
            id={`${id}-fewest`}
            className={styles.number}
            inputMode="numeric"
            value={wordsShown(fewest)}
            readOnly={readOnly}
            aria-describedby={saidId}
            onChange={(event) => typed("fewest", event.target.value)}
          />
        </FieldWithWord>
        <FieldWithWord id={`${id}-most`} label={WORD_RANGE_WORDS.most} word={WORD_RANGE_WORDS.words}>
          <Input
            id={`${id}-most`}
            className={styles.number}
            inputMode="numeric"
            value={wordsShown(most)}
            readOnly={readOnly}
            aria-describedby={saidId}
            onChange={(event) => typed("most", event.target.value)}
          />
        </FieldWithWord>
      </div>
      {/* Always drawn, so a screen reader hears each line the moment it is put in. */}
      <div id={saidId} role="status" className={styles.said}>
        {refused === blockId && <PanelHint>{WORD_RANGE_WORDS.refused(cap)}</PanelHint>}
        {fewestOverMost(fewest, most, cap) && <NearLimit words={WORD_RANGE_WORDS.backwards} />}
      </div>
    </div>
  );
}
