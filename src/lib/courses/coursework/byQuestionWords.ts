import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { rangeWords } from "@/lib/courses/writtenAnswerWords";
import type { WordRange } from "@/lib/courses/weekBlocks/model";
import type { PieceKind } from "./pieceState";
import { WRITTEN_ANSWER, weekColumnWords } from "./words";

/**
 * THE WORDS OF READING BY QUESTION ON AN INTAKE: one question of a week, with
 * everybody's answer to it in a column, read and rated (or marked read) where
 * it is read. Staff only: the course's lead, admins and a group's
 * facilitators. A piece's state and how late it was are said by
 * `./pieceStateWords.ts` alone; these are the column's own.
 *
 * Plain: no reads, nothing server-only, so the page in the browser and the
 * tests import it as it is. Never "grade" or "score", never "flag".
 */

/** The two ways of reading a week, as the switch at the top says them. */
export const BY_PERSON = "By person";
export const BY_QUESTION = "By question";

/** Over the list of the week's questions: "Week 2’s questions". */
export function weekQuestionsWords(weekNumber: number): string {
  return `${weekColumnWords(weekNumber)}’s questions`;
}

/** Under the list: only the written answer takes a rating. */
export const ONLY_THE_ANSWER_IS_RATED = "Only the written answer is rated.";

/** Above the column, for a reader who rates, on the written answer. */
export const PRESS_A_NUMBER_LINE = "Pressing a number saves it and marks the answer read. Only the lead and admins see ratings. Keys: J and K move, 1 to 0 rate.";

/** Above the column, where nothing is rated: the keys that move. */
export const KEYS_MOVE_LINE = "Keys: J and K move.";

export const TASK = "Task";
export const LINK_BOX = "Link box";

/** "Reflection 2": the week's reflections, counted from 1. */
export function reflectionLabelWords(index: number): string {
  return `Reflection ${index}`;
}

/** "Fill-in box 3": the week's fill-in boxes, counted from 1. */
export function fillInLabelWords(index: number): string {
  return `Fill-in box ${index}`;
}

/** A question's label in the list: "Written answer", "Task", "Link box", "Reflection {i}", "Fill-in box {i}" (`index` counts its own kind). */
export function pieceLabelWords(kind: PieceKind, index: number): string {
  switch (kind) {
    case "answer":
      return WRITTEN_ANSWER;
    case "task":
      return TASK;
    case "linkBox":
      return LINK_BOX;
    case "reflection":
      return reflectionLabelWords(index);
    case "fillIn":
      return fillInLabelWords(index);
  }
}

/** Over the question: "Written answer · {range}" ("up to {n} words"), or the label alone with no range. */
export function questionHeadWords(label: string, range: WordRange | null): string {
  const said = rangeWords(range);
  return said ? `${label} · ${said}` : label;
}

/** How a card's time is said: handed in, changed since it was read, or (a reflection, a box) saved. */
export type CardWhen = "sent" | "changed" | "saved";

/** Under a person's name: "Harbour group · sent Tue 9 Mar, 8:15pm", "… · changed Thu 11 Mar, 1pm", "… · saved Wed 3 Mar, 10:20am". */
export function cardLineWords(groupName: string, when: CardWhen, at: Date | null): string {
  if (!at) return groupName;
  return `${groupName} · ${when} ${londonDayLabel(at)}, ${londonClockLabel(at)}`;
}

/** Once a press has marked a piece read. */
export const READ_SAVED_JUST_NOW = "Read. Saved just now.";
export const UNDO = "Undo";
export const MARK_AS_READ = "Mark as read";

/** A written answer changed after feedback on it: who changed it, and whose feedback it followed. */
export function changedAfterFeedbackWords(firstName: string, byName: string): string {
  return `${firstName} changed this after feedback from ${byName}.`;
}

/** Beside a changed answer, for a reader who rated the earlier version. */
export function ratedEarlierWords(rating: number): string {
  return `You rated the earlier answer ${rating}.`;
}

/** A piece asked for again: what was asked is on the person's own week. */
export function askedAgainOpenWeekWords(firstName: string): string {
  return `Asked again: open ${firstName}’s week to see what was asked.`;
}

/** Nobody in the column has handed this in, or written it. */
export const NOTHING_HANDED_IN_YET = "Nothing handed in for this yet.";

/** What the ten buttons rate, to a screen reader. */
export const RATING_FOR_THE_ANSWER = "Rating for the written answer";

/** The filters' own label, to a screen reader. */
export const WHOSE_WORK = "Whose work";
