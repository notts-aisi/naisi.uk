"use client";

import { useCallback, useId, useRef, useState } from "react";
import { useDebouncedWrite } from "@/hooks/useDebouncedWrite";
import { countAnswerWords } from "@/lib/answers/wordRange";
import { useRegisterFlush } from "./weekSaves";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";
import {
  REFLECT,
  REFLECTIONS_UNAVAILABLE,
  REFLECTION_NOT_SAVED,
  REFLECTION_PLACEHOLDER,
  SAVED,
} from "@/lib/courses/memberPageWords";
import type { WeekDue } from "@/lib/courses/weekWork/model";
import { savedLineWords } from "@/lib/courses/weekWork/words";
import { YOU_ANSWERED_AN_EARLIER_WORDING, earlierQuestionWords, type AskedWords } from "@/lib/courses/weekEdit/wordsThen";
import type { ReflectionBlock, ReflectionPrompt } from "@/lib/courses/weekBlocks/model";
import { wordRuleOf, type PageWordRule } from "@/lib/courses/weekBlocks/wordRule";
import { plainCountWords } from "@/lib/courses/writtenAnswerWords";
import { REFLECTION_MAX_CHARS } from "@/lib/firestore/courseExercises";
import styles from "./blockWeek.module.css";
import { useMemberWrites } from "../memberWrites";
import EarlierWording from "./EarlierWording";

/**
 * A REFLECTION STOP: one or two
 * prompts, each a labelled box that saves as the person types, "Saved" once
 * what the box shows is stored, when it was saved (and once the session has
 * started, whether that was before it or how long after), and on the page's
 * first stop who reads them and that a line may be read out without the name.
 *
 * WHO SEES A BOX. Somebody taking part sees their own boxes; once their
 * enrolment is over (a finished programme) the boxes show what they wrote
 * and take no more. Facilitators and admins reading the week see the prompts
 * and no box: a reflection is the person's own words, and no page here shows
 * anybody else's.
 *
 * NEVER A WRITABLE BOX OVER WHAT WE DO NOT KNOW. A box's row is addressed by
 * a fixed id, so a box that started empty because its row failed to load
 * would write over the stored words with the first keystroke. Until the
 * person's own rows have loaded (`loaded`), the stop says so instead, with a
 * way to try again.
 *
 * ITS WORDS, ON AN INTAKE'S COURSE (`wordRule`): a count under each box once
 * something is typed ("12 words"), counted as a written answer is. It is
 * never stored and never stops anything. On any other course, no count, as
 * it always was.
 *
 * AN EARLIER WORDING. Where a prompt has been reworded since the person
 * first wrote to it (`askedThen`, from their own rows' route), "You answered
 * an earlier wording:" and the words it had then sit under their words; with
 * nothing written, or the same words, nothing does.
 *
 * THE WRITE is `PUT /api/courses/runs/[runId]/reflections/[promptId]`
 * (`putReflection`, `./boxWrites.ts`), through `useDebouncedWrite` (one
 * writer, newest value wins, flushed on blur, on leaving and on the page
 * being hidden): every change either sends what the box now holds or cancels
 * what was waiting, as the exercise answer's box does. An emptied box sends
 * "" and the route empties the row. A refused write says the route's own
 * sentence under the box; only a write that got no answer names the
 * connection.
 */

type Props = {
  block: ReflectionBlock;
  runId: string;
  /** The week's document id ("w01"): the route finds the box in it. */
  weekId: string;
  /** The person's own stored rows for the week, by the item's id. */
  rows: ReadonlyMap<string, ExerciseResponseWire>;
  /** The rows have loaded: an absent row really is an empty box. */
  loaded: boolean;
  loading: boolean;
  onRetry: () => void;
  /** Somebody taking part (their own boxes are drawn). */
  ownBoxes: boolean;
  /** Their enrolment is active: the boxes take writing. */
  canWrite: boolean;
  /** The lines under the page's first stop, or null under any other. A facilitator's own has no read-out line. */
  readers: { access: string; readOut: string | null } | null;
  /** The session the person is due at, which when each box was saved is told against. */
  due: WeekDue;
  /** The moment the page was drawn. */
  now: Date;
  /** The words each prompt had when the person first wrote to it, by prompt id, only where reworded since. */
  askedThen?: Readonly<Record<string, AskedWords>>;
  /** Hands each stored row back to the page, so its counts move as the box saves. */
  onSaved: (row: ExerciseResponseWire) => void;
  /** The course's word rule, from the page's payload; the combined form's when none is given. */
  wordRule?: PageWordRule;
};

