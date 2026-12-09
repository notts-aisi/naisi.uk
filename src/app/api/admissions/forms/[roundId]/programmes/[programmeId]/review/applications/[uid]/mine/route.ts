import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SAVE_REVIEW } from "@/lib/applications/intakes/review/model";
import { parseReviewInput } from "@/lib/applications/intakes/review/parse";
import { idsOk, NOT_KEPT, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { saveMyReview } from "@/lib/applications/intakes/review/store";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Save, or submit, the caller's own review of one application. Only their
 * own: the reviewer is the session, never anything in the request.
 *
 * In order: a view-as session is refused; the session (401); the ids; the
 * body (400); then ONE transaction that asks again who the caller is on the
 * intake, whether they may read this application, whether it is sent and
 * whether a decision on it has been sent (409 once it has). Nobody is
 * emailed.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId, uid } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseReviewInput(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  let saved: Awaited<ReturnType<typeof saveMyReview>>;
  try {
    saved = await saveMyReview(db, user, roundId, programmeId, uid, parsed.value);
  } catch (err) {
    console.error("[intake-review] could not save a review", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SAVE_REVIEW }, { status: 500, headers: NOT_KEPT });
  }
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NOT_KEPT });
  return NextResponse.json({ ok: true, submitted: saved.value.submitted }, { headers: NOT_KEPT });
}
