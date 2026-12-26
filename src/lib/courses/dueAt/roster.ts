import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { dueSessionOf, movedInBy, ownGroupOf } from "./rule";

/**
 * A SESSION'S ROSTER AND ITS PLACES LEFT, from the one rule (`./rule.ts`).
 *
 * Who is counted: every active place with a group, of a learner or of
 * somebody who facilitates and holds a place, from the week they joined, as
 * a group's own count (`memberCount`) counts them. Pure.
 */

/** The fields of a place the roster reads. */
export type RosterPlace = Pick<CourseEnrolmentDoc, "uid" | "status" | "groupId" | "groupsByWeek" | "visits" | "joinedWeekNumber">;

/**
 * How somebody due at a session comes to be on its roster: one of the
 * group's own people (`own`), moved into the group from an earlier week's
 * group (`moved-in`), or come in from another group for this week alone
 * (`visiting`).
 */
export type RosterHow = "own" | "moved-in" | "visiting";

export type SessionRoster = {
  /** Everybody due at the session, once each, in the order the places came. */
  due: Array<{ uid: string; how: RosterHow }>;
  /**
   * Underneath: the group's own people that week who are due at another
   * group's session ("At Group F this week"), with where.
   */
  away: Array<{ uid: string; atGroupId: string }>;
};

/** Whether a place is counted at all in a week: active, in a group, and joined by then. */
function counted(place: RosterPlace, weekNumber: number): boolean {
  return place.status === "active" && Boolean(place.groupId) && Boolean(place.uid) && place.joinedWeekNumber <= weekNumber;
}

/**
 * THE ROSTER OF ONE GROUP'S SESSION IN ONE WEEK: the group's own people that
 * week who have not gone to another group's session, the people who moved in
 * by then, and the people coming in from another group for the week; then,
 * underneath, the group's own people who are due elsewhere that week, with
 * where.
 */
export function rosterOf(places: readonly RosterPlace[], at: { groupId: string; weekNumber: number }): SessionRoster {
  const due: SessionRoster["due"] = [];
  const away: SessionRoster["away"] = [];
  const seenDue = new Set<string>();
  const seenAway = new Set<string>();
  for (const place of places) {
    if (!counted(place, at.weekNumber)) continue;
    const dueAt = dueSessionOf(place, at.weekNumber);
    if (!dueAt) continue;
    if (dueAt.groupId === at.groupId) {
      if (seenDue.has(place.uid)) continue;
      seenDue.add(place.uid);
      const how: RosterHow = dueAt.how === "visiting" ? "visiting" : movedInBy(place, at.groupId, at.weekNumber) ? "moved-in" : "own";
      due.push({ uid: place.uid, how });
    } else if (ownGroupOf(place, at.weekNumber) === at.groupId && !seenAway.has(place.uid)) {
      seenAway.add(place.uid);
      away.push({ uid: place.uid, atGroupId: dueAt.groupId });
    }
  }
  return { due, away: away.filter((each) => !seenDue.has(each.uid)) };
}

/** Everybody due at one group's session in one week, by uid. */
export function peopleDueAt(places: readonly RosterPlace[], at: { groupId: string; weekNumber: number }): string[] {
  return rosterOf(places, at).due.map((each) => each.uid);
}

/**
 * PLACES LEFT AT ONE GROUP'S SESSION IN ONE WEEK: the group's places, less
 * the people due there that week (its own people, those who moved in, those
 * coming in for the week; never its people due elsewhere). Null when the
 * group sets no limit, and below 0 when it is over.
 */
export function placesLeft(
  group: Pick<CourseGroupDoc, "id" | "capacity">,
  places: readonly RosterPlace[],
  weekNumber: number,
): number | null {
  if (group.capacity === null) return null;
  return group.capacity - peopleDueAt(places, { groupId: group.id, weekNumber }).length;
}
