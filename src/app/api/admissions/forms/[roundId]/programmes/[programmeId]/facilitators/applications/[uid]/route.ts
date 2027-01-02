import { NextResponse } from "next/server";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";
import { readFacilitatorApplicationForStaff } from "@/lib/courses/facilitating/applicationRead";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * ONE SENT APPLICATION TO FACILITATE AN INTAKE'S COURSE, for its staff: the
 * facts the page draws (`readFacilitatorApplicationForStaff`, the one reader).
 *
 *   GET - no body. Never kept by a browser or a proxy. Nothing is written.
 *
 * In order: a view-as session is refused first (its session is the member
 * viewed); the session (401); the ids; a limit on reads for the account
 * (429); then the reader, whose one refusal is "Not found" (404) for no term,
 * a combined form's programme, no intake, no run, no role on it (an admin,
 * the intake's lead or one of its reviewers may read), the caller's own
 * application, and an application not there or not sent alike. A reviewer
 * is answered the facts without `decide`, and without the person's main
 * campus, usual week and the groups they can make (`about` holds what they
 * study and "Done this course" alone); an admin and every standing lead with
 * all three, whether each email is tested and why it cannot be decided now.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string; uid: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId, uid } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  if (!idsOk(roundId, programmeId)) return notFound();
  const db = getAdminDb();
  if (!db) return notConfigured();
  const throttled = throttleStaffRead(user.uid);
  if (throttled) return throttled;
  const read = await readFacilitatorApplicationForStaff(db, user, roundId, programmeId, uid);
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: read.status, headers: NOT_KEPT });
  return NextResponse.json({ application: read.view }, { headers: NOT_KEPT });
}
