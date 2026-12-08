import { own } from "@/lib/applications/keys";
import { countWords } from "@/lib/applications/validate";

/**
 * HOW LONG A WRITTEN ANSWER SHOULD BE.
 *
 * A question can ask for at least `minWords` and at most `maxWords`. Either
 * may be absent. A long answer is 250 to 1,000 words unless its question says
 * otherwise (`LONG_ANSWER_WORDS`, for the form builder to start a new long
 * answer from).
 *
 * ONE COUNT, BOTH SIDES. `wordFit` is what the word meter shows while
 * somebody types and what `answersOutsideRange` asks before an application is
 * accepted, and it counts with `countWords` from
 * `src/lib/applications/validate.ts`, the counter the form already uses. So
 * the number on the screen is the number the server holds the answer to.
 *
 * A BOUND IS A WHOLE NUMBER, NOT BELOW NOUGHT. Anything else (a fraction,
 * NaN, a negative, a string) is read as no bound at all, so a damaged stored
 * question never refuses every answer.
 *
 * A BLANK ANSWER IS NOT HELD TO A RANGE. Whether a question must be answered
 * is the required check's to say (`isAnswered` in validate.ts); an optional
 * question left blank is fine, and anything written is counted.
 *
 * Pure: the same functions run on the server, in the browser and in a test.
 */

export type WordRange = {
  minWords?: number | null;
  maxWords?: number | null;
};

/** A new long answer's range: at least 250 words, at most 1,000. */
export const LONG_ANSWER_WORDS = Object.freeze({ minWords: 250, maxWords: 1000 } as const);

/** Where a count sits against a range. With no bound at all, every count is within. */
export type WordFit = "under" | "within" | "over";

/** A whole number of words not below nought, or null for no bound. */
function bound(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/** The range as it is held: each bound a whole number, or null. */
export function heldRange(range: WordRange): { minWords: number | null; maxWords: number | null } {
  return { minWords: bound(range.minWords), maxWords: bound(range.maxWords) };
}

/** How many words a piece of text has, and whether that is under, within or over the range. */
export function wordFit(text: string, range: WordRange): { count: number; fit: WordFit } {
  const count = countWords(text);
  const { minWords, maxWords } = heldRange(range);
  const fit: WordFit =
    minWords !== null && count < minWords ? "under" : maxWords !== null && count > maxWords ? "over" : "within";
  return { count, fit };
}

/** A question that may carry a range, as the server check reads it. */
export type RangedQuestion = WordRange & { id: string };

/**
 * The ids of the answers that are outside their question's range, in the
 * order of the questions, each once. Nothing else: no counts, no wording.
 *
 * For a route to call before it accepts a sent application. A question with
 * no answer, a blank answer or an answer that is not text is passed over:
 * those are other checks' to refuse. `answers` is read by each question's id
 * as its own key, so an id that only an object's prototype answers to finds
 * nothing.
 */
export function answersOutsideRange(
  questions: readonly RangedQuestion[],
  answers: Readonly<Record<string, unknown>> | null | undefined,
): string[] {
  const outside: string[] = [];
  for (const question of questions) {
    const value = own(answers, question.id);
    if (typeof value !== "string" || value.trim() === "") continue;
    if (wordFit(value, question).fit !== "within" && !outside.includes(question.id)) {
      outside.push(question.id);
    }
  }
  return outside;
}

/** A count with its thousands marked, the same on the server and in the browser: "1,000". */
const GROUPED = new Intl.NumberFormat("en-GB");
const number = (n: number) => GROUPED.format(n);
const words = (n: number) => `${number(n)} ${n === 1 ? "word" : "words"}`;

/** The range in words: "at least 250, at most 1,000", "at most 100", or "" for none. */
export function rangeWords(range: WordRange): string {
  const { minWords, maxWords } = heldRange(range);
  if (minWords !== null && maxWords !== null) return `at least ${number(minWords)}, at most ${number(maxWords)}`;
  if (minWords !== null) return `at least ${number(minWords)}`;
  if (maxWords !== null) return `at most ${number(maxWords)}`;
  return "";
}

/**
 * What the word meter says, on the screen and to a screen reader.
 *
 * On the screen: "180 words · at least 250, at most 1,000" while outside the
 * range, and "310 words ✓" once within it. To a screen reader the same, with
 * the mark said in words: "310 words, within the range".
 */
export function wordMeterWords(
  text: string,
  range: WordRange,
): { count: number; fit: WordFit; shown: string; spoken: string } {
  const { count, fit } = wordFit(text, range);
  const limits = rangeWords(range);
  if (limits === "") return { count, fit, shown: words(count), spoken: words(count) };
  if (fit === "within") {
    return { count, fit, shown: `${words(count)} ✓`, spoken: `${words(count)}, within the range` };
  }
  return { count, fit, shown: `${words(count)} · ${limits}`, spoken: `${words(count)}, ${limits}` };
}
