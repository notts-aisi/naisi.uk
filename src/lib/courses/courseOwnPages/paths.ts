/**
 * WHERE A COURSE'S OWN PAGES ARE CHANGED TODAY, for an admin, until each has
 * a form in the editor: the older public page editor, and the older course
 * page's cards for the rubric, the routes and the predictions (on its
 * Settings tab). Built from the course's id, encoded, and a fixed anchor, so
 * no address here can be pointed anywhere else.
 */

/** The cards of the older course page that the editor does not change yet, by their anchors there. */
export type OlderCourseCard = "rubric" | "routes" | "predictions";

/** The older public page editor of a course. */
export function olderPublicPagePath(courseId: string): string {
  return `/admin/courses/${encodeURIComponent(courseId)}/page`;
}

/** One card of the older course page, on its Settings tab. */
export function olderCourseCardPath(courseId: string, card: OlderCourseCard): string {
  return `/admin/courses/${encodeURIComponent(courseId)}?tab=settings#${card}`;
}
