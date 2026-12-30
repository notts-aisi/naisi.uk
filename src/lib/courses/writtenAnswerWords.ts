import { leadNamesOf, type LeadNames } from "./leadNames";
import { londonClockLabel, londonDayLabel } from "./londonLabels";
import { clockWords, dayWords } from "./sessionChange/words";
import type { When, WordRange } from "./weekBlocks/model";
import { rangePhrase } from "./weekBlocks/wordRule";

/**
 * EVERY WORD THE WRITTEN ANSWER SAYS, in one file, so
 * the pages and the routes say one thing.
 *
 * The boards' words are kept exactly, apostrophes and all. Where a board
 * draws nothing (a facilitator's own answer, a refusal),
 * the words are written here in the boards' voice and listed in the build
 * notes for the boards' designers to confirm.
 *
 * Never "exercise" for the written answer, and never a mark, a score or a
 * total: nothing is counted but words. Feedback on it is a signed comment,
 * whose words are feedback's own (`feedback/words.ts`).
 *
 * The week stays open (`src/lib/courses/weekWork/`): an answer has its own
 * Send, and the words its pages say of it being sent are "Sent". Nothing is
 * submitted, locked or reopened. Who reads it, until when it can change and
 * how late anything was are the week's own words (`weekWork/words.ts`).
 */

const SMALL_NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** "four", as the boards write a small count in running text; digits from 11. */
export function numberWords(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < SMALL_NUMBERS.length ? SMALL_NUMBERS[n] : String(n);
}

