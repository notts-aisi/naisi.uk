import { requireWeekEditor } from "@/features/courses/weekEditor/open";

/**
 * THE GATE ON THE WEEK EDITOR (`/edit/[runId]/weeks/[weekId]`): an admin, or
 * the lead of the programme or intake that names the run while they stand
 * (`requireWeekEditor`, which asks `weekEditGate`, the gate of every route the
 * page calls). The page asks again (`openWeekEditor`), deliberately: a page
 * whose only protection is a level above it loses it the day somebody widens
 * that level.
 *
 * Signed out: to sign in. A view-as session: to the member's own course page
 * (the admin there is the member). Anybody else: to My programmes. Never a
 * 403. The page draws its own frame: the site's menu is not drawn here
 * (`AppShell`'s list of pages that draw their own).
 */

export const dynamic = "force-dynamic";

export default async function WeekEditorLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ runId: string; weekId: string }>;
}) {
  const { runId, weekId } = await params;
  await requireWeekEditor(runId, weekId);
  return <>{children}</>;
}
