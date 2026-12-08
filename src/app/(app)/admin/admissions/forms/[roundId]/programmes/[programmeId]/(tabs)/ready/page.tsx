import ReadyToSendScreen from "@/features/applications/intakeReview/ReadyToSendScreen";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import { isAddressableId } from "@/lib/addressableId";
import { readReadyToSend } from "@/lib/applications/intakes/decide/read";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * An intake's Ready to send tab, with On hold and Interviews: for its
 * deciders alone (an admin, or the course's lead). A reviewer, the lead of
 * another intake, somebody with no role on it and a programme of Autumn's
 * combined form are all shown the same "there is no programme here".
 *
 * Server-rendered on the Admin SDK for its first view, through the reader the
 * GET route uses, which asks who the caller is on THIS intake. THIS PAGE IS
 * NOT UNDER THE "ONE ADMIN USES A PAGE AT A TIME" LEASE, as the review pages
 * are not (`src/features/admin/leaseExempt.ts`): every write goes through a
 * route that asks again inside its transaction.
 */
export default async function IntakeReadyPage({ params }: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  if (!db || !isAddressableId(roundId) || !isAddressableId(programmeId)) return <NoProgrammeHere roundId={roundId} />;
  const first = await readReadyToSend(db, user, roundId, programmeId);
  if (!first.ok) return <NoProgrammeHere roundId={roundId} />;
  const base = `forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
  return <ReadyToSendScreen paths={{ api: `/api/admissions/${base}/decide`, page: `/admin/admissions/${base}/ready` }} initial={first.value} />;
}
