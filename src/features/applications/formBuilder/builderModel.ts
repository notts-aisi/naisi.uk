import { LONG_ANSWER_WORDS } from "@/lib/answers/wordRange";
import {
  CHOICE_TYPES,
  FORM_LIMITS,
  WRITTEN_TYPES,
  type FormQuestionInput,
  type FormQuestionType,
} from "@/lib/applications/intakes/formModel";
import type { QuestionView, SectionView } from "@/lib/applications/intakes/formLoad";

/**
 * What the form builder holds while a section is being edited. Pure, so a
 * test runs the same functions the screen does.
 */

/** A question in the editor: the saved one's fields, a key for the list, and its text as drawn. */
export type LocalQuestion = Omit<FormQuestionInput, "id"> & {
  id: string | null;
  key: string;
  /** The text the segments were made from. When the text moves off it, the preview asks for new ones. */
  segmentsFor: string;
  segments: QuestionView["segments"];
};

let counter = 0;
export const nextKey = (): string => `q${(counter += 1)}`;

export function localOf(question: QuestionView): LocalQuestion {
  return {
    id: question.id,
    key: nextKey(),
    text: question.text,
    help: question.help,
    type: question.type,
    options: [...question.options],
    minWords: question.minWords,
    maxWords: question.maxWords,
    required: question.required,
    scored: question.scored,
    ...(question.googleOnly === true ? { googleOnly: true } : {}),
    segmentsFor: question.text,
    segments: question.segments,
  };
}

/** A new question: a long answer with the long answer's range. */
export function blankQuestion(): LocalQuestion {
  return {
    id: null,
    key: nextKey(),
    text: "",
    help: "",
    type: "long",
    options: [],
    minWords: LONG_ANSWER_WORDS.minWords,
    maxWords: LONG_ANSWER_WORDS.maxWords,
    required: true,
    scored: false,
    segmentsFor: "",
    segments: [],
  };
}

/** Whether a question can be scored: only a written answer. */
export const canBeScored = (type: FormQuestionType): boolean => WRITTEN_TYPES.includes(type);

/** The question as its type changes: the fields that type has keep going, the ones it has not are cleared. */
export function withType(question: LocalQuestion, type: FormQuestionType): LocalQuestion {
  const written = WRITTEN_TYPES.includes(type);
  const choices = CHOICE_TYPES.includes(type);
  const startsLong = type === "long" && question.minWords === null && question.maxWords === null;
  // Leaving a long answer for a short one takes the long answer's starting range with it.
  const startingRange =
    question.type === "long" && question.minWords === LONG_ANSWER_WORDS.minWords && question.maxWords === LONG_ANSWER_WORDS.maxWords;
  const clears = startingRange && type === "short";
  return {
    ...question,
    type,
    options: choices ? (question.options.length >= FORM_LIMITS.minOptions ? question.options : ["", ""]) : [],
    minWords: written && !clears ? (startsLong ? LONG_ANSWER_WORDS.minWords : question.minWords) : null,
    maxWords: written && !clears ? (startsLong ? LONG_ANSWER_WORDS.maxWords : question.maxWords) : null,
    scored: written ? question.scored : false,
    googleOnly: type === "link" ? question.googleOnly === true : false,
  };
}

/** What is sent to the route for one question. */
export function inputOf(question: LocalQuestion): FormQuestionInput {
  return {
    id: question.id,
    text: question.text,
    help: question.help,
    type: question.type,
    options: question.options.map((option) => option.trim()),
    minWords: question.minWords,
    maxWords: question.maxWords,
    required: question.required,
    scored: question.scored,
    ...(question.googleOnly === true && question.type === "link" ? { googleOnly: true } : {}),
  };
}

const GROUPED = new Intl.NumberFormat("en-GB");

/** A section's list under a short line: "3 questions", "No questions yet". */
export function countWords(count: number): string {
  return count === 0 ? "No questions yet" : count === 1 ? "1 question" : `${count} questions`;
}

/** The line under a collapsed question: its type, its range, whether it is scored. */
export function summaryOf(question: QuestionView | LocalQuestion, position: number): string {
  const parts = [`Question ${position}`];
  const range =
    question.minWords !== null && question.maxWords !== null
      ? `${GROUPED.format(question.minWords)} to ${GROUPED.format(question.maxWords)}`
      : question.maxWords !== null
        ? `up to ${GROUPED.format(question.maxWords)}`
        : question.minWords !== null
          ? `from ${GROUPED.format(question.minWords)}`
          : null;
  if (range) parts.push(range);
  if (question.scored) parts.push("scored");
  return parts.join(" · ");
}

/** Whether a section is the same as its saved copy. */
export function sameSection(a: SectionView, label: string, intro: string, questions: LocalQuestion[], timeQuestion: boolean): boolean {
  return (
    a.label === label &&
    a.intro === intro &&
    a.timeQuestion === timeQuestion &&
    JSON.stringify(a.questions.map((q) => inputOf(localOf(q)))) === JSON.stringify(questions.map(inputOf))
  );
}

/** "Question 3 moved up, now 2 of 4." */
export function movedWords(what: string, by: "up" | "down", now: number, of: number): string {
  return `${what} moved ${by}, now ${now} of ${of}.`;
}

/** The question list after a section was saved, rebuilt from what came back, with the open one kept open by its place. */
export function rebuilt(saved: SectionView, openAt: number | null): { questions: LocalQuestion[]; openKey: string | null } {
  const questions = saved.questions.map(localOf);
  return { questions, openKey: openAt !== null && questions[openAt] ? questions[openAt].key : null };
}
