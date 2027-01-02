import { countAnswerWords } from "@/lib/answers/wordRange";
import { countWords } from "@/lib/firestore/worksheets";
import { normalizeGivenLevels, type GivenLevel } from "../rubric";
import type { PageWordRule } from "../weekBlocks/wordRule";
import { readEarlierVersions, type EarlierVersion, type PieceFacts } from "../weekWork/versions";

/**
 * A WEEK'S WRITTEN ANSWER, AS ONE PERSON'S ROW.
 *
 * WHERE IT IS STORED. In `courseExerciseResponses`, the store a week's
 * answers already use, as an answer's row (no `kind`: `courseExercises.ts`,
 * "Two kinds of row"), addressed by `exerciseResponseId(runId, uid, weekId,
 * answerId)` where `answerId` is the Written answer block's id. Only routes
 * write it: the writer's own (`runs/[runId]/written-answers/[answerId]`) and
 * the reviewer's (`.../review`).
 *
 * COUNTED IN WORDS, NEVER CHARACTERS. A row a block week's written answer
 * stores always carries `words`, the count of what it holds when it was last
 * saved, counted by the course's word rule (`writtenWords`): on a course an
 * intake of a per-course term names, a run holding a letter or a digit, as a
 * task's short answer is counted (`countAnswerWords`); on every other course
 * as Worksheets count (`countWords`, imported, so the two can never differ).
 * Summer's answers have no `words`: `isWordCountedAnswer` is how a reader
 * that does not read the week tells the two apart, and every field summer's
 * rows hold keeps its meaning (`reviewStatus`, `seen` among it, is never
 * used for this).
 *
 * THE FIELDS ADDED, each written by one route:
 *  - `boxes`: an answer of labelled boxes (a one-page plan), box id to
 *    words; `text` holds an answer of one box. Never both.
 *  - `words`: the count of everything it holds.
 *  - `firstSentAt`: when it was FIRST sent, stored once and never moved: by
 *    its own Send (`.../written-answers/[answerId]/send`), or by the week's
 *    old Submit. `submittedAt` is stamped with it, as every reader of answers
 *    sent already reads (who finished counts it).
 *  - `sentAt`: when it was LAST sent, by its own Send, every time (the week
 *    stays open: an answer may be changed and sent again). Missing on an
 *    answer sent only by the old Submit, whose one send is `firstSentAt`.
 *  - `editedAt`: the latest change after it was first sent.
 *  - `earlierVersions`: the words it held before a change that crossed a
 *    line (the session, a send, feedback), oldest first
 *    (`src/lib/courses/weekWork/versions.ts`). Missing: one version.
 *  - `openedAt`, `openedByUid`: the lock an answer kept before weeks were
 *    submitted: set when one of its own reviewers first opened it on the
 *    review page, after which its writer could not change it. Nothing writes
 *    them now, and since the week stays open they lock nothing.
 *  - `reopenedAt`, `reopenedByUid`: the last time that lock was cleared,
 *    which the writer is told. Nothing writes them now.
 *  - `feedback`: `{ levels, comment, byUid, sentAt }`. A level for each row
 *    of the course's rubric (with its descriptor, as given) and a short
 *    comment. Never a mark, a score or a total.
 *
 * "LATE" is never stored: it is worked out when read, from the time of a
 * change or a send against the session the person was due at
 * (`src/lib/courses/weekWork/model.ts`). "After its deadline" (first sent
 * after the block's own deadline, before the session) travels on staff pages
 * only.
 *
 * Pure: no reads, no clock.
 */

export { countWords };

/**
 * WHAT A WORD IS IN A WRITTEN ANSWER, BY THE COURSE'S WORD RULE
 * (`src/lib/courses/weekBlocks/wordRule.ts`). The browser's counter and every
 * route that holds an answer to its words count with this, so the number on
 * the page is the number the server holds the answer to.
 *
 *  - "intake", a course an intake of a per-course term names: a word is a
 *    run of characters that are not white space holding at least one letter
 *    or digit, in any script (`countAnswerWords`, the one function that says
 *    what a word is on such a course, and the one a task's short answer is
 *    counted with on every course). So "don’t", "well-known", "3" and "e.g."
 *    are one each, and a dash, an ellipsis, a bullet or an emoji standing
 *    alone is none.
 *  - "combined", and "unread" (a page that could not read the rule, which
 *    holds nothing to it): any run of characters that are not white space,
 *    exactly as a written answer has always been counted (`countWords`).
 */
