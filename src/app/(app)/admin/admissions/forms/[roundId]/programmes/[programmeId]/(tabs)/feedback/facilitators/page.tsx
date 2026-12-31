import FeedbackFrame from "@/features/applications/feedback/FeedbackFrame";
import FeedbackRefusal from "@/features/applications/feedback/FeedbackRefusal";
import WeekHead from "@/features/applications/feedback/WeekHead";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { frameOf, openFeedbackTab } from "@/lib/surveys/feedbackTab/frame";
import { weekAskedOf } from "@/lib/surveys/feedbackTab/paths";

export const dynamic = "force-dynamic";

/**
 * AN INTAKE'S FEEDBACK TAB, From facilitators: the switch, the line of weeks,
 * and the chosen week's session reports (`?week=2`, else the newest week
 * whose check-ins are fixed).
 *
 * FOR AN ADMIN AND THE INTAKE'S LEAD (`openFeedbackTab`, the Surveys tab's
 * gate), decided from the term before any report is read; the intake's
 * reviewer is told the tab is the lead's and admins', anybody with no role on
 * it, and a programme of a combined form, that there is no programme here.
 * Never a group's facilitators, who each read only their own report on their
 * own page. The admin area is closed during a view-as session
 * (`(app)/admin/layout.tsx`). The page writes nothing.
 */
export default async function IntakeFeedbackFacilitatorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
  searchParams?: Promise<{ week?: string | string[] }>;
}) {
  const [{ roundId, programmeId }, query, user] = await Promise.all([
    params,
    searchParams ?? Promise.resolve({} as { week?: string | string[] }),
    requireAdmissionsPage(),
  ]);
  const db = getAdminDb();
  const opening = db ? await openFeedbackTab(db, user, roundId, programmeId, new Date()) : null;
  if (!opening || opening.status !== "ok") return <FeedbackRefusal opening={opening} roundId={roundId} programmeId={programmeId} />;
  const frame = frameOf(opening, "facilitators", weekAskedOf(query.week));
  return (
    <FeedbackFrame frame={frame}>
      <WeekHead heading={frame.heading} />
    </FeedbackFrame>
  );
}
