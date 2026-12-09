import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseInvite } from "@/lib/applications/intakes/decide/parse";
import { inviteToIntake } from "@/lib/applications/intakes/decide/invite";
import { deliverSentDecision } from "@/lib/applications/intakes/decide/sendOne";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Invite one person to an invitation-only intake: `{ uid }`. It creates THEIR
 * OWN application record at the intake with an invitation on it (nobody
 * applies to such an intake), in one transaction that asks again who may (an
 * admin, or this intake's lead, never on their own account), that the intake
 * is invitation-only, that the person has no record there and that the
 * Invitation email has been tested for this intake. The email goes after the
 * commit, once, behind a claimed marker.
 *
 * In order: a view-as session is refused; the session (401); the ids; the body
 * (400); a throttle; the transaction ("Not found" for anybody who may not).
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseInvite(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-decide-invite:${user.uid}:${clientIp(req)}`, 60, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await inviteToIntake(db, user, roundId, programmeId, parsed.value.uid, new Date(), { message: parsed.value.message });
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    const delivery = await deliverSentDecision(db, user, roundId, programmeId, parsed.value.uid, done.value);
    return NextResponse.json({ ok: true, emailed: delivery.emailed, why: delivery.why }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] an invitation failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
