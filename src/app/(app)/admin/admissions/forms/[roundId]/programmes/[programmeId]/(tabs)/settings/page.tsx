import { redirect } from "next/navigation";
import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import IntakeSettings from "@/features/applications/intakeSetUp/IntakeSettings";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { loadIntakeSetUp } from "@/lib/applications/intakes/setUp/load";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * AN INTAKE'S SETTINGS: everything an intake of a per-course term is set to,
 * in one place, for an admin and the intake's lead (`loadIntakeSetUp`): its
 * dates and weeks, its places and groups, how people join, and who leads and
 * reviews it, with what only an admin may change shown as such.
 *
 * Its reviewer is turned away with the way to Review, in the words every page
 * that turns an intake's reviewer away uses (`ReviewerRefusal`); anybody
 * else is shown there is no programme here. A programme on a combined form
 * keeps its own Settings tab (`setup`): it is sent to its own address.
 * `?edit=dates` opens the Dates card's fields at once.
 */
export default async function IntakeSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
  searchParams: Promise<{ edit?: string | string[] }>;
}) {
  const [{ roundId, programmeId }, query, user] = await Promise.all([params, searchParams, requireAdmissionsPage()]);
  const db = getAdminDb();
  const now = new Date();
  const outcome = db ? await loadIntakeSetUp(db, user, roundId, programmeId, now) : null;
  if (!outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") {
    return (
      <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title="Settings are for the lead and admins">
        This course’s lead and admins set its dates, places and who reviews it. You can still read the applications.
      </ReviewerRefusal>
    );
  }
  const base = `${applicationFormPath(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
  if (outcome.status === "combined") redirect(base);
  return <IntakeSettings view={outcome.view} now={now.toISOString()} editDates={query.edit === "dates"} />;
}
