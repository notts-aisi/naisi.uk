import { EDITOR_PREFIX } from "./paths";

/**
 * THE EDITOR'S PAGES THAT ARE NOT A WEEK: a course's own pages (Start here,
 * the Glossary: `/edit/<run>/pages/<page>`) and its details
 * (`/edit/<run>/course/<part>`), each a page of its own with the week
 * editor's kind of frame, so neither is drawn with the site's menu or the
 * intake's tabs. Built from the run's id and the page's name, each encoded,
 * so no address here can be pointed anywhere else.
 */

/** A course page of a run, in the editor: `/edit/<runId>/pages/start-here`. */
export function editCoursePagePath(runId: string, page: string): string {
  return `${EDITOR_PREFIX}/${encodeURIComponent(runId)}/pages/${encodeURIComponent(page)}`;
}

/** A part of a course's details, in the editor: `/edit/<runId>/course/details`. */
export function editCoursePartPath(runId: string, part: string): string {
  return `${EDITOR_PREFIX}/${encodeURIComponent(runId)}/course/${encodeURIComponent(part)}`;
}

/**
 * Whether an address is one of the editor's pages that are not a week, and
 * nothing below it: the pattern `AppShell` draws no frame for. Ids are
 * encoded, so neither segment holds a slash.
 */
export function isEditorPagePath(pathname: string): boolean {
  return /^\/edit\/[^/]+\/(?:pages|course)\/[^/]+$/.test(pathname);
}
