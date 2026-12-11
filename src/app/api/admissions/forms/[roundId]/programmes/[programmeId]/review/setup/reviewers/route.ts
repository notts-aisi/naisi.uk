import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SAVE_REVIEW } from "@/lib/applications/intakes/review/model";
import { parseReviewerChange } from "@/lib/applications/intakes/review/parse";
import { idsOk, NOT_KEPT, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { setIntakeReviewers } from "@/lib/applications/intakes/review/settingsWrite";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Change the intake's reviewers by ONE person: `{ add }` or `{ remove }`. Admins and the
 * intake's lead only, asked again inside the transaction, which also checks
 * every newly named person against their live account (an admin or
 * SU-recognised committee) and takes anybody removed out of every batch.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseReviewerChange(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  let saved: Awaited<ReturnType<typeof setIntakeReviewers>>;
  try {
    saved = await setIntakeReviewers(db, user, roundId, programmeId, parsed.value);
  } catch (err) {
    console.error("[intake-review] could not name reviewers", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SAVE_REVIEW }, { status: 500, headers: NOT_KEPT });
  }
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NOT_KEPT });
  return NextResponse.json({ ok: true }, { headers: NOT_KEPT });
}
