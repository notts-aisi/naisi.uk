/**
 * EVERY SENTENCE ABOUT APPLYING TO FACILITATE A COURSE, in one place: the
 * Settings card staff set the form up on, the page a person applies on, and
 * each refusal of their routes.
 *
 * Pure words, with no server import, so the routes, the pages and the tests
 * read the same sentences.
 */
import { rangeWords } from "@/lib/answers/wordRange";
import { leadNamesOf, leadsInWords, type LeadNames } from "@/lib/courses/leadNames";
import { COULD_NOT_SAVE as APPLY_COULD_NOT_SAVE, NO_SUCH_FORM } from "@/lib/applications/intakes/apply/model";

// ---------------------------------------------------------------------------
// The Settings card (an admin and the intake's lead)
// ---------------------------------------------------------------------------

export const CARD_TITLE = "Applying to facilitate";
export const startFrom = (term: string) => `Start from ${term}’s questions`;
export const NO_EARLIER = "No earlier term has questions for facilitators.";
export const CLOSES_LABEL = "Applications to facilitate close on";
export const NOT_OPEN_YET = "Not open yet: set a closing day and at least one question.";
export const LOCKED = "Questions can’t change once somebody has sent an application to facilitate.";
export const ADDRESS_LINE = "People apply at this address:";
export const COPY_LINK = "Copy link";
export const LINK_COPIED = "Link copied.";
export const LINK_NOT_COPIED = "This browser did not copy it. Select the address and copy it yourself.";
export const CUT_TO_FIT = "A question over 600 characters was cut to fit.";
export const closedOn = (day: string) => `Applications to facilitate closed on ${day}.`;
export const QUESTIONS_TITLE = "Questions";
export const NO_QUESTIONS = "No questions yet.";
export const ADD_A_QUESTION = "Add a question";
export const SAVE_QUESTIONS = "Save questions";
export const SAVE_DAY = "Save the day";
export const CLEAR_DAY = "Clear the day";
export const QUESTION_LABEL = "Question";
export const TYPE_LABEL = "Type";
export const OPTIONS_LABEL = "Options, one a line";
export const REQUIRED_LABEL = "Needs an answer";
export const MOVE_UP = "Move up";
export const MOVE_DOWN = "Move down";
export const REMOVE = "Remove";
export const questionNumber = (n: number) => `Question ${n}`;
export const helpShown = (help: string) => `Shown under the question: ${help}`;
export const wordsAsked = (range: string) => `Answers take ${range} words.`;

/**
 * What a question carries that the card does not change, drawn read only
 * under it: its help text and its word bounds (a question copied from an
 * earlier term keeps both, and an applicant is held to the bounds). Empty
 * for a question that carries neither.
 */
export function carriedLines(question: { help: string; minWords: number | null; maxWords: number | null }): string[] {
  const lines: string[] = [];
  if (question.help.trim()) lines.push(helpShown(question.help.trim()));
  const range = rangeWords({ minWords: question.minWords, maxWords: question.maxWords });
  if (range) lines.push(wordsAsked(range));
  return lines;
}
export const LOADING = "Loading…";
export const NOT_LOADED = "This could not be read. Reload the page to try again.";

// Refusals of the card's routes.
export const NOT_FOUND = "Not found";
export const QUESTIONS_THERE = "This form has questions already, so nothing was copied.";
export const NOTHING_TO_START_FROM = "That term has no questions for facilitators.";
export const SETTINGS_UNREADABLE = "This course’s settings could not be read, so nothing changed.";
export const COULD_NOT_SAVE_FORM = "That did not save. Try again.";
export const SAY_WHICH_TERM = "Say which term to start from.";
/**
 * A course taken off its term: the words every other write to an intake's
 * Settings answers (`TAKEN_OFF` in `src/lib/applications/intakes/write.ts`,
 * which this file cannot import: it is read by the public page too).
 * `tests/facilitator-apply.test.mjs` holds the two the same.
 */
export const TAKEN_OFF = "This course has been taken off its term, so its intake can’t be changed.";

// ---------------------------------------------------------------------------
// The page a person applies on
// ---------------------------------------------------------------------------

export const applyTitle = (course: string) => `Apply to facilitate ${course}`;
export const closesLine = (day: string) => `Applications to facilitate close on ${day}.`;
export const notOpen = (course: string) => `Applications to facilitate ${course} aren’t open.`;
export const APPROVED_FIRST = "You can apply to facilitate once your account is approved.";
export const SEND = "Send";

/** The first sentence of the line after Send, alone: what stays true once no email is still to come. */
export const receivedLine = (course: string) => `We’ve got your application to facilitate ${course}.`;

/**
 * After Send, and whenever the sent application is read back while it waits
 * for a decision. It promises an email: the decision's writer sends one for
 * each decision. Every lead who stands is named, the lead first and an
 * intake's co-leads after; with no lead named on the course, the lead's name
 * is left out. Once it is decided (its email has been sent), or once nobody
 * can decide it (the course taken off its term, or a term that takes no
 * writes), the page says `receivedLine` alone, which promises nothing.
 */
export function sentLine(course: string, leadFirstName: LeadNames): string {
  const leads = leadNamesOf(leadFirstName);
  const readers = leads.length > 0 ? `${leadsInWords([...leads, "the course’s reviewers", "NAISI’s admins"])} read it` : "The course’s reviewers and NAISI’s admins read it";
  return `${receivedLine(course)} ${readers}, and we’ll email you when it’s decided.`;
}

// Refusals of the person's routes, and the page's own lines.
/** A term, an intake or a run that is not there, the same to everybody: the course application's own words. */
export const NOT_HERE = NO_SUCH_FORM;
/** A draft that did not save: the course application's saver's own words, never that something was not sent. */
export const COULD_NOT_SAVE = APPLY_COULD_NOT_SAVE;
/** A session that is no member's account (a collaborator's): the applicant gate's words for an account that cannot apply. */
export const CANNOT_APPLY = "This account cannot apply.";
export const CONFIRM_UNI_EMAIL_FIRST = "Confirm your university email on your profile, then you can apply to facilitate.";
export const CONFIRM_WEEK_FIRST = "Choose your main campus and press “Yes, this is right” under your week, then send.";
export const SENT_ALREADY = "You’ve sent this application.";
export const NOTHING_YET = "Answer the questions first, then send.";
export const NOT_A_QUESTION = "That question isn’t on this form any more. Reload the page.";
export const ANSWERS_NEED_WORK = "Some answers need changing before you can send.";
export const COULD_NOT_SEND = "We could not send that. Try again in a moment.";
export const SENDING = "Sending…";
export const WEEK_TITLE = "When you’re free";
