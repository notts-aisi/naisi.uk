import { Refusal } from "@/features/applications/editor/Refusals";
import ExcusedRequestPage from "@/features/courses/requests/ExcusedRequestPage";
import RequestPage from "@/features/courses/requests/RequestPage";
import MoveRequestPage from "@/features/courses/requests/MoveRequestPage";
import TeamMessagePage from "@/features/courses/requests/TeamMessagePage";
import AccessNeedsPage from "@/features/courses/requests/AccessNeedsPage";
import VisitRequestPage from "@/features/courses/requests/VisitRequestPage";
import { loadMoveRequestPage } from "@/lib/courses/moveRequest/page";
import { boardSizesOf } from "@/lib/courses/staffMove/size";
import { loadAccessNeedsPage, loadTeamMessagePage } from "@/lib/courses/teamAsk/page";
import { loadVisitRequestPage } from "@/lib/courses/visitRequest/page";
import { loadExcusedRequestPage } from "@/lib/courses/excused/page";
import { BACK_TO_REQUESTS, REQUEST_NOT_HERE, REQUEST_NOT_HERE_LINE } from "@/lib/courses/registerCorrection/pageWords";
import { loadRequestPage } from "@/lib/courses/requests/load";
import { REQUESTS_PATH } from "@/lib/courses/requests/paths";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * ONE REQUEST'S PAGE, at `/admin/admissions/requests/[requestId]`: for an
 * admin and the people leading the programme of the request's group, who
 * decide it (`loadRequestPage`, which asks the group's register gate). The
 * tree's gate is restated here, as on the Requests page beside it.
 *
 * A REQUEST TO BE EXCUSED is an admin's alone (`loadExcusedRequestPage`,
 * which answers everybody else `none`): its reason, how often the person has
 * been excused and its decisions are never drawn for a programme's lead. So
 * is a REQUEST TO GO TO ANOTHER SESSION (`loadVisitRequestPage`), and a
 * MESSAGE TO THE TEAM (`loadTeamMessagePage`), but for one sent from an
 * "asked again" card, which that course's standing lead reads too, and an
 * ACCESS ASK (`loadAccessNeedsPage`), whose first render never holds what was written:
 * the page opens it by a press that records the opening. A REQUEST TO CHANGE
 * GROUP FOR GOOD (`loadMoveRequestPage`) is for whoever decides it: an admin,
 * and on a run an intake names, that intake's lead. The loaders are tried in
 * turn, each answering `none` for a kind it does not read.
 *
 * Anybody else, and an id that names nothing, is shown the same calm "not
 * here" with a 200, never told whether such a request exists. The routes
 * behind every button ask again who the caller is: approving and declining
 * refuse the person who asked, and the page offers neither to them.
 */

export const dynamic = "force-dynamic";

export default async function OneRequestPage({ params }: { params: Promise<{ requestId: string }> }) {
  const [{ requestId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const loaded = db ? await loadRequestPage(db, user, requestId) : null;
  if (db && loaded?.status === "none") {
    const excused = await loadExcusedRequestPage(db, user, requestId, new Date());
    if (excused.status === "ok") return <ExcusedRequestPage view={excused.view} />;
    const visit = await loadVisitRequestPage(db, user, requestId, new Date());
    if (visit.status === "ok") return <VisitRequestPage view={visit.view} />;
    // On a run an intake names, the page counts each group as the placing board does, with its sentence at or over its size.
    const move = await loadMoveRequestPage(db, user, requestId, new Date(), boardSizesOf);
    if (move.status === "ok") return <MoveRequestPage view={move.view} />;
    const message = await loadTeamMessagePage(db, user, requestId);
    if (message.status === "ok") return <TeamMessagePage view={message.view} />;
    const access = await loadAccessNeedsPage(db, user, requestId);
    if (access.status === "ok") return <AccessNeedsPage view={access.view} />;
  }
  if (!loaded || loaded.status === "none") {
    return (
      <Refusal title={REQUEST_NOT_HERE} href={REQUESTS_PATH} action={BACK_TO_REQUESTS}>
        {REQUEST_NOT_HERE_LINE}
      </Refusal>
    );
  }
  return <RequestPage view={loaded.view} />;
}
