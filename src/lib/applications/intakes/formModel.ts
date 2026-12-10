/**
 * A PER-COURSE TERM'S QUESTIONS: their shape, in one place. Types, limits and
 * the sentences a refusal is made of. No behaviour, and no server import, so
 * a screen and a test read the same words.
 *
 * ## Two kinds of section, one stored shape
 *
 * A term's sections are documents in `admissionRounds/{termId}/questionSets`,
 * the combined form's own subcollection:
 *
 *  - a SHARED section has scope `{ type: "everybody" }`: every course in the
 *    term asks it, and a person answers it once. A term has up to
 *    `INTAKE_LIMITS.maxSharedSets`.
 *  - a COURSE section has scope `{ type: "programme", programmeId }`, the
 *    intake's id: only that course asks it. An intake has up to
 *    `INTAKE_LIMITS.maxSetsPerIntake`.
 *
 * The combined form's own reader (`normaliseQuestionSet`) cuts a question's
 * text at 300 characters and reads a type it does not know as a long answer,
 * so it is NEVER used on these. `./formNormalise.ts` reads them, and nothing
 * written for the combined form reads them at all.
 *
 * "About you" is not a section: it is the sign-up questions, read from the
 * account.
 */

/** What a question collects. */
export type FormQuestionType = "short" | "long" | "choice" | "multi" | "link" | "grid";

export const FORM_QUESTION_TYPES: readonly FormQuestionType[] = [
  "short",
  "long",
  "choice",
  "multi",
  "link",
  "grid",
];

export const FORM_QUESTION_LABEL: Record<FormQuestionType, string> = {
  short: "Short answer",
  long: "Long answer",
  choice: "One choice",
  multi: "Several choices",
  link: "Link",
  grid: "Availability grid",
};

/** Types whose answer is writing: a word range and a score make sense only here. */
export const WRITTEN_TYPES: readonly FormQuestionType[] = ["short", "long"];

/** Types that carry a list of options. */
export const CHOICE_TYPES: readonly FormQuestionType[] = ["choice", "multi"];

export const FORM_LIMITS = {
  setLabel: 60,
  /** The line shown above a section's questions. */
  setIntro: 300,
  maxQuestionsPerSet: 12,
  /** The combined form's is 300; a per-course term needs more room. */
  questionText: 600,
  questionHelp: 300,
  minOptions: 2,
  maxOptions: 12,
  optionText: 80,
  maxWords: 1000,
} as const;

/** One question, as a per-course term stores and reads it. */
export type FormQuestion = {
  /** Stable within its section. An answer and a score both key on it. */
  id: string;
  /** Plain text a decider wrote. `$…$` in it is drawn as maths, and nowhere else. */
  text: string;
  help: string;
  type: FormQuestionType;
  /** `choice` and `multi` only. */
  options: string[];
  /** Short and long answers only. Null is no bound. */
  minWords: number | null;
  maxWords: number | null;
  required: boolean;
  /** Short and long answers only: reviewers give it 1 to 5. */
  scored: boolean;
  /**
   * A link question only: accepts only `https://drive.google.com` and `https://docs.google.com` addresses. Present
   * (as `true`) only when on, so a question that never had it reads and stores exactly as it did; absent, or
   * anything that is not `true`, is off.
   */
  googleOnly?: boolean;
};

/** Whose a section is. */
export type FormSetScope = { kind: "shared" } | { kind: "intake"; intakeId: string };

/** One section of a per-course term. */
export type FormSet = {
  id: string;
  termId: string;
  scope: FormSetScope;
  label: string;
  /** Shown above the questions. A link in it is drawn through `LinkedText`. */
  intro: string;
  questions: FormQuestion[];
  /**
   * A course section only: this one holds the course's time question, shown
   * inside the shared "Time and availability" step, under the grid, and not
   * as a step of its own. At most one per intake.
   */
  timeQuestion: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
};

/** A question as an editor sends it. `id` is null for one that is new. */
export type FormQuestionInput = Omit<FormQuestion, "id"> & { id: string | null };

// ---------------------------------------------------------------------------
// Sentences
// ---------------------------------------------------------------------------

export const ONLY_ADMINS_EDIT_SHARED = "Only an admin can change the questions every course in a term asks.";
export const NOT_YOUR_COURSE = "Only an admin or this course’s lead can change its questions.";
export const NO_SECTION = "There is no section here.";
export const NO_INTAKE_HERE = "There is no course on this term with that id.";
export const SHARED_LOCKED =
  "An application to a course in this term has been sent, so the questions every course asks are locked.";
export const INTAKE_LOCKED = "An application to this course has been sent, so its questions are locked.";
export const ONE_GRID = "A term has one availability grid, and it is already in a section.";
export const ONE_TIME_QUESTION = "A course has one time question, and another section is marked as it already.";
export const TIME_QUESTION_IS_COURSES = "Only a course’s own section can be its time question.";
export const GOOGLE_ONLY_HINT = "Accepts only drive.google.com and docs.google.com links.";
export const GOOGLE_ONLY_LABEL = "Google Drive or Docs links only";
export const GOOGLE_ONLY_IS_LINKS = "Only a link question can accept Google Drive and Docs links alone.";
export const NEVER_SCORED = "A choice, a link and the availability grid are not scored.";
export const GRID_BELONGS_IN_SHARED = "The availability grid belongs in a shared section.";
export const TERM_SETTINGS_UNREADABLE = "This term's settings could not be read, so its questions cannot change.";
export const INTAKE_SETTINGS_UNREADABLE = "This course's settings could not be read, so its questions cannot change.";
export const TRY_AGAIN = "That did not save. Try again.";

export function sharedFull(): string {
  return `A term takes at most 8 shared sections. Remove one first.`;
}

export function intakeFull(): string {
  return `A course takes at most 6 sections of its own. Remove one first.`;
}

export function termOrderFull(): string {
  return "This term’s list of sections is full.";
}
