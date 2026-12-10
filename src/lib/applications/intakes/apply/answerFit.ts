import { own } from "../../keys";
import type { FormQuestion, FormSet } from "../formModel";
import { isAnswered, questionProblem } from "./answers";
import type { AnswerValue, IntakeApplicationDoc } from "./model";
import type { ApplySections } from "./progress";

/**
 * THE ONE PLACE A SENT PER-COURSE APPLICATION'S ANSWERS ARE MATCHED TO THE QUESTIONS AS THEY ARE NOW, for every screen
 * that draws them: the reviewer's and the decider's read of one application (`../review/project.ts`) and the
 * applicant's own read-only page (`./mine.ts`).
 *
 * A form can change after an application was sent (an admin edits a question, adds one, removes one). NEVER DROP AN
 * ANSWER: what was sent is shown, and whatever no longer matches the question is marked "Question changed after
 * sending". Three kinds, each however it came to be mismatched:
 *
 *  (a) an answer stored under a question that is no longer in the form: `unmatched`, in its section, or in `strays`
 *      when its section is gone (or, for a shared answer, whatever section it was in), as text under the marker alone,
 *      since the question's words are not stored;
 *  (b) an answer whose question is still there but which no longer fits it (another kind of question, a choice that
 *      no longer exists, over the limit): a row with `changed`, the stored answer as plain text;
 *  (c) a question that is new, or newly required, and has no answer: a row with `changed` and no text.
 *
 * "Fits" is the one rule the send holds an answer to (`questionProblem`), so an application whose answers all fit has
 * no `changed` row, no `unmatched` and no `strays`, and the sentence is in no payload and on no page.
 *
 * Pure.
 */

export const CHANGED_AFTER_SENDING = "Question changed after sending";

/** An answer as plain text, whatever its stored shape: several choices read as a comma list. */
export function answerAsText(value: AnswerValue): string {
  return Array.isArray(value) ? value.join(", ") : value;
}

export type FitRow = {
  /** True when the answer, or the lack of one, no longer fits the question as it is asked now. */
  changed: boolean;
  /** For a changed row: what was stored, as text; null when nothing was. */
  text: string | null;
};

export type SetFit = {
  /** By question id; a question with no mismatch has no row. */
  rows: Map<string, FitRow>;
  /** Answers stored under a question this section no longer has, as text. */
  unmatched: string[];
};

export type ApplicationFit = {
  shared: Map<string, SetFit>;
  /** The course's own sections and its time question. */
  own: Map<string, SetFit>;
  /** Answers whose section is gone, as text, in the order stored. */
  strays: string[];
};

const entriesOf = (map: unknown): [string, AnswerValue][] =>
  map && typeof map === "object" && !Array.isArray(map) ? (Object.entries(map as Record<string, AnswerValue>)) : [];

function fitQuestions(questions: readonly FormQuestion[], stored: (id: string) => AnswerValue | undefined): Map<string, FitRow> {
  const rows = new Map<string, FitRow>();
  for (const question of questions) {
    if (question.type === "grid") continue;
    const value = stored(question.id);
    if (questionProblem(question, value) === null) continue;
    rows.set(question.id, { changed: true, text: isAnswered(value) ? answerAsText(value as AnswerValue) : null });
  }
  return rows;
}

/** Match a sent application's answers (its own and the snapshot of the shared ones) to the sections as they stand now. */
export function fitSentAnswers(application: Pick<IntakeApplicationDoc, "answers" | "sharedSnapshot">, sections: ApplySections): ApplicationFit {
  const fit: ApplicationFit = { shared: new Map(), own: new Map(), strays: [] };

  // The shared answers are one flat snapshot by question id: those no shared question claims have no section to be in.
  const sharedStored = application.sharedSnapshot?.answers ?? {};
  const sharedIds = new Set<string>();
  for (const set of sections.shared) {
    for (const question of set.questions) sharedIds.add(question.id);
    fit.shared.set(set.id, { rows: fitQuestions(set.questions, (id) => own(sharedStored, id)), unmatched: [] });
  }
  if (sections.grid) sharedIds.add(sections.grid.question.id);
  for (const [id, value] of entriesOf(sharedStored)) if (!sharedIds.has(id) && isAnswered(value)) fit.strays.push(answerAsText(value));

  const ownSets: FormSet[] = [...sections.own, ...(sections.timeSet ? [sections.timeSet] : [])];
  const ownIds = new Set(ownSets.map((set) => set.id));
  for (const set of ownSets) {
    const stored = own(application.answers, set.id);
    const known = new Set(set.questions.map((question) => question.id));
    fit.own.set(set.id, {
      rows: fitQuestions(set.questions, (id) => own(stored, id)),
      unmatched: entriesOf(stored).filter(([id, value]) => !known.has(id) && isAnswered(value)).map(([, value]) => answerAsText(value)),
    });
  }
  for (const [setId, stored] of entriesOf(application.answers)) {
    if (ownIds.has(setId)) continue;
    for (const [, value] of entriesOf(stored)) if (isAnswered(value)) fit.strays.push(answerAsText(value));
  }
  return fit;
}
