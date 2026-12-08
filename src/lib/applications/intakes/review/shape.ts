import { own } from "../../keys";
import { questionKey } from "../../model";
import type { FormQuestion, FormSet } from "../formModel";
import type { AnswerValue, IntakeApplicationDoc } from "../apply/model";
import { applySections, askedQuestions } from "../apply/progress";
import type { IntakeReviewDoc } from "./model";

/**
 * THE SECTIONS OF ONE APPLICATION AS A REVIEWER READS THEM, and the arithmetic
 * of a score. Pure.
 *
 * The sections are the ones the applicant answered, in the order they were
 * asked: the term's shared sections, then the course's own, then the course's
 * time question. The availability grid is not a section here.
 *
 * ## A score is worked out, never stored or typed
 *
 * A question's score is a reviewer's 1 to 5 on a scored question. A SECTION's
 * score is the mean of that section's question scores; a review's is the mean
 * of its section scores; an application's is the mean of its submitted
 * reviews'. A section with no scored question has no score.
 */

export type ReviewSection = {
  id: string;
  label: string;
  intro: string;
  shared: boolean;
  questions: FormQuestion[];
};

export function reviewSections(sets: readonly FormSet[], intakeId: string): ReviewSection[] {
  const sections = applySections(sets, intakeId);
  const one = (set: FormSet, shared: boolean): ReviewSection => ({
    id: set.id,
    label: set.label,
    intro: set.intro,
    shared,
    questions: askedQuestions(set),
  });
  return [
    ...sections.shared.map((set) => one(set, true)),
    ...sections.own.map((set) => one(set, false)),
    ...(sections.timeSet ? [one(sections.timeSet, false)] : []),
  ].filter((section) => section.questions.length > 0);
}

/** The person's answer to one question, from the application and its snapshot; null when there is none. */
export function answerOf(application: IntakeApplicationDoc, section: ReviewSection, question: FormQuestion): AnswerValue | null {
  const found = section.shared
    ? own(application.sharedSnapshot?.answers, question.id)
    : own(own(application.answers, section.id), question.id);
  if (found === undefined) return null;
  if (Array.isArray(found)) return found.length > 0 ? found : null;
  return found.trim() === "" ? null : found;
}

/** The text of an answer, for a search. */
export function answerText(value: AnswerValue | null): string {
  if (value === null) return "";
  return Array.isArray(value) ? value.join(" ") : value;
}

/** Every answer the person gave, as one string per answer. */
export function everyAnswer(application: IntakeApplicationDoc, sections: readonly ReviewSection[]): string[] {
  const out: string[] = [];
  for (const section of sections) {
    for (const question of section.questions) {
      const text = answerText(answerOf(application, section, question));
      if (text) out.push(text);
    }
  }
  return out;
}

const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

/** One section's score in one review: the mean of the scores it gave that section's scored questions. */
export function sectionScoreOf(review: Pick<IntakeReviewDoc, "scores"> | null, section: ReviewSection): number | null {
  if (!review) return null;
  const scores: number[] = [];
  for (const question of section.questions) {
    if (!question.scored) continue;
    const score = own(review.scores, questionKey(section.id, question.id));
    if (typeof score === "number") scores.push(score);
  }
  return mean(scores);
}

/** One review's score: the mean of its sections' scores. Null when it scored nothing. */
export function reviewScoreOf(review: Pick<IntakeReviewDoc, "scores"> | null, sections: readonly ReviewSection[]): number | null {
  return mean(
    sections.map((section) => sectionScoreOf(review, section)).filter((score): score is number => score !== null),
  );
}

/** An application's score: the mean of its submitted reviews' scores. */
export function applicationScoreOf(reviews: readonly IntakeReviewDoc[], sections: readonly ReviewSection[]): number | null {
  return mean(
    reviews
      .filter((review) => review.submittedAt !== null)
      .map((review) => reviewScoreOf(review, sections))
      .filter((score): score is number => score !== null),
  );
}

/** A score as it is shown: one decimal place. */
export const formatScore = (score: number): string => (Math.round(score * 10) / 10).toFixed(1);

/** The keys a review of these sections may hold: all of them for notes, scored questions for scores. */
export function reviewKeys(sections: readonly ReviewSection[]): { notes: Set<string>; scores: Set<string>; sections: Set<string> } {
  const notes = new Set<string>();
  const scores = new Set<string>();
  const ids = new Set<string>();
  for (const section of sections) {
    ids.add(section.id);
    for (const question of section.questions) {
      const key = questionKey(section.id, question.id);
      notes.add(key);
      if (question.scored) scores.add(key);
    }
  }
  return { notes, scores, sections: ids };
}
