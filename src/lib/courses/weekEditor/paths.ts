/**
 * THE WEEK EDITOR'S OWN ADDRESS: a page of its own, outside the admin area,
 * so it is drawn with no site menu and no intake tabs (`/edit/<run>/weeks/<week>`).
 * Built from the run's id and the week's document id, each encoded, so no
 * address here can be pointed anywhere else.
 */

/** The prefix every page of the editor sits under: the site's own frame is not drawn there. */
export const EDITOR_PREFIX = "/edit";

/** One week of a run, in the editor: `/edit/<runId>/weeks/<weekId>` ("w03"). */
export function editWeekPath(runId: string, weekId: string): string {
  return `${EDITOR_PREFIX}/${encodeURIComponent(runId)}/weeks/${encodeURIComponent(weekId)}`;
}

/**
 * Whether an address is one week of the editor, and nothing below it: the
 * pattern `AppShell` draws no frame for. Ids are encoded, so neither segment
 * holds a slash.
 */
export function isWeekEditorPath(pathname: string): boolean {
  return /^\/edit\/[^/]+\/weeks\/[^/]+$/.test(pathname);
}
