import { countAnswerWords } from "@/lib/answers/wordRange";
import { answerLinkTarget } from "@/lib/answers/answerLink";
import { linkProblem as applicationLinkProblem } from "@/lib/applications/intakes/apply/answers";
import { EXERCISE_LIMITS, TASK_ANSWER_MAX_CHARS } from "@/lib/firestore/courseExercises";
import { closesWithAnswer, closesWithLink, type LinkBoxBlock, type TaskBlock } from "../weekBlocks/model";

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
  /** An answer longer than the store keeps. */
  | { kind: "tooLong" }
  /** A link, or an answer, sent to a task that asks for none. */
  | { kind: "notAsked" };

/**
 * Whether a task, holding this link and this answer, can be finished: a tick
 * asks for nothing; a link asks for a link the box takes; a short answer asks
 * for words, no more than the task's most. Null when it can be.
 */
export function finishProblem(task: Pick<TaskBlock, "closes" | "driveOnly" | "answerWords">, linkUrl: string, text: string): FinishProblem | null {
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
    const words = countAnswerWords(answer);
    if (task.answerWords !== null && words > task.answerWords) return { kind: "overWords", words, most: task.answerWords };
  }
  return null;
}

/** Whether a task's row may hold this link and this answer at all, whatever is missing: what a save as you type checks. */
export function saveProblem(task: Pick<TaskBlock, "closes" | "driveOnly">, linkUrl: string, text: string): FinishProblem | null {
  if (linkUrl.trim()) {
    if (!closesWithLink(task.closes)) return { kind: "notAsked" };
    const problem = handInLinkProblem(linkUrl, task.driveOnly);
    if (problem) return { kind: "link", problem };
  }
  if (text.trim()) {
    if (!closesWithAnswer(task.closes)) return { kind: "notAsked" };
    if (text.trim().length > TASK_ANSWER_MAX_CHARS) return { kind: "tooLong" };
  }
  return null;
}

/** What a link box takes: the same check, for its one link. */
export function linkBoxProblem(box: Pick<LinkBoxBlock, "driveOnly">, linkUrl: string): LinkProblem | null {
  return handInLinkProblem(linkUrl, box.driveOnly);
}
