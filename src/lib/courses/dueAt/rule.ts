import { ownGroupForWeek, visitInWeek, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { belonging, differsByWeek, everInGroup, groupsOfWeeks, hasGroupsByWeek, stretchesIn } from "../groupsByWeek";
import type { ResolvedSession } from "../sessions";

/**
 * WHO IS DUE WHERE: the one rule a register, a count and places are decided
 * by, read from the records a place already keeps.
 *
 * Each week a person is DUE AT ONE SESSION: the session of the group they
 * belong to that week (`ownGroupForWeek`, which reads a move from a week,
 * `groupsByWeek`), or, in a week they go to another group's session, that
 * group's (a one-week visit, `visits`). A session's register lists everybody
 * due at it, and a week counts from the line on that register alone
 * (`./line.ts`). Places at a session are the group's places less the people
 * due there that week (`./roster.ts`).
 *
 * What is stored does not change here: the place's `groupId`, `groupsByWeek`
 * and `visits` are read exactly as every reader read them before this
 * module, through the record's own readers in
 * `src/lib/firestore/courseEnrolments.ts` and the helpers made of them in
 * `../groupsByWeek.ts`. A place with no record and no visit is due at the
 * session of the group it is in now, every week.
 *
 * Pure: no reads, no writes, no clock.
 */

/** The fields of a place the rule reads. */
export type DuePlace = Pick<CourseEnrolmentDoc, "groupId" | "groupsByWeek" | "visits">;

/**
 * How somebody comes to be due at a session: in the group they belong to
 * that week (`own`), or going to another group's session that week
 * (`visiting`, a one-week visit).
 */
export type DueHow = "own" | "visiting";

/** The session a place is due at in one week: its group's session that week, and how. */
export type DueAt = { groupId: string; weekNumber: number; how: DueHow };

/**
 * THE SESSION A PLACE IS DUE AT IN ONE WEEK: the host's, in a week they visit
 * another group's session; otherwise the session of the group they belong to
 * that week. Null for a place in no group. Whether they had joined by then is
 * not the rule's business: a line before the week they joined counts nothing
 * (`./line.ts`), and places count from that week (`./roster.ts`).
 *
 * The same answer as `groupForWeek` in `src/lib/firestore/courseEnrolments.ts`,
 * with how they come to be there.
 */
export function dueSessionOf(place: DuePlace, weekNumber: number): DueAt | null {
  const own = ownGroupForWeek(place, weekNumber);
  if (!own) return null;
  const visit = visitInWeek(place, weekNumber);
  if (visit && visit.groupId !== own) return { groupId: visit.groupId, weekNumber, how: "visiting" };
  return { groupId: own, weekNumber, how: "own" };
}

/**
 * The group a place BELONGS to in one week, never a visit's host: whose
 * session it is due at unless it goes to another group's that week.
 */
export function ownGroupOf(place: DuePlace, weekNumber: number): string | null {
  return ownGroupForWeek(place, weekNumber);
}

/** Whether a place is due at one group's session in one week. */
export function isDueAt(place: DuePlace, at: { groupId: string; weekNumber: number }): boolean {
  return dueSessionOf(place, at.weekNumber)?.groupId === at.groupId;
}

/** One session a place was due at, with the group whose session it is. */
export type DueSession = { groupId: string; how: DueHow; session: ResolvedSession };

/**
 * EVERY SESSION A PLACE WAS DUE AT, in week order and, inside a week, in the
 * order the group meets: each of the sessions of every group its weeks were
 * spent in (`groupsOfWeeks`), kept where that group is the one it was due at
 * that week. `sessionsOf` answers a group's own sessions (`resolveSessions`),
 * or null for a group that no longer meets, whose weeks then hold none. A week
 * with no session (`./noSession.ts`) is in no group's sessions, so it holds
 * none either.
 */
export function dueSessionsOf(
  place: DuePlace,
  sessionsOf: (groupId: string) => readonly ResolvedSession[] | null,
): DueSession[] {
  const groups = differsByWeek(place) ? groupsOfWeeks(place) : place.groupId ? [place.groupId] : [];
  const out: DueSession[] = [];
  for (const groupId of groups) {
    for (const session of sessionsOf(groupId) ?? []) {
      const due = dueSessionOf(place, session.weekNumber);
      if (due?.groupId === groupId) out.push({ groupId, how: due.how, session });
    }
  }
  return out.sort((a, b) => a.session.weekNumber - b.session.weekNumber || a.session.occurrence - b.session.occurrence);
}

/**
 * WHETHER A PLACE IS ONE OF A GROUP'S REGISTER'S ROWS: for one week, when it
 * is due at the group's session that week; for the register as a whole
 * (`weekNumber` null), when it is due at any of the group's sessions or the
 * group is the one it is in now. With no record of groups by week and no
 * visit, the people in the group now, every week, as the register always
 * listed them. The register's rows (`loadRegisterMembers`) and whose figures a
 * change to the group's registers rebuilds (`loadMirrorMembers`) ask this.
 */
export function onRegisterOf(place: DuePlace, groupId: string, weekNumber: number | null): boolean {
  if (weekNumber !== null) return isDueAt(place, { groupId, weekNumber });
  return place.groupId === groupId || everInGroup(place, groupId);
}

/**
 * WHETHER A PLACE DUE AT ITS OWN GROUP'S SESSION MOVED INTO THAT GROUP: its
 * record of groups by week puts it in the group from a week after the first,
 * up to and including this one. For the roster's "moved in" line alone.
 */
export function movedInBy(place: DuePlace, groupId: string, weekNumber: number): boolean {
  if (!hasGroupsByWeek(place)) return false;
  const stretch = stretchesIn(belonging(place), groupId).find(
    (each) => weekNumber >= each.fromWeek && (each.untilWeek === null || weekNumber < each.untilWeek),
  );
  return stretch !== undefined && stretch.fromWeek > 1;
}

/**
 * A PLACE'S ONE-WEEK VISITS AS ONE GROUP'S REGISTER SEES THEM: the weeks
 * somebody comes in from another group (`into`, with the group they belong to
 * that week, null when they belong to none), and the weeks one of the group's
 * own people goes to another group's session (`away`, "At Group F this
 * week"). A stored visit to the group they belong to that week, which no
 * writer keeps, is listed under `into`, as the register always listed it.
 */
export function visitsAt(
  place: DuePlace,
  groupId: string,
): { into: Array<{ weekNumber: number; fromGroupId: string | null }>; away: Array<{ weekNumber: number; atGroupId: string }> } {
  const into: Array<{ weekNumber: number; fromGroupId: string | null }> = [];
  const away: Array<{ weekNumber: number; atGroupId: string }> = [];
  for (const visit of place.visits ?? []) {
    const home = ownGroupForWeek(place, visit.weekNumber);
    if (visit.groupId === groupId) into.push({ weekNumber: visit.weekNumber, fromGroupId: home });
    else if (home === groupId) away.push({ weekNumber: visit.weekNumber, atGroupId: visit.groupId });
  }
  return { into, away };
}
