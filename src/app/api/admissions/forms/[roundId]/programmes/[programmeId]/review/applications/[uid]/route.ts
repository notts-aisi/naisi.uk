import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { readIntakeApplication } from "@/lib/applications/intakes/review/read";
import { answerRead, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";

/**
 * One application of an intake, for somebody who may read it: its answers,
 * the caller's own review, and (for a decider alone) the address and every
 * submitted review. An application the caller may not read, one that is not
 * there and the caller's own are the same answer: "Not found".
 */
export async function GET(_req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId, uid } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const slow = throttleStaffRead(user.uid);
  if (slow) return slow;
  const db = getAdminDb();
  if (!db) return notConfigured();
  return answerRead(await readIntakeApplication(db, user, roundId, programmeId, uid), (value) => ({ role: value.role, application: value.application }));
}
