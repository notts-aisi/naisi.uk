import { requireSeeAsStaff } from "@/features/courses/seeItAs/open";

/**
 * THE GATE ON "SEE IT AS" (`/see-as/[runId]/[role]/...`): an admin, or the
 * lead of the programme or intake that names the run while they stand
 * (`requireSeeAsStaff`, which asks `seeItAsGate`). Every page under it asks again (`openSeeAsPage`),
 * deliberately: a page whose only protection is a level above it loses it
 * the day somebody widens that level.
 *
 * Signed out: to sign in. A view-as session: to the member's own course page
 * (the admin there is the member). Anybody else: to My programmes. Never a
 * 403. Nothing about the session changes.
 */

export const dynamic = "force-dynamic";

export default async function SeeAsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ runId: string; role: string }>;
}) {
  const { runId, role } = await params;
  await requireSeeAsStaff(runId, `/see-as/${runId}/${role}`, `/learn/${encodeURIComponent(runId)}`);
  return <>{children}</>;
}
