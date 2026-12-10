import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { openIntakeAccessRequirements } from "@/lib/applications/intakes/review/accessRequirements";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * An admin opens one applicant's access-requirements answer, for an intake of
 * a per-course term. Autumn's own door is beside it
 * (`/api/admissions/forms/[roundId]/applications/[uid]/access-requirements`)
 * and is unchanged.
 *
 * A POST and not a GET, because opening it writes: every read appends a
 * `courseAudit` row of kind `access-requirements-read`, in the transaction
 * that reads the answer, saying who opened it and whose it was. That is what
 * the privacy policy tells applicants happens, and it is why this is a button
 * an admin presses and not part of the review screen's own payload.
 *
 * `openIntakeAccessRequirements` decides who may: an admin, and nobody else.
 * The intake's lead and its reviewers are refused before anything is read.
 * Refused during a view-as session like every other write.
 */
export async function POST(
  _req: Request,
  ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId, uid } = await ctx.params;
  if (!idsOk(roundId, programmeId) || !isAddressableId(uid)) return notFound();
  const db = getAdminDb();
  if (!db) return notConfigured();
  // The read and its record are one call: the last argument is the kind the read is logged under.
  const opened = await openIntakeAccessRequirements(db, user, roundId, programmeId, uid, "access-requirements-read");
  if (!opened.ok) return NextResponse.json({ error: opened.error }, { status: opened.status, headers: NOT_KEPT });
  return NextResponse.json({ accessRequirements: opened.accessRequirements }, { headers: NOT_KEPT });
}
