import { NoProgrammeHere, Refusal, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import shared from "@/features/applications/editor/editor.module.css";
import NotYours from "@/features/applications/groups/NotYours";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import PersonPage from "@/features/courses/personPage/PersonPage";
import PersonPanel, { PanelActions } from "@/features/courses/personPage/PersonPanel";
import { loadHubPeopleTab, termIsPerCourse } from "@/lib/applications/people/hubLoad";
import { loadRoleChoices } from "@/lib/applications/people/roleChoices";
import { loadTeamPersonPage } from "@/lib/courses/personPage/load";
import { loadPersonPanel } from "@/lib/courses/personPage/panelLoad";
import {
  BACK_TO_PEOPLE,
  PERSON_NOT_HERE,
  PERSON_NOT_HERE_TITLE,
  PERSON_PAGE_NOT_YOURS,
  PERSON_PAGE_NOT_YOURS_TITLE,
} from "@/lib/courses/personPage/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * ONE PERSON ON A PROGRAMME, FOR THE TEAM (Wed 18 Nov 2026), at
 * `.../programmes/[programmeId]/people/[uid]`, reached from their name on the
 * People tab and on the Coursework tab: their coursework week by week, their
 * attendance as counts, the feedback they were given, the notes the team
 * keeps, their application, Move, and for an admin their events and
 * activity.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadTeamPersonPage`, through
 * `loadHubProgrammeRun`), decided from the term before anybody is read, for a
 * programme on a combined form or an intake of a per-course term; a reviewer
 * is told it is the lead's and an admin's (an intake's reviewer told of a
 * person's page by name, with the way to its Review; a combined form's in the
 * Coursework words it always had), and anybody with no role on the
 * programme is told there is no programme here. Somebody who is not a row of
 * the People tab for this reader, whether or not they exist, gets one calm
 * answer. Each section is read only for a reader who may see it (see
 * the loader). Nothing here writes: Move is its own page, and the notes write
 * through their own routes.
 *
 * ON A PHONE, FOR AN INTAKE, the top of the page is the person's panel, the
 * parts the People list's panel draws beside the list on a laptop, drawn as a
 * page (`loadPersonPanel`, from this page's own view and the tab's list), with
 * "More" opening the actions that exist; the notes and what an admin reads
 * below them are the page's own, drawn once. A combined form's page is drawn
 * as it always was.
 *
 * THIS PAGE STANDS ALONE, outside the `(tabs)` route group beside it, as the
 * Move page beside it does, and carries its own way back.
 */

export const dynamic = "force-dynamic";

export default async function TeamPersonPage({ params }: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const [{ roundId, programmeId, uid }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadTeamPersonPage(db, user, roundId, programmeId, uid) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") {
    // An intake's reviewer is told of the page they are on; a combined form's reviewer keeps the words they had.
    if (outcome.perCourse) {
      return (
        <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title={PERSON_PAGE_NOT_YOURS_TITLE}>
          {PERSON_PAGE_NOT_YOURS}
        </ReviewerRefusal>
      );
    }
    return <NotYours roundId={roundId} programmeId={programmeId} tab="Coursework" />;
  }
  if (outcome.status === "not-here") {
    return (
      <Refusal title={PERSON_NOT_HERE_TITLE} href={outcome.back} action={BACK_TO_PEOPLE}>
        {PERSON_NOT_HERE}
      </Refusal>
    );
  }
  // An intake's person: on a phone the top of the page is their panel, drawn as a page, with "More" at its foot.
  const tab = (await termIsPerCourse(db, roundId)) ? await loadHubPeopleTab(db, user, roundId, programmeId) : null;
  const panel =
    tab && tab.status === "ok" && tab.list && tab.everybody
      ? await loadPersonPanel(db, user, roundId, programmeId, uid, { view: tab.view, list: tab.list, everybody: tab.everybody }, outcome.view)
      : null;
  const roles = panel ? await loadRoleChoices(db, user, roundId, programmeId) : null;
  return (
    <ApplicationsRoot className={shared.page}>
      <PersonPage
        view={outcome.view}
        {...(panel
          ? {
              phone: {
                top: <PersonPanel as="page" panel={panel} termId={roundId} intakeId={programmeId} roles={roles} />,
                foot: <PanelActions panel={panel} termId={roundId} intakeId={programmeId} roles={roles} />,
              },
            }
          : {})}
      />
    </ApplicationsRoot>
  );
}
