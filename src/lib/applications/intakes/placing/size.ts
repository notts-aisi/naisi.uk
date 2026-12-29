/**
 * HOW MANY PEOPLE A GROUP OF AN INTAKE IS FOR: the "N" of "{n} of {N}", the
 * number its drop place counts down from, and the size the board warns at.
 * It never stops anybody being placed: on a run an intake names, the allocate
 * route refuses nobody for size (`src/app/api/courses/runs/[runId]/allocate/route.ts`).
 *
 * Each group has its own number of places (`courseGroups.capacity`, set when
 * the group is added and on the group's page), which starts at the intake's
 * people in a group (`intakeSettings.peoplePerGroup`, set on Settings), and
 * that at 15 while nobody has set it. A group whose own number is not set
 * reads the intake's.
 *
 * THE ONE PLACE THE ANSWER IS GIVEN: every count, drop place, foot pill and
 * bar of the placing board asks this, so making it one number for the whole
 * intake would be a change to this function alone.
 *
 * Beside it, `groupCountOf`: the number set against that size, everywhere.
 *
 * Pure, with no imports.
 */

/** People in a group while the intake has not said. */
export const DEFAULT_GROUP_SIZE = 15;

export function groupSizeOf(group: { capacity: number | null }, peoplePerGroup: number | null): number {
  if (group.capacity !== null && Number.isInteger(group.capacity) && group.capacity > 0) return group.capacity;
  if (peoplePerGroup !== null && Number.isInteger(peoplePerGroup) && peoplePerGroup > 0) return peoplePerGroup;
  return DEFAULT_GROUP_SIZE;
}

/**
 * A GROUP'S SIZE ON A PAGE BESIDE THE PLACING BOARD (All groups, the run
 * editor's group card, the group's own page): on a run an intake names
 * (`sizing`, the intake's people in a group), the board's own size
 * (`groupSizeOf`), so a group with no number of its own reads "N of M" and
 * "Full" exactly when the board says it is at its size; on every other run
 * the group's own places, null for no limit, exactly as before.
 */
export function groupPlacesOf(group: { capacity: number | null }, sizing: { peoplePerGroup: number | null } | null): number | null {
  return sizing ? groupSizeOf(group, sizing.peoplePerGroup) : group.capacity;
}

/** On a run an intake names (`sizing`), the size a group with no number of its own has (the intake's people in a group, else 15); null on every other run. */
export function courseGroupSizeOf(sizing: { peoplePerGroup: number | null } | null): number | null {
  return sizing ? groupSizeOf({ capacity: null }, sizing.peoplePerGroup) : null;
}

/**
 * The places held in one group, as a caller has them: each by its holder's
 * uid, where the caller reads each place (the placing board, All groups), or
 * the run's own stored count of them (`courseGroups.memberCount`, the active
 * places in the group) where it reads the group alone (a member's request to
 * change group, the run editor's group card).
 */
export type PlacesHeld = { holders: Iterable<string>; memberCount?: never } | { memberCount: number; holders?: never };

/**
 * HOW MANY PEOPLE A GROUP OF AN INTAKE HAS, the number set against its size
 * (`groupSizeOf`) wherever the two are said or asked together: the count line,
 * the places left, the bar at its size, the foot's "over", "Full" for a member
 * asking to change group, a move's warning and an appointment's.
 *
 * IT IS THE PEOPLE WHO HOLD A PLACE IN THE GROUP, each once. Facilitating is
 * not a place: somebody who facilitates the group and holds a place in it
 * counts once, as anybody placed there; somebody who facilitates it and holds
 * no place in it is drawn in its card and not counted; somebody who
 * facilitates it and holds a place in another group counts in that group
 * only. So a group's facilitators are never handed in here.
 *
 * The one rule for the count: a caller works no count out of its own.
 */
export function groupCountOf(places: PlacesHeld): number {
  if (places.holders !== undefined) return new Set(places.holders).size;
  return Number.isInteger(places.memberCount) && places.memberCount > 0 ? places.memberCount : 0;
}
