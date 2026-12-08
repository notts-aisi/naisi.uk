import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { sendAllReady } from "@/lib/applications/intakes/decide/sendAll";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";

/**
 * "Send n now": every waiting decision whose kind of email is tested for this
 * intake, one at a time, each its own transaction that asks everything again.
 * Untested kinds and second places are left where they are. No body is read:
 * it takes nothing from the request but the intake's address. The answer is
 * counts only.
 *
 * In order: a view-as session is refused; the session (401); the ids; a
 * throttle; then the decider's own read ("Not found" for anybody else).
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const hit = rateLimit(`intake-decide-send-all:${user.uid}:${clientIp(req)}`, 12, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await sendAllReady(db, user, roundId, programmeId);
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, ...done.value }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] send all failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
