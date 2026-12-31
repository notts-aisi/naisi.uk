import {
  CHOICE_TYPES,
  FORM_LIMITS,
  FORM_QUESTION_TYPES,
  type FormQuestion,
  type FormQuestionInput,
  type FormQuestionType,
} from "@/lib/applications/intakes/formModel";
import { normaliseFormQuestion } from "@/lib/applications/intakes/formNormalise";
import { parseFormQuestion } from "@/lib/applications/intakes/formParse";
import { isValidDateKey } from "@/lib/courses/weekPlan";

/**
 * AN INTAKE'S FORM FOR APPLYING TO FACILITATE ITS COURSE: its questions, the
 * day applications to facilitate close, where its questions were started
 * from, and when they locked.
 *
 * ## Where it is kept
 *
 * On the intake's settings, `intakeSettings/{termId}__{intakeId}`, in ONE
 * field, `facilitatorForm`:
 *
 *   `{ questions: FormQuestion[], closesOn: "YYYY-MM-DD" | null,
 *      startedFrom: { termId, byUid, at } | null, lockedAt: instant | null }`
 *
 * written only by `./formStore.ts`, by field path, so no other writer of the
 * settings document ever meets it, and read only through
 * {@link normaliseFacilitatorForm}. It is NOT a section in the term's
 * `questionSets`: a section there with a scope of its own would reach the
 * combined form's readers.
 *
 *  - `questions`: the per-course form's own question shape, at most
 *    {@link FACILITATOR_FORM_LIMITS}`.maxQuestions`. Never the availability
 *    grid (the page asks the person's week through the person's own saved
 *    week), and never scored: nobody scores an application to facilitate.
 *  - `closesOn`: a London civil date. People can apply while it is set, today
 *    (in London) is on or before it, and there is at least one question.
 *    Separate from the course's own application dates.
 *  - `startedFrom`: the earlier term whose facilitating questions were copied
 *    in, who did it and when; null for a form written by hand.
 *  - `lockedAt`: the first application to facilitate SENT. From then the
 *    questions never change (each answer is keyed by its question's id); the
 *    closing day still can.
 *
 * Pure: no reads, no writes, nothing server-only.
 */

export const FACILITATOR_FORM_FIELD = "facilitatorForm";

export const FACILITATOR_FORM_LIMITS = {
  maxQuestions: FORM_LIMITS.maxQuestionsPerSet,
  questionText: FORM_LIMITS.questionText,
} as const;

/** The types a question for facilitators may be: the per-course form's, without the availability grid. */
export const FACILITATOR_QUESTION_TYPES: readonly FormQuestionType[] = FORM_QUESTION_TYPES.filter((type) => type !== "grid");

export type FacilitatorFormStart = { termId: string; byUid: string; at: Date | null };

export type FacilitatorForm = {
  questions: FormQuestion[];
  closesOn: string | null;
  startedFrom: FacilitatorFormStart | null;
  lockedAt: Date | null;
};

export const EMPTY_FACILITATOR_FORM: FacilitatorForm = { questions: [], closesOn: null, startedFrom: null, lockedAt: null };

type Raw = Record<string, unknown>;

const asRecord = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const holder = value as { toDate?: () => Date } | null;
  if (holder && typeof holder.toDate === "function") {
    const date = holder.toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  }
  return null;
}

/**
 * The stored `facilitatorForm`, read safely: absent or damaged reads as the
 * empty form, a question that cannot be read (or is the grid) is dropped, a
 * question is never scored, a closing day that is not a civil date reads as
 * none, and the list is cut at its cap.
 *
 * The LOCK FAILS CLOSED: a `lockedAt` that is present and neither null nor a
 * time reads as locked (the moment unknown, so the epoch), because answers
 * are keyed by question id and a writer must not change questions it cannot
 * be sure nobody has answered.
 */
export function normaliseFacilitatorForm(raw: unknown): FacilitatorForm {
  const data = asRecord(raw);
  if (!data) return { ...EMPTY_FACILITATOR_FORM, questions: [] };
  const questions: FormQuestion[] = [];
  if (Array.isArray(data.questions)) {
    for (const entry of data.questions) {
      const question = normaliseFormQuestion(entry);
      if (!question || question.type === "grid" || questions.some((each) => each.id === question.id)) continue;
      questions.push({ ...question, scored: false });
      if (questions.length >= FACILITATOR_FORM_LIMITS.maxQuestions) break;
    }
  }
  const closesOn = typeof data.closesOn === "string" && isValidDateKey(data.closesOn) ? data.closesOn : null;
  const start = asRecord(data.startedFrom);
  const startedFrom =
    start && typeof start.termId === "string" && start.termId
      ? { termId: start.termId, byUid: typeof start.byUid === "string" ? start.byUid : "", at: asDate(start.at) }
      : null;
  const lockRaw = data.lockedAt;
  const lockedAt = lockRaw === undefined || lockRaw === null ? null : (asDate(lockRaw) ?? new Date(0));
  return { questions, closesOn, startedFrom, lockedAt };
}

/** Whether the form's questions have locked: an application to facilitate has been sent. */
export const facilitatorFormLocked = (form: Pick<FacilitatorForm, "lockedAt">): boolean => form.lockedAt !== null;

/**
 * WHETHER PEOPLE CAN APPLY TO FACILITATE NOW: a closing day is set, today (a
 * London civil date, `londonDateKey(now)`) is on or before it, and the form
 * has at least one question. Nothing else opens it: not the course's own
 * application dates, and not its switch.
 */
export function facilitatorFormIsOpen(form: Pick<FacilitatorForm, "closesOn" | "questions">, today: string): boolean {
  return form.closesOn !== null && form.questions.length > 0 && isValidDateKey(today) && today <= form.closesOn;
}

