import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { decideGroupAsk, parseGroupAskPress } from "@/lib/applications/intakes/decide/groupAsks";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { couldDecideMoveRequests } from "@/lib/courses/moveRequest/decider";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { clientIp, rateLimit } from "@/lib/rateLimit";

/**
 * Decide one person's ask for a different group, on an intake's Offers view.
 *
 *   POST - `{ action: "move", requestId, groupId, warningsSeen? }`: move them
 *          to `groupId`, one of the groups they ticked, and email them alone
 *          `{ action: "write-back", requestId, words }`: decline the ask with
 *          these words, nothing moved, and email them alone
 *          `{ action: "test" }`: send the caller both emails as a test, and
 *          record it; Move and Write back wait for it
 *
 * In order: a view-as session is refused; the session (401); the ids; the
 * body (400, read before any document, so the same for everybody); anybody
 * below the lead's bar (403, before any document is read); a throttle; then
 * `decideGroupAsk`, which asks who decides (an admin, or the intake's lead
 * while they stand as one, never on their own
 * application: "Not found" for anybody else), whether the term takes writes,
 * whether the ask is still open, and the emails' test. A group at or past
 * its size answers 409 with `warnings` and the board's sentence; the same
 * press naming it goes on.
 *
 * The answer is `{ ok, emailed }`: what became of the one email.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseGroupAskPress(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  if (!couldDecideMoveRequests(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NOT_KEPT });
  const hit = rateLimit(`intake-group-ask:${user.uid}:${clientIp(req)}`, 60, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await decideGroupAsk(db, user, roundId, programmeId, parsed.value, new Date());
    if (!done.ok) {
      const extra = done.warnings ? { warnings: done.warnings } : {};
      return NextResponse.json({ error: done.error, ...extra }, { status: done.status, headers: NOT_KEPT });
    }
    return NextResponse.json({ ok: true, emailed: done.emailed }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake group ask] a decision failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
