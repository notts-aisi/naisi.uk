import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { markerOnApplication } from "@/lib/applications/intakes/decide/adminFirstMarkers";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";

/**
 * Whether "Talk to an admin first" is shown on one application of an intake,
 * asked by its page for the intake's lead or one of its reviewers:
 * `{ marker: { admins } }` with the admins to ask, for a standing lead alone,
 * or `{ marker: null }`. Nothing else: never why.
 *
 * A POST and not a GET, because a showing is recorded before it is answered
 * (`markerOnApplication`, `src/lib/applications/intakes/decide/adminFirstMarkers.ts`);
 * when it cannot be, the answer is the screen's usual failure of a read and
 * no marker. Who may ask is asked exactly as the application's own GET asks
 * it, so anybody that refuses is told "Not found" here too. An admin, a
 * reviewer (whatever the flags say, with nothing read), a person with no
 * flag, and one with only another kind are all answered `{ marker: null }`,
 * with nothing recorded. A view-as session is refused
 * first, as on every route here.
 */
export async function POST(_req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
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
  const found = await markerOnApplication(db, user, roundId, programmeId, uid);
  if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status, headers: NOT_KEPT });
  return NextResponse.json({ marker: found.value.marker }, { headers: NOT_KEPT });
}
