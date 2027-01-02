import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import GroupFacilitators from "@/features/applications/groups/GroupFacilitators";
import { boardShowOf } from "@/features/applications/groups/boardShow";
import GroupsViews, { GroupsFrame } from "@/features/applications/groups/GroupsViews";
import NotYours from "@/features/applications/groups/NotYours";
import RunBlank from "@/features/applications/groups/RunBlank";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import ApplicationsToFacilitate from "@/features/applications/groups/facilitators/ApplicationsToFacilitate";
import CoFacilitators from "@/features/applications/groups/facilitators/CoFacilitators";
import { listFacilitatorApplications } from "@/lib/courses/facilitating/applicationRead";
import { listCoFacilitators } from "@/lib/courses/facilitating/coFacilitatorPutBack";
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
 * Only there, too, are its applications to facilitate read and listed
 * (`listFacilitatorApplications`, the one reader), each with a way to read it,
 * and its co-facilitators (`listCoFacilitators`), each with Put back.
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
  // On an intake's course alone: its applications to facilitate, read for this admin or lead by the one reader, and
  // its co-facilitators, each with Put back, read the same way.
  const onIntake = db && view.run && isPerCourseReading(outcome.form);
  const [rows, co] = onIntake
    ? await Promise.all([listFacilitatorApplications(db, user, roundId, programmeId), listCoFacilitators(db, user, roundId, programmeId)])
    : [null, null];
  const applications =
    rows || co ? (
      <>
        {rows ? <ApplicationsToFacilitate termId={roundId} intakeId={programmeId} rows={rows} /> : null}
        {co ? (
          // One intake's list: made afresh for another term or course.
          <CoFacilitators key={`${roundId}/${programmeId}`} termId={roundId} intakeId={programmeId} rows={co.rows} tested={co.tested} closed={co.closed} />
        ) : null}
      </>
    ) : null;
  return (
    <GroupsFrame views={views}>
      {view.run ? (
        <GroupFacilitators
          runId={view.run.id}
          intake={isPerCourseReading(outcome.form) ? { termLabel: outcome.form.round.label } : null}
          applications={applications}
        />
      ) : (
        <RunBlank view={view} />
      )}
    </GroupsFrame>
  );
}
