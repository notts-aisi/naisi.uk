"use client";

import Button from "@/components/ui/Button";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import hand from "@/features/courses/weekBlocks/handIn.module.css";
import { A_FEW_SENTENCES, FINISH_THE_TASK, PASTE_A_LINK, TASK_EYEBROW, addFirstWords, answerRangeLineWords, driveOnlyHintWords } from "@/lib/courses/handIns/words";
import { closesWithAnswer, closesWithLink, type TaskBlock } from "@/lib/courses/weekBlocks/model";
import type { Prose } from "@/lib/courses/weekBlocks/prose";
import { taskWordRange } from "@/lib/courses/weekBlocks/wordRule";
import { TASK_WORDS } from "@/lib/courses/weekEditor/words/task";
import LineSlot from "../LineSlot";
import ProseSlot from "../ProseSlot";
import { PARTICIPANT_LINES } from "./participant";
import type { KindFields, KindProps } from "./types";

/** Where each of a task's own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<TaskBlock> = {
  title: { place: "page", why: "typed in place where a participant reads it, in the task's heading" },
  what: { place: "page", why: "its steps and a link to open, typed in place through the one slot for words with marks" },
  closes: { place: "panel", why: "one of four, the kit's choice in the panel; a part it no longer asks for is emptied" },
  linkLabel: { place: "panel", why: "the words over its link box, typed in the panel while it asks for a link" },
  question: { place: "panel", why: "the question for its short answer, typed in the panel while it asks for one" },
  answerWords: { place: "panel", why: "Most words, a whole number in the panel, or empty for no most (null)" },
  answerFewest: { place: "panel", why: "Fewest words, a whole number in the panel, or empty for no fewest (no key)" },
  driveOnly: { place: "panel", why: "the switch “Google Drive or Docs only” in the panel, beside its link box’s label while it asks for a link; shown on the page under the link box while it is on" },
  minutes: { place: "panel", why: "a whole number in the panel, or none (null)" },
  countsForCertificate: { place: "not settable yet", why: "whether it counts towards the course’s certificate: no switch sets it yet, so it is never stored and nothing reads as counting" },
};

/**
 * A TASK ON THE EDITOR'S PAGE, drawn as the member's card draws it for a
 * participant who has done nothing (`TaskCard`, in the member page's own
 * classes, on a course that takes its own applications, which is every
 * course the editor opens): "Task", its title and what to do, each typed in
 * place where the participant reads them, then what closes it, drawn and
 * inert: the link box with its label ("Paste a link") and the line about
 * Google Drive or Docs while only those are taken, the short answer with its
 * question and its range, "Finish the task" with what to add first, and who
 * reads it. What closes it, the link box's label, whether only Google Drive
 * or Docs is taken, the question and the words are set in its panel
 * (`panels/task.tsx`); nothing in the drawn boxes can be typed, pressed or
 * sent.
 */
export default function TaskKind({ block, ctx }: KindProps<TaskBlock>) {
  const wantsLink = closesWithLink(block.closes);
  const wantsAnswer = closesWithAnswer(block.closes);
  const range = taskWordRange(block);
  return (
    <section className={hand.card} aria-label={block.title || TASK_EYEBROW}>
      <div className={hand.top}>
        <p className={hand.eyebrow}>{TASK_EYEBROW}</p>
        <h4 className={hand.title}>
          <LineSlot
            value={block.title}
            onChange={(title) => ctx.setBlock(block.id, { ...block, title })}
            label={TASK_WORDS.titleLabel}
            max={ctx.limits.taskTitle}
            readOnly={ctx.readOnly}
            placeholder={TASK_WORDS.titlePlaceholder}
          />
        </h4>
        <ProseSlot
          value={block.what}
          onChange={(what: Prose) => ctx.setBlock(block.id, { ...block, what })}
          label={TASK_WORDS.whatLabel(block.title)}
          max={ctx.limits.proseChars}
          placeholder={TASK_WORDS.whatPlaceholder}
          holds={{ lists: true }}
          readOnly={ctx.readOnly}
          className={blockStyles.body}
        />
      </div>
      <div inert>
        {(wantsLink || wantsAnswer) && <hr className={hand.rule} />}
        {wantsLink && (
          <div className={hand.field}>
            <p className={hand.label}>{block.linkLabel}</p>
            <input className={hand.input} type="url" placeholder={PASTE_A_LINK} value="" readOnly aria-label={block.linkLabel} />
            <div>{block.driveOnly && <p className={hand.hint}>{driveOnlyHintWords(PARTICIPANT_LINES.handIn.openFor)}</p>}</div>
          </div>
        )}
        {wantsAnswer && (
          <div className={hand.field}>
            <p className={hand.label}>{block.question}</p>
            <textarea className={hand.answer} rows={5} placeholder={A_FEW_SENTENCES} value="" readOnly aria-label={block.question} />
            <div className={hand.between}>{range !== null && <p className={hand.hint}>{answerRangeLineWords(range)}</p>}</div>
          </div>
        )}
        <div className={hand.finish}>
          <Button type="button" fullWidth disabled={wantsLink || wantsAnswer}>
            {FINISH_THE_TASK}
          </Button>
          {(wantsLink || wantsAnswer) && <p className={hand.caption}>{addFirstWords({ link: wantsLink, answer: wantsAnswer })}</p>}
          {(wantsLink || wantsAnswer) && <p className={hand.caption}>{PARTICIPANT_LINES.handIn.readers}</p>}
        </div>
      </div>
    </section>
  );
}
