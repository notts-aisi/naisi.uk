import { groupPromise } from "@/features/applications/applyIntake/outcomeWords";
import { placeByDay } from "@/lib/applications/intakes/apply/offerDays";

/**
 * "YOUR SESSION" FOR SOMEBODY WITH A PLACE AND NO GROUP YET: the card where
 * the session card goes, on the course's home and on the right of a week's
 * page. Its heading, and its one sentence, said here and nowhere else: the
 * offer's own sentence (`groupPromise`, the tree's approved words), with the
 * day from `placeByDay`, the function the person's own confirm page and its
 * email ask: their own offer's promised day while it is to come, else the
 * run's planned day groups go out while that is; with neither to come, "by
 * email". Nothing else is said on the card.
 *
 * Pure, with no server import.
 */

/** The card's heading. */
export const YOUR_SESSION = "Your session";

/**
 * "Your group’s day, time and campus will be confirmed by Wed 10 Feb.", or
 * "Your group’s day, time and campus will be confirmed by email." with no
 * day to come. `sent` is what their own place was sent as (null for a place
 * no offer gave, and for "See it as"'s place that is nobody's).
 */
export function yourSessionLine(
  place: { sent: { outcome: string; groupsBy: string | null } | null; groupsGoOutOn: string | null },
  todayKey: string,
): string {
  const day = placeByDay(place.sent, place.groupsGoOutOn, todayKey);
  // Set as a paragraph, so the dated form (written as the offer card's heading, with no stop) ends with one, as the
  // form "by email." already does.
  return day ? `${groupPromise(day)}.` : groupPromise(null);
}
