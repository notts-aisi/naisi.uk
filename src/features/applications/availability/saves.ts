import type { AvailabilityView } from "@/lib/applications/availability/model";
import { campusSaveOfForm, type CampusForm } from "@/lib/courses/campusForm";

/**
 * WHAT "WHEN YOU'RE FREE" SENDS when the person saves, as plain data, so the
 * page and the tests build it one way. No React and no request here.
 *
 *  - Every save carries the usual week the page was drawn from (`usual`), and
 *    the route refuses it, with the fresh week, when the stored one has
 *    moved since: a save never rewrites a week from an older copy.
 *  - Every save carries the campuses as ticked (`campusSaveOfForm`), and
 *    none is built without a main campus.
 *  - Save with painting on the tab sends that tab's painting: the usual
 *    week's route for the usual tab, the week's route for a week.
 *  - Save with NO painting on the tab (only the campuses changed) sends the
 *    usual week back exactly as it was drawn, through the usual week's route:
 *    no week is written from the page's copy, and nothing else on the
 *    record moves.
 */

/** The usual week's tab. */
export const USUAL_TAB = "usual";

export type FreeSave = {
  path: "/api/availability/usual" | "/api/availability/week";
  /** The tab whose painting this stores (the usual week's for a save of the campuses alone). */
  key: string;
  /** The seven days sent. */
  days: string[];
  body: Record<string, unknown>;
};

/**
 * A press of Save. `tab` is the tab on screen; `painted` is its painting as
 * seven days when it differs from what is stored, else null. Null when no
 * main campus is chosen: the page asks for one instead.
 */
export function freeSaveOf(input: { tab: string; painted: string[] | null; view: AvailabilityView; campuses: CampusForm }): FreeSave | null {
  const campus = campusSaveOfForm(input.campuses);
  if (campus === null) return null;
  const usual = [...input.view.usual];
  if (input.painted !== null && input.tab !== USUAL_TAB) {
    const days = [...input.painted];
    return { path: "/api/availability/week", key: input.tab, days, body: { week: input.tab, days, usual, ...campus } };
  }
  const days = input.painted !== null ? [...input.painted] : [...usual];
  return { path: "/api/availability/usual", key: USUAL_TAB, days, body: { days, usual, ...campus } };
}

/** "This week is right" for a week tab: the week as shown, the usual week it was drawn from, the campuses as ticked. */
export function rightBodyOf(input: { week: string; days: string[]; view: AvailabilityView; campuses: CampusForm }): Record<string, unknown> | null {
  const campus = campusSaveOfForm(input.campuses);
  if (campus === null) return null;
  return { week: input.week, days: [...input.days], usual: [...input.view.usual], ...campus };
}
