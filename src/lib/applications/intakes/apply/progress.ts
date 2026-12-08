import type { FormQuestion, FormSet } from "../formModel";
import { questionProblem, valueIn } from "./answers";
import { ORDER_FIRST, type AnswerValue } from "./model";

/**
 * WHICH SECTIONS AN APPLICATION HAS, AND HOW FAR THROUGH THEM A PERSON IS.
 *
 * One module for the screen (the marks beside each section, what Check and
 * send says) and the server (what stops a send), so the two cannot disagree.
 *
 * ## The sections, in the order they are walked
 *
 *  1. About you: read from the account, never a question.
 *  2. The term's shared sections, each of the ones that asks anything but the
 *     availability grid.
 *  3. The course's own sections, except the one marked as its time question.
 *  4. Time and availability: the grid, then the course's time question.
 *  5. Your choices, only for somebody whose term holds a second application
 *     of theirs.
 *  6. Check and send.
 *
 * Pure.
 */

export type ApplySections = {
  shared: FormSet[];
  own: FormSet[];
  /** The course's section marked as its time question, drawn under the grid. */
  timeSet: FormSet | null;
  /** The term's grid question, wherever it is placed, or null when the term asks none. */
  grid: { setId: string; question: FormQuestion } | null;
};

/** The sections of one intake, from the term's sections in the order the term asks them. */
export function applySections(sets: readonly FormSet[], intakeId: string): ApplySections {
  const shared: FormSet[] = [];
  const own: FormSet[] = [];
  let timeSet: FormSet | null = null;
  let grid: ApplySections["grid"] = null;
  for (const set of sets) {
    if (set.scope.kind === "shared") {
      if (grid === null) {
        const found = set.questions.find((question) => question.type === "grid");
        if (found) grid = { setId: set.id, question: found };
      }
      if (set.questions.some((question) => question.type !== "grid")) shared.push(set);
      continue;
    }
    if (set.scope.intakeId !== intakeId) continue;
    if (set.timeQuestion && timeSet === null) timeSet = set;
    else if (set.questions.length > 0) own.push(set);
  }
  return { shared, own, timeSet, grid };
}

/** The questions of a section a person answers by writing or choosing: everything but the grid. */
export const askedQuestions = (set: FormSet): FormQuestion[] => set.questions.filter((question) => question.type !== "grid");

/** One thing wrong that stops a send. */
export type Problem = { setId: string | null; questionId: string | null; message: string };

export const NO_TIME_PAINTED = "Mark the times you are usually free.";

/** What is wrong in one section, question by question, and whether it counts as done. */
export function sectionProblems(set: FormSet, valueOf: (questionId: string) => AnswerValue | undefined): Problem[] {
  const out: Problem[] = [];
  for (const question of askedQuestions(set)) {
    const message = questionProblem(question, valueOf(question.id));
    if (message) out.push({ setId: set.id, questionId: question.id, message });
  }
  return out;
}

/** How many of a section's questions have an answer, and how many there are. */
export function sectionCounts(set: FormSet, valueOf: (questionId: string) => AnswerValue | undefined): { answered: number; total: number } {
  const asked = askedQuestions(set);
  const answered = asked.filter((question) => {
    const value = valueOf(question.id);
    return Array.isArray(value) ? value.length > 0 : typeof value === "string" && value.trim() !== "";
  }).length;
  return { answered, total: asked.length };
}

/** Whether a week, as seven strings of hex, has any time painted in it. */
export function weekHasTime(days: readonly string[] | null | undefined): boolean {
  return Array.isArray(days) && days.some((day) => typeof day === "string" && /[1-9a-f]/i.test(day));
}

export type ProgressInput = {
  sections: ApplySections;
  /** The application's own answers, by section id. */
  answers: Readonly<Record<string, Readonly<Record<string, AnswerValue>>>>;
  /** The person's saved answers to shared questions, by question id. */
  saved: Readonly<Record<string, { value: AnswerValue }>>;
  /** The person's usual week. */
  week: readonly string[] | null;
  /** Whether the term holds a second application of theirs, which needs the order. */
  needsRanking: boolean;
  /** Whether the person has put their applications in an order. */
  ranked: boolean;
};

export type StepId = "about" | "time" | "rank" | "check" | `set:${string}`;

export type StepProgress = {
  id: StepId;
  kind: "about" | "shared" | "own" | "time" | "rank" | "check";
  setId: string | null;
  /** Done for the mark beside the section. About you is done by being read from the account. */
  done: boolean;
  /** Answered of asked, for "1 of 3 answered". Null where the step asks no questions. */
  counts: { answered: number; total: number } | null;
  problems: Problem[];
};

export type Progress = {
  steps: StepProgress[];
  /** Everything that stops a send. Empty means it may go. */
  blockers: Problem[];
  /** Sections done, and sections there are, not counting Check and send. */
  doneCount: number;
  totalCount: number;
};

/** The whole walk, from what is stored. */
export function computeProgress(input: ProgressInput): Progress {
  const { sections } = input;
  const steps: StepProgress[] = [
    { id: "about", kind: "about", setId: null, done: true, counts: null, problems: [] },
  ];
  const savedValue = (questionId: string) => input.saved[questionId]?.value;
  for (const set of sections.shared) {
    const problems = sectionProblems(set, (id) => (Object.hasOwn(input.saved, id) ? savedValue(id) : undefined));
    steps.push({
      id: `set:${set.id}`,
      kind: "shared",
      setId: set.id,
      done: problems.length === 0,
      counts: sectionCounts(set, (id) => (Object.hasOwn(input.saved, id) ? savedValue(id) : undefined)),
      problems,
    });
  }
  const appValue = (setId: string) => (id: string) => valueIn(Object.hasOwn(input.answers, setId) ? input.answers[setId] : undefined, id);
  for (const set of sections.own) {
    const problems = sectionProblems(set, appValue(set.id));
    steps.push({
      id: `set:${set.id}`,
      kind: "own",
      setId: set.id,
      done: problems.length === 0,
      counts: sectionCounts(set, appValue(set.id)),
      problems,
    });
  }
  const timeProblems: Problem[] = [];
  if (sections.grid?.question.required && !weekHasTime(input.week)) {
    timeProblems.push({ setId: sections.grid.setId, questionId: sections.grid.question.id, message: NO_TIME_PAINTED });
  }
  if (sections.timeSet) timeProblems.push(...sectionProblems(sections.timeSet, appValue(sections.timeSet.id)));
  steps.push({
    id: "time",
    kind: "time",
    setId: sections.timeSet?.id ?? null,
    // Done when the week has time in it and what the course asks is in order.
    done: timeProblems.length === 0 && weekHasTime(input.week),
    counts: sections.timeSet ? sectionCounts(sections.timeSet, appValue(sections.timeSet.id)) : null,
    problems: timeProblems,
  });
  const rankProblems: Problem[] = [];
  if (input.needsRanking) {
    if (!input.ranked) rankProblems.push({ setId: null, questionId: null, message: ORDER_FIRST });
    steps.push({ id: "rank", kind: "rank", setId: null, done: input.ranked, counts: null, problems: rankProblems });
  }
  const counted = steps.length;
  const doneCount = steps.filter((step) => step.done).length;
  steps.push({ id: "check", kind: "check", setId: null, done: false, counts: null, problems: [] });
  const blockers = steps.flatMap((step) => step.problems);
  return { steps, blockers, doneCount, totalCount: counted };
}
