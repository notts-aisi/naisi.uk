import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import GroupFacilitators from "@/features/applications/groups/GroupFacilitators";
import { boardShowOf } from "@/features/applications/groups/boardShow";
import GroupsViews, { GroupsFrame } from "@/features/applications/groups/GroupsViews";
import NotYours from "@/features/applications/groups/NotYours";
import RunBlank from "@/features/applications/groups/RunBlank";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * One programme's Groups tab, its Facilitators view: who facilitates each
 * group of the course run the programme names, and a way to change them,
 * through the routes the run editor's group card uses.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadHubProgrammeRun`), decided from
 * the term before the run is read. A reviewer is told the tab is the lead's
 * and an admin's. The routes behind the view ask again who the caller is on
 * the run (`runStaffingOf`).
 *
 * AN INTAKE OF A PER-COURSE TERM is read the same way. Its view shows the
 * run's groups and who facilitates each, changed by hand; nobody is listed as
 * having offered to facilitate (an intake's form asks no such question), and
 * the people an admin may make the case to are not read (see
 * `loadFacilitatorsModel`), so nothing on the page asks anybody. Only there
 * is Add a facilitator and the list of facilitators with no group drawn
 * (`intake`), so a combined form's view reads nothing more than it did.
 */
export default async function ProgrammeFacilitatorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
  searchParams: Promise<{ show?: string | string[] }>;
}) {
  const [{ roundId, programmeId }, query, user] = await Promise.all([params, searchParams, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") return <NotYours roundId={roundId} programmeId={programmeId} tab="Groups" perCourse={outcome.perCourse} />;
  const { view } = outcome;
  const views = (
    <GroupsViews
      roundId={view.roundId}
      programmeId={view.programmeId}
      current="facilitators"
      pitches={view.pitchingWeek !== null || view.hasTeams}
      perCourse={isPerCourseReading(outcome.form)}
      show={boardShowOf(query?.show)}
    />
  );
  return (
    <GroupsFrame views={views}>
      {view.run ? (
        <GroupFacilitators runId={view.run.id} intake={isPerCourseReading(outcome.form) ? { termLabel: outcome.form.round.label } : null} />
      ) : (
        <RunBlank view={view} />
      )}
    </GroupsFrame>
  );
}