export function writtenWords(text: string, rule: PageWordRule): number {
  return rule === "intake" ? countAnswerWords(text) : countWords(text);
}

/**
 * Whether the two rules count these words differently, so that the course's
 * rule decides the count: only then does a route read the rule to count them.
 * Ordinary prose counts the same under both; a run with no letter or digit
 * in it (a dash, a bullet) is where they part.
 */
export function countTurnsOnRule(text: string, boxes: Record<string, string> | null): boolean {
  return answerWords(text, boxes, "intake") !== answerWords(text, boxes, "combined");
}

/** The caps the routes hold an answer and a comment to. */
export const WRITTEN_ANSWER_LIMITS = {
  /** What one answer may hold in all, in characters: a storage bound far over any word range. */
  maxChars: 40_000,
  /** One labelled box. */
  boxChars: 10_000,
  /** A reviewer's comment, in words: "Short and specific beats long". */
  commentWords: 300,
  commentChars: 3_000,
} as const;

/** Is this stored row a block week's written answer (counted in words)? Summer's answers are not. */
export function isWordCountedAnswer(data: { words?: unknown } | null | undefined): boolean {
  return typeof data?.words === "number";
}

/** A stored instant, from a Timestamp or a Date, or null. */
export function instantOf(value: unknown): Date | null {
  if (value instanceof Date) return value;
  const stamp = value as { toDate?: () => Date } | null | undefined;
  return stamp && typeof stamp.toDate === "function" ? stamp.toDate() : null;
}

export type WrittenFeedback = {
  levels: GivenLevel[];
  comment: string;
  byUid: string;
  sentAt: Date | null;
};

/** The fields a written answer's row adds, read. */
export type WrittenAnswerRecord = {
  /** An answer of one box; "" for an answer in boxes. */
  text: string;
  /** An answer in labelled boxes, box id to words; null for an answer of one box. */
  boxes: Record<string, string> | null;
  words: number;
  firstSentAt: Date | null;
  /** When it was last sent by its own Send, or null (sent only by the old Submit, or never). */
  sentAt: Date | null;
  editedAt: Date | null;
  /** Its earlier versions, oldest first; empty for an answer with one version. */
  earlierVersions: EarlierVersion[];
  openedAt: Date | null;
  openedByUid: string;
  /** When its writer last saved it (the row's `updatedAt`), or null. */
  savedAt: Date | null;
  reopenedAt: Date | null;
  reopenedByUid: string;
  feedback: WrittenFeedback | null;
};

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A stored row's written-answer fields, read. Never throws. */
export function readWrittenAnswer(data: Record<string, unknown>): WrittenAnswerRecord {
  let boxes: Record<string, string> | null = null;
  if (data.boxes && typeof data.boxes === "object" && !Array.isArray(data.boxes)) {
    boxes = {};
    for (const [id, value] of Object.entries(data.boxes as Record<string, unknown>)) {
      if (typeof value === "string") boxes[id] = value;
    }
  }
  const raw = data.feedback && typeof data.feedback === "object" ? (data.feedback as Record<string, unknown>) : null;
  const feedback: WrittenFeedback | null = raw
    ? {
        levels: normalizeGivenLevels(raw.levels),
        comment: str(raw.comment),
        byUid: str(raw.byUid),
        sentAt: instantOf(raw.sentAt),
      }
    : null;
  return {
    text: boxes ? "" : str(data.text),
    boxes,
    words: typeof data.words === "number" && Number.isFinite(data.words) && data.words >= 0 ? Math.floor(data.words) : 0,
    firstSentAt: instantOf(data.firstSentAt),
    sentAt: instantOf(data.sentAt),
    editedAt: instantOf(data.editedAt),
    earlierVersions: readEarlierVersions(data.earlierVersions),
    openedAt: instantOf(data.openedAt),
    openedByUid: str(data.openedByUid),
    savedAt: instantOf(data.updatedAt),
    reopenedAt: instantOf(data.reopenedAt),
    reopenedByUid: str(data.reopenedByUid),
    feedback: feedback && (feedback.levels.length > 0 || feedback.comment.trim()) ? feedback : null,
  };
}

