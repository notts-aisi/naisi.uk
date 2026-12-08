import { formatSiteDate } from "@/lib/datetime/siteTime";
import type { IntakeApplications, IntakeStatus, IntakeTermKind, JoinMode } from "./model";

/**
 * The words an admin reads about an intake: where it stands, how people join
 * and its dates. Plain data and functions, safe in a browser. Applicants
 * never read any of them.
 */

export const STATUS_WORDS: Record<IntakeStatus, string> = {
  draft: "Not open yet",
  open: "Applications open",
  "past-deadline": "Applications closed",
  closed: "Applications closed",
  running: "Running",
  completed: "Finished",
};

export const JOIN_WORDS: Record<JoinMode, string> = {
  form: "Application form",
  invitation: "By invitation (no Apply button)",
};

export const SWITCH_WORDS: Record<IntakeApplications, string> = {
  draft: "Not opened",
  open: "Open",
  closed: "Closed",
};

/** A tab's name for an intake: "Spring 2027 intake" for a per-course term, "Autumn 2026" for a combined form's programme. */
export function intakeTabName(termLabel: string, termKind: IntakeTermKind): string {
  return termKind === "per-course" ? `${termLabel} intake` : termLabel;
}

/** An instant in London time, "Mon 4 Jan 2027, 09:00", or null. */
export function instantWords(at: Date | null): string | null {
  return at
    ? formatSiteDate(at, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;
}

/** A civil date in words, "Mon 8 Feb 2027", or null. Read at midday UTC so no clock change moves it. */
export function dayWords(day: string | null): string | null {
  if (!day) return null;
  return formatSiteDate(new Date(`${day}T12:00:00Z`), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** The places an intake offers, in words. */
export function placesWords(places: number | null): string {
  if (places === null) return "No limit set";
  return places === 1 ? "1 place" : `${places} places`;
}
