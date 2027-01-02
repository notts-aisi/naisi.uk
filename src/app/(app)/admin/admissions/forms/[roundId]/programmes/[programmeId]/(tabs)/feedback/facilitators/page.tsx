import FeedbackFrame from "@/features/applications/feedback/FeedbackFrame";
import FacilitatorsWeek from "@/features/applications/feedback/FacilitatorsWeek";
import FeedbackRefusal from "@/features/applications/feedback/FeedbackRefusal";
import LookedAtBeacon from "@/features/applications/feedback/LookedAtBeacon";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { openFeedbackTab } from "@/lib/surveys/feedbackTab/frame";
import { facilitatorsPage } from "@/lib/surveys/feedbackTab/pages";
import { weekAskedOf } from "@/lib/surveys/feedbackTab/paths";

export const dynamic = "force-dynamic";

/**
 * AN INTAKE'S FEEDBACK TAB, From facilitators: the switch, the line of weeks,
 * and the chosen week's session reports (`?week=2`, else the newest week
 * whose check-ins are fixed).
 *
 * FOR AN ADMIN AND THE INTAKE'S LEAD AND CO-LEADS, each while they stand
 * (`openFeedbackTab`, the Surveys tab's gate), decided from the term before
 * any report is read; the intake's reviewer is told the tab is the lead's and
 * admins', anybody with no role on it, and a programme of a combined form, that there is no programme here.
 * Never a group's facilitators, who each read only their own report on their
 * own page. The admin area is closed during a view-as session
 * (`(app)/admin/layout.tsx`). The page writes nothing: when the reader
 * leaves the view, its beacon records the look (`LookedAtBeacon`), as the
 * moment this draw was made (`opening.now`, taken before anything is read,
 * handed to the beacon as `drawnAt`). The beacon is the frame's first child
 * on every week, so a press of a week (only `?week=` changes) keeps it
 * mounted and hands it the newer draw's time.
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
  if (!db) return <FeedbackRefusal opening={null} roundId={roundId} programmeId={programmeId} />;
  if (!opening || opening.status !== "ok") return <FeedbackRefusal opening={opening} roundId={roundId} programmeId={programmeId} />;
  const { frame, week } = await facilitatorsPage(db, opening, user, weekAskedOf(query.week));
  return (
    <FeedbackFrame frame={frame}>
      <LookedAtBeacon runId={frame.runId} view="facilitators" drawnAt={opening.now.getTime()} />
      {week && <FacilitatorsWeek heading={frame.heading} week={week} />}
    </FeedbackFrame>
  );
}
