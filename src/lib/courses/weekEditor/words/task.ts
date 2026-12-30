import type { TaskCloses } from "../../weekBlocks/model";
import { DRIVE_ONLY } from "./linkBox";

/**
 * THE WEEK EDITOR'S WORDS FOR A TASK'S SETTINGS, staff only (admins and the
 * course's lead). What a member reads in a task is the member page's own
 * ("Task", "Paste a link", "A few sentences", "Finish the task"). The fewest
 * and the most words are `WORD_RANGE_WORDS` in `./writtenAnswer.ts`, shared
 * with a written answer.
 *
 * Pure: words and nothing else.
 */

const people = (n: number) => (n === 1 ? "1 person has" : `${n} people have`);

/** The four ways a task is closed, as the choice names them. */
const CLOSES: Record<TaskCloses, string> = {
  tick: "A tick",
  link: "A link",
  answer: "A short answer",
  "link-and-answer": "A link and a short answer",
};

export const TASK_WORDS = {
  /** The title's name to assistive technology, and what to write when nothing is. */
  titleLabel: "The task’s title",
  titlePlaceholder: "What to do, in a few words",
  /** What to do: its name to assistive technology ("What to do for" and the task's own title in quotes, or "What to do for this task" while it has none), and what to write when nothing is. */
  whatLabel: (title: string) => (title.trim() ? `What to do for “${title.trim()}”` : "What to do for this task"),
  whatPlaceholder: "The steps, and a link to open if there is one",
  minutes: "Minutes",
  min: "min",
  closes: "What closes it",
  closesChoice: CLOSES,
  linkLabel: "Label on the link box",
  question: "Question for the short answer",
  /** The switch in the link part: whether only a Google Drive or Docs link is taken. */
  driveOnly: DRIVE_ONLY,
  /**
   * Under "What closes it" once it no longer asks for something the task as
   * stored asked for, on a task people have left a link or a short answer in.
   * The page counts people, never what each left.
   */
  stopsAsking: (n: number) =>
    `${people(n)} left a link or a short answer in this task. If it no longer asks for what they left, Save asks first, and what they left is kept.`,
  /**
   * Under the label on the link box and under the question, on a task people
   * have left a link or a short answer in, before anything is changed:
   * rewording keeps what they left, which then sits under the new words. The
   * page counts people, never what each left.
   */
  labelReworded: (n: number) => `${people(n)} left a link or a short answer in this task. If you change this label, any link they left stays, under the new label.`,
  questionReworded: (n: number) =>
    `${people(n)} left a link or a short answer in this task. If you change this question, any short answer they left stays, under the new question.`,
} as const;
