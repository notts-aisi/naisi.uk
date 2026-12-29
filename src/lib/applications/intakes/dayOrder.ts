import { isValidDateKey } from "@/lib/courses/weekPlan";

/**
 * THE ORDER OF AN INTAKE'S FOUR DAYS: the apply-by day, the day decisions are
 * made by, the day groups go out and the day week 1 starts, in that order.
 *
 * Asked of the days as they will stand after a save, whenever any of the four
 * changes, by every writer of one of them: the intake's own change
 * (`updateIntake` in `./write.ts`) and the day groups go out set from the
 * Groups tab (its route under the programme's address). A day that is not set
 * is never compared, so an intake with one, two or three of the four set
 * saves; four set have to be in order. The first pair out of order is the one
 * named, in the order the checks have always been asked.
 *
 * Only the pairs that have words are asked: decisions and week 1 against the
 * apply-by day, and the day groups go out against decisions and week 1.
 *
 * Pure, and safe in a browser: the Dates form says the same sentences.
 */

export const RESULTS_BEFORE_DEADLINE = "Decisions by cannot be before the apply-by day.";
export const WEEK1_BEFORE_DEADLINE = "Week 1 cannot start before the apply-by day.";
export const GROUPS_BEFORE_DECISIONS = "Groups can’t go out before the day decisions are made by.";
export const GROUPS_AFTER_WEEK1 = "Groups have to go out by the day week 1 starts.";

/** A save that empties the day week 1 starts once it is set: refused whole, never dropped. */
export const WEEK1_CANNOT_CLEAR = "Once set, the day week 1 starts can be changed but not cleared. Set the new day instead.";

/** The four days as civil dates ("YYYY-MM-DD"), each null while it is not set. The apply-by day is its London day. */
export type IntakeDays = {
  applyByDay: string | null;
  resultsBy: string | null;
  groupsOutOn: string | null;
  week1: string | null;
};

const set = (key: string | null | undefined): string | null => (typeof key === "string" && isValidDateKey(key) ? key : null);

/** The sentence that names the first pair of set days out of order, or null when every set day is in order. */
export function daysOutOfOrder(days: IntakeDays): string | null {
  const deadline = set(days.applyByDay);
  const results = set(days.resultsBy);
  const groups = set(days.groupsOutOn);
  const week1 = set(days.week1);
  if (deadline && results && results < deadline) return RESULTS_BEFORE_DEADLINE;
  if (deadline && week1 && week1 < deadline) return WEEK1_BEFORE_DEADLINE;
  if (results && groups && groups < results) return GROUPS_BEFORE_DECISIONS;
  if (week1 && groups && groups > week1) return GROUPS_AFTER_WEEK1;
  return null;
}
