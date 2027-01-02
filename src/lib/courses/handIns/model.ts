import { countAnswerWords } from "@/lib/answers/wordRange";
import { answerLinkTarget } from "@/lib/answers/answerLink";
import { linkProblem as applicationLinkProblem } from "@/lib/applications/intakes/apply/answers";
import { EXERCISE_LIMITS, TASK_ANSWER_MAX_CHARS } from "@/lib/firestore/courseExercises";
import { closesWithAnswer, closesWithLink, type LinkBoxBlock, type TaskBlock } from "../weekBlocks/model";
import { stopsSending, taskWordRange, wordsAgainst, type PageWordRule } from "../weekBlocks/wordRule";

/**
 * A PERSON'S OWN TASK AND LINK BOX, AS ARITHMETIC: whether a link is one the
 * box takes, whether a task can be finished, and what to say when it cannot.
 * One module, read by the routes that save and finish and by the page that
 * draws the boxes, so the page never says a link is fine that the server
 * then refuses.
 *
 * THE LINK CHECK IS THE APPLICATION'S. "Google Drive or Docs only" is
 * decided by the very check an application's link questions use
 * (`linkProblem` in `src/lib/applications/intakes/apply/answers.ts`): an
 * https address on `drive.google.com` or `docs.google.com` and no other site,
 * with no port and nothing before the site. A box takes ONE address, so a
 * second one, or words around it, is not a link; and it is at most the
 * store's length for a link (`EXERCISE_LIMITS.linkUrl`).
 *
 * Pure.
 */

/** The longest link a task or a link box keeps, in characters: the store's own measure. */
export const HAND_IN_LINK_MAX = EXERCISE_LIMITS.linkUrl;

/** What is wrong with a link: not one at all (or not https), not on Google Drive or Docs when the box asks, or too long. */
export type LinkProblem = "notALink" | "notGoogle" | "tooLong";

/**
 * What is wrong with `typed` as the one link of a box that takes `driveOnly`
 * addresses or any, or null when it is a link the box takes. Empty is no
 * link, which is not a problem: the caller decides whether one is needed.
 */
export function handInLinkProblem(typed: string, driveOnly: boolean): LinkProblem | null {
  const link = typed.trim();
  if (!link) return null;
  if (link.length > HAND_IN_LINK_MAX) return "tooLong";
  // One address, nothing around it, https, a site that is a name: the reader's own rule for an Open button.
  if (/\s/.test(link) || answerLinkTarget(link, { httpsOnly: true }) === null) return "notALink";
  if (applicationLinkProblem({ googleOnly: driveOnly }, link) !== null) return driveOnly ? "notGoogle" : "notALink";
  return null;
}

/** Where "Check it opens" goes: the address as the platform's parser writes it out, never the typed text; null for none. */
export function handInLinkHref(typed: string): string | null {
  return answerLinkTarget(typed.trim(), { httpsOnly: true })?.href ?? null;
}

/** The site a link goes to, for its chip and its Open button ("docs.google.com"), or null for one that is not a link. */
export function handInLinkHost(typed: string): string | null {
  return answerLinkTarget(typed.trim(), { httpsOnly: true })?.host ?? null;
}

/** "Google Docs link", "Google Drive link": the chip under a box once its link is one Google's two sites take; null otherwise. */
export function googleLinkKind(typed: string): "docs" | "drive" | null {
  const host = handInLinkHost(typed);
  if (host === "docs.google.com") return "docs";
  if (host === "drive.google.com") return "drive";
  return null;
}

/** What is missing before a task can be finished, or wrong with what it holds. */
export type FinishProblem =
  | { kind: "missing"; link: boolean; answer: boolean }
  | { kind: "link"; problem: LinkProblem }
  | { kind: "overWords"; words: number; most: number }
  /** Under the fewest, on an intake's course. */
  | { kind: "underWords"; words: number; fewest: number }
  /** An answer longer than the store keeps. */
  | { kind: "tooLong" };

/**
 * Whether a task, holding this link and this answer, can be finished: a tick
 * asks for nothing; a link asks for a link the box takes; a short answer asks
 * for words, held to the task's fewest and most by the course's word rule
 * (`weekBlocks/wordRule.ts`; the combined form's when none is given): on an
 * intake's course at least its fewest, and over its most finishes; on any
 * other course no more than its most, as always. Null when it can be.
 */