/** A written answer as the rules of versions and reading read it (`src/lib/courses/weekWork/versions.ts`). */
export function answerPiece(record: WrittenAnswerRecord): PieceFacts {
  return {
    text: record.boxes ? "" : record.text,
    boxes: record.boxes,
    words: record.words,
    savedAt: record.savedAt,
    firstSentAt: record.firstSentAt,
    sentAt: record.sentAt,
    earlierVersions: record.earlierVersions,
  };
}

/**
 * Where one person's answer stands:
 *  - `not-started`: no row, or nothing written;
 *  - `draft`: written, never sent;
 *  - `sent`: sent, and nobody who reviews it has opened it, so its writer
 *    can still change it;
 *  - `opened`: opened by one of its reviewers, locked, no feedback yet;
 *  - `feedback`: feedback sent.
 */
export type AnswerState = "not-started" | "draft" | "sent" | "opened" | "feedback";

export function answerState(record: WrittenAnswerRecord | null): AnswerState {
  if (!record) return "not-started";
  if (record.feedback) return "feedback";
  if (record.firstSentAt) return record.openedAt ? "opened" : "sent";
  return record.words > 0 ? "draft" : "not-started";
}

/** Sent and waiting for feedback: opened or not (an opened answer with no feedback still waits). */
export function waitsForFeedback(record: WrittenAnswerRecord | null): boolean {
  const state = answerState(record);
  return state === "sent" || state === "opened";
}

/** The words of an answer, every box together, by the course's rule (`writtenWords`). */
export function answerWords(text: string, boxes: Record<string, string> | null, rule: PageWordRule): number {
  if (boxes) return Object.values(boxes).reduce((sum, value) => sum + writtenWords(value, rule), 0);
  return writtenWords(text, rule);
}

/**
 * The words of a stored answer WHERE ITS BLOCK ASKS FOR THEM NOW (`asked`:
 * its labelled boxes' ids; none for an answer of one box, whose words are its
 * text), as the week page counts them. After staff change an answer's boxes,
 * the row's stored count is of the shape it was last saved in until its
 * writer saves again; words left where the answer no longer asks are not
 * counted here. Counted by the course's rule (`writtenWords`).
 */
export function wordsWhereAsked(data: Record<string, unknown>, asked: readonly string[], rule: PageWordRule): number {
  if (asked.length === 0) return typeof data.text === "string" ? writtenWords(data.text, rule) : 0;
  const boxes = data.boxes && typeof data.boxes === "object" && !Array.isArray(data.boxes) ? (data.boxes as Record<string, unknown>) : {};
  return asked.reduce((sum, id) => sum + (typeof boxes[id] === "string" ? writtenWords(boxes[id] as string, rule) : 0), 0);
}

/** What `wordsWhereAsked` counts, as it stands where the answer asks now: whether the course's rule decides it. */
export function countWhereAskedTurnsOnRule(data: Record<string, unknown>, asked: readonly string[]): boolean {
  return wordsWhereAsked(data, asked, "intake") !== wordsWhereAsked(data, asked, "combined");
}

/**
 * A stored row read as Send and the week's old Submit hold it: its count is
 * the words where the answer asks now (`wordsWhereAsked`), never a count kept
 * from an older shape, so nothing is sent for words the page does not count.
 * Counted by the course's rule, as the page counts them.
 */
export function readWrittenAnswerAsAsked(data: Record<string, unknown>, asked: readonly string[], rule: PageWordRule): WrittenAnswerRecord {
  return { ...readWrittenAnswer(data), words: wordsWhereAsked(data, asked, rule) };
}

/**
 * The name of the answer in running text, from its part's title: "your
 * threat model" from "Your threat model, the week’s written answer", or
 * "your written answer" when the title does not name it that way.
 */
export function answerNameOf(partTitle: string): string {
  const named = partTitle
    .replace(/,\s*the week[’']s (?:one )?written (?:answer|piece)\s*$/i, "")
    .trim();
  if (/^your\s+\S/i.test(named) && named.length <= 80) return `your ${named.replace(/^your\s+/i, "")}`;
  return "your written answer";
}