/** "Rahul and Sofia", "Rahul, Sofia and Tom". */
export function namesAnd(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Rahul or Sofia", "Rahul, Sofia or Tom". */
export function namesOr(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** "Mon 16 Nov, 10:42pm", an instant as the reading pages date it. */
export function dayAndClockWords(at: Date): string {
  return `${londonDayLabel(at)}, ${londonClockLabel(at)}`;
}

// ---------------------------------------------------------------------------
// The writer's own route: refusals
// ---------------------------------------------------------------------------

export const ANSWER_NOT_HERE = "That answer isn’t on this week any more. Reload the page.";
/** A save that still asks to send: the page was opened before an answer had its own Send. */
export const ANSWER_SEND_RELOAD = "Reload the page to send your written answer.";
export const ANSWER_SENT_CANNOT_EMPTY = "A sent answer can’t be empty. Write it again, or leave it as it was.";
export const ANSWER_TOO_LONG_TO_STORE = "That’s longer than an answer can be. Cut it down and try again.";
export const ANSWER_NOT_SAVED = "Couldn’t save that just now. It tries again as you type.";

/** The top of the word range is a limit (the guides: "Word limits are limits, not targets"). */
export function overLimitWords(words: number, limit: number, alreadySent: boolean): string {
  return alreadySent
    ? `That’s ${words} words, over the limit of ${limit}, so this change isn’t saved. Cut it to ${limit} or fewer.`
    : `That’s ${words} words. The limit is ${limit}: cut it to ${limit} or fewer to send it.`;
}

// ---------------------------------------------------------------------------
// The week page
// ---------------------------------------------------------------------------

export const WRITTEN_ANSWER = "Written answer";
export const YOUR_ANSWER = "Your answer";
/**
 * Above the box of an answer whose question now asks for it in another
 * shape (one box, or labelled boxes): what its writer wrote in the shape
 * before, read only, with when it was saved.
 */
export const WRITTEN_BEFORE_THE_BOXES_CHANGED = "What you wrote before this answer’s boxes changed";
export const DRAFT = "Draft";
export const SENT = "Sent";
export const FEEDBACK = "Feedback";
export const DUE_TONIGHT = "Due tonight";
export const DUE_TODAY = "Due today";

/** "12 words", "1 word". */
export function plainCountWords(words: number): string {
  return `${words} ${words === 1 ? "word" : "words"}`;
}

/**
 * The count on a combined form's course, as it always read: "241 words · 250
 * to 350", or "241 words" for an answer with no range. A range with one end
 * (none is stored on such a course yet): "241 words · at least 250", "241
 * words · up to 350".
 */
export function wordCountWords(words: number, range: WordRange | null): string {
  const count = plainCountWords(words);
  if (!range || (range.min === null && range.max === null)) return count;
  if (range.min !== null && range.max !== null) return `${count} · ${range.min} to ${range.max}`;
  return range.min !== null ? `${count} · at least ${range.min}` : `${count} · up to ${range.max}`;
}

/**
 * The count on an intake's course, from where it stands (`wordsAgainst`):
 * "120 of at least 200 words" under the fewest (Send is off), "340 words, aim
 * for 300 or fewer" over the most (a suggestion: Send stays on), "120 words,
 * up to 300" under a most with no fewest, and the count alone otherwise
 * ("250 words", "1 word"). Nothing written counts as none against the
 * fewest: "0 of at least 200 words".
 */
export function wordCountAgainstWords(words: number, range: WordRange | null): string {
  const count = plainCountWords(words);
  if (!range) return count;
  if (range.min !== null && words < range.min) return `${words} of at least ${plainCountWords(range.min)}`;
  if (range.max !== null && words > range.max) return `${count}, aim for ${range.max} or fewer`;
  if (range.min === null && range.max !== null) return `${count}, up to ${range.max}`;
  return count;
}

/**
 * A word range in words, as the Markdown, the staff pages and the page's own
 * line write it: "250 to 350 words", "at least 200 words", "up to 300 words";
 * "" for none.
 */
export function rangeWords(range: WordRange | null): string {
  return rangePhrase(range);
}

/** The range as a line of its own, on the answer's card: "200 to 300 words", "At least 200 words", "Up to 300 words". */
export function rangeLineWords(range: WordRange | null): string {
  const said = rangeWords(range);
  return said ? said.charAt(0).toUpperCase() + said.slice(1) : "";
}

/** Under a Send that is off, on an intake's course: "Write at least 200 words to send it." */
export function fewestToSendWords(fewest: number): string {
  return `Write at least ${plainCountWords(fewest)} to send it.`;
}

/** Send and the week's old Submit, refused under the fewest: "Your written answer is 120 words. Write at least 200 to send it." */
export function underFewestWords(words: number, fewest: number): string {
  return `Your written answer is ${plainCountWords(words)}. Write at least ${fewest} to send it.`;
}

/** "noon" for 12:00, the house clock otherwise ("5:30pm"), "" for none. */
function dueClock(hhmm: string | null | undefined): string {
  if (!hhmm) return "";
  return hhmm === "12:00" ? "noon" : clockWords(hhmm);
}

/**
 * The due line, from the group's own calendar (`dueMoment`) and the course's
 * day-before time: "Due by the end of today, Mon 16 Nov." (the board),
 * "Due by noon, Mon 2 Nov.", "Due before your session, Tue 17 Nov.". With
 * no date to give (no group yet), the rule alone.
 *
 * `staff`: the same words for the week editor's written answer card, which
 * speaks of "the session" and of no reader's day ("Due by noon the day before
 * the session.", "Due before the session."), so the editor says the course's
 * own time exactly as a participant will read it.
 */
export function dueLineWords(
  rule: When,
  due: { dateKey: string } | null,
  options: { todayKey: string; dayBeforeTime: string | null; first: boolean; staff?: boolean },
): string {
  const session = options.staff ? "the session" : options.first ? "your first session" : "your session";
  const day = due ? dayWords(due.dateKey) : "";
  const today = Boolean(due && due.dateKey === options.todayKey);
  if (rule === "dayBefore") {
    const clock = dueClock(options.dayBeforeTime);
    const by = clock ? `by ${clock}` : "by the end of";
    if (!day) return clock ? `Due by ${clock} the day before ${session}.` : `Due by the end of the day before ${session}.`;
    if (clock) return today ? `Due ${by} today, ${day}.` : `Due ${by}, ${day}.`;
    return today ? `Due by the end of today, ${day}.` : `Due by the end of the day, ${day}.`;
  }
  const lead = rule === "atSession" ? `Due at ${session}` : `Due before ${session}`;
  return day ? `${lead}, ${day}.` : `${lead}.`;
}

/**
 * The line under the box about who reads it, and that they may leave
 * feedback. A fellow's: "Rahul and Sofia read it before your session and may
 * give feedback on it." A facilitator's own is read by the lead and admins,
 * outside the session. No rubric level comes back: feedback is a comment.
 */
export function readersFeedbackWords(readers: { kind: "facilitators"; names: string[] } | { kind: "lead"; leadName: LeadNames }): string {
  if (readers.kind === "facilitators") {
    const who = readers.names.length > 0 ? namesAnd(readers.names) : "Your facilitators";
    return `${who} read it before your session and may give feedback on it.`;
  }
  const leads = leadNamesOf(readers.leadName);
  const who = leads.length > 0 ? namesAnd([...leads, "admins"]) : "Admins";
  return `${who} read it and may give feedback on it.`;
}

/** "Sent Mon 16 Nov, 10:42pm." */
export function sentLineWords(at: Date): string {
  return `Sent ${dayAndClockWords(at)}.`;
}

/** "Feedback from Rahul". */
export function feedbackFromWords(byName: string): string {
  return `Feedback from ${byName}`;
}

/** "Draft · 241 words" (the week page's This week). */
export function draftStateWords(words: number): string {
  return `${DRAFT} · ${words} ${words === 1 ? "word" : "words"}`;
}

/** "Sent Mon 16 Nov" (the programme page's task row). */
export function sentOnWords(at: Date): string {
  return `Sent ${londonDayLabel(at)}`;
}

// ---------------------------------------------------------------------------
// Written answers, as the people running a group read them
// ---------------------------------------------------------------------------

export const NOT_SENT_YET = "Not sent yet";
export const NOT_STARTED = "Not started";
export const LATE = "Late";

/** "Sent Mon 16 Nov, 10:42pm": when an answer to give feedback on was sent. */
export function listSentWords(at: Date): string {
  return `Sent ${dayAndClockWords(at)}`;
}

/** "Not sent, read since the session, Wed 18 Nov, 3pm": an answer its readers may read because the session started before it was sent. */
export function listReadSinceWords(at: Date): string {
  return `Not sent, read since the session, ${dayAndClockWords(at)}`;
}

/**
 * The line under a written answer on the reading view of a person's week (the
 * week stays open): "Amara can change it until the programme closes. Before
 * the session you read it as last sent; from the session, as it stands."
 */
export function reviewWeekLineWords(firstName: string): string {
  return `${firstName} can change it until the programme closes. Before the session you read it as last sent; from the session, as it stands.`;
}

/** "The question · 250 to 350 words", "The question · at least 200 words". */
export function theQuestionWords(range: WordRange | null): string {
  const said = rangeWords(range);
  return said ? `The question · ${said}` : "The question";
}

/** "43 words". */
export function commentCountWords(words: number): string {
  return `${words} ${words === 1 ? "word" : "words"}`;
}
