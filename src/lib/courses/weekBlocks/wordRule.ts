import type { TaskBlock, WordRange } from "./model";

/**
 * WHERE A COUNT OF WORDS STANDS AGAINST AN ANSWER'S FEWEST AND MOST, AND
 * WHAT THAT STOPS. One rule, asked by every place a written answer's or a
 * task's short answer's words are held to anything: the cards on the week
 * page (and in "See it as", from the same payload), the written answer's
 * save, Send and the week's old Submit, a task's Finish (`finishProblem`),
 * and the week's check that the reminders read (`weekCheck`).
 *
 * TWO RULES, DECIDED BY THE COURSE (`WordRule`):
 *
 *  - "intake", a course an intake of a per-course term names: under the
 *    fewest stops a send, a Submit and a Finish; over the most never stops
 *    anything (the count says so, and that is all). Typing always saves,
 *    after a send too.
 *  - "combined", every other course (a combined form's, and one no form
 *    names): exactly the rule there always was. Over the most stops a send, a
 *    Submit, a Finish and a change to an answer already sent; under the
 *    fewest stops nothing.
 *
 * Which rule a course takes is asked of one function on the server
 * (`wordRuleOfRun`), which the week page's payload carries; a page given no
 * rule (an older payload) draws the combined one. Where the payload's read of
 * the rule failed it says "unread" (`PageWordRule`): the page then blocks
 * nothing and shows no rule's refusal, and the route, which reads the rule
 * for itself at the press, decides and says its own sentence.
 *
 * Pure: the same functions run on the server, in the browser and in a test.
 */

export type WordRule = "intake" | "combined";

/** The rule a page draws by: the course's, or "unread" where the server could not read it. */
export type PageWordRule = WordRule | "unread";

/** Where a count stands: nothing written, under the fewest, between the ends (or with none), or over the most. */
export type WordsStand =
  | { kind: "empty"; words: 0 }
  | { kind: "under"; words: number; fewest: number }
  | { kind: "within"; words: number }
  | { kind: "over"; words: number; most: number };

/** The rule a payload names ("unread" kept as it is), the combined one for anything else (a page drawn from an older payload). */
export function wordRuleOf(value: unknown): PageWordRule {
  return value === "intake" || value === "unread" ? value : "combined";
}

/** Where `words` stands against `range` (null: no range, so anything written is within). */
export function wordsAgainst(words: number, range: WordRange | null): WordsStand {
  if (!Number.isFinite(words) || words <= 0) return { kind: "empty", words: 0 };
  if (range && range.min !== null && words < range.min) return { kind: "under", words, fewest: range.min };
  if (range && range.max !== null && words > range.max) return { kind: "over", words, most: range.max };
  return { kind: "within", words };
}

/**
 * Whether a send, the week's Submit or a task's Finish is stopped: under the
 * fewest on an intake's course, over the most on any other; never on a page
 * that could not read the rule, where the route decides at the press.
 */
export function stopsSending(stand: WordsStand, rule: PageWordRule): boolean {
  if (rule === "unread") return false;
  return rule === "intake" ? stand.kind === "under" : stand.kind === "over";
}

/** Whether a change to an answer already sent is not saved: over the most on a combined form's course; never on an intake's, nor on a page that could not read the rule. */
export function stopsChangeToSent(stand: WordsStand, rule: PageWordRule): boolean {
  return rule === "combined" && stand.kind === "over";
}

const wordsOf = (n: number) => `${n} ${n === 1 ? "word" : "words"}`;

/**
 * A word range as words: "200 to 300 words" (both ends, as every range was
 * written before an end could be left out), "at least 200 words" (a fewest
 * alone), "up to 300 words" (a most alone); "" for none. What "Copy as
 * Markdown" writes on a written answer's line and after "of" on a task's
 * Settings line, and what the pages and staff lines say.
 */
export function rangePhrase(range: WordRange | null): string {
  if (!range) return "";
  if (range.min !== null && range.max !== null) return `${range.min} to ${wordsOf(range.max)}`;
  if (range.min !== null) return `at least ${wordsOf(range.min)}`;
  if (range.max !== null) return `up to ${wordsOf(range.max)}`;
  return "";
}

const DASH = String.fromCharCode(0x2013);
const BOTH_ENDS = new RegExp(`(\\d+)\\s*(?:to|-|${DASH})\\s*(\\d+)\\s*words?\\b`, "i");
const FEWEST = /\bat\s+least\s+(\d+)\s*words?\b/i;
const MOST = /\bup\s+to\s+(\d+)\s*words?\b/i;

/**
 * The word range a piece of words says, read back from `rangePhrase`'s three
 * shapes wherever it sits in them ("(200 to 300 words, about 30 minutes)",
 * "at least 200 words", "up to 300 words"), the numbers as written: whether
 * they are a range an answer can have is the caller's to check. Null when
 * the words say none.
 */
export function rangeIn(text: string): WordRange | null {
  const both = BOTH_ENDS.exec(text);
  if (both) return { min: Number(both[1]), max: Number(both[2]) };
  const fewest = FEWEST.exec(text);
  if (fewest) return { min: Number(fewest[1]), max: null };
  const most = MOST.exec(text);
  if (most) return { min: null, max: Number(most[1]) };
  return null;
}

/** A task's short answer's range: its fewest and its most, or null when it says neither. */
export function taskWordRange(task: Pick<TaskBlock, "answerWords" | "answerFewest">): WordRange | null {
  const min = task.answerFewest ?? null;
  const max = task.answerWords;
  return min === null && max === null ? null : { min, max };
}
