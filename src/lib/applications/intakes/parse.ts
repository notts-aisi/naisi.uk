import { isValidDateKey } from "@/lib/courses/weekPlan";
import { ADMISSION_ROUND_FIELD_LIMITS } from "@/lib/firestore/admissionRounds";
import { isId } from "../normalise";

/**
 * Reading the two requests that make a per-course term and add a course to
 * one. Pure: a route hands over the body it was sent, and is given the value
 * to write or the sentence to refuse it with. Nothing here reads a document.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function asBody(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}

/** A new term: its name and its first and last day. */
export type NewTerm = { label: string; startsOn: string; endsOn: string };

export const NAME_THE_TERM = "Give the term a name, like Spring 2027.";
export const TERM_DAYS = "Give the term its first and last day as real calendar dates.";
export const TERM_DAYS_ORDER = "The term's last day has to come after its first.";

export function parseNewTerm(raw: unknown): Parsed<NewTerm> {
  const body = asBody(raw);
  if (!body || typeof body.label !== "string" || !body.label.trim()) return fail(NAME_THE_TERM);
  const label = body.label.trim();
  const max = ADMISSION_ROUND_FIELD_LIMITS.label;
  if (label.length > max) {
    const over = label.length - max;
    return fail(`The name is ${over} character${over === 1 ? "" : "s"} over its limit of ${max}.`);
  }
  const { startsOn, endsOn } = body;
  if (typeof startsOn !== "string" || !isValidDateKey(startsOn)) return fail(TERM_DAYS);
  if (typeof endsOn !== "string" || !isValidDateKey(endsOn)) return fail(TERM_DAYS);
  if (endsOn <= startsOn) return fail(TERM_DAYS_ORDER);
  return { ok: true, value: { label, startsOn, endsOn } };
}

/**
 * A course to add to a term, and whether to start from the questions its
 * last intake asked.
 */
export type AddCourse = { courseId: string; startFromLastIntake: boolean };

export const NAME_THE_COURSE = "Choose the course to add.";

export function parseAddCourse(raw: unknown): Parsed<AddCourse> {
  const body = asBody(raw);
  if (!body || !isId(body.courseId)) return fail(NAME_THE_COURSE);
  if (body.startFromLastIntake !== undefined && typeof body.startFromLastIntake !== "boolean") {
    return fail("Say yes or no to starting from the last intake's questions.");
  }
  return { ok: true, value: { courseId: body.courseId, startFromLastIntake: body.startFromLastIntake === true } };
}
