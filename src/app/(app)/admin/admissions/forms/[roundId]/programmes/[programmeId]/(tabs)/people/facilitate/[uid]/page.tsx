import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import FacilitatorApplicationScreen from "@/features/applications/facilitate/FacilitatorApplicationScreen";
import NotHere from "@/features/applications/review/NotHere";
import { readFacilitatorApplicationForStaff, readFacilitatorGate } from "@/lib/courses/facilitating/applicationRead";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * ONE PERSON'S APPLICATION TO FACILITATE AN INTAKE'S COURSE, under the
 * intake's head and tabs: what they answered, about them, and, for an admin
 * or the intake's lead, "Your decision".
 *
 * FOR AN ADMIN, THE INTAKE'S LEAD AND ITS REVIEWERS (`readFacilitatorGate`,
 * from the term before anybody is read): a reviewer reads everything but the
 * decision panel and where and when the person can be (their main campus,
 * their usual week and the groups they can make, which the reader hands an
 * admin and the standing leads alone). Somebody with no role is answered by the head's own gate
 * ("there is no programme here") before this page is drawn; a combined
 * form's programme, which takes no applications to facilitate, is answered
 * the same way here. An application that is not there, not sent, or the
 * caller's own is "not here", whatever the reason.
 *
 * Server-rendered on the Admin SDK through the one reader the GET route uses,
 * so the page and the route cannot differ about who reads what.
 */
export default async function FacilitatorApplicationPage({ params }: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const [{ roundId, programmeId, uid }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const gate = db ? await readFacilitatorGate(db, user, roundId, programmeId) : null;
  if (!db || !gate) return <NoProgrammeHere roundId={roundId} />;
  const read = await readFacilitatorApplicationForStaff(db, user, roundId, programmeId, uid);
  if (!read.ok) return <NotHere what="application" />;
  return <FacilitatorApplicationScreen key={read.view.uid} view={read.view} />;
}
