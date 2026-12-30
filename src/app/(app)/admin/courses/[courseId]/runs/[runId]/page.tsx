import RunEditor from "@/features/courses/RunEditor";
import { isAddressableId } from "@/lib/addressableId";
import { readIntakeNaming } from "@/lib/applications/intakes/weekOneWait";
import { runStarted } from "@/lib/courses/olderEditor/runStarted";
import { intakeGroupSizing } from "@/lib/applications/intakes/placing/intakeRun";
import { namingProgrammeOf } from "@/lib/courses/olderEditor/naming";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireCourseAuthorPage } from "@/lib/firebase/pageGates";

/**
 * Admin run editor. The page asks `requireCourseAuthorPage()` (admin,
 * `draftCourse` or `approveCourse`) itself before it reads, as
 * `courses/layout.tsx` does, then hands off to the client editor (which reads
 * Firestore directly: rules are the real boundary for every write it makes).
 *
 * Two facts the editor cannot read for itself are read here: whether Publish
 * has sent the run's groups out (the run's `allocationPublishedAt`, which the
 * editor's own reading of the run does not carry), and which programme names
 * the run, whose Groups tab holds each group's page. Once the groups have gone
 * out the run's start date and week plan are read only and each group's day,
 * time and length are words with the way to that page.
 *
 * And whether an intake names the run (`readIntakeNaming`, one read of the
 * per-course terms): its first day is then the intake's week 1, set on the
 * intake's Dates and never here, and while it has none the database refuses
 * a browser write of the run by anybody but an admin, so the editor says so
 * first.
 *
 * And, on a run an intake names, that intake's people in a group
 * (`intakeGroupSizing`, one read of its settings), so each group card's
 * "N/M placed" reads a group's size as the placing board does.
 *
 * And whether anybody has started the run: one count each of its
 * `courseProgress` and `courseExerciseResponses` rows (`runStarted`), so the
 * copy section can say before the press that Replace is refused. Only the
 * yes or no reaches the page; nothing about anybody is read.
 */
export default async function AdminCourseRunPage({
  params,
}: {
  params: Promise<{ courseId: string; runId: string }>;
}) {
  const { courseId, runId } = await params;
  await requireCourseAuthorPage();
  const db = getAdminDb();
  let groupsGoneOut = false;
  let groupPagesAt: { roundId: string; programmeId: string } | null = null;
  let programmeName: string | null = null;
  let peopleStarted = false;
  let namedByIntake = false;
  let groupSizing: { peoplePerGroup: number | null } | null = null;
  if (db && isAddressableId(runId)) {
    const [runSnap, naming, started, intake, sizing] = await Promise.all([
      db.collection("courseRuns").doc(runId).get(),
      namingProgrammeOf(runId),
      runStarted(db, runId).catch(() => false),
      readIntakeNaming(db, runId).catch(() => null),
      intakeGroupSizing(db, runId),
    ]);
    groupSizing = sizing;
    groupsGoneOut = Boolean(runSnap.exists && runSnap.data()?.allocationPublishedAt);
    groupPagesAt = naming ? { roundId: naming.roundId, programmeId: naming.programmeId } : null;
    programmeName = naming?.shortName ?? null;
    peopleStarted = started;
    namedByIntake = intake !== null;
  }
  return (
    <RunEditor
      courseId={courseId}
      runId={runId}
      groupsGoneOut={groupsGoneOut}
      groupPagesAt={groupPagesAt}
      programmeName={programmeName}
      groupSizing={groupSizing}
      peopleStarted={peopleStarted}
      namedByIntake={namedByIntake}
    />
  );
}
