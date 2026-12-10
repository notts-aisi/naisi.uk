import { isId } from "../normalise";
import {
  CHOICE_TYPES,
  FORM_LIMITS,
  FORM_QUESTION_TYPES,
  WRITTEN_TYPES,
  type FormQuestion,
  type FormQuestionType,
  type FormSet,
} from "./formModel";

/**
 * Reading a per-course term's sections, by the rules the combined form's
 * reader reads by: a field this build does not know is dropped, a value of
 * the wrong type becomes the empty value for its field, a list is cut at its
 * cap, and nothing throws. Pure.
 */

type Raw = Record<string, unknown>;

const asRecord = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const obj = v as { toDate?: () => Date };
  return typeof obj?.toDate === "function" ? obj.toDate() : null;
}

function bound(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= FORM_LIMITS.maxWords ? v : null;
}

/** One stored question, or null when it has no usable id. */
export function normaliseFormQuestion(v: unknown): FormQuestion | null {
  const raw = asRecord(v);
  if (!isId(raw.id)) return null;
  const type: FormQuestionType = FORM_QUESTION_TYPES.includes(raw.type as FormQuestionType)
    ? (raw.type as FormQuestionType)
    : "long";
  const options: string[] = [];
  if (CHOICE_TYPES.includes(type) && Array.isArray(raw.options)) {
    for (const option of raw.options) {
      const text = str(option, FORM_LIMITS.optionText).trim();
      if (text && !options.includes(text)) options.push(text);
      if (options.length >= FORM_LIMITS.maxOptions) break;
    }
  }
  const written = WRITTEN_TYPES.includes(type);
  return {
    id: raw.id,
    text: str(raw.text, FORM_LIMITS.questionText),
    help: str(raw.help, FORM_LIMITS.questionHelp),
    type,
    options,
    minWords: written ? bound(raw.minWords) : null,
    maxWords: written ? bound(raw.maxWords) : null,
    required: raw.required === true,
    scored: raw.scored === true && written,
    ...(raw.googleOnly === true && type === "link" ? { googleOnly: true } : {}),
  };
}

/**
 * One stored section of a per-course term, or null when it is not one: no
 * usable id, or a scope that is neither the term's own (everybody) nor one
 * intake's. A set nobody can be shown is not a set.
 */
export function normaliseFormSet(id: string, termId: string, data: unknown): FormSet | null {
  const raw = asRecord(data);
  if (!isId(id)) return null;
  const scopeRaw = asRecord(raw.scope);
  let scope: FormSet["scope"];
  if (scopeRaw.type === "everybody") scope = { kind: "shared" };
  else if (scopeRaw.type === "programme" && isId(scopeRaw.programmeId)) {
    scope = { kind: "intake", intakeId: scopeRaw.programmeId };
  } else return null;
  const questions: FormQuestion[] = [];
  if (Array.isArray(raw.questions)) {
    for (const entry of raw.questions) {
      const question = normaliseFormQuestion(entry);
      if (!question || questions.some((q) => q.id === question.id)) continue;
      questions.push(question);
      if (questions.length >= FORM_LIMITS.maxQuestionsPerSet) break;
    }
  }
  return {
    id,
    termId,
    scope,
    label: str(raw.label, FORM_LIMITS.setLabel),
    // The line shown to applicants is stored in `applicantLine`, the field the
    // combined form's sets use for the same thing.
    intro: str(raw.applicantLine, FORM_LIMITS.setIntro),
    questions,
    timeQuestion: scope.kind === "intake" && raw.timeQuestion === true,
    createdAt: tsToDate(raw.createdAt),
    updatedAt: tsToDate(raw.updatedAt),
  };
}

/** The stored data for a question, field by field. The one place a question is written from. */
export function questionToStore(q: FormQuestion): Record<string, unknown> {
  return {
    id: q.id,
    text: q.text,
    help: q.help,
    type: q.type,
    options: [...q.options],
    minWords: q.minWords,
    maxWords: q.maxWords,
    required: q.required,
    scored: q.scored,
    ...(q.googleOnly === true && q.type === "link" ? { googleOnly: true } : {}),
  };
}

/**
 * Whether a stored lock field says its questions have locked. A field reads
 * "open" only when it is PRESENT and exactly `null`; a time (a Date, or a
 * Firestore timestamp) reads "locked"; anything else (absent, a string, a
 * number, an object that is not a time) reads "unreadable", and a writer
 * refuses on it as it refuses on a lock.
 */
export type LockState = "open" | "locked" | "unreadable";

export function lockStateOf(holder: unknown, field: string): LockState {
  if (!holder || typeof holder !== "object" || Array.isArray(holder)) return "unreadable";
  if (!Object.hasOwn(holder, field)) return "unreadable";
  const value = (holder as Raw)[field];
  if (value === null) return "open";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "unreadable" : "locked";
  if (value && typeof value === "object" && typeof (value as { toDate?: unknown }).toDate === "function") return "locked";
  return "unreadable";
}

/**
 * A stored section's data as a copy for another intake, kept to what is
 * READ: each question goes through the reader and back to its stored form, so
 * a stray key and anything over a limit do not travel, under the same
 * question ids. A grid is left out: a course's section holds none. For
 * `addCourseToTerm`, when the intake copied from belongs to a per-course
 * term. Null for a document that is not a section of an intake.
 */
export function copyOfFormSetData(termId: string, data: unknown, intakeId: string): Record<string, unknown> | null {
  const set = normaliseFormSet("copy", termId, data);
  if (!set || set.scope.kind !== "intake") return null;
  return {
    roundId: termId,
    role: "stream",
    scope: { type: "programme", programmeId: intakeId },
    label: set.label,
    intro: "",
    applicantLine: set.intro,
    timeQuestion: set.timeQuestion,
    questions: set.questions.filter((question) => question.type !== "grid").map(questionToStore),
  };
}

/** Sections of one scope, in the term's stored order; a section the order does not name comes last. */
export function formSetsInOrder(order: readonly string[], sets: readonly FormSet[]): FormSet[] {
  const at = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? Number.POSITIVE_INFINITY : i;
  };
  return [...sets].sort((a, b) => at(a.id) - at(b.id) || a.id.localeCompare(b.id));
}

export const sharedSets = (sets: readonly FormSet[]) => sets.filter((s) => s.scope.kind === "shared");
export const intakeSets = (sets: readonly FormSet[], intakeId: string) =>
  sets.filter((s) => s.scope.kind === "intake" && s.scope.intakeId === intakeId);