export default function ReflectStop({
  block,
  runId,
  weekId,
  rows,
  loaded,
  loading,
  onRetry,
  ownBoxes,
  canWrite,
  readers,
  due,
  now,
  askedThen,
  onSaved,
  wordRule,
}: Props) {
  const showBoxes = ownBoxes && loaded;
  const counted = wordRuleOf(wordRule) === "intake";
  return (
    <section className={styles.reflect} aria-label={REFLECT}>
      <p className={styles.reflectLabel} aria-hidden="true">
        {REFLECT}
      </p>
      {ownBoxes && !loaded && !loading && (
        <div className={styles.reflectBlocked}>
          <p className={styles.reflectBlockedText}>{REFLECTIONS_UNAVAILABLE}</p>
          <button type="button" className={styles.quietButton} onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
      {block.prompts.map((prompt) =>
        showBoxes ? (
          <ReflectionBox
            key={prompt.id}
            prompt={prompt}
            runId={runId}
            weekId={weekId}
            stored={rows.get(prompt.id)?.text ?? ""}
            savedAt={rows.get(prompt.id)?.savedAt ?? null}
            due={due}
            now={now}
            canWrite={canWrite}
            earlier={earlierQuestionWords(askedThen?.[prompt.id], prompt.text)}
            counted={counted}
            onSaved={onSaved}
          />
        ) : (
          <p key={prompt.id} className={styles.promptText}>
            {prompt.text}
          </p>
        ),
      )}
      {readers && ownBoxes && (
        <div className={styles.readers}>
          <p className={styles.readersLine}>{readers.access}</p>
          {readers.readOut && <p className={styles.readersLine}>{readers.readOut}</p>}
        </div>
      )}
    </section>
  );
}

function ReflectionBox({
  prompt,
  runId,
  weekId,
  stored,
  savedAt,
  due,
  now,
  canWrite,
  earlier,
  counted,
  onSaved,
}: {
  prompt: ReflectionPrompt;
  runId: string;
  weekId: string;
  stored: string;
  /** When its words were last saved (ISO 8601), or null. */
  savedAt: string | null;
  due: WeekDue;
  now: Date;
  canWrite: boolean;
  /** The prompt's words when the person first wrote to it, where they differ from today's; else null. */
  earlier: string | null;
  /** A count of words under the box once something is typed (an intake's course). */
  counted: boolean;
  onSaved: (row: ExerciseResponseWire) => void;
}) {
  const fieldId = useId();
  // The page's writes: the box's route on the member's own page, the page itself in "See it as".
  const writes = useMemberWrites();
  const [value, setValue] = useState(stored);
  const [touched, setTouched] = useState(false);
  // Has a write gone out this visit? From then on, an emptied box is a change
  // worth sending even while the echo of the first write is still on its way.
  const dispatchedRef = useRef(false);

  // A row that arrives after the box was drawn seeds it, but never once the
  // person has typed: a late answer must not replace what they are writing.
  const [seeded, setSeeded] = useState(stored);
  if (!touched && stored !== seeded) {
    setSeeded(stored);
    setValue(stored);
  }

  const write = useCallback(
    async (text: string, opts: { keepalive: boolean }) => {
      dispatchedRef.current = true;
      const row = await writes.putReflection({ runId, promptId: prompt.id, weekId, text, keepalive: opts.keepalive });
      onSaved(row);
    },
    [onSaved, prompt.id, runId, weekId, writes],
  );
  // Leaving the week, or the page being hidden, with a change waiting sends
  // it: the writer's own unmount and page-hide paths, with keepalive.
  const saver = useDebouncedWrite(write);
  // Anything on the page that sends writes this box's waiting save first.
  useRegisterFlush(saver.flush);

  const handleChange = (next: string) => {
    setTouched(true);
    setValue(next);
    if (!canWrite) {
      saver.cancel();
      return;
    }
    if (!next.trim()) {
      // Emptying a box that holds something stored (or sent a moment ago)
      // removes it; emptying one that never held anything sends nothing, and
      // cancels whatever the last keystroke had waiting.
      if (stored || dispatchedRef.current) saver.push("");
      else saver.cancel();
      return;
    }
    saver.push(next);
  };

  const pending = touched && value.trim() !== stored.trim();
  // Nothing is kept in "See it as", so nothing there says it was saved.
  const showSaved = writes.keeps && saver.state !== "error" && !pending && stored.trim() !== "";
  // A count, in words, never stored and never stopping anything: shown once something is typed. Drawn only on an
  // intake's course, so counted as a word is counted everywhere on such a course (`countAnswerWords`).
  const words = counted ? countAnswerWords(value) : 0;

  return (
    <div className={styles.prompt}>
      <label htmlFor={fieldId} className={styles.promptLabel}>
        {prompt.text}
      </label>
      <textarea
        id={fieldId}
        className={styles.box}
        value={value}
        rows={3}
        maxLength={REFLECTION_MAX_CHARS}
        placeholder={canWrite ? REFLECTION_PLACEHOLDER : undefined}
        readOnly={!canWrite}
        onChange={(event) => handleChange(event.currentTarget.value)}
        onBlur={() => {
          if (canWrite) void saver.flush();
        }}
      />
      <p className={styles.boxStatus} aria-live="polite">
        {saver.state === "error" ? (
          <span className={styles.boxError}>{saver.error?.message || REFLECTION_NOT_SAVED}</span>
        ) : showSaved ? (
          <span className={styles.saved}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            {SAVED}
          </span>
        ) : null}
      </p>
      {words > 0 && <p className={styles.boxCount}>{plainCountWords(words)}</p>}
      {/* When it was saved, and once the session has started whether that was before it or how long after. */}
      {writes.keeps && !pending && stored.trim() && savedAt && <p className={styles.boxWhen}>{savedLineWords(new Date(savedAt), due, now)}</p>}
      {stored.trim() && <EarlierWording label={YOU_ANSWERED_AN_EARLIER_WORDING} words={earlier} />}
    </div>
  );
}
