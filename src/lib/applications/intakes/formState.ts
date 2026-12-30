import { londonWallClockOf, londonWallClockToInstant } from "@/lib/courses/weekPlan";
import type { JoinMode } from "./model";

/**
 * THE FIELDS OF AN INTAKE'S CONFIGURATION AS A FORM HOLDS THEM, and the body
 * the form sends. Used by Add to a term and by an intake's own tab, so the
 * two read and write dates the same way.
 *
 * An instant (when applications open, apply by) is entered as a London day
 * and a London time and sent as an ISO instant; a civil date (results by,
 * week 1) is entered and sent as a day. Nothing here reads the browser's own
 * zone, so an admin abroad reads and writes the times a room in Nottingham
 * keeps. No Firestore import: it runs in a browser.
 */

export type IntakeFormState = {
  leadUid: string;
  opensDay: string;
  opensTime: string;
  applyByDay: string;
  applyByTime: string;
  resultsBy: string;
  week1: string;
  places: string;
  joinMode: JoinMode;
};

/** The time an instant is given when only its day was entered. */
export const DEFAULT_OPEN_TIME = "09:00";
export const DEFAULT_CLOSE_TIME = "23:59";

export const EMPTY_INTAKE_FORM: IntakeFormState = {
  leadUid: "",
  opensDay: "",
  opensTime: DEFAULT_OPEN_TIME,
  applyByDay: "",
  applyByTime: DEFAULT_CLOSE_TIME,
  resultsBy: "",
  week1: "",
  places: "",
  joinMode: "form",
};

/** What the form needs of a stored intake. Instants are ISO strings. */
export type IntakeFormSource = {
  leadUid: string | null;
  opensAt: string | null;
  applyBy: string | null;
  resultsBy: string | null;
  week1: string | null;
  places: number | null;
  joinMode: JoinMode;
};

export function formStateOf(source: IntakeFormSource): IntakeFormState {
  const opens = source.opensAt ? londonWallClockOf(new Date(source.opensAt)) : null;
  const closes = source.applyBy ? londonWallClockOf(new Date(source.applyBy)) : null;
  return {
    leadUid: source.leadUid ?? "",
    opensDay: opens?.dateKey ?? "",
    opensTime: opens?.hhmm ?? DEFAULT_OPEN_TIME,
    applyByDay: closes?.dateKey ?? "",
    applyByTime: closes?.hhmm ?? DEFAULT_CLOSE_TIME,
    resultsBy: source.resultsBy ?? "",
    week1: source.week1 ?? "",
    places: source.places === null ? "" : String(source.places),
    joinMode: source.joinMode,
  };
}

/** A London day and time as an ISO instant, or null for no day. Throws RangeError on a day that is not real. */
function instantOf(day: string, time: string, fallbackTime: string): string | null {
  if (!day) return null;
  return londonWallClockToInstant(day, time || fallbackTime).toISOString();
}

export type FormBody = { ok: true; body: Record<string, unknown> } | { ok: false; error: string };

/**
 * The body to send for what the form holds. `only` limits it to the keys that
 * differ from `from` when one is given (a save on an intake's tab); with none
 * every field is sent (Add to a term, which sends only what is filled in).
 */
export function bodyOfForm(state: IntakeFormState, from: IntakeFormState | null): FormBody {
  const body: Record<string, unknown> = {};
  const changed = <K extends keyof IntakeFormState>(...keys: K[]) => from === null || keys.some((key) => state[key] !== from[key]);
  try {
    if (changed("opensDay", "opensTime")) {
      const at = instantOf(state.opensDay, state.opensTime, DEFAULT_OPEN_TIME);
      if (at !== null || from !== null) body.opensAt = at;
    }
    if (changed("applyByDay", "applyByTime")) {
      const at = instantOf(state.applyByDay, state.applyByTime, DEFAULT_CLOSE_TIME);
      if (at !== null || from !== null) body.applyBy = at;
    }
  } catch {
    return { ok: false, error: "Give the dates and times as real ones." };
  }
  if (changed("resultsBy") && (state.resultsBy !== "" || from !== null)) body.resultsBy = state.resultsBy || null;
  if (changed("week1") && (state.week1 !== "" || from !== null)) body.week1 = state.week1 || null;
  if (changed("places")) {
    const text = state.places.trim();
    if (text === "") {
      if (from !== null) body.places = null;
    } else {
      const n = Number(text);
      if (!Number.isInteger(n) || n < 0) return { ok: false, error: "Places is a whole number, or empty for no limit." };
      body.places = n;
    }
  }
  if (changed("joinMode")) body.joinMode = state.joinMode;
  if (changed("leadUid") && (state.leadUid !== "" || from !== null)) {
    body.leadUid = state.leadUid || null;
    // Editing a course already on the term: the lead the form showed goes too, so the writer refuses a stale form.
    if (from !== null) body.wasLead = from.leadUid || null;
  }
  return { ok: true, body };
}

/**
 * A refusal from the intake's route in the labels of these fields. The route
 * names a field by the label the intake's own pages (its guided page and
 * Settings) give it, and these fields give one of them another: "Decisions
 * by" there is "Results by" here. Every other field the route names has the
 * same label on both.
 */
export function inTheseFieldsWords(text: string): string {
  return text.replace(/^Decisions by\b/, "Results by");
}

/** The fields of the form a server sentence can be about. */
export type FieldKey = "lead" | "joinMode" | "opens" | "applyBy" | "results" | "week1" | "places";

/**
 * Which field a refusal's sentence is about, so the sentence can sit beside
 * that field and mark it invalid. The server answers with one sentence and no
 * field name, so this reads the sentence; one that names no field is null and
 * is shown beside the button that was pressed.
 */
export function fieldOfError(text: string): FieldKey | null {
  // The intake's own pages call the field "Decisions by", and the route's sentence says so.
  if (/results by|decisions by/i.test(text)) return "results";
  if (/week 1|first day/i.test(text)) return "week1";
  if (/places/i.test(text)) return "places";
  if (/\blead\b|cannot be named|has an account|choose the lead/i.test(text)) return "lead";
  if (/invitation|join by/i.test(text)) return "joinMode";
  if (/apply-by|close after they open|apply by/i.test(text)) return "applyBy";
  if (/between 2020 and 2100|real date and time/i.test(text)) return "opens";
  return null;
}
