import type { SessionSlot } from "@/lib/admissions/availability";
import type { PaintedWeek } from "@/lib/applications/handover/paintedWeek";
import { canMake } from "@/lib/applications/arrange/plan";
import { campusListOf, campusOf, mainCampusOf, weekdayCampusesOf, type MainCampus } from "./campus";

/**
 * CAN THIS PERSON BE PLACED IN THIS GROUP: being free at the same time is no
 * use if they cannot get to the group's campus on that day of the week.
 *
 * One answer of a closed set:
 *
 *  - `not-free`: they are not free at the group's time. Any group, online
 *    included. Time is asked first, so this answer stands whatever either
 *    side says about campuses.
 *  - `online`: free, and the group meets online, which needs no campus.
 *  - `nothing-to-say`: free, and the group has no campus set, or the person
 *    has no main campus. Nothing is claimed either way.
 *  - `main-campus`: free, and the group is at their main campus (on a weekend,
 *    once they have said where they can get to at weekends, only when they
 *    ticked it).
 *  - `can-also-get-to`: free, and the group is at a campus they said they can
 *    also get to on that kind of day. For whoever places them, a quiet note,
 *    not a warning.
 *  - `cannot-get-to`: free, and the group is at a campus they did not say they
 *    can get to on that kind of day. Placing them there is the one case that
 *    warns.
 *
 * The campus rules:
 *
 *  - a WEEKDAY group (Monday to Friday) is judged by the main campus and the
 *    weekday list;
 *  - a WEEKEND group (Saturday or Sunday) by the weekend list alone, once it
 *    is said: a person who unticked their main campus for weekends cannot get
 *    to it then;
 *  - while a list is NOT SAID, the person counts at their main campus only,
 *    on any day.
 *
 * Whether a group falls on a weekday or at the weekend is its day in London.
 * Every caller hands this a London weekday: a group's weekly time is stored as
 * one (`courseGroups.session.weekday`, 0 = Sunday, with `startTimeLocal` a
 * London wall clock, read by `normalizeCourseGroup`), and the arranging code
 * passes it on as a `SessionSlot` unchanged. Nothing here makes an instant, so
 * a day in UTC is never consulted. A caller that only has an instant (a
 * register's session start) turns it into London's day with
 * `londonWallClockOf` in `src/lib/courses/weekPlan.ts` first.
 *
 * "Free at the group's time" is the arranging code's own question,
 * `canMake` (`src/lib/applications/arrange/plan.ts`), asked of the one
 * reading of a painted week (`PaintedWeek`): free for EVERY minute of the
 * session, a session outside the grid's hours never covered, and a week with
 * under four hours marked read "from then on". A week with nothing painted,
 * or none on file, is not free at any time.
 *
 * Pure, so the server, the browser and the tests read one answer. Each
 * campus is read through its own reader first, so a stored value that is not
 * a campus says nothing rather than a warning.
 */

export type PlacingFit = "not-free" | "online" | "nothing-to-say" | "main-campus" | "can-also-get-to" | "cannot-get-to";

/** A person as placing asks about them: the one reading of their week, and what they said about campuses. */
export type PlacingPerson = {
  week: PaintedWeek;
  mainCampus: unknown;
  weekdayCampuses: unknown;
  weekendCampuses: unknown;
};

/** A group as placing asks about it: its weekly time (a London wall-clock day and start) and its campus. */
export type PlacingGroup = {
  session: SessionSlot;
  campus: unknown;
};

/** Saturday or Sunday (`Date.getDay()`: 6 and 0), as a London wall-clock day. */
export function isWeekendDay(weekday: number): boolean {
  return weekday === 0 || weekday === 6;
}

export function placingFit(person: PlacingPerson, group: PlacingGroup): PlacingFit {
  if (!canMake({ week: person.week }, group.session)) return "not-free";
  const meets = campusOf(group.campus);
  if (meets === "online") return "online";
  const main = mainCampusOf(person.mainCampus);
  if (meets === null || main === null) return "nothing-to-say";

  if (isWeekendDay(group.session.weekday)) {
    const weekend = campusListOf(person.weekendCampuses);
    if (weekend === null) return meets === main ? "main-campus" : "cannot-get-to";
    if (!weekend.includes(meets)) return "cannot-get-to";
    return meets === main ? "main-campus" : "can-also-get-to";
  }

  if (meets === main) return "main-campus";
  const weekday: MainCampus[] | null = weekdayCampusesOf(person.weekdayCampuses, main);
  return weekday !== null && weekday.includes(meets) ? "can-also-get-to" : "cannot-get-to";
}
