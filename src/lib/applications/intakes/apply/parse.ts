import type { SaveBody } from "./store";
import { NOTHING_TO_SAVE } from "./model";

/**
 * Reading what a save asks for, from a request's JSON. Pure: it checks the
 * SHAPE only (which of four things is asked, and that the lists are lists),
 * and every value inside is read by the question it answers
 * (`./answers.ts`), or for the campuses by `campusSaveOf` in the store.
 * Nothing here names an account: a save is always the caller's own.
 */

type Parsed = { ok: true; body: SaveBody } | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

export function parseSave(raw: unknown): Parsed {
  if (!isRecord(raw)) return { ok: false, error: NOTHING_TO_SAVE };
  if (raw.kind === "start") return { ok: true, body: { kind: "start" } };
  if (raw.kind === "answers") {
    if (typeof raw.setId !== "string" || !isRecord(raw.answers)) return { ok: false, error: NOTHING_TO_SAVE };
    return { ok: true, body: { kind: "answers", setId: raw.setId, answers: raw.answers } };
  }
  if (raw.kind === "week") {
    if (!Array.isArray(raw.days)) return { ok: false, error: NOTHING_TO_SAVE };
    return { ok: true, body: { kind: "week", days: raw.days } };
  }
  if (raw.kind === "campus") {
    if (!Object.hasOwn(raw, "campus")) return { ok: false, error: NOTHING_TO_SAVE };
    // The two lists as ticked, each read by `campusListOf` in the store: a list the body does not carry stays as it was.
    return { ok: true, body: { kind: "campus", campus: raw.campus, weekdayCampuses: raw.weekdayCampuses, weekendCampuses: raw.weekendCampuses } };
  }
  return { ok: false, error: NOTHING_TO_SAVE };
}
