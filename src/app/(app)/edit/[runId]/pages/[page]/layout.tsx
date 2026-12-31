import { requireCoursePageEditor } from "@/features/courses/weekEditor/coursePage/open";

/**
 * THE GATE ON A COURSE PAGE IN THE EDITOR (`/edit/[runId]/pages/[page]`): an
 * admin, or the lead of the intake that names the run while they stand
 * (`requireCoursePageEditor`, the gate the page's Save asks). The page asks
 * again (`openCoursePageEditor`), deliberately: a page whose only protection is
 * a level above it loses it the day somebody widens that level.
 *
 * Signed out: to sign in. A view-as session: to the member's own course page.
 * Anybody else: to My programmes. Never a 403. The page draws its own frame:
 * the site's menu is not drawn here (`AppShell`'s list of pages that draw
 * their own).
 */

export const dynamic = "force-dynamic";

export default async function CoursePageEditorLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ runId: string; page: string }>;
}) {
  const { runId, page } = await params;
  await requireCoursePageEditor(runId, page);
  return <>{children}</>;
}
