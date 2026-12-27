import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { parseSendAll } from "@/lib/applications/intakes/decide/parse";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { sendAllReady } from "@/lib/applications/intakes/decide/sendAll";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/** One press sends as many as fit in the request (`STAGE_SEND_BUDGET_MS`) and says how many are left. */
export const maxDuration = 290;

/**
 * "Send n now": every waiting decision whose kind of email is tested for this
 * intake, one at a time, each its own transaction that asks everything again.
 * Untested kinds and second places are left where they are. The body is
 * required: `{ uids }` names the ticked rows (a body that is absent or cannot be
 * read is a 400, never every row), and each is asked of the server again
 * whatever the screen ticked. The answer is counts
 * and the first sentence a refused one was told. When the acceptances it would
 * send would take the places held past the number set on the intake, nothing
 * is sent: a 409 whose sentence is the question and whose `overPlaces` carries
 * the two numbers, until the press is made again with `confirmOverPlaces: true`.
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
  const parsed = parseSendAll(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await sendAllReady(db, user, roundId, programmeId, parsed.value.uids, new Date(), () => Date.now(), parsed.value.confirmOverPlaces);
    if (!done.ok) {
      return NextResponse.json({ error: done.error, ...(done.overPlaces ? { overPlaces: done.overPlaces } : {}) }, { status: done.status, headers: NOT_KEPT });
    }
    return NextResponse.json({ ok: true, ...done.value }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] send all failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
