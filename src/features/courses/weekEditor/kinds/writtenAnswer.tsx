"use client";

import Button from "@/components/ui/Button";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import own from "@/features/courses/weekBlocks/writtenAnswer.module.css";
import type { WrittenAnswerBlock } from "@/lib/courses/weekBlocks/model";
import type { Prose } from "@/lib/courses/weekBlocks/prose";
import { answerDueOf } from "@/lib/courses/weekEditor/tasksAndAnswers";
import { SEND_MY_ANSWER, answerReadersWords, othersReadWords } from "@/lib/courses/weekWork/words";
import { WRITTEN_ANSWER_WORDS } from "@/lib/courses/weekEditor/words/writtenAnswer";
import { WRITTEN_ANSWER, YOUR_ANSWER, dueLineWords, rangeLineWords, readersFeedbackWords, wordCountAgainstWords } from "@/lib/courses/writtenAnswerWords";
import ProseSlot from "../ProseSlot";
import type { KindFields, KindProps } from "./types";

/** Where each of a written answer's own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<WrittenAnswerBlock> = {
  prompt: { place: "page", why: "the question, typed in place where a participant reads it through the one slot for words with marks" },
  boxes: { place: "panel", why: "one box or labelled boxes, chosen in the panel, where the boxes are a list: each label and line, moved, added, taken out" },
  guidance: { place: "page", why: "what a strong answer does, typed in place under the question through the one slot for words with marks" },
  words: { place: "panel", why: "Fewest words and Most words in the panel, either left empty, with one box only" },
  due: { place: "panel", why: "its own choice of three in the panel; inside a section with a Due of its own it takes the section's, shown as words" },
  minutes: { place: "panel", why: "a whole number in the panel, or none (no key)" },
  countsForCertificate: { place: "not settable yet", why: "whether it counts towards the course’s certificate: no switch sets it yet, so it is never stored and nothing reads as counting" },
};

/** Who reads a written answer, for a participant whose group's facilitators are not named yet. */
const READERS: { kind: "facilitators"; names: string[] } = { kind: "facilitators", names: [] };

/**
 * THE WRITTEN ANSWER ON THE EDITOR'S PAGE, drawn as the member's card draws
 * it for a participant with nothing written (`WrittenAnswerCard`, in the
 * member page's own classes, on a course that takes its own applications,
 * which is every course the editor opens): "Written answer", its question
 * and what a strong answer does, each typed in place through the words slot,
 * and the range said once under them; then, drawn and inert, "Your answer"
 * (one box, or a box per label), the count against the range, when it is
 * due (its section's Due where its section has one, as its panel says, even
 * before a Save writes it onto the answer, in the participant's own words
 * for it with the course's time for the day before, said of "the session":
 * "Due by noon the day before the session."), "Send my answer" and who reads
 * it. How people answer, the boxes, the range, its Due and its minutes are
 * set in its panel (`panels/writtenAnswer.tsx`); nothing in the drawn boxes
 * can be typed, saved or sent.
 */
export default function WrittenAnswerKind({ block, ctx }: KindProps<WrittenAnswerBlock>) {
  const rangeLine = rangeLineWords(block.words);
  return (
    <section className={own.card} aria-label={WRITTEN_ANSWER}>
      <p className={own.eyebrow}>{WRITTEN_ANSWER}</p>
      <ProseSlot
        value={block.prompt}
        onChange={(prompt: Prose) => ctx.setBlock(block.id, { ...block, prompt })}
        label={WRITTEN_ANSWER_WORDS.questionLabel}
        max={ctx.limits.proseChars}
        placeholder={WRITTEN_ANSWER_WORDS.questionPlaceholder}
        holds={{ lists: true }}
        readOnly={ctx.readOnly}
        className={own.prompt}
      />
      <ProseSlot
        value={block.guidance}
        onChange={(guidance: Prose) => ctx.setBlock(block.id, { ...block, guidance })}
        label={WRITTEN_ANSWER_WORDS.guidanceLabel}
        max={ctx.limits.proseChars}
        placeholder={WRITTEN_ANSWER_WORDS.guidancePlaceholder}
        holds={{ lists: true }}
        readOnly={ctx.readOnly}
        className={blockStyles.body}
      />
      {rangeLine && <p className={own.range}>{rangeLine}</p>}
      <div inert className={own.form}>
        {block.boxes.length > 0 ? (
          <fieldset className={own.boxes}>
            <legend className={own.label}>{YOUR_ANSWER}</legend>
            {block.boxes.map((box) => (
              <div key={box.id} className={own.boxRow}>
                <p className={own.boxLabel}>{box.label}</p>
                {box.hint && <p className={own.boxHint}>{box.hint}</p>}
                <textarea className={`${blockStyles.box} ${own.answerBox}`} value="" rows={3} readOnly aria-label={box.label} />
              </div>
            ))}
          </fieldset>
        ) : (
          <div>
            <p className={own.label}>{YOUR_ANSWER}</p>
            <textarea className={`${blockStyles.box} ${own.answerBox}`} value="" rows={8} readOnly aria-label={YOUR_ANSWER} />
          </div>
        )}
        <div className={own.countRow}>
          <p className={blockStyles.boxStatus} />
          <p className={own.count}>{wordCountAgainstWords(0, block.words)}</p>
        </div>
        <p className={own.line}>
          {dueLineWords(answerDueOf(ctx.blocks, block).due, null, { todayKey: "", dayBeforeTime: ctx.dayBeforeTime, first: false, staff: true })} {readersFeedbackWords(READERS)}
        </p>
        <div className={own.sendBlock}>
          <div className={own.sendRow}>
            <Button type="button">{SEND_MY_ANSWER}</Button>
          </div>
        </div>
        <div className={own.readers}>
          <p className={blockStyles.readersLine}>{answerReadersWords(READERS, null)}</p>
          <p className={blockStyles.readersLine}>{othersReadWords(READERS)}</p>
        </div>
      </div>
    </section>
  );
}
