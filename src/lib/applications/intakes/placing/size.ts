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
 * Pure, with no imports.
 */

/** People in a group while the intake has not said. */
export const DEFAULT_GROUP_SIZE = 15;

export function groupSizeOf(group: { capacity: number | null }, peoplePerGroup: number | null): number {
  if (group.capacity !== null && Number.isInteger(group.capacity) && group.capacity > 0) return group.capacity;
  if (peoplePerGroup !== null && Number.isInteger(peoplePerGroup) && peoplePerGroup > 0) return peoplePerGroup;
  return DEFAULT_GROUP_SIZE;
}
