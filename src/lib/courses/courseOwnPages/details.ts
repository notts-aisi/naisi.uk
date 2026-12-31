import { readColourChoice } from "@/lib/courses/kindAndColour";
import { fingerprintOf } from "@/lib/courses/weekEdit/model";
import { COURSE_DETAILS_WORDS as W } from "@/lib/courses/weekEditor/words/courseDetails";
import { readCrestChoice } from "@/lib/crests/choice";
import type { CrestKey } from "@/lib/crests/keys";
import { COURSE_FIELD_LIMITS, type CourseDoc, type ProgrammeColour } from "@/lib/firestore/courses";

/**
 * A COURSE'S DETAILS, AS COURSE DETAILS IN THE EDITOR CHANGES THEM: six fields
 * the course document already has, and nothing else. Name (`title`), Tagline
 * (`tagline`), Hours a week (`estimatedWeeklyHours`), Crest (`crest`), Colour
 * (`colour`) and The line on certificates (`credit`). The course's track,
 * level, kind, day-before time and introduction stay with the older course
 * page.
 *
 *  - `detailsOfCourse`: the six as stored, read through `normalizeCourse`.
 *  - `detailsMark`: the mark of the six as stored, which the page opens on and
 *    sends back with its Save; a Save whose mark is not the stored one is
 *    refused, since somebody changed them since.
 *  - `readSentDetails`: the six as a request sends them, each held to the
 *    caps and checks today's writers hold it to (the name and tagline and the
 *    line's limits in `COURSE_FIELD_LIMITS`; the crest's and the colour's own
 *    checks, shared with their routes, never copied). The name may be left
 *    out, which leaves it as it is. Its own checks (not empty, not over its
 *    limit) are an admin's alone: from anybody else a name is passed on as
 *    sent, trimmed, for the route to hold to the stored one, so a blank or
 *    over-long name from them meets the name's rule ("Only an admin changes
 *    the name.") and not a sentence about a name they cannot change.
 *
 * Pure: the page checks what is typed with it before a request, and the
 * route checks what is sent with it again.
 */

export type CourseDetails = {
  title: string;
  tagline: string;
  estimatedWeeklyHours: number | null;
  crest: CrestKey | null;
  colour: ProgrammeColour | null;
  credit: string;
};

/** Hours a week: a whole number in this range, or none (the older page's own field offers the same). */
export const HOURS_A_WEEK = { min: 1, max: 40 } as const;

/** The most a Save's request can be, in characters: far more than six fields at their limits. */
export const MAX_DETAILS_SAVE_CHARS = 4000;

/** The six of a course as stored. */
export function detailsOfCourse(course: Pick<CourseDoc, keyof CourseDetails>): CourseDetails {
  return {
    title: course.title,
    tagline: course.tagline,
    estimatedWeeklyHours: course.estimatedWeeklyHours,
    crest: course.crest,
    colour: course.colour,
    credit: course.credit,
  };
}

/** The mark of the six as stored, in one order whatever order they were handed in. */
export function detailsMark(details: CourseDetails): string {
  const { title, tagline, estimatedWeeklyHours, crest, colour, credit } = details;
  return fingerprintOf({ title, tagline, estimatedWeeklyHours, crest, colour, credit });
}

/** The six as sent: the name null when it was not sent. */
export type SentDetails = { mark: string; details: Omit<CourseDetails, "title"> & { title: string | null } };

/** Hours a week as sent: null, or a whole number in its range; undefined for anything else. */
function hoursOf(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== "number" || !Number.isInteger(raw)) return undefined;
  return raw >= HOURS_A_WEEK.min && raw <= HOURS_A_WEEK.max ? raw : undefined;
}

/** A line of words as sent, trimmed, held to its limit: the line, or the refusal's sentence. */
function lineOf(raw: unknown, max: number, tooLong: string): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: W.body };
  const value = raw.trim();
  return value.length <= max ? { ok: true, value } : { ok: false, error: tooLong };
}

/**
 * The six as a request sends them, and the mark they were opened on, or the
 * first sentence that refuses them. Every field but the name must be sent; a
 * name sent must be words, and from an admin (`admin`, decided by the caller
 * from the session, never from the request) a name: not empty, within its
 * limit.
 */
export function readSentDetails(raw: unknown, admin: boolean): SentDetails | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: W.body };
  const body = raw as Record<string, unknown>;
  if (typeof body.mark !== "string" || !body.mark) return { error: W.body };
  for (const key of ["tagline", "estimatedWeeklyHours", "crest", "colour", "credit"]) {
    if (!(key in body)) return { error: W.body };
  }
  let title: string | null = null;
  if (body.title !== undefined) {
    if (typeof body.title !== "string") return { error: W.body };
    title = body.title.trim();
    if (admin && !title) return { error: W.noName };
    if (admin && title.length > COURSE_FIELD_LIMITS.title) return { error: W.nameTooLong(COURSE_FIELD_LIMITS.title) };
  }
  const tagline = lineOf(body.tagline, COURSE_FIELD_LIMITS.tagline, W.taglineTooLong(COURSE_FIELD_LIMITS.tagline));
  if (!tagline.ok) return { error: tagline.error };
  const hours = hoursOf(body.estimatedWeeklyHours);
  if (hours === undefined) return { error: W.hoursNot(HOURS_A_WEEK.min, HOURS_A_WEEK.max) };
  const crest = readCrestChoice(body.crest);
  if (!crest.ok) return { error: crest.error };
  const colour = readColourChoice(body.colour);
  if (!colour.ok) return { error: colour.error };
  const credit = lineOf(body.credit, COURSE_FIELD_LIMITS.credit, W.creditTooLong(COURSE_FIELD_LIMITS.credit));
  if (!credit.ok) return { error: credit.error };
  return {
    mark: body.mark,
    details: { title, tagline: tagline.value, estimatedWeeklyHours: hours, crest: crest.crest, colour: colour.colour, credit: credit.value },
  };
}

/** Hours a week as typed into its field: "" for none, else the number typed (which the check then holds to its range). */
export function hoursTyped(typed: string): number | null | string {
  const text = typed.trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : text;
}
