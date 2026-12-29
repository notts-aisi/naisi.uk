import { normaliseAvailability, weekHasTime } from "@/lib/applications/availability/model";

/**
 * WHETHER SOMEBODY HAS TIMES ON FILE, the one question, asked of the week the
 * page that asks when they are free draws (`./freePage.ts`,
 * `/applications/<term>/<course>/free`): their saved usual week, read from
 * their stored availability record, with some hour of it marked.
 *
 * The page asks it for its title, and "Ask N people" asks it of each person
 * to choose which version of its email they get (`../whenFree/ask.ts`), so
 * the email and the page it opens always agree. Never asked of how they came
 * by their place.
 *
 * Pure, with no server import.
 */

/** The week the page draws (`usual`): the person's saved usual week, from their stored record, seven days of the grid. */
export function usualWeekOnFile(stored: Record<string, unknown> | null): string[] {
  return [...normaliseAvailability(stored).usualWeek.days];
}

/** Whether that week has a time marked. */
export function hasTimesOnFile(usual: readonly string[]): boolean {
  return weekHasTime(usual);
}
