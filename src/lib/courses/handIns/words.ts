import type { WordRange } from "@/lib/courses/weekBlocks/model";
import { leadNamesOf, type LeadNames } from "@/lib/courses/leadNames";
import { namesAnd, rangeLineWords } from "@/lib/courses/writtenAnswerWords";
import type { FinishProblem, LinkProblem } from "./model";

/**
 * THE WORDS OF A TASK AND A LINK BOX, as a participant meets them on their
 * week's page, and as the routes refuse. Sentence case, British English, no
 * dashes.
 *
 * Pure, with nothing but words.
 */

/** Over the task's title. */
export const TASK_EYEBROW = "Task";
/** The press that finishes a task, whatever it asks for. */
export const FINISH_THE_TASK = "Finish the task";
export const FINISHING = "Finishing…";
/** The box's placeholder. */
export const PASTE_A_LINK = "Paste a link";
/** The short answer's placeholder. */
export const A_FEW_SENTENCES = "A few sentences";
/** Beside a link that is one: it opens in a new tab for its owner, which proves the address, not the sharing. */
export const CHECK_IT_OPENS = "Check it opens";
export const GOOGLE_DOCS_LINK = "Google Docs link";
export const GOOGLE_DRIVE_LINK = "Google Drive link";
/** Under a box that takes Google Drive or Docs only, when the link is wrong. */
export const NOT_A_GOOGLE_LINK = "That isn’t a Google Drive or Docs link.";
export const HOW_TO_COPY_A_GOOGLE_LINK = "In your document, press Share, then Copy link, and paste it here.";
/** Under a box that takes any site, when what is typed is not one https address. */
export const NOT_A_LINK = "That isn’t a link. Paste one full address that starts with https://.";
export const LINK_TOO_LONG = "That link is too long to keep. Use the address your browser shows, or a shorter link to the same page.";
/** Once finished. */
export const TASK_FINISHED = "Finished";
export const SAVED = "Saved";
export const SAVING = "Saving…";
export const NOT_SAVED = "Not saved. It tries again as you type.";

/** The routes' refusals. */
export const TASK_NOT_HERE = "That task isn’t on this week any more. Reload the page.";
export const LINK_BOX_NOT_HERE = "That box isn’t on this week any more. Reload the page.";
export const ONLY_TAKING_PART = "Only somebody taking part in this course can do its tasks.";
export const ANSWER_TOO_LONG = "That answer is too long to keep.";
export const FINISH_FAILED = "That didn’t finish. Check your connection and try again.";
export const SAVE_FAILED = "Couldn’t save that just now. It tries again as you type.";

/** "Google Drive or Docs only." and what to set, naming who it should open for. */
export function driveOnlyHintWords(openFor: readonly string[]): string {
  const who = openFor.length > 0 ? namesAnd(openFor) : "your facilitator";
  return `Google Drive or Docs only. Set sharing to “Anyone with the link”, so it opens for ${who}.`;
}

/** "Up to 80 words. Saves as you type.": under an empty short answer. Where nothing is kept ("See it as"), the limit alone. */
export function upToWords(most: number, keeps = true): string {
  return keeps ? `Up to ${most} words. Saves as you type.` : `Up to ${most} words.`;
}

/**
 * Under an empty short answer on an intake's course: its range as the page
 * says it, "50 to 80 words. Saves as you type.", "At least 50 words. Saves as
 * you type.", or "Up to 80 words. Saves as you type." as it always read.
 * Where nothing is kept ("See it as"), the range alone.
 */
export function answerRangeLineWords(range: WordRange, keeps = true): string {
  const line = rangeLineWords(range);
  return keeps ? `${line}. Saves as you type.` : `${line}.`;
}

/** "35 of 80 words": under a short answer with words in it. */
export function wordsOfWords(words: number, most: number): string {
  return `${words} of ${most} words`;
}

/** "Saved at 2:14pm". */
export function savedAtWords(clock: string): string {
  return `Saved at ${clock}`;
}

/** "Finished Tue 3 Nov". */
export function finishedOnWords(day: string): string {
  return `${TASK_FINISHED} ${day}`;
}

/**
 * Who can read a task's link and short answer, under its button: the group's
 * facilitators and the programme's lead by first name, then "and the admins
 * can read this, with your name. Other people in your group can’t. You can
 * change it later." For a facilitator's own work, the lead and the admins
 * only. With `changeable` false (a piece asked for again whose new version
 * has been read, which can't be changed now) the last sentence is left out
 * and nothing is said in its place.
 */
export function taskReadersWords(names: readonly string[], changeable = true): string {
  return `${namesAnd([...names, "the admins"])} can read this, with your name. Other people in your group can’t.${changeable ? ` ${CHANGE_IT_LATER}` : ""}`;
}

/** A facilitator's own: "Only Claudia and the admins …", every lead named ("Only Claudia, Tess and the admins …"). */
export function facilitatorTaskReadersWords(leadName: LeadNames, changeable = true): string {
  return `Only ${namesAnd([...leadNamesOf(leadName), "the admins"])} can read this, with your name.${changeable ? ` ${CHANGE_IT_LATER}` : ""}`;
}

/** The last sentence of who reads a task or a link box, while it can still be changed. */
const CHANGE_IT_LATER = "You can change it later.";

/**
 * Under a disabled "Finish the task" on a task closed by a short answer alone,
 * asked for again, while the answer is the one asked about; and the finish
 * route's refusal of the same press (`answerUnchangedSinceAsk`).
 */
export const CHANGE_YOUR_ANSWER_FIRST = "Change your answer, then finish the task to hand it in again.";

/** Under a disabled "Finish the task": what to add first. */
export function addFirstWords(missing: { link: boolean; answer: boolean }): string {
  if (missing.link && missing.answer) return "Add your link and your short answer first.";
  if (missing.link) return "Add your link first.";
  return "Add your short answer first.";
}

/** What a link problem says. */
export function linkProblemWords(problem: LinkProblem): string {
  if (problem === "notGoogle") return NOT_A_GOOGLE_LINK;
  if (problem === "tooLong") return LINK_TOO_LONG;
  return NOT_A_LINK;
}

/** What stops a task being finished, in one sentence. */
export function finishProblemWords(problem: FinishProblem): string {
  switch (problem.kind) {
    case "missing":
      return addFirstWords(problem);
    case "link":
      return linkProblemWords(problem.problem);
    case "overWords":
      return `Your short answer is ${problem.words} words. The most is ${problem.most}.`;
    case "underWords":
      return `Your short answer is ${problem.words} ${problem.words === 1 ? "word" : "words"}. Write at least ${problem.fewest} to finish the task.`;
    case "tooLong":
      return ANSWER_TOO_LONG;
  }
}
