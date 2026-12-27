import { campusSaveOfForm, type CampusForm } from "@/lib/courses/campusForm";

/**
 * WHAT "YES, THIS IS RIGHT" SENDS from the page that asks a person with a
 * place whether their week is still right, as plain data, so the page and the
 * tests build it one way. No React and no request here.
 *
 *  - `usual`: the usual week the page was drawn from, always. The route
 *    refuses the press, with the fresh week, when the stored one has moved
 *    since, so a press never rewrites a week changed elsewhere.
 *  - `days`: the week as the person painted it after "Change my week", and
 *    only when it differs from the week the page was drawn from; a week they
 *    did not change is not sent, and the route writes none.
 *  - The campuses exactly as ticked on the page, defaults included, each
 *    said (`campusSaveOfForm`). Null while no main campus is chosen: the page
 *    asks for one instead.
 */

export const USUAL_RIGHT_PATH = "/api/availability/usual/right";

export function usualRightBodyOf(input: { usual: readonly string[]; shown: readonly string[]; campuses: CampusForm }): Record<string, unknown> | null {
  const campus = campusSaveOfForm(input.campuses);
  if (campus === null) return null;
  const changed = input.shown.join("") !== input.usual.join("");
  return { usual: [...input.usual], ...(changed ? { days: [...input.shown] } : {}), ...campus };
}