// ---------------------------------------------------------------------------
// What the Settings card sends
// ---------------------------------------------------------------------------

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export type FacilitatorFormChange = {
  /** The whole list of questions, as the editor holds it. */
  questions?: FormQuestionInput[];
  /** The closing day, or null for none. */
  closesOn?: string | null;
};

export const NOT_A_DAY = "The closing day has to be a date.";
export const GRID_NOT_HERE = "A question for facilitators can’t be the availability grid: the page asks for their week itself.";
export const NOTHING_TO_CHANGE = "Nothing to save.";
export const tooManyQuestions = () => `Applying to facilitate takes at most ${FACILITATOR_FORM_LIMITS.maxQuestions} questions.`;

/**
 * `{ questions?, closesOn? }`, either or both. Each question is read by the
 * per-course form's own reader (`parseFormQuestion`), so a limit passed is
 * refused with its number and nothing is cut to fit; the grid is refused;
 * `scored` is never kept. Only the body is decided here: the lock and who may
 * are the writer's, inside its transaction. Pure.
 */
export function parseFacilitatorFormChange(raw: unknown): Parsed<FacilitatorFormChange> {
  const body = asRecord(raw);
  if (!body) return { ok: false, error: NOTHING_TO_CHANGE };
  const change: FacilitatorFormChange = {};
  if ("closesOn" in body) {
    if (body.closesOn === null || body.closesOn === "") change.closesOn = null;
    else if (typeof body.closesOn === "string" && isValidDateKey(body.closesOn)) change.closesOn = body.closesOn;
    else return { ok: false, error: NOT_A_DAY };
  }
  if ("questions" in body) {
    if (!Array.isArray(body.questions)) return { ok: false, error: "The questions have to be a list." };
    if (body.questions.length > FACILITATOR_FORM_LIMITS.maxQuestions) return { ok: false, error: tooManyQuestions() };
    const questions: FormQuestionInput[] = [];
    for (const [at, entry] of body.questions.entries()) {
      const read = parseFormQuestion(entry, at + 1);
      if (!read.ok) return read;
      if (read.value.type === "grid") return { ok: false, error: GRID_NOT_HERE };
      if (read.value.id && questions.some((other) => other.id === read.value.id)) {
        return { ok: false, error: `Question ${at + 1} is in the list twice. Reload and try again.` };
      }
      questions.push({ ...read.value, scored: false });
    }
    change.questions = questions;
  }
  if (Object.keys(change).length === 0) return { ok: false, error: NOTHING_TO_CHANGE };
  return { ok: true, value: change };
}

// ---------------------------------------------------------------------------
// Starting from an earlier term's facilitating questions
// ---------------------------------------------------------------------------

const cleanText = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** The options of a combined form's choice, as the per-course form takes them, or null when they do not fit. */
function optionsOf(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const options: string[] = [];
  for (const entry of raw) {
    const text = cleanText(entry);
    if (!text || text.length > FORM_LIMITS.optionText || options.includes(text)) return null;
    options.push(text);
  }
  return options.length >= FORM_LIMITS.minOptions && options.length <= FORM_LIMITS.maxOptions ? options : null;
}

/**
 * A combined form's facilitating questions, AS STORED (never through the
 * combined form's own reader, which cuts text at 300 characters), copied by
 * text and type into questions for facilitators:
 *
 *  - a short or a long answer stays one, its word limit becoming the most
 *    words (when it is one the per-course form takes);
 *  - one choice and several choices keep their options, when the options fit
 *    the per-course form (two to twelve, each at most 80 characters) and are
 *    not drawn from a ranking;
 *  - any other type (a scale, a ranking, options that do not fit) becomes a
 *    long answer;
 *  - text over the per-course form's limit is kept whole up to it, and `cut`
 *    says so; help text is kept to its own limit.
 *
 * A question with no text is skipped. At most the form's cap of questions.
 * The ids are the writer's to mint. Pure.
 */
export function questionsFromCombined(raw: unknown): { questions: FormQuestionInput[]; cut: boolean } {
  const out: FormQuestionInput[] = [];
  let cut = false;
  if (!Array.isArray(raw)) return { questions: out, cut };
  for (const entry of raw) {
    if (out.length >= FACILITATOR_FORM_LIMITS.maxQuestions) break;
    const q = asRecord(entry);
    if (!q) continue;
    const whole = cleanText(q.text);
    if (!whole) continue;
    if (whole.length > FACILITATOR_FORM_LIMITS.questionText) cut = true;
    const text = whole.slice(0, FACILITATOR_FORM_LIMITS.questionText).trim();
    const help = cleanText(q.help).slice(0, FORM_LIMITS.questionHelp).trim();
    const fromRanking = q.optionsFromRanking === true;
    const options = q.type === "choice" || q.type === "multi" ? optionsOf(q.options) : null;
    let type: FormQuestionType = "long";
    if (q.type === "short") type = "short";
    else if (q.type === "choice" && options && !fromRanking) type = "choice";
    else if (q.type === "multi" && options) type = "multi";
    const limit = q.wordLimit;
    const maxWords =
      (type === "short" || type === "long") && (q.type === "short" || q.type === "long") && typeof limit === "number" && Number.isInteger(limit) && limit > 0 && limit <= FORM_LIMITS.maxWords
        ? limit
        : null;
    out.push({
      id: null,
      text,
      help,
      type,
      options: CHOICE_TYPES.includes(type) && options ? options : [],
      minWords: null,
      maxWords,
      required: q.required === true,
      scored: false,
    });
  }
  return { questions: out, cut };
}
