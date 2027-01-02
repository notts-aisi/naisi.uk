import ViewLinks from "@/components/ui/ViewLinks";
import FeedbackRefusal from "@/features/applications/feedback/FeedbackRefusal";
import LookedAtBeacon from "@/features/applications/feedback/LookedAtBeacon";
import WholeCourse from "@/features/applications/feedback/course/WholeCourse";
import styles from "@/features/applications/feedback/course/wholeCourse.module.css";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { wholeCoursePage } from "@/lib/surveys/feedbackTab/course";
import { openFeedbackTab } from "@/lib/surveys/feedbackTab/frame";
import { FEEDBACK_WORDS } from "@/lib/surveys/feedbackTab/words";

export const dynamic = "force-dynamic";

/**
 * AN INTAKE'S FEEDBACK TAB, The whole course: the switch, then the surveys
 * before and after the course, how each reading landed, anonymous feedback
 * that names the course (admins alone) and why people gave a place back or
 * left (`wholeCoursePage`). No line of weeks: this view is not about a week,
 * and it reads nothing from the address but the term and the intake.
 *
 * FOR AN ADMIN AND THE INTAKE'S LEAD AND CO-LEADS, each while they stand
 * (`openFeedbackTab`, the tab's one gate), decided from the term before
 * anything of the run is read; the intake's reviewer is told the tab is the
 * lead's and admins', anybody with no role on it, and a programme of a
 * combined form, that there is no programme here. The admin area is closed
 * during a view-as session (`(app)/admin/layout.tsx`). The page writes
 * nothing: when the reader leaves the view, its beacon records the look
 * (`LookedAtBeacon`), as the moment this draw was made (`opening.now`, taken
 * before anything is read, handed to the beacon as `drawnAt`), the first
 * child of the view, with no key.
 */
export default async function IntakeFeedbackCoursePage({ params }: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const opening = db ? await openFeedbackTab(db, user, roundId, programmeId, new Date()) : null;
  if (!db) return <FeedbackRefusal opening={null} roundId={roundId} programmeId={programmeId} />;
  if (!opening || opening.status !== "ok") return <FeedbackRefusal opening={opening} roundId={roundId} programmeId={programmeId} />;
  const view = await wholeCoursePage(db, opening, user);
  return (
    <div className={styles.tab}>
      <LookedAtBeacon runId={view.runId} view="course" drawnAt={opening.now.getTime()} />
      <ViewLinks ariaLabel={FEEDBACK_WORDS.switchLabel} current="course" views={view.views} />
      <WholeCourse view={view} />
    </div>
  );
}
