import type { CourseRunDoc } from "@/lib/firestore/courses";
import { joinedWeekFor, resolveCalendar } from "./groupResolve";
import { resolveSessions, sessionInstants, type SessionGroup } from "./sessions";
import { lastTaughtWeek } from "./weekPlan";

/**
 * THE FIRST WEEK OF SOMEBODY PLACED ON AN INTAKE'S COURSE: the first week
 * whose session in their group had not started at `at`, the moment they were
 * placed in that group, or the moment they were told it, whichever is later.
 * A seat's `joinedWeekNumber` is the week a register first counts them from
 * (`joinedFloor` in `./dueAt/line.ts`), so somebody placed on the evening of
 * their group's session, after it met, is due from the next week and is never
 * counted absent for a session that met before they were in the group.
 *
 * Beside `joinedWeekFor` (`./groupResolve.ts`), which answers the week the
 * group's own calendar is in, and which every run no intake names keeps,
 * exactly as before. This answer is never earlier than that one, and the two
 * differ on the days of a week after that week's session has started.
 *
 * Read on the group's own calendar (`resolveSessions`, a group that paces
 * itself on its own plan and dates). A session called off through Change a
 * session never starts, so a week whose only session was called off is still
 * a week to come by this rule (the calendar's week then decides, as before).
 * A session with no date cannot be said to have started. A week with no
 * session (a project week) has nothing to start: the week after the last
 * session that started is the answer even when it holds none. Never past the
 * last taught week of the group's plan, the bound the group's calendar keeps
 * too: somebody placed after the last session is due at the last week, as
 * before.
 *
 * WHO ASKS IT: every placer of a seat on a run an intake names (a first
 * placement, by the board, by hand, or by the person's own yes to a place
 * that names a group, and the board turning a facilitator's row into a
 * place), through `firstWeekFor` where the run may be either; and Send
 * groups' first telling of a seat (`./toldWeek.ts`). An admin's "In the group
 * since week N" (`./joinedWeek.ts`) still sets any week the group's calendar
 * has reached, whatever this answered.
 *
 * Pure: the caller hands in the run, the group and the moment.
 */
export function joinedWeekOnIntake(run: CourseRunDoc, group: SessionGroup, at: Date): number {
  const calendarWeek = joinedWeekFor(run, group, at);
  let lastStarted = 0;
  for (const session of resolveSessions(run, group)) {
    if (session.cancelled) continue;
    const startsAt = sessionInstants(session).startsAt;
    if (startsAt !== null && startsAt.getTime() <= at.getTime()) lastStarted = Math.max(lastStarted, session.weekNumber);
  }
  if (lastStarted === 0) return calendarWeek;
  const lastWeek = lastTaughtWeek(resolveCalendar(run, group).weekPlan) ?? calendarWeek;
  return Math.max(calendarWeek, Math.min(lastStarted + 1, lastWeek));
}

/**
 * THE FIRST WEEK A PLACER WRITES, on a run that may or may not be an
 * intake's: `joinedWeekOnIntake` when an intake names the run, else the week
 * the group's calendar is in (`joinedWeekFor`), as before. `onIntake` is
 * asked only when the two answers differ, so a placement before the term, or
 * before the week's session, reads nothing more than it did.
 */
export async function firstWeekFor(run: CourseRunDoc, group: SessionGroup, at: Date, onIntake: () => Promise<boolean>): Promise<number> {
  const calendarWeek = joinedWeekFor(run, group, at);
  const onIntakeWeek = joinedWeekOnIntake(run, group, at);
  if (onIntakeWeek === calendarWeek) return calendarWeek;
  return (await onIntake()) ? onIntakeWeek : calendarWeek;
}
