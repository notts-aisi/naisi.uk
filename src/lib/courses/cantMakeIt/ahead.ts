import { londonDayLabel } from "@/lib/courses/londonLabels";
import { sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import type { CantMakeItState } from "./model";

/**
 * A GROUP'S SESSIONS STILL TO COME, AND THE DAY EACH IS ON: the two pure
 * parts of the person's own lines of their group's registers that every page
 * listing those sessions asks (the time question's "Most weeks, not all",
 * the ticket's "Can't make it"). Pure, so "See it as" lists a group's
 * sessions for a reader who has said nothing by the same rule, reading no
 * register.
 */

/**
 * The sessions somebody may still say something about, soonest first: those
 * whose state is open (nothing on their line yet) or told (excused on their
 * word). A session started, called off, with no day, finished, not held, or
 * filled in by a facilitator is left out.
 */
export function stillToCome<T extends { session: ResolvedSession; state: CantMakeItState }>(lines: readonly T[]): T[] {
  return lines
    .filter((line) => line.state.kind === "open" || line.state.kind === "told")
    .sort((a, b) => (sessionInstants(a.session).startsAt?.getTime() ?? 0) - (sessionInstants(b.session).startsAt?.getTime() ?? 0));
}

/** "Tue 17 Nov": the day a session is on, as the ticket names it, or "" with none. */
export function sessionDay(session: ResolvedSession): string {
  const { startsAt } = sessionInstants(session);
  return startsAt ? londonDayLabel(startsAt) : "";
}
