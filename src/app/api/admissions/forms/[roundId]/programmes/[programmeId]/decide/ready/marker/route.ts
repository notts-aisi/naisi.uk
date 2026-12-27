import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { markersOnReadyToSend } from "@/lib/applications/intakes/decide/adminFirstMarkers";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";

/**
 * Which of the caller's own Ready to send rows show "Talk to an admin first",
 * for the intake's lead: `{ marker: null }`, or `{ marker: { uids, admins } }`
 * with those rows by account id and the admins to ask. Nothing else: never
 * why. Worked out on the server from the caller's own list, never from ids a
 * browser sends, so it names nobody the caller's Ready to send does not
 * already list.
 *
 * A POST and not a GET, because one showing naming each of those rows is
 * recorded before it is answered (`markersOnReadyToSend`,
 * `src/lib/applications/intakes/decide/adminFirstMarkers.ts`); when it cannot
 * be, the answer is the screen's usual failure of a read. An admin and a list
 * with nobody marked are answered `{ marker: null }`, with nothing recorded.
 * Anybody who is not a decider of the intake is told "Not found", as by the
 * list's own GET. A view-as session is refused first.
 */
export async function POST(_req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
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
  const found = await markersOnReadyToSend(db, user, roundId, programmeId);
  if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status, headers: NOT_KEPT });
  return NextResponse.json({ marker: found.value.marker }, { headers: NOT_KEPT });
}
