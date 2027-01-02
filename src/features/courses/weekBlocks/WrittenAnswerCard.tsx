"use client";

import { useCallback, useId, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import { useDebouncedWrite } from "@/hooks/useDebouncedWrite";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";
import { SAVED } from "@/lib/courses/memberPageWords";
import type { OwnFeedbackCard } from "@/lib/courses/feedback/model";
import type { LeadNames } from "@/lib/courses/leadNames";
import { feedbackLinkWords } from "@/lib/courses/feedback/words";
import type { WrittenAnswerBlock } from "@/lib/courses/weekBlocks/model";
import { proseText } from "@/lib/courses/weekBlocks/prose";
import { stopsSending, wordRuleOf, wordsAgainst, type PageWordRule } from "@/lib/courses/weekBlocks/wordRule";
import { YOU_ANSWERED_AN_EARLIER_WORDING, earlierQuestionWords, type AskedWords } from "@/lib/courses/weekEdit/wordsThen";
import { answerWords, writtenWords } from "@/lib/courses/writtenAnswers/model";
import { holdsAny, wordsElsewhere, type PlacedWords } from "@/lib/courses/weekWork/versions";
import {
  ANSWER_NOT_SAVED,
  WRITTEN_ANSWER,
  WRITTEN_BEFORE_THE_BOXES_CHANGED,
  YOUR_ANSWER,
  dueLineWords,
  fewestToSendWords,
  plainCountWords,
  rangeLineWords,
  readersFeedbackWords,
  wordCountAgainstWords,
  wordCountWords,
} from "@/lib/courses/writtenAnswerWords";
import type { WeekDue } from "@/lib/courses/weekWork/model";
import {
  CHANGE_MY_ANSWER,
  CUT_TO_SEND,
  SENDING,
  SEND_FAILED,
  SEND_MY_ANSWER,
  answerReadersWords,
  changedSinceSentWords,
  doneOnceSentWords,
  othersReadWords,
  savedLineWords,
  sentLineWords,
  type RestOfWeek,
} from "@/lib/courses/weekWork/words";
import EarlierVersion, { versionBoxes } from "../feedback/EarlierVersion";
import { useMemberWrites, type AnswerBody } from "../memberWrites";
import { useRegisterFlush } from "./weekSaves";
import EarlierWording from "./EarlierWording";
import Prose from "./Prose";
import styles from "./blockWeek.module.css";
import own from "./writtenAnswer.module.css";

/**
 * THE WEEK'S WRITTEN ANSWER ON THE WEEK PAGE: the question, what a strong
 * answer does, "Your answer" (one box, or a box per label for an answer in
 * labelled boxes), a live count of words against the range, a box that saves
 * as the person types, the day it is due for their own group, and who reads
 * it and from when.
 *
 * ITS OWN SEND (the week stays open): "Send my answer" while there is
 * something unsent, with what makes the week done under it ("Week 1 is done
 * once it’s sent: every reading is already ticked."). After a send, the box
 * shows what was sent, read only, with when ("Sent Sun 8 Nov, 9:12pm: 4 days
 * after your session" once the session has started) and "Change my answer".
 * Changed since, it says plainly who sees what: before the session the
 * people who read their work still see the version they sent until they send
 * it again; once the session has started, the latest words. Nothing closes at
 * the session or at a send; once the programme has closed the box is read
 * only (`canWrite` false). An answer asked for again whose new version has
 * been read since is read only too, for good (`readSince`): under it, before
 * the session, no line says the version sent is read until it is sent again,
 * since it is never sent again; once the session has started, the line that
 * the people who read their work see the latest words is drawn, as for every
 * answer.
 *
 * ITS WORDS, by the course's rule (`wordRule`, `weekBlocks/wordRule.ts`). On
 * an intake's course the card says the range itself under the question ("200
 * to 300 words"), for everybody reading the week; under the fewest the count
 * says so ("120 of at least 200 words") and Send is off; over the most the
 * count turns amber in words ("340 words, aim for 300 or fewer") and Send
 * stays on. An answer sent and not changed since keeps the rule it was sent
 * against, so its count reads alone ("250 words") however the range has
 * moved since; a change to it is a new send, held to the range as it is now
 * (under the fewest Send is off, and what was sent stands). On any other
 * course, as it always was: no range line, the count against the range ("241
 * words · 250 to 350"), and an answer over its most cannot be sent.
 *
 * WHEN AND HOW LATE, beside the answer, against the session they are due at
 * (`due`): before it the time alone; once it has started, "before the
 * session" or how long after it. Somebody with no session to be due at (no
 * group yet, told the group after it met) is never told "late".
 *
 * WHO SEES THE BOX. Somebody taking part: a fellow placed in a group, or a
 * facilitator writing their own answer. Anybody else reading the week (an
 * admin, the run's other staff) sees the question and no box.
 *
 * WHO READS IT, AND FROM WHEN (privacy v17): "Once you send it, or once your
 * session has started, Rahul, Claudia and admins can read your written
 * answer." Once somebody has left feedback on it, "Feedback from Rahul" leads
 * to the week's Feedback, further up the same page. The person never sees
 * "After its deadline": that is shown to staff only.
 *
 * NEVER A WRITABLE BOX OVER WHAT WE DO NOT KNOW: until the person's own rows
 * have loaded, the card says so instead, as the reflection boxes do.
 *
 * AN EARLIER WORDING. Where the question has been reworded since the person
 * first wrote their answer (`askedThen`), "You answered an earlier wording:"
 * and the question as it was then sit under their answer. A change to the
 * range or the due rule alone shows nothing: the question reads as it did.
 *
 * WORDS FROM BEFORE THE BOXES CHANGED. Where a paste or a restore of the
 * week moved where the answer asks for words (one box to labelled boxes or
 * back, a box dropped, boxes brought back under new ids), what they wrote
 * where it no longer asks is drawn above the box, read only, as the week's
 * Feedback draws an earlier version: "What you wrote before this answer’s
 * boxes changed" and when it was saved. From the row until they next save,
 * and after that from the version that save kept (`keptShapes`), so the
 * words stay in view while they write. Back in a shape they wrote in before,
 * the words kept from it are drawn the same way, box by box: for each box it
 * asks for that was empty when the page opened, the newest words kept for
 * that box. They are read from the row as the page opened it, so they stay
 * in view while the person types in that box; after a reload, a box they
 * have written in no longer draws them, and every box still empty does.
 *
 * THE WRITE is `PUT /api/courses/runs/[runId]/written-answers/[answerId]`
 * through `useDebouncedWrite` (one writer, newest value wins, flushed on
 * blur, on leaving and on the page being hidden); Send writes what is waiting
 * first, then `POST .../written-answers/[answerId]/send`.
 */

type Readers = { kind: "facilitators"; names: string[] } | { kind: "lead"; leadName: LeadNames };

type Props = {
  block: WrittenAnswerBlock;
  runId: string;
  weekId: string;
  weekNumber: number;
  /** The person's own stored row for this answer, or null. */
  row: ExerciseResponseWire | null;
  loaded: boolean;
  loading: boolean;
  onRetry: () => void;
  /** Somebody taking part: their own box is drawn. */
  ownBox: boolean;
  /** Their place is active (or they facilitate a live group) and the programme has not closed: the box takes writing. */
  canWrite: boolean;
  /**
   * Asked for again, and its new version read since: drawn read only for good, so nothing under it says it
   * can be sent again (absent, no). Once the session has started, the line that its readers see the latest
   * words is still drawn: true of it as of every answer.
   */
  readSince?: boolean;
  /** Who reads it and gives feedback: their group's facilitators, or the lead and admins for a facilitator's own. */
  readers: Readers;
  /** Every lead's first name, the lead first (or one lead's), for who else reads it. */
  leadName: LeadNames;
  /** The first piece of feedback on it (the week's Feedback has them all), or null with none. */
  feedback: OwnFeedbackCard | null;
  /** When it is due for the person's group (`dueMoment`), or null with no date to give. */
  dueDay: { dateKey: string } | null;
  dayBeforeTime: string | null;
  first: boolean;
  todayKey: string;
  /** The session the person is due at this week, which late is told against. */
  due: WeekDue;
  /** What the rest of the week needs, for the line under Send; null when it says nothing (the week is done already). */
  rest: RestOfWeek | null;
  /** The question's words when the person first wrote their answer, only where reworded since; else null. */
  askedThen?: AskedWords | null;
  /** The course's word rule, from the page's payload; the combined form's when none is given. */
  wordRule?: PageWordRule;
  onSaved: (row: ExerciseResponseWire) => void;
};

type Body = AnswerBody;

/** The box's value as one string: the answer, or every box joined, for "has anything changed". */
function valueKey(value: Body): string {
  return "text" in value ? value.text.trim() : JSON.stringify(Object.entries(value.boxes).map(([id, text]) => [id, text.trim()]));
}

function storedValue(block: WrittenAnswerBlock, row: ExerciseResponseWire | null): Body {
  if (block.boxes.length > 0) {
    const stored = row?.written?.boxes ?? {};
    return { boxes: Object.fromEntries(block.boxes.map((box) => [box.id, stored[box.id] ?? ""])) };
  }
  return { text: row?.text ?? "" };
}

/** No session to tell a saved time against: the time alone. */
const NO_SESSION = { at: null, by: "no-group" } as const;

/** Words from before the boxes changed, to draw above the box, with when they were saved. */
type WordsBefore = PlacedWords & { savedAt: string | null; labelled: boolean };

/** The words in `piece` that sit where the answer asks now (`asked`, its boxes' ids; none for one box). */
function wordsHere(piece: { text?: string | null; boxes?: Record<string, string> | null }, asked: readonly string[]): PlacedWords {
  if (asked.length === 0) return { text: (piece.text ?? "").trim() ? (piece.text ?? "") : "", boxes: {} };
  const boxes = Object.fromEntries(Object.entries(piece.boxes ?? {}).filter(([id, words]) => asked.includes(id) && words.trim()));
  return { text: "", boxes };
}

/**
 * What the writer wrote before this answer's boxes changed: the words the
 * row still holds where the answer no longer asks (nothing saved since the
 * change), else the newest version kept because the block changed that
 * holds such words (`keptShapes`); and, box by box, for each place it asks
 * for now that was empty on the row as the page opened it (`opened`), the
 * newest words kept for that place, one entry per version they come from.
 */
export function wordsBeforeTheChange(block: WrittenAnswerBlock, row: ExerciseResponseWire | null, opened: ExerciseResponseWire | null): WordsBefore[] {
  const written = row?.written ?? null;
  if (!written) return [];
  const asked = block.boxes.map((box) => box.id);
  const out: WordsBefore[] = [];
  const onRow = { text: row?.text ?? "", boxes: written.boxes };
  const elsewhere = wordsElsewhere(onRow, asked);
  const keptElsewhere = [...(written.keptShapes ?? [])].reverse().find((version) => holdsAny(wordsElsewhere(version, asked)));
  if (holdsAny(elsewhere)) out.push({ ...elsewhere, savedAt: written.savedAt, labelled: false });
  else if (keptElsewhere) out.push({ ...wordsElsewhere(keptElsewhere, asked), savedAt: keptElsewhere.savedAt, labelled: false });
  const then = opened?.written ?? null;
  if (!then) return out;
  const kept = [...(then.keptShapes ?? [])].reverse();
  const atOpening = { text: opened?.text ?? "", boxes: then.boxes };
  if (asked.length === 0) {
    const back = holdsAny(wordsHere(atOpening, asked)) ? undefined : kept.find((version) => holdsAny(wordsHere(version, asked)));
    if (back) out.push({ ...wordsHere(back, asked), savedAt: back.savedAt, labelled: true });
    return out;
  }
  let open = asked.filter((id) => !(atOpening.boxes?.[id] ?? "").trim());
  for (const version of kept) {
    if (open.length === 0) break;
    const here = wordsHere(version, open);
    const ids = Object.keys(here.boxes);
    if (ids.length === 0) continue;
    out.push({ ...here, savedAt: version.savedAt, labelled: true });
    open = open.filter((id) => !ids.includes(id));
  }
  return out;
}

export default function WrittenAnswerCard(props: Props) {
  const { block, ownBox, loaded, loading, onRetry } = props;
  // On an intake's course the page says the range itself, once, for everybody reading the week.
  const rangeLine = wordRuleOf(props.wordRule) === "intake" ? rangeLineWords(block.words) : "";
  return (
    <section className={own.card} aria-label={WRITTEN_ANSWER}>
      <p className={own.eyebrow}>{WRITTEN_ANSWER}</p>
      <Prose prose={block.prompt} className={own.prompt} listClassName={styles.list} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
      {block.guidance.length > 0 && (
        <Prose prose={block.guidance} className={styles.body} listClassName={styles.list} linkClassName={styles.inlineLink} tableClassName={styles.table} codeClassName={styles.code} />
      )}
      {rangeLine && <p className={own.range}>{rangeLine}</p>}
      {ownBox && !loaded && !loading && (
        <div className={styles.reflectBlocked}>
          <p className={styles.reflectBlockedText}>We couldn’t load your answer. Reload before writing, so you don’t write over it.</p>
          <button type="button" className={styles.quietButton} onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
      {ownBox && loaded && <AnswerForm {...props} />}
    </section>
  );
}

const at = (iso: string | null | undefined) => (iso ? new Date(iso) : null);

function AnswerForm({
  block,
  runId,
  weekId,
  weekNumber,
  row,
  canWrite,
  readSince = false,
  readers,
  leadName,
  feedback,
  dueDay,
  dayBeforeTime,
  first,
  todayKey,
  due,
  rest,
  askedThen = null,
  wordRule,
  onSaved,
}: Props) {
  const fieldId = useId();
  // The page's writes: the routes on the member's own page, the page itself in "See it as".
  const writes = useMemberWrites();
  const stored = storedValue(block, row);
  const [value, setValue] = useState<Body>(stored);
  const [touched, setTouched] = useState(false);
  // "Change my answer" pressed: a sent answer's box takes writing again.
  const [changing, setChanging] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const dispatchedRef = useRef(false);
  // The row the last save answered with: Send hands the page the answer it sent on top of it.
  const lastRowRef = useRef<ExerciseResponseWire | null>(null);

  // A row that arrives after the form was drawn seeds it, but never once the
  // person has typed: a late answer must not replace what they are writing.
  const storedKey = valueKey(stored);
  const [seeded, setSeeded] = useState(storedKey);
  if (!touched && storedKey !== seeded) {
    setSeeded(storedKey);
    setValue(stored);
  }
  // The first row this page was handed: the words kept from before the boxes changed are read against it, so they stay in view while the person writes.
  const [rowAtOpening, setRowAtOpening] = useState(row);
  if (rowAtOpening === null && row !== null) setRowAtOpening(row);

  const written = row?.written ?? null;
  const sentAt = at(written?.sentAt ?? written?.firstSentAt);
  const savedAt = at(written?.savedAt);
  const sent = Boolean(written?.firstSentAt);
  // Changed since it was last sent: saved after the send.
  const changedSinceSent = sent && sentAt !== null && savedAt !== null && savedAt.getTime() > sentAt.getTime();
  const writable = canWrite && (!sent || changedSinceSent || changing);

  const write = useCallback(
    async (next: Body, opts: { keepalive: boolean }) => {
      dispatchedRef.current = true;
      const saved = await writes.putAnswer({ runId, answerId: block.id, weekId, body: next, keepalive: opts.keepalive });
      if (saved) {
        lastRowRef.current = saved;
        onSaved(saved);
      }
    },
    [block.id, onSaved, runId, weekId, writes],
  );
  const saver = useDebouncedWrite(write);
  // Anything on the page that sends writes this box's waiting save first.
  useRegisterFlush(saver.flush);

  const change = (next: Body) => {
    setTouched(true);
    setValue(next);
    setSendError(null);
    if (!writable) {
      saver.cancel();
      return;
    }
    if (!valueKey(next) || ("boxes" in next && Object.values(next.boxes).every((text) => !text.trim()))) {
      // Emptying what is stored (or was saved a moment ago) removes it;
      // emptying what never held anything sends nothing.
      if (row || dispatchedRef.current) saver.push(next);
      else saver.cancel();
      return;
    }
    saver.push(next);
  };

  // Counted by the course's rule (`writtenWords`), as the routes count it: the number here is the one they hold.
  const rule = wordRuleOf(wordRule);
  const words = "text" in value ? writtenWords(value.text, rule) : answerWords("", value.boxes, rule);
  // Where the count stands against the range, and whether that stops Send: the one rule the routes ask too.
  const stand = wordsAgainst(words, block.words);
  const stopped = stopsSending(stand, rule);
  const pending = touched && valueKey(value) !== storedKey;
  // Nothing is kept in "See it as", so nothing there says it was saved.
  const showSaved = writes.keeps && saver.state !== "error" && !pending && storedKey !== "" && words > 0;
  const now = new Date();
  const sessionStarted = due.at !== null && now.getTime() >= due.at.getTime();
  // Something to send: words never sent, or changed since the last send.
  const unsent = words > 0 && (!sent || changedSinceSent || pending);
  // Sent, and not changed since: a change is a new send, held to the rule as it is now.
  const sentAsItStands = sent && !changedSinceSent && !pending;
  const showSend = canWrite && unsent;

  const send = async () => {
    if (sending || stopped) return;
    setSending(true);
    setSendError(null);
    try {
      await saver.flush();
      const out = await writes.sendAnswer({ runId, answerId: block.id, weekId });
      const base = lastRowRef.current ?? row;
      if (base) onSaved({ ...base, submittedAt: out.written.firstSentAt, written: out.written });
      setChanging(false);
      setTouched(false);
    } catch (err) {
      setSendError(err instanceof Error && err.message ? err.message : SEND_FAILED);
    } finally {
      setSending(false);
    }
  };

  const status = (
    <p className={styles.boxStatus} aria-live="polite">
      {saver.state === "error" ? (
        <span className={styles.boxError}>{saver.error?.message || ANSWER_NOT_SAVED}</span>
      ) : showSaved ? (
        <span className={styles.saved}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          {SAVED}
        </span>
      ) : null}
    </p>
  );

  // When it was last sent or saved, and against the session.
  const timeLine =
    sent && sentAt && !changedSinceSent ? (
      <p className={own.lineStrong}>{sentLineWords(sentAt, due, now)}</p>
    ) : writes.keeps && savedAt && (written?.words ?? 0) > 0 ? (
      <p className={own.line}>{savedLineWords(savedAt, due, now)}</p>
    ) : null;

  const before = wordsBeforeTheChange(block, row, rowAtOpening);

  return (
    <div className={own.form}>
      {before.map((each, index) => {
        // Boxes the answer still has keep their labels; boxes it no longer has, and its one box beside them, are drawn in turn.
        const boxed = [
          ...(each.text && Object.keys(each.boxes).length > 0 ? [{ label: "", text: each.text }] : []),
          ...versionBoxes(Object.keys(each.boxes).length > 0 ? each.boxes : null, each.labelled ? block.boxes : []).filter((box) => box.text.trim()),
        ];
        return (
          <EarlierVersion
            key={index}
            label={WRITTEN_BEFORE_THE_BOXES_CHANGED}
            when={each.savedAt ? savedLineWords(new Date(each.savedAt), NO_SESSION, null) : ""}
            text={each.text}
            boxes={boxed}
          />
        );
      })}
      {block.boxes.length > 0 ? (
        <fieldset className={own.boxes}>
          <legend className={own.label}>{YOUR_ANSWER}</legend>
          {block.boxes.map((box) => {
            const id = `${fieldId}-${box.id}`;
            const boxes = "boxes" in value ? value.boxes : {};
            return (
              <div key={box.id} className={own.boxRow}>
                <label htmlFor={id} className={own.boxLabel}>
                  {box.label}
                </label>
                {box.hint && <p className={own.boxHint}>{box.hint}</p>}
                <textarea
                  id={id}
                  className={`${styles.box} ${own.answerBox}`}
                  value={boxes[box.id] ?? ""}
                  rows={3}
                  readOnly={!writable}
                  onChange={(event) => change({ boxes: { ...boxes, [box.id]: event.currentTarget.value } })}
                  onBlur={() => {
                    if (writable) void saver.flush();
                  }}
                />
              </div>
            );
          })}
        </fieldset>
      ) : (
        <div>
          <label htmlFor={fieldId} className={own.label}>
            {YOUR_ANSWER}
          </label>
          <textarea
            id={fieldId}
            className={`${styles.box} ${own.answerBox}`}
            value={"text" in value ? value.text : ""}
            rows={8}
            readOnly={!writable}
            onChange={(event) => change({ text: event.currentTarget.value })}
            onBlur={() => {
              if (writable) void saver.flush();
            }}
          />
        </div>
      )}
      <div className={own.countRow}>
        {status}
        {rule === "intake" && sentAsItStands ? (
          // Sent, with no change since: it keeps the rule it was sent against, so its count alone, whatever the range is now.
          <p className={own.count}>{plainCountWords(words)}</p>
        ) : rule === "intake" ? (
          <p className={stand.kind === "over" ? own.countAmber : own.count}>{wordCountAgainstWords(words, block.words)}</p>
        ) : (
          <p className={stopped ? own.countOver : own.count}>{wordCountWords(words, block.words)}</p>
        )}
      </div>
      {("text" in stored ? writtenWords(stored.text, rule) : answerWords("", stored.boxes, rule)) > 0 && (
        <EarlierWording label={YOU_ANSWERED_AN_EARLIER_WORDING} words={earlierQuestionWords(askedThen, proseText(block.prompt))} />
      )}

      {timeLine}
      {/* Under a piece read since it was asked for again, only the line once the session has started is true: it is never sent again. */}
      {changedSinceSent && (!readSince || sessionStarted) && <p className={own.line}>{changedSinceSentWords(sessionStarted)}</p>}
      {!sent && canWrite && (
        <p className={own.line}>
          {dueLineWords(block.due, dueDay, { todayKey, dayBeforeTime, first })} {readersFeedbackWords(readers)}
        </p>
      )}

      {showSend && (
        <div className={own.sendBlock}>
          <div className={own.sendRow}>
            <Button type="button" onClick={() => void send()} disabled={sending || stopped} aria-describedby={stopped ? `${fieldId}-over` : undefined}>
              {sending ? SENDING : SEND_MY_ANSWER}
            </Button>
          </div>
          {stopped && (
            <p id={`${fieldId}-over`} className={own.line}>
              {stand.kind === "under" ? fewestToSendWords(stand.fewest) : CUT_TO_SEND}
            </p>
          )}
          {!stopped && !sent && rest && <p className={own.line}>{doneOnceSentWords(weekNumber, rest)}</p>}
        </div>
      )}
      {canWrite && sent && !changedSinceSent && !changing && !pending && (
        <div className={own.sendRow}>
          <Button type="button" variant="secondary" onClick={() => setChanging(true)}>
            {CHANGE_MY_ANSWER}
          </Button>
        </div>
      )}
      {sendError && (
        <p className={styles.boxError} role="alert">
          {sendError}
        </p>
      )}

      {feedback && (
        <p className={own.line}>
          <a href="#feedback" className={styles.inlineLink}>
            {feedbackLinkWords(feedback)}
          </a>
        </p>
      )}

      {!feedback && (
        <div className={own.readers}>
          <p className={styles.readersLine}>{answerReadersWords(readers, leadName)}</p>
          <p className={styles.readersLine}>{othersReadWords(readers)}</p>
        </div>
      )}
    </div>
  );
}
