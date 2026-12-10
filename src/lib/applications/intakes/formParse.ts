import { isId } from "../normalise";
import { isIdPart } from "./collections";
import {
  CHOICE_TYPES,
  FORM_LIMITS,
  FORM_QUESTION_TYPES,
  NEVER_SCORED,
  GOOGLE_ONLY_IS_LINKS,
  WRITTEN_TYPES,
  type FormQuestionInput,
  type FormQuestionType,
} from "./formModel";

/**
 * READING WHAT THE FORM BUILDER SENDS. Nothing is trimmed to fit and nothing
 * is dropped quietly: a limit that is passed is refused with the number.
 * Only what the body says is decided here; what depends on the stored term
 * (the lock, the limits on sections, who may) is the writer's, inside its
 * transaction. Pure.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const asBody = (raw: unknown): Record<string, unknown> | null =>
  raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;

function readText(raw: unknown, what: string, max: number, required: boolean): Parsed<string> {
  if (typeof raw !== "string") return fail(`${what} has to be text.`);
  const value = raw.trim();
  if (required && !value) return fail(`${what} cannot be empty.`);
  if (value.length > max) {
    const over = value.length - max;
    return fail(`${what} is ${over} character${over === 1 ? "" : "s"} over its limit of ${max}.`);
  }
  return { ok: true, value };
}

function readWords(raw: unknown, what: string): Parsed<number | null> {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: null };
  if (typeof raw !== "number" || !Number.isInteger(raw)) return fail(`${what} has to be a whole number.`);
  if (raw < 0 || raw > FORM_LIMITS.maxWords) return fail(`${what} has to be between 0 and ${FORM_LIMITS.maxWords}.`);
  return { ok: true, value: raw };
}

export function parseFormQuestion(raw: unknown, at: number): Parsed<FormQuestionInput> {
  const body = asBody(raw);
  const n = `Question ${at}`;
  if (!body) return fail(`${n} is not readable.`);
  const text = readText(body.text, `${n}’s text`, FORM_LIMITS.questionText, true);
  if (!text.ok) return text;
  const help = readText(body.help ?? "", `${n}’s help text`, FORM_LIMITS.questionHelp, false);
  if (!help.ok) return help;
  if (!FORM_QUESTION_TYPES.includes(body.type as FormQuestionType)) return fail(`${n} needs a type.`);
  const type = body.type as FormQuestionType;
  let id: string | null = null;
  if (body.id !== undefined && body.id !== null) {
    if (!isId(body.id)) return fail(`${n} has an id that is not valid. Reload and try again.`);
    id = body.id;
  }

  const options: string[] = [];
  if (CHOICE_TYPES.includes(type)) {
    if (!Array.isArray(body.options)) return fail(`${n} needs a list of options.`);
    for (const entry of body.options) {
      const option = readText(entry, `An option of ${n}`, FORM_LIMITS.optionText, true);
      if (!option.ok) return option;
      if (options.includes(option.value)) return fail(`${n} lists “${option.value}” twice.`);
      options.push(option.value);
    }
    if (options.length < FORM_LIMITS.minOptions) return fail(`${n} needs at least ${FORM_LIMITS.minOptions} options.`);
    if (options.length > FORM_LIMITS.maxOptions) return fail(`${n} takes at most ${FORM_LIMITS.maxOptions} options.`);
  }

  let minWords: number | null = null;
  let maxWords: number | null = null;
  if (WRITTEN_TYPES.includes(type)) {
    const min = readWords(body.minWords, `${n}’s least number of words`);
    if (!min.ok) return min;
    const max = readWords(body.maxWords, `${n}’s most number of words`);
    if (!max.ok) return max;
    if (min.value !== null && max.value !== null && min.value > max.value) {
      return fail(`${n} asks for more words at least than at most.`);
    }
    minWords = min.value;
    maxWords = max.value;
  }

  const required = body.required === true;
  const scored = body.scored === true;
  if (scored && !WRITTEN_TYPES.includes(type)) return fail(NEVER_SCORED);
  const googleOnly = body.googleOnly === true;
  if (googleOnly && type !== "link") return fail(GOOGLE_ONLY_IS_LINKS);
  return {
    ok: true,
    value: { id, text: text.value, help: help.value, type, options, minWords, maxWords, required, scored, ...(googleOnly ? { googleOnly: true } : {}) },
  };
}

export type NewFormSet = { label: string; intakeId: string | null };

/** `{ label, intakeId }`: `intakeId` null makes a shared section, a string a course's own. */
export function parseNewFormSet(raw: unknown): Parsed<NewFormSet> {
  const body = asBody(raw);
  if (!body) return fail("Nothing to save.");
  const label = readText(body.label, "The section’s name", FORM_LIMITS.setLabel, true);
  if (!label.ok) return label;
  if (!("intakeId" in body)) return fail("Say whether the section is shared or a course’s own.");
  if (body.intakeId !== null && !isIdPart(body.intakeId)) return fail("That is not a course on this term.");
  return { ok: true, value: { label: label.value, intakeId: (body.intakeId as string | null) } };
}

export type FormSetChange = {
  label?: string;
  intro?: string;
  questions?: FormQuestionInput[];
  timeQuestion?: boolean;
  move?: "up" | "down";
};

export function parseFormSetChange(raw: unknown): Parsed<FormSetChange> {
  const body = asBody(raw);
  if (!body) return fail("Nothing to save.");
  if ("scope" in body || "intakeId" in body) {
    return fail("Whose a section is is fixed when it is made. Make a new section instead.");
  }
  const change: FormSetChange = {};
  if ("label" in body) {
    const label = readText(body.label, "The section’s name", FORM_LIMITS.setLabel, true);
    if (!label.ok) return label;
    change.label = label.value;
  }
  if ("intro" in body) {
    const intro = readText(body.intro, "The intro", FORM_LIMITS.setIntro, false);
    if (!intro.ok) return intro;
    change.intro = intro.value;
  }
  if ("timeQuestion" in body) {
    if (typeof body.timeQuestion !== "boolean") return fail("Whether this is the time question has to be yes or no.");
    change.timeQuestion = body.timeQuestion;
  }
  if ("move" in body) {
    if (body.move !== "up" && body.move !== "down") return fail("A section moves up or down.");
    change.move = body.move;
  }
  if ("questions" in body) {
    if (!Array.isArray(body.questions)) return fail("The questions have to be a list.");
    if (body.questions.length > FORM_LIMITS.maxQuestionsPerSet) {
      return fail(`A section takes at most ${FORM_LIMITS.maxQuestionsPerSet} questions.`);
    }
    const questions: FormQuestionInput[] = [];
    for (const [at, entry] of body.questions.entries()) {
      const question = parseFormQuestion(entry, at + 1);
      if (!question.ok) return question;
      if (question.value.id && questions.some((other) => other.id === question.value.id)) {
        return fail(`Question ${at + 1} is in the list twice. Reload and try again.`);
      }
      questions.push(question.value);
    }
    change.questions = questions;
  }
  if (Object.keys(change).length === 0) return fail("Nothing to save.");
  return { ok: true, value: change };
}

/** The body of a preview request: some question text. */
export function parsePreview(raw: unknown): Parsed<{ text: string }> {
  const body = asBody(raw);
  if (!body) return fail("Nothing to preview.");
  const text = readText(body.text, "The question text", FORM_LIMITS.questionText, false);
  if (!text.ok) return text;
  return { ok: true, value: { text: text.value } };
}
