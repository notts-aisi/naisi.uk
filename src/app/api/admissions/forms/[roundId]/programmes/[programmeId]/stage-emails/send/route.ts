import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { idsOk, notConfigured, notFound, notSignedIn, NOT_KEPT } from "@/lib/applications/intakes/review/routeKit";
import { COULD_NOT_SEND_STAGE } from "@/lib/applications/intakes/stageEmail/model";
import { pressStageSend } from "@/lib/applications/intakes/stageEmail/press";
import { parseSendRequest } from "@/lib/applications/intakes/stageEmail/request";
import { rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Send an email by stage to everybody in its group.
 *
 *   POST - `{ recordId, group, subject, body, only? }`. `recordId` is the
 *          record the test made. A record that has been sent takes only
 *          `only: "missed"`, which sends just to the people an earlier press
 *          planned and did not reach who are still in the group; "all" is the
 *          first press alone.
 *
 * Counts only come back: `planned`, `sent`, `held`, `failed`, `skipped`, `left` (not reached for want of time), and
 * what the record holds in all (`totalSent`, `totalMissed`). Nobody is named.
 *
 * In order: a view-as session is refused; the session (401); the body (400);
 * the rate limit; then everything else inside one transaction, which asks
 * again who may, whether the test is of exactly these words, who is in the
 * group at that moment and what the notice lane's caps allow
 * (`src/lib/applications/intakes/stageEmail/press.ts`). The emails go after
 * it commits, each behind its own claim on the record, so a second press
 * sends nothing to anybody who was already sent it.
 */

/** A big press sends one email at a time and stops at its own time budget, well inside this. */
export const maxDuration = 290;

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const db = getAdminDb();
  if (!db) return notConfigured();

  const parsed = parseSendRequest(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  if (!idsOk(roundId, programmeId)) return notFound();

  const hit = rateLimit(`intake-stage-send:${user.uid}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });

  try {
    const done = await pressStageSend(db, user, roundId, programmeId, parsed.value);
    if (!done.ok) {
      const headers = done.retryAfterSeconds ? { ...NOT_KEPT, "Retry-After": String(done.retryAfterSeconds) } : NOT_KEPT;
      return NextResponse.json({ error: done.error }, { status: done.status, headers });
    }
    return NextResponse.json({ ok: true, ...done.value }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-stage-email] the send did not go", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_STAGE }, { status: 500, headers: NOT_KEPT });
  }
}
