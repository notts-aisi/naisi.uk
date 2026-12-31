/**
 * THE FEEDBACK TAB'S ADDRESSES, on an intake of a per-course term. Pure, and
 * read by client components too: no reads.
 *
 * Three views, each its own address under the intake's own:
 *  - From participants, the tab's own address (`feedback`);
 *  - From facilitators (`feedback/facilitators`);
 *  - The whole course, which leads where `WHOLE_COURSE_SEGMENT` says. Until
 *    that view has a page of its own it leads to the Surveys tab's Before
 *    view, which still opens for an intake: this one constant is the place
 *    that changes when it does.
 *
 * A week is chosen by `?week=3` on either of the first two; anything else
 * opens the week the tab chooses (`chosenWeekOf` in `./tiles.ts`).
 */

export type FeedbackView = "participants" | "facilitators" | "course";

/** The three views, in the order the switch draws them. */
export const FEEDBACK_VIEWS: readonly FeedbackView[] = ["participants", "facilitators", "course"];

/** Where "The whole course" leads, under the intake's own address, until it has a page of its own. */
export const WHOLE_COURSE_SEGMENT = "surveys/before";

/** The intake's own address, with no trailing slash. */
export function intakeBasePath(roundId: string, programmeId: string): string {
  return `/admin/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
}

/** The address of one view, with the week chosen when one is given (never for The whole course). */
export function feedbackViewPath(roundId: string, programmeId: string, view: FeedbackView, weekNumber: number | null = null): string {
  const base = intakeBasePath(roundId, programmeId);
  if (view === "course") return `${base}/${WHOLE_COURSE_SEGMENT}`;
  const path = view === "participants" ? `${base}/feedback` : `${base}/feedback/facilitators`;
  return weekNumber === null ? path : `${path}?week=${weekNumber}`;
}

/** The week asked for in the address, or null for none (or for anything that is not a week's number). */
export function weekAskedOf(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" && /^[1-9]\d?$/.test(raw) ? Number(raw) : null;
}

/** The views a beacon may name, as the route reads them. */
export function isFeedbackView(value: unknown): value is FeedbackView {
  return typeof value === "string" && (FEEDBACK_VIEWS as readonly string[]).includes(value);
}
