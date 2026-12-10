import { NextResponse } from "next/server";
import { accessMarkersFor } from "@/lib/applications/intakes/review/accessRequirements";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * Where there is an access-requirements answer to open, for an admin: one
 * marker per person of this intake who has written something in the box (blank
 * is none), saying nothing of the content, and whether it was changed after
 * the person sent. A GET: it writes nothing, and it is not an opening of the
 * answer, which is the POST beside it and is recorded.
 *
 * ADMINS ONLY, and for anybody else the answer is a refusal with no marker in
 * it: the intake's lead and its reviewers are never sent the key.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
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
  const found = await accessMarkersFor(db, user, roundId, programmeId);
  if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status, headers: NOT_KEPT });
  return NextResponse.json({ markers: found.markers }, { headers: NOT_KEPT });
}
