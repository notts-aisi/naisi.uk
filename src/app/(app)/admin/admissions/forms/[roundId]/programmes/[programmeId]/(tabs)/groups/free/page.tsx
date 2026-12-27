import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import GroupsViews, { GroupsFrame } from "@/features/applications/groups/GroupsViews";
import NotYours from "@/features/applications/groups/NotYours";
import RunBlank from "@/features/applications/groups/RunBlank";
import WhenPeopleFree from "@/features/applications/groups/WhenPeopleFree";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { loadWhenFreeView } from "@/lib/applications/intakes/whenFree/view";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * One intake's Groups tab, its "When people are free" view: when the people
 * coming are free, hour by hour and campus by campus, with the run's groups
 * outlined, and who has said their week is still right and where they can
 * get to, with "Ask N people" for everybody who has not.
 *
 * FOR AN ADMIN AND THE INTAKE'S LEAD, decided twice before anybody is read:
 * by the Groups tab's own gate (`loadHubProgrammeRun`), and by the placing
 * reader's (`loadWhenFreeView`, the one staff reader of a person's week and
 * campuses). A reviewer is told the tab is the lead's and an admin's; the
 * layout of the `(tabs)` group has already drawn "there is no programme
 * here" for somebody with no role on the intake. A programme on a combined
 * form has no such view: its address answers as no programme here.
 *
 * Nothing of anybody's week reaches the page but counts and words.
 */
export default async function IntakeWhenFreePage({ params }: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") return <NotYours roundId={roundId} programmeId={programmeId} tab="Groups" perCourse={outcome.perCourse} />;
  if (!isPerCourseReading(outcome.form)) return <NoProgrammeHere roundId={roundId} />;
  const { view } = outcome;
  const views = <GroupsViews roundId={view.roundId} programmeId={view.programmeId} current="free" perCourse />;
  if (!view.run) {
    return (
      <GroupsFrame views={views}>
        <RunBlank view={view} />
      </GroupsFrame>
    );
  }
  const free = await loadWhenFreeView(db, user, view.roundId, view.programmeId);
  if (free.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (free.status === "not-yours") return <NotYours roundId={roundId} programmeId={programmeId} tab="Groups" perCourse />;
  return (
    <GroupsFrame views={views}>
      <WhenPeopleFree view={free.view} />
    </GroupsFrame>
  );
}
