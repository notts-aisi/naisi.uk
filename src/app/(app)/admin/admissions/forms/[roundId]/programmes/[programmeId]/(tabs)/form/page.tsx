import FormBuilder from "@/features/applications/formBuilder/FormBuilder";
import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { loadHubProgrammeForStaff } from "@/lib/applications/editor/load";
import { loadFormScreen } from "@/lib/applications/intakes/formLoad";
import { INTAKE_LIMITS } from "@/lib/applications/intakes/model";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { joinsByInvitation } from "@/lib/applications/intakes/review/world";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * An intake's Application form tab: the questions its applicants are asked.
 *
 * The shared sections come first and are read here, with one line saying
 * where they are edited; then the course's own sections, which a decider (an
 * admin, or this intake's lead) edits. A reviewer is told the form is the
 * lead's and an admin's, and a programme the caller has no role on, or one
 * that is a section of Autumn's combined form, is drawn "there is no
 * programme here": Autumn's questions are edited on its own form page. So
 * is a course people join by invitation, which asks no questions.
 */
export default async function IntakeFormPage({
  params,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
}) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const loaded = db ? await loadHubProgrammeForStaff(db, user, roundId, programmeId) : null;
  if (!db || !loaded || !isPerCourseReading(loaded.form)) return <NoProgrammeHere roundId={roundId} />;
  // A course people join by invitation asks no questions: this is not its page.
  if (await joinsByInvitation(db, roundId, programmeId)) return <NoProgrammeHere roundId={roundId} />;
  const screen = await loadFormScreen(db, user, roundId, programmeId);
  if (!screen) {
    // Only an intake reaches here, so its reviewer is sent to its Review tab, as every page that turns one away does.
    return (
      <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title="The application form is for the lead and admins">
        This course’s lead and admins write its questions. You can still read the applications.
      </ReviewerRefusal>
    );
  }
  return (
    <FormBuilder
      screen={screen}
      limits={{ maxShared: INTAKE_LIMITS.maxSharedSets, maxOwn: INTAKE_LIMITS.maxSetsPerIntake }}
      termPage={applicationFormPath(roundId)}
    />
  );
}
