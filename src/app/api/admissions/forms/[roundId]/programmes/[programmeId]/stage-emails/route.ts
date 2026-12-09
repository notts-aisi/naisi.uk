import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { idsOk, notConfigured, notFound, notSignedIn, NOT_KEPT, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";
import { readStageView } from "@/lib/applications/intakes/stageEmail/view";

/**
 * Email by stage, for an intake's deciders.
 *
 *   GET - the five groups with how many people each holds right now, and the
 *         list of what has been sent from this tab.
 *
 * The payload is listed field by field in `src/lib/applications/intakes/stageEmail/view.ts`: counts,
 * and for each email sent its words, its group, the NAME of the person who
 * sent it, when, and how many it reached. No address and no recipient is in it.
 *
 * In order: a view-as session is refused (this reads who applied, as the
 * member it would be); the session (401); who may (404, the one answer for no
 * term, no intake and no role on it). A reviewer, the lead of another intake,
 * a member and the applicant are all told "Not found".
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const db = getAdminDb();
  if (!db) return notConfigured();
  if (!idsOk(roundId, programmeId)) return notFound();
  const slow = throttleStaffRead(user.uid);
  if (slow) return slow;
  const answer = await readStageView(db, user, roundId, programmeId);
  if (!answer.ok) return NextResponse.json({ error: answer.error }, { status: answer.status, headers: NOT_KEPT });
  return NextResponse.json(answer.value, { headers: NOT_KEPT });
}
