import type { When } from "../../weekBlocks/model";
import { SECTION_WORDS } from "./section";

/**
 * THE WEEK EDITOR'S WORDS FOR A WRITTEN ANSWER'S SETTINGS, and the two
 * fields a written answer and a task's short answer share ("Fewest words",
 * "Most words"), staff only (admins and the course's lead). What a member
 * reads in a written answer is the member page's own: its range line and
 * its count are drawn by the member's own words.
 *
 * Pure: words and nothing else.
 */

const people = (n: number) => (n === 1 ? "1 person has" : `${n} people have`);

/** The fewest and the most words, on a written answer and on a task's short answer alike. */
export const WORD_RANGE_WORDS = {
  fewest: "Fewest words",
  most: "Most words",
  words: "words",
  /** Said while the fewest is more than the most: the Save refuses it until it is put right. */
  backwards: "The fewest can’t be more than the most.",
  /** What a words field says when it does not take what was typed. */
  refused: (cap: number) => `Type a whole number from 1 to ${cap}. What you typed wasn’t taken.`,
} as const;

export const WRITTEN_ANSWER_WORDS = {
  /** The question's name to assistive technology, and what to write when nothing is. */
  questionLabel: "The written answer’s question",
  questionPlaceholder: "The question, in a sentence or two",
  /** What a strong answer does: its name, and what to write when nothing is. */
  guidanceLabel: "What a strong answer does",
  guidancePlaceholder: "What a strong answer does, if you want to say",
  answerIn: "People answer in",
  oneBox: "One box",
  labelledBoxes: "Labelled boxes",
  noRangeInBoxes: "Labelled boxes have no word range.",
  /** One labelled box in the panel's list: "Box 2", its two fields, and what can be done to it. */
  box: (n: number) => `Box ${n}`,
  boxLabel: "Label",
  boxHint: "A line under it",
  addBox: "Add a box",
  moveUp: "Move up",
  moveDown: "Move down",
  remove: "Remove",
  /** A limit that is near, said before it is reached; reached, Add a box is off and this says why. */
  boxesNear: (count: number, max: number) => `${count} of ${max} boxes`,
  /** A box with no label yet: it needs one to be stored. */
  boxNeedsLabel: "Each box needs a label before you save.",
  /**
   * A box people may have written in taken out: the Save asks first. The page
   * counts people who wrote in the answer, never in which box.
   */
  boxTakenOut: (n: number) => `${people(n)} written in this answer. If a box they wrote in is taken out, Save asks first, and their words are kept.`,
  /** Said to a screen reader after "Add a box", a move and "Remove", from the page's one region for it. */
  boxAdded: (n: number) => `Box ${n} added.`,
  boxMoved: (n: number, count: number) => `Moved. Now box ${n} of ${count}.`,
  boxRemoved: (n: number, left: number) => `Box ${n} removed. ${left === 1 ? "1 box" : `${left} boxes`} left.`,
  /**
   * At the top of the panel (the question is typed on the page) and over the
   * boxes, on an answer people have written in, before anything is changed:
   * rewording keeps their words, which then sit under the new words. The page
   * counts people who wrote in the answer, never in which box.
   */
  questionReworded: (n: number) => `${people(n)} written in this answer. If you change its question, what they wrote stays, under the new question.`,
  boxLabelReworded: (n: number) => `${people(n)} written in this answer. If you change a box’s label, what they wrote in that box stays, under the new label.`,
  due: "Due",
  /** "Before the session · set on the section". */
  setOnSection: (when: When) => `${SECTION_WORDS.dueChoice[when]} · set on the section`,
  minutes: "Minutes",
  min: "min",
} as const;
