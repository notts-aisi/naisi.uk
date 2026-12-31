import { COURSE_KINDS, isProgrammeColour, type CourseKind, type ProgrammeColour } from "@/lib/firestore/courses";

/**
 * What kind of course a course is, and the programme colour it is drawn in,
 * as an admin's request sends them (`PUT /api/courses/[courseId]/kind-and-colour`).
 *
 * Either may be sent alone, or both, each one of its own list or null for
 * none; the one left out is left as the course has it, so a page that sends
 * only what its reader changed never puts back what somebody else saved
 * meanwhile. A body with neither is refused. What is sent is checked exactly
 * as it was when both were sent every time. Pure: nothing here reads a
 * document.
 */

export type KindAndColourChoice =
  | { ok: true; kind?: CourseKind | null; colour?: ProgrammeColour | null }
  | { ok: false; error: string };

export const SAY_KIND_AND_COLOUR = "Say what kind of course this is and its colour, or none for either.";
export const NOT_A_KIND = "A course is a fellowship or an incubator, or neither yet.";
export const NOT_A_COLOUR = "That is not one of the programme colours.";

export type ColourChoice = { ok: true; colour: ProgrammeColour | null } | { ok: false; error: string };

/**
 * A programme colour as a request sends one, read the one way for both of its
 * writers: this route's and a course's details' (`PUT /api/courses/[courseId]/details`).
 * One of the programme colours, or null for none; anything else is refused.
 */
export function readColourChoice(raw: unknown): ColourChoice {
  if (raw === null) return { ok: true, colour: null };
  if (isProgrammeColour(raw)) return { ok: true, colour: raw };
  return { ok: false, error: NOT_A_COLOUR };
}

export function readKindAndColour(body: unknown): KindAndColourChoice {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: SAY_KIND_AND_COLOUR };
  const raw = body as Record<string, unknown>;
  if (!("kind" in raw) && !("colour" in raw)) return { ok: false, error: SAY_KIND_AND_COLOUR };
  const choice: { ok: true; kind?: CourseKind | null; colour?: ProgrammeColour | null } = { ok: true };
  if ("kind" in raw) {
    const kind = raw.kind === null ? null : COURSE_KINDS.includes(raw.kind as CourseKind) ? (raw.kind as CourseKind) : undefined;
    if (kind === undefined) return { ok: false, error: NOT_A_KIND };
    choice.kind = kind;
  }
  if ("colour" in raw) {
    const colour = readColourChoice(raw.colour);
    if (!colour.ok) return colour;
    choice.colour = colour.colour;
  }
  return choice;
}
