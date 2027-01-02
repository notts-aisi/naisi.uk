/**
 * WHICH OF THE COURSE HUB'S PAGES OPEN FOR AN INTAKE of a per-course term,
 * by their address under the intake's own (`groups/times`, `weeks/[weekId]`),
 * route groups left out. The one list a tab, a view or a link asks before it
 * is drawn for an intake, so nothing on an intake's pages leads to a page
 * that would say there is no programme here.
 *
 * Held both ways by `tests/intake-home.test.mjs` against what each page's
 * entry in `tests/admissions-form-fence.test.mjs` says it does with an
 * intake: a page that serves one is here, and nothing here is a page that
 * does not. So the step that opens a page to an intake adds it here, and its
 * tab and the links to it are drawn from then on. `tests/intake-hub-links.test.mjs`
 * walks every page here and every link between them, as an intake's lead, an
 * admin and its reviewer, and fails on a link to a page that is not here.
 *
 * Pure, and imported by client components: no reads.
 */
export const INTAKE_HUB_PAGES: ReadonlySet<string> = new Set([
  "home",
  "review",
  "review/applications/[uid]",
  "ready",
  // The Applications tab's Offers view: where everybody invited stands, for the intake's deciders.
  "offers",
  "form",
  "people",
  "people/[uid]",
  "people/[uid]/move",
  "people/[uid]/visit",
  "groups",
  // When people are free: an intake's own view of the Groups tab, which a combined form's programme does not have.
  "groups/free",
  "groups/sessions",
  "groups/facilitators",
  "groups/[groupId]",
  "groups/[groupId]/register",
  "groups/[groupId]/report",
  "week",
  "question",
  "weeks",
  "weeks/copy",
  "weeks/[weekId]",
  "weeks/[weekId]/history",
  "weeks/[weekId]/preview",
  "weeks/[weekId]/review",
  "weeks/[weekId]/review/explainer",
  "weeks/[weekId]/notes",
  // The Attendance tab's address, which forwards an intake to Sessions.
  "attendance",
  // An intake's Sessions tab, in Attendance's place: every session, by group and by person.
  "sessions",
  "coursework",
  "coursework/[uid]",
  "messages",
  // Feedback, in the place of a combined form's Surveys: From participants, From facilitators, The whole course.
  "feedback",
  "feedback/facilitators",
  "feedback/course",
  // The Surveys tab's own address forwards an intake to Feedback.
  "surveys",
  "surveys/before",
  "surveys/end",
  "surveys/follow-ups",
  "surveys/reports",
  "surveys/[surveyId]",
  "ratings",
  "anonymous-feedback",
  "settings",
  // The guided page that sets an intake up: outside the tabs, so never a tab, and reached from the home's checklist.
  "set-up",
  // One application to facilitate the course, under People: an intake's own page, reached from the Facilitators view's list.
  "people/facilitate/[uid]",
]);

/**
 * Whether the hub page at `path` (under the programme's own address) is one to
 * draw a way to: every page for a programme on a combined form, and for an
 * intake only a page that opens for one.
 */
export function hubPageOpens(perCourse: boolean, path: string): boolean {
  return !perCourse || INTAKE_HUB_PAGES.has(path);
}
