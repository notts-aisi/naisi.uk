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

/**
 * OPEN OFFERS IN A GROUP'S PLACES LEFT: wherever places left are shown to a decider or a person (the decider's choice
 * of a group, the send's own count, the ask page and the decision under Needs you), the group's size less its
 * participants (the one count, `groupCountOf`) less every offer that names the group and is not answered yet, each one
 * place (`openOffersByGroup`, the one function that counts them). An open offer is never one of the group's
 * participants: the count is unchanged by it, and going over warns and never refuses.
 *
 * The group an application's offer holds a place in while it is not answered: a place sent that named a group, with
 * no reply yet and not ended. Null for everything else (a yes seats them, so the seat counts from then on; a no gives
 * the place back).
 *
 * THE SEAT WINS: `seatedIn` is the group of the person's active seat on the run, where the caller has read it. An offer
 * whose person staff have since seated in ANOTHER group names its group no more: their page offers the place alone and
 * their yes keeps the seat staff made, so the offered group holds no place for them and is free to close.
 */
export function openOfferGroupOf(
  app: {
    result: { outcome: string; group: { id: string } | null } | null;
    reply: unknown;
    placeEnded?: unknown;
  },
  seatedIn: string | null = null,
): string | null {
  if (app.placeEnded || app.reply) return null;
  const groupId = app.result?.outcome === "accept" ? (app.result.group?.id ?? null) : null;
  return groupId !== null && seatedIn !== null && seatedIn !== groupId ? null : groupId;
}

/**
 * Every open offer naming a group, by the group's id: what `groupPlacesTaken` adds to each group's count. `seatedIn`,
 * where the caller has read the run's seats: each person's group by their uid, for the seat-wins rule above.
 */
export function openOffersByGroup(
  apps: Iterable<Parameters<typeof openOfferGroupOf>[0] & { uid?: string }>,
  seatedIn: ReadonlyMap<string, string> = new Map(),
): Map<string, number> {
  const by = new Map<string, number>();
  for (const app of apps) {
    const groupId = openOfferGroupOf(app, (app.uid && seatedIn.get(app.uid)) || null);
    if (groupId) by.set(groupId, (by.get(groupId) ?? 0) + 1);
  }
  return by;
}
