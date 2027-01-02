"use client";

import { useCallback, useId, useRef, useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import Chip from "@/components/ui/Chip";
import { useDebouncedWrite } from "@/hooks/useDebouncedWrite";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";
import { countAnswerWords } from "@/lib/answers/wordRange";
import { answerUnchangedSinceAsk, finishProblem, googleLinkKind, handInLinkHref, handInLinkProblem, taskSaveBody, HAND_IN_LINK_MAX } from "@/lib/courses/handIns/model";
import {
  A_FEW_SENTENCES,
  CHANGE_YOUR_ANSWER_FIRST,
  CHECK_IT_OPENS,
  FINISHING,
  FINISH_THE_TASK,
  GOOGLE_DOCS_LINK,
  GOOGLE_DRIVE_LINK,
  HOW_TO_COPY_A_GOOGLE_LINK,
  NOT_SAVED,
  PASTE_A_LINK,
  TASK_EYEBROW,
  addFirstWords,
  answerRangeLineWords,
  driveOnlyHintWords,
  finishProblemWords,
  finishedOnWords,
  linkProblemWords,
  upToWords,
  wordsOfWords,
} from "@/lib/courses/handIns/words";
import type { TaskAsk } from "@/lib/courses/askAgain/card";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { closesWithAnswer, closesWithLink, type TaskBlock } from "@/lib/courses/weekBlocks/model";
import { stopsSending, taskWordRange, wordRuleOf, wordsAgainst, type PageWordRule } from "@/lib/courses/weekBlocks/wordRule";
import { rangeLineWords, wordCountAgainstWords } from "@/lib/courses/writtenAnswerWords";
import type { WeekDue } from "@/lib/courses/weekWork/model";
import { savedLineWords } from "@/lib/courses/weekWork/words";
import { TASK_ANSWER_MAX_CHARS } from "@/lib/firestore/courseExercises";
import Prose from "./Prose";
import { useMemberWrites } from "../memberWrites";
import { useRegisterFlush } from "./weekSaves";
import blockStyles from "./blockWeek.module.css";
import styles from "./handIn.module.css";

/**
 * A TASK, AS A PARTICIPANT MEETS IT: "Task", its title, what to do, then
 * what finishes it, a box for a link (its label, "Paste a link" in the
 * empty box, a "Google Docs link" chip and "Check it opens" once it is one, the
 * Drive or Docs line and, when the link is wrong, why and how to copy one), a
 * short answer (its question, "A few sentences", its count against the
 * task's fewest and most), and "Finish the task". Who reads it, under the
 * button.
 *
 * ITS WORDS, by the course's rule (`wordRule`, `weekBlocks/wordRule.ts`). On
 * an intake's course the empty box says its range ("50 to 80 words. Saves as
 * you type."); once they type, the range stays in view ("50 to 80 words", one
 * end alone where only one is set) with the count beside it saying where it
 * stands ("30 of at least 50 words"; "95 words, aim for 80 or fewer" in amber,
 * a suggestion), and Finish waits for the fewest. On any other course, as it
 * always was: "Up to 80 words",
 * "35 of 80 words", and Finish refused over the most.
 *
 * SAVES AS YOU TYPE. The link and the answer go to the task's own route
 * together (`putTask`), one writer through `useDebouncedWrite` (newest value
 * wins, flushed on blur, on leaving and on the page being hidden), as a
 * fill-in box's does. Only the parts the task asks for now go out
 * (`taskSaveBody`), and its link only once it is one the box takes, so the
 * page never sends what the route would refuse; until then the box says why
 * under itself, and the link stored stays as it was.
 *
 * FINISH THE TASK is the press that finishes it, whatever it asks for: a
 * tick alone, a link, a short answer, or both. It waits, with what to add
 * first, until what the task asks for is there, and sends whatever is
 * waiting to be saved before it presses. Once finished, it says when; the
 * link and the answer can still change, and the task stays finished.
 *
 * ASKED FOR AGAIN (`asked`, from the person's own reader of their asks,
 * `askedAgainCardsFor`): while the latest ask is open (nothing handed in
 * since it), the card draws Finish again, the same button with the same
 * words, in place of when it was finished, and its press hands the task in
 * again as it stands, naming the ask it drew (`askedAt`), so a press on a
 * page drawn before a later ask hands nothing in for that later one. A task
 * closed by a short answer alone is handed in again only once its answer has
 * changed (the owner, 2 Jan 2027): while the answer typed is the one asked
 * about (`answerUnchangedSinceAsk`, against the ask's own copy), Finish is
 * drawn but cannot be pressed, and the line under it says "Change your
 * answer, then finish the task to hand it in again."; the route refuses the
 * same press in the same words. Only
 * while the person can write (`canWrite`): a seat no longer active, a course
 * ended or a programme closed says when it was last finished, as before.
 * Once finished again, it says when, by the latest
 * finish. What the card keeps of a finish made here is kept against the task
 * and the ask it answered, so the card drawn again for another task or a
 * later ask starts clean.
 *
 * WHO SEES THE BOXES: somebody taking part, their own. A reader with no
 * part in the week (staff reading the page, the Weeks tab's preview) sees
 * the task and what finishes it, and no box: what a person leaves here is
 * read through staff pages, never this one.
 */

type Props = {
  block: TaskBlock;
  runId: string;
  weekId: string;
  /** The person's own row for this task, or null. */
  row: ExerciseResponseWire | null;
  /** Their rows have loaded: an absent row really is a task not started. */
  loaded: boolean;
  /** Somebody taking part: their own boxes and button are drawn. */
  ownBox: boolean;
  /** The week takes work. */
  canWrite: boolean;
  /** Who the link must open for, by first name, for the Drive or Docs line. */
  openFor: readonly string[];
  /** Who reads what is left here, in a sentence: said only under a task that holds a link or an answer. */
  readers: string;
  /** The session the person is due at, which when it was saved is told against. */
  due: WeekDue;
  now: Date;
  /** Hands the stored row back to the page, so its counts move as it saves and finishes. */
  onSaved: (row: ExerciseResponseWire) => void;
  /** The course's word rule, from the page's payload; the combined form's when none is given. */
  wordRule?: PageWordRule;
  /** The task's latest ask for it again, from the person's own reader of their asks; absent or null when none. */
  asked?: TaskAsk | null;
};

export default function TaskCard({ block, runId, weekId, row, loaded, ownBox, canWrite, openFor, readers, due, now, onSaved, wordRule, asked = null }: Props) {
  const titleId = useId();
  // The page's writes: the task's routes on the member's own page, the page itself in "See it as".
  const writes = useMemberWrites();
  const linkId = useId();
  const answerId = useId();
  const wantsLink = closesWithLink(block.closes);
  const wantsAnswer = closesWithAnswer(block.closes);
  const showBoxes = ownBox && loaded;

  const storedLink = row?.linkUrl ?? "";
  const storedText = row?.text ?? "";
  const [link, setLink] = useState(storedLink);
  const [text, setText] = useState(storedText);
  const [touched, setTouched] = useState(false);
  // A row that arrives after the card was drawn seeds it, but never once the person has typed.
  const [seeded, setSeeded] = useState({ link: storedLink, text: storedText });
  if (!touched && (seeded.link !== storedLink || seeded.text !== storedText)) {
    setSeeded({ link: storedLink, text: storedText });
    setLink(storedLink);
    setText(storedText);
  }
  const [finishedAt, setFinishedAt] = useState<string | null>(row?.finishedAt ?? null);
  if (!finishedAt && row?.finishedAt) setFinishedAt(row.finishedAt);
  // Asked for again: a finish made here, kept against the task and the ask it answered.
  const askKey = asked ? JSON.stringify([runId, weekId, block.id, asked.askedAt]) : null;
  const [finishedAgain, setFinishedAgain] = useState<{ key: string; at: string } | null>(null);
  const againAt = askKey !== null && finishedAgain?.key === askKey ? finishedAgain.at : null;
  // Finish is drawn again while the ask is open, this card has not answered it, and the person can still write.
  const askOpen = asked?.open === true && againAt === null && canWrite;
  // When it was finished, as the card says it: by the latest finish once it was asked for again.
  const finishedShown = askOpen ? null : (againAt ?? asked?.finishedAt ?? finishedAt);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const dispatched = useRef(false);

  const write = useCallback(
    async (value: { linkUrl?: string; text?: string }, opts: { keepalive: boolean }) => {
      dispatched.current = true;
      const saved = await writes.putTask({ runId, weekId, taskId: block.id, ...value, keepalive: opts.keepalive });
      onSaved(saved);
    },
    [block.id, onSaved, runId, weekId, writes],
  );
  const saver = useDebouncedWrite(write);
  useRegisterFlush(saver.flush);

  const linkProblem = wantsLink ? handInLinkProblem(link, block.driveOnly) : null;
  const change = (next: { link: string; text: string }) => {
    setTouched(true);
    setLink(next.link);
    setText(next.text);
    setFinishError(null);
    if (!canWrite) {
      saver.cancel();
      return;
    }
    // What goes out: only the parts the task asks for now, its link only once it is one the box takes.
    const out = taskSaveBody(block, next);
    const unchanged = (out.linkUrl ?? storedLink.trim()) === storedLink.trim() && (out.text ?? storedText).trim() === storedText.trim();
    if (unchanged && !dispatched.current) {
      saver.cancel();
      return;
    }
    saver.push(out);
  };

  const rule = wordRuleOf(wordRule);
  const problem = finishProblem(block, linkProblem === null ? link : "", text, rule);
  const missing = problem?.kind === "missing" ? problem : null;
  // Asked for again, closed by a short answer alone: the words asked about hand nothing in again.
  const unchangedSinceAsk = askOpen && asked !== null && answerUnchangedSinceAsk(block, text, asked.askedAnswer);
  const finish = async () => {
    setFinishing(true);
    setFinishError(null);
    try {
      // Whatever is waiting to be saved goes first, so Finish reads what the person sees.
      await saver.flush();
      // Finishing again for an open ask names that ask, so the press answers the ask this card drew and no later one.
      const at = await writes.finishTask({ runId, weekId, taskId: block.id, ...(askOpen && asked ? { askedAt: asked.askedAt } : {}) });
      // Finished again for an open ask: kept against that ask. Otherwise the first finish, as it always was.
      if (askOpen && askKey !== null) setFinishedAgain({ key: askKey, at });
      else setFinishedAt(at);
      // What the row now holds: what went out, and as stored for any part that did not.
      const out = taskSaveBody(block, { link, text });
      onSaved({
        ...(row ?? emptyRow(runId, weekId, block.id)),
        linkUrl: (out.linkUrl ?? storedLink).trim() || null,
        text: (out.text ?? storedText).trim() || null,
        // The row says when it was first finished, as the page reads it back.
        finishedAt: askOpen ? (row?.finishedAt ?? finishedAt ?? at) : at,
      });
    } catch (err) {
      setFinishError(err instanceof Error ? err.message : FINISH_THE_TASK);
    } finally {
      setFinishing(false);
    }
  };

  const words = countAnswerWords(text);
  const range = taskWordRange(block);
  const stand = wordsAgainst(words, range);
  const google = linkProblem === null && link.trim() ? googleLinkKind(link) : null;
  const href = linkProblem === null && link.trim() ? handInLinkHref(link) : null;
  const savedAt = row?.savedAt ? new Date(row.savedAt) : null;

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.top}>
        <p className={styles.eyebrow}>{TASK_EYEBROW}</p>
        <h4 id={titleId} className={styles.title}>
          {block.title}
        </h4>
        {/* A link alone on its line is the task's way to what it asks for: a full-width button on a phone. */}
        <Prose
          prose={block.what}
          className={blockStyles.body}
          listClassName={blockStyles.list}
          linkClassName={blockStyles.inlineLink}
          soleLinkClassName={styles.actionLink}
          tableClassName={blockStyles.table}
          codeClassName={blockStyles.code}
        />
      </div>
      {showBoxes && (wantsLink || wantsAnswer) && <hr className={styles.rule} />}
      {showBoxes && wantsLink && (
        <div className={styles.field}>
          <label htmlFor={linkId} className={styles.label}>
            {block.linkLabel}
          </label>
          <input
            id={linkId}
            className={styles.input}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder={PASTE_A_LINK}
            value={link}
            maxLength={HAND_IN_LINK_MAX + 20}
            readOnly={!canWrite}
            aria-invalid={linkProblem !== null}
            aria-describedby={`${linkId}-hint`}
            onChange={(event) => change({ link: event.currentTarget.value, text })}
            onBlur={() => {
              if (canWrite) void saver.flush();
            }}
          />
          {href && (
            <div className={styles.linkRow}>
              {google ? <Chip tone="success" size="sm">{google === "docs" ? GOOGLE_DOCS_LINK : GOOGLE_DRIVE_LINK}</Chip> : <span />}
              <a className={styles.checkLink} href={href} target="_blank" rel="noopener noreferrer">
                {CHECK_IT_OPENS}
                <OpensElsewhere />
              </a>
            </div>
          )}
          <div id={`${linkId}-hint`}>
            {linkProblem ? (
              <>
                <p className={styles.error} role="alert">
                  {linkProblemWords(linkProblem)}
                </p>
                {linkProblem === "notGoogle" && <p className={styles.hint}>{HOW_TO_COPY_A_GOOGLE_LINK}</p>}
              </>
            ) : (
              block.driveOnly && <p className={styles.hint}>{driveOnlyHintWords(openFor)}</p>
            )}
          </div>
        </div>
      )}
      {showBoxes && wantsAnswer && (
        <div className={styles.field}>
          <label htmlFor={answerId} className={styles.label}>
            {block.question}
          </label>
          <textarea
            id={answerId}
            className={styles.answer}
            rows={5}
            placeholder={A_FEW_SENTENCES}
            value={text}
            maxLength={TASK_ANSWER_MAX_CHARS}
            readOnly={!canWrite}
            aria-describedby={`${answerId}-count`}
            onChange={(event) => change({ link, text: event.currentTarget.value })}
            onBlur={() => {
              if (canWrite) void saver.flush();
            }}
          />
          <div id={`${answerId}-count`} className={styles.between}>
            {rule === "intake"
              ? range !== null &&
                (words === 0 ? (
                  <p className={styles.hint}>{answerRangeLineWords(range, writes.keeps)}</p>
                ) : (
                  // The range stays in view while they type, as the written answer's does, with the count beside it.
                  <div className={styles.counted}>
                    <p className={styles.hint}>{rangeLineWords(range)}</p>
                    <p className={stand.kind === "over" ? styles.amber : styles.hint}>{wordCountAgainstWords(words, range)}</p>
                  </div>
                ))
              : block.answerWords !== null && (
                  // Red only where the rule stops Finish over the most; a page that could not read the rule stops nothing.
                  <p className={stopsSending(stand, rule) ? styles.error : styles.hint}>
                    {words === 0 ? upToWords(block.answerWords, writes.keeps) : wordsOfWords(words, block.answerWords)}
                  </p>
                )}
            {writes.keeps && words > 0 && savedAt && saver.state !== "error" && !(touched && text.trim() !== storedText.trim()) && (
              <p className={styles.hint}>{savedLineWords(savedAt, due, now)}</p>
            )}
          </div>
        </div>
      )}
      {saver.state === "error" && (
        <p className={styles.error} role="alert">
          {saver.error?.message || NOT_SAVED}
        </p>
      )}
      {showBoxes && (
        <div className={styles.finish}>
          {finishedShown !== null ? (
            <p className={styles.finished}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
              {finishedOnWords(londonDayLabel(new Date(finishedShown)))}
            </p>
          ) : (
            <>
              <HydratedUiButton type="button" fullWidth onClick={() => void finish()} disabled={!canWrite || finishing || problem !== null || unchangedSinceAsk}>
                {finishing ? FINISHING : FINISH_THE_TASK}
              </HydratedUiButton>
              {missing && <p className={styles.caption}>{addFirstWords(missing)}</p>}
              {!problem && unchangedSinceAsk && <p className={styles.caption}>{CHANGE_YOUR_ANSWER_FIRST}</p>}
              {problem && problem.kind === "overWords" && <p className={styles.error}>{finishProblemWords(problem)}</p>}
              {problem && problem.kind === "underWords" && <p className={styles.caption}>{finishProblemWords(problem)}</p>}
            </>
          )}
          {finishError && (
            <p className={styles.error} role="alert">
              {finishError}
            </p>
          )}
          {(wantsLink || wantsAnswer) && <p className={styles.caption}>{readers}</p>}
        </div>
      )}
    </section>
  );
}

/** A row as a task's first save writes one, for the page's own counts before the stored one arrives. */
function emptyRow(runId: string, weekId: string, taskId: string): ExerciseResponseWire {
  return {
    id: `${runId}__${weekId}__${taskId}`,
    weekId,
    weekNumber: Number(weekId.slice(1)) || 0,
    exerciseId: taskId,
    kind: "task",
    responseType: "text",
    text: null,
    linkUrl: null,
    submittedAt: null,
    reviewStatus: "unreviewed",
    reviewerName: null,
    reviewerComment: null,
    reviewedAt: null,
  };
}

/** The mark beside a link that opens in a new tab. */
export function OpensElsewhere() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 5h5v5M19 5l-8 8" />
      <path d="M18 14v4a1.5 1.5 0 01-1.5 1.5h-10A1.5 1.5 0 015 18V8a1.5 1.5 0 011.5-1.5H10" />
    </svg>
  );
}
