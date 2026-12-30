import {
  addDaysToKey,
  currentWeekFor,
  isValidDateKey,
  londonWallClockToInstant,
  type CurrentWeek,
  type WeekPlanEntry,
} from "./weekPlan";
import { sessionInstants, type ResolvedSession } from "./sessions";

/**
 * "THIS WEEK" FOR ONE PERSON: the one answer every place that tells a person
 * which week is theirs now asks (the menu's This week, Home's card and its
 * "Week N of M", the course page and the week pages, the progress page), so
 * none of them keeps a rule of its own. `tests/current-week-one-reader.test.mjs`
 * holds every reader of a calendar's week to asking this, or to a written
 * reason it goes by the calendar.
 *
 * THE RULE, on a course of a term whose courses each take their own
 * applications (`perCourse`, the one function that says an intake names the
 * run): the week of the person's next session that has not ended. Once their
 * week 2 session has ended, their This week is week 3, whatever day of the
 * calendar's week that is. Read slot by slot through their plan, so it never
 * goes back:
 *
 *  - a taught week with a session of theirs ends, for them, when the last of
 *    their sessions that week ends (a facilitator of two groups: once both
 *    have met; a group with two sessions a week: once the second has). A
 *    session "has ended" at its stored end, its start plus its length
 *    (`sessionInstants`); one with no length stored, at the end of its London
 *    day (`sessionEndFor`), so the week never turns over while they are in
 *    the room. A session called off with the group keeping pace ends when it
 *    would have, as the week's email about it still goes and says it is off;
 *  - a break (a reading week: no week of the plan) is passed over: it is
 *    never their This week while a session of theirs is still to come, so
 *    across a reading week their This week is the week after it from the end
 *    of the session before it. The weeks list and the plan still show the
 *    break;
 *  - a week of the plan with no session of theirs (a project week, a week
 *    whose session has no day or time) is their This week from the end of
 *    the session before it until the calendar passes it (its slot ends), and
 *    then the rule goes on to their next session's week: its page has no row
 *    in the weeks list, so This week is the way in to it during its week;
 *  - otherwise their This week is the slot of the first session of theirs
 *    that has not ended.
 *
 * Before the calendar starts, the calendar's answer stands ("Before your
 * first session" and "starts soon" say what they said). Once every session
 * of theirs has ended, the answer is the calendar's own again: their last
 * week stays This week to the end of its slot, and the course is over for
 * them when it is over by the calendar, as it was before this rule, so
 * nobody whose group meets before another's is told it has ended early (and
 * a week with no session at the end of the plan is This week for its slot).
 *
 * WHOSE SESSIONS (`sessionLists`): a participant told their group, that
 * group's sessions by its own calendar, each week from the group they are
 * due at (a move from a week, a one-week visit: the session they go to);
 * a facilitator, the sessions of each live group they facilitate. The server
 * reads them with `sessionSourceFor` (`./weekWork/readers.ts`), the reader
 * Late and the reminders already go by. SOMEBODY WITH NO SESSION OF THEIR OWN
 * (a place and no group, the course's lead, an admin, anybody reading a run
 * they are not in) passes none, and is answered the calendar exactly as
 * before; so is everybody on a combined form's course and on a run nobody
 * names (`perCourse` false).
 *
 * The answer has the calendar's own shape (`currentWeekFor`'s, the slot's
 * week, its start and its anchor), worked out by `currentWeekFor` itself for
 * the slot, so a reader of a week's dates reads the slot this answer names.
 * When the slot is the calendar's own, the calendar's answer is returned as
 * it is.
 *
 * Pure: no reads; `now` is the caller's.
 */
export function ownCurrentWeek(input: {
  /** The calendar's answer for the person: their resolved calendar's `currentWeek`. */
  calendar: CurrentWeek | null;
  /** The resolved calendar that answer came from: its start and its plan. */
  plan: { startDate: string; weekPlan: readonly WeekPlanEntry[] };
  /** Whether an intake of a per-course term names the run. */
  perCourse: boolean;
  /** The person's own sessions, one list a group; empty with none of their own. */
  sessionLists: ReadonlyArray<readonly ResolvedSession[]>;
  now: Date;
}): CurrentWeek | null {
  const { calendar, plan, perCourse, sessionLists, now } = input;
  if (!perCourse || calendar === null || calendar.phase === "before" || !isValidDateKey(plan.startDate)) return calendar;

  // Each taught week's sessions of theirs, as the end of the last of them.
  const endsByWeek = new Map<number, number>();
  for (const sessions of sessionLists) {
    for (const session of sessions) {
      const endsAt = sessionEndFor(session);
      if (endsAt === null) continue;
      endsByWeek.set(session.weekNumber, Math.max(endsByWeek.get(session.weekNumber) ?? 0, endsAt));
    }
  }
  // Every session of theirs has ended (or none is dated): the calendar's own answer, as before this rule.
  if (![...endsByWeek.values()].some((endsAt) => now.getTime() < endsAt)) return calendar;
  // The calendar's slot: the plan's length once it is past the plan.
  const calendarIndex = calendar.planIndex ?? plan.weekPlan.length;

  for (let index = 0; index < plan.weekPlan.length; index += 1) {
    const entry = plan.weekPlan[index];
    const endsAt = entry.kind === "week" ? endsByWeek.get(entry.weekNumber) : undefined;
    if (endsAt === undefined) {
      // A break: passed over. A week of the plan with no session of theirs: theirs until the calendar passes it.
      if (entry.kind !== "week" || calendarIndex > index) continue;
    } else if (now.getTime() >= endsAt) {
      // Their session that week has ended: on to the next.
      continue;
    }
    return index === calendar.planIndex ? calendar : weekInSlot(plan, index);
  }
  return calendar;
}

/**
 * WHEN ONE OF THEIR SESSIONS ENDS, for this rule, as an instant: its stored
 * end (its start plus its length); with no length stored, the end of its
 * London day (the midnight after it, worked out in London time so a day the
 * clocks change is still a whole day). Null for a session with no date or
 * time. The one place this rule decides a session's end.
 */
function sessionEndFor(session: ResolvedSession): number | null {
  const { startsAt, endsAt } = sessionInstants(session);
  if (!startsAt || !endsAt) return null;
  if (endsAt.getTime() > startsAt.getTime()) return endsAt.getTime();
  return londonWallClockToInstant(addDaysToKey(session.dateKey, 1), "00:00").getTime();
}

/**
 * The calendar's answer for one slot of the plan, by `currentWeekFor` itself,
 * asked at noon London on the slot's first day.
 */
function weekInSlot(plan: { startDate: string; weekPlan: readonly WeekPlanEntry[] }, index: number): CurrentWeek {
  const day = addDaysToKey(plan.startDate, index * 7);
  return currentWeekFor({ startDate: plan.startDate, weekPlan: [...plan.weekPlan] }, londonWallClockToInstant(day, "12:00"));
}
