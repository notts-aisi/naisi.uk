import { requireCourseOwnPageEditor } from "@/features/courses/weekEditor/courseDetails/open";

/**
 * THE GATE ON COURSE DETAILS IN THE EDITOR (`/edit/[runId]/course/details`):
 * an admin, or the lead of an intake of the run's course that is not over,
 * while they stand (`requireCourseOwnPageEditor`, which asks the course's own
 * gate, the one the page's Save asks). The page asks again
 * (`openCourseOwnPage`), deliberately: a page whose only protection is a
 * level above it loses it the day somebody widens that level.
 *
 * Signed out: to sign in. A view-as session: to the member's own course page.
 * Anybody else: to My programmes. Never a 403. The page draws its own frame:
 * the site's menu is not drawn here (`AppShell`'s list of pages that draw
 * their own).
 */

export const dynamic = "force-dynamic";

export default async function CourseDetailsEditorLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  await requireCourseOwnPageEditor(runId, "details");
  return <>{children}</>;
}
