/**
 * THE TABS ON A COURSE'S ADMIN PAGE, and which one is showing.
 *
 * One tab for each intake of the course, newest first and named for its term
 * ("Spring 2027 intake", and for a combined form's programme just the term,
 * "Autumn 2026"), then Course page, Testimonials and Settings. Only an admin is handed the
 * intakes, so a course author who is not an admin has no tabs at all and the
 * page is what it was.
 *
 * Pure: the page hands in what it read and gets the list to draw.
 */

export type CourseTab =
  | { id: string; kind: "intake"; label: string; termId: string; intakeId: string }
  | { id: "page"; kind: "page"; label: string }
  | { id: "testimonials"; kind: "testimonials"; label: string }
  | { id: "settings"; kind: "settings"; label: string };

export const COURSE_PAGE_TAB = "Course page";
export const TESTIMONIALS_TAB = "Testimonials";
export const SETTINGS_TAB = "Settings";

/** What a tab needs to know of an intake. Already in newest-first order. */
export type IntakeForTab = { termId: string; intakeId: string; tabName: string };

/** The id an intake's tab has in the address (`?tab=`). Only ever compared whole, never taken apart. */
export function intakeTabId(termId: string, intakeId: string): string {
  return `intake~${termId}~${intakeId}`;
}

export function buildCourseTabs(intakes: readonly IntakeForTab[], isAdmin: boolean): CourseTab[] {
  if (!isAdmin) return [];
  return [
    ...intakes.map((intake): CourseTab => ({
      id: intakeTabId(intake.termId, intake.intakeId),
      kind: "intake",
      label: intake.tabName,
      termId: intake.termId,
      intakeId: intake.intakeId,
    })),
    { id: "page", kind: "page", label: COURSE_PAGE_TAB },
    { id: "testimonials", kind: "testimonials", label: TESTIMONIALS_TAB },
    { id: "settings", kind: "settings", label: SETTINGS_TAB },
  ];
}

/** The tab showing: the one asked for when it is there, else the newest intake, else Settings. */
export function activeCourseTab(tabs: readonly CourseTab[], requested: string | null | undefined): CourseTab | null {
  if (tabs.length === 0) return null;
  const asked = requested ? tabs.find((tab) => tab.id === requested) : undefined;
  return asked ?? tabs.find((tab) => tab.kind === "intake") ?? tabs[tabs.length - 1];
}
