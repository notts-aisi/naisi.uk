import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseReversal } from "@/lib/applications/intakes/decide/parse";
import { reverseDecision } from "@/lib/applications/intakes/decide/reverse";
import { deliverSentDecision } from "@/lib/applications/intakes/decide/sendOne";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Reverse a sent decision, for an admin alone: `{ uid, reason, message }`. The
 * message is the admin's own words to the person, written or edited from a
 * template, and this request is the admin's own press: a blank reason or a
 * blank message is refused and nothing is ever sent by itself.
 *
 * ONE TRANSACTION asks again who may (an admin, never on their own
 * application), whether the term takes writes, that a decision was sent and
 * that the reversal email has been tested for this intake; then clears the
 * person's own result, returns the decision to unsent, and gives an accepted
 * person's place on the run back. The email goes after the commit, once,
 * behind a claimed marker.
 *
 * In order: a view-as session is refused; the session (401); the ids; the body
 * (400); a throttle; the transaction ("Not found" for anybody who may not,
 * the intake's lead included).
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseReversal(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-decide-reverse:${user.uid}:${clientIp(req)}`, 30, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await reverseDecision(db, user, roundId, programmeId, parsed.value.uid, { reason: parsed.value.reason, message: parsed.value.message });
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    const delivery = await deliverSentDecision(db, user, roundId, programmeId, parsed.value.uid, done.value);
    return NextResponse.json({ ok: true, emailed: delivery.emailed, why: delivery.why, placeGivenBack: done.value.placeGivenBack ?? null, invitation: done.value.invitation ?? null }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] a reversal failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
