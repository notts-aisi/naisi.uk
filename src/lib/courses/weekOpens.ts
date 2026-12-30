import { weekIsReady } from "./weekReady";

/**
 * CAN THIS READER OPEN THIS WEEK? The one answer, asked by every page,
 * payload and route that opens a week to somebody: the week's page, the
 * overview's list of weeks and its plan (`weekSchedule[].open`, which the
 * list of weeks, the ways to the weeks either side, Home's and the programme
 * page's week cards and the progress page read), a person's own rows and
 * every write to them, week 1's door, the reminders' list of what is left,
 * and "See it as".
 *
 * ## The readers
 *
 *  - `staff`: an admin, a facilitator of one of the run's groups (who reads
 *    the facilitators' side and takes part as themselves), the course's lead
 *    on a per-course term. Every week there is, as they always have.
 *  - `participant`: anybody holding a place, told their group or, on a course
 *    of a per-course term, through the door for a place with no group yet.
 *  - `before-groups`: somebody holding a place on a combined form's course
 *    through week 1's door, which asks this of week 1 alone.
 *
 * ## The rule
 *
 * On a course of a per-course term (`perCourse`: an intake names the run): a
 * week marked ready (`weekIsReady`: published and marked ready) is open to a
 * participant from the moment it is marked; a week not marked ready is shut
 * to them, whatever `published` says, past or not, work in it included. No
 * date, no clock, nothing stored.
 *
 * On a combined form, and a run nobody names: exactly as before. A published
 * week is open at once to anybody told their group; week 1 opens through
 * week 1's door once it is ready.
 *
 * A week with no document opens to nobody but staff, who read what there is.
 * Pure, with no server import.
 */
export type WeekReader = "staff" | "participant" | "before-groups";

export function weekOpensTo(
  week: { published?: boolean; ready?: boolean } | null | undefined,
  reader: WeekReader,
  perCourse: boolean,
): boolean {
  if (reader === "staff") return true;
  if (!week) return false;
  if (reader === "before-groups") return weekIsReady(week);
  return perCourse ? weekIsReady(week) : week.published === true;
}