export function finishProblem(
  task: Pick<TaskBlock, "closes" | "driveOnly" | "answerWords" | "answerFewest">,
  linkUrl: string,
  text: string,
  rule: PageWordRule = "combined",
): FinishProblem | null {
  const wantsLink = closesWithLink(task.closes);
  const wantsAnswer = closesWithAnswer(task.closes);
  const link = linkUrl.trim();
  const answer = text.trim();
  const missingLink = wantsLink && !link;
  const missingAnswer = wantsAnswer && countAnswerWords(answer) === 0;
  if (missingLink || missingAnswer) return { kind: "missing", link: missingLink, answer: missingAnswer };
  if (wantsLink) {
    const problem = handInLinkProblem(link, task.driveOnly);
    if (problem) return { kind: "link", problem };
  }
  if (wantsAnswer) {
    if (answer.length > TASK_ANSWER_MAX_CHARS) return { kind: "tooLong" };
    const stand = wordsAgainst(countAnswerWords(answer), taskWordRange(task));
    if (stand.kind === "under" && stopsSending(stand, rule)) return { kind: "underWords", words: stand.words, fewest: stand.fewest };
    if (stand.kind === "over" && stopsSending(stand, rule)) return { kind: "overWords", words: stand.words, most: stand.most };
  }
  return null;
}

/**
 * What a save of a task keeps of what was sent: the link and the answer, each
 * only when the task asks for it NOW and it was sent (ends trimmed), and null
 * for a part that was not sent or that the task does not ask for. A part left
 * null is left as it is stored. So once a task's "what finishes it" changes,
 * a part it no longer asks for is neither refused nor stored, and whatever was
 * saved for it stays as it was; the person can go on saving the parts it does
 * ask for.
 */
export type TaskSaveParts = { linkUrl: string | null; text: string | null };

export function taskSaveParts(task: Pick<TaskBlock, "closes">, sent: { linkUrl?: unknown; text?: unknown }): TaskSaveParts {
  return {
    linkUrl: closesWithLink(task.closes) && typeof sent.linkUrl === "string" ? sent.linkUrl.trim() : null,
    text: closesWithAnswer(task.closes) && typeof sent.text === "string" ? sent.text.trim() : null,
  };
}

/**
 * A TASK CLOSED BY A SHORT ANSWER ALONE, ASKED FOR AGAIN, IS HANDED IN AGAIN
 * ONLY ONCE ITS ANSWER HAS CHANGED (the owner, 2 Jan 2027): whether the
 * answer as it stands holds the words that stood when the ask was made
 * (`askedText`, the ask's own copy of them, `copy.text`), each trimmed by
 * `taskSaveParts` as a save trims them and then compared as a save compares
 * them, so an answer changed and then changed back is unchanged. False for
 * every other task and for an ask that kept no copy: a task closed by a tick
 * alone, and one closed by a link, hand in again as they always did. The
 * card (what it offers) and the finish route (what it refuses) both ask it.
 */
export function answerUnchangedSinceAsk(task: Pick<TaskBlock, "closes">, text: string, askedText: string | null): boolean {
  if (task.closes !== "answer" || askedText === null) return false;
  return taskSaveParts(task, { text }).text === taskSaveParts(task, { text: askedText }).text;
}

/**
 * Whether the parts a save keeps (`taskSaveParts`) may be stored, whatever is
 * missing: what a save as you type checks. A link the box does not take, and
 * an answer longer than the store keeps, are refused; over the task's most
 * words is saved, and refused only by Finish.
 */
export function saveProblem(task: Pick<TaskBlock, "driveOnly">, parts: TaskSaveParts): FinishProblem | null {
  if (parts.linkUrl) {
    const problem = handInLinkProblem(parts.linkUrl, task.driveOnly);
    if (problem) return { kind: "link", problem };
  }
  if (parts.text && parts.text.length > TASK_ANSWER_MAX_CHARS) return { kind: "tooLong" };
  return null;
}

/**
 * What the page sends as a person types into a task: only the parts the task
 * asks for now, and its link only once it is one the box takes (an emptied box
 * sends "", which clears it). A link the box does not take is not sent, so
 * the link stored stays as it was while the box says what is wrong with the
 * one typed: the answer still saves meanwhile, even when the stored link is
 * one the task no longer takes (its sites changed after it was saved), and
 * replacing or emptying the link is what changes it.
 */
export function taskSaveBody(
  task: Pick<TaskBlock, "closes" | "driveOnly">,
  typed: { link: string; text: string },
): { linkUrl?: string; text?: string } {
  const out: { linkUrl?: string; text?: string } = {};
  if (closesWithLink(task.closes) && handInLinkProblem(typed.link, task.driveOnly) === null) out.linkUrl = typed.link.trim();
  if (closesWithAnswer(task.closes)) out.text = typed.text;
  return out;
}

/** What a link box takes: the same check, for its one link. */
export function linkBoxProblem(box: Pick<LinkBoxBlock, "driveOnly">, linkUrl: string): LinkProblem | null {
  return handInLinkProblem(linkUrl, box.driveOnly);
}
