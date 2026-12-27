import { peopleDueAt, placesLeft, type RosterPlace } from "@/lib/courses/dueAt/roster";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";

/**
 * PLACES LEFT IN ONE GROUP'S SESSION FOR ONE WEEK, as a visit asks it: the
 * group's capacity, less everybody due at its session that week (its own
 * people that week, visitors in, less its people visiting another group's
 * session). No capacity means no limit (null).
 *
 * The count is the one rule's (`placesLeft` in `src/lib/courses/dueAt/`):
 * every active place, of a learner or of somebody who facilitates and holds a
 * place, from the week they joined. The page that arranges a visit, its route
 * and its save ask it here, so the three never disagree.
 *
 * Pure.
 */

/** The fields of a place the count reads. */
export type CountedPlace = RosterPlace;

/** Everybody due at `groupId`'s session in `weekNumber`, by uid. */
export function peopleInWeek(places: readonly CountedPlace[], groupId: string, weekNumber: number): string[] {
  return peopleDueAt(places, { groupId, weekNumber });
}

/** The places left in the group's session that week: null for no limit, and below 0 when it is over. */
export function placesLeftInWeek(
  group: Pick<CourseGroupDoc, "id" | "capacity">,
  places: readonly CountedPlace[],
  weekNumber: number,
): number | null {
  return placesLeft(group, places, weekNumber);
}
