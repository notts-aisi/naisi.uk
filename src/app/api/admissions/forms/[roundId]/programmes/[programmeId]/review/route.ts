import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { parseFilters } from "@/lib/applications/intakes/review/parse";
import { readIntakeList } from "@/lib/applications/intakes/review/read";
import { answerRead, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";

/**
 * An intake's applications as the caller may read them.
 *
 * `?view=queue` (the default for a reviewer) is the caller's own queue: the
 * sent applications they may read, with their own review's state and nobody
 * else's. `?view=all` is the deciders' list (admins and the intake's lead),
 * with the filters and the search in the query. What leaves is chosen field
 * by field for the caller's role in `src/lib/applications/intakes/review/
 * project.ts`; a reviewer's answer has no email address and nothing of
 * another reviewer's.
 *
 * In order: a view-as session is refused; the session (401); the ids; then
 * the intake and the caller's role on it, where nobody with no role, and
 * nobody asking about an intake that is not there, is told anything but
 * "Not found". A GET: nothing is written.
 */
export async function GET(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const slow = throttleStaffRead(user.uid);
  if (slow) return slow;
  const db = getAdminDb();
  if (!db) return notConfigured();
  const params = new URL(req.url).searchParams;
  const which = params.get("view") === "all" ? "all" : "queue";
  const result = await readIntakeList(db, user, roundId, programmeId, which, parseFilters(params));
  return answerRead(result, (value) => ({ role: value.role, view: value.view }));
}
