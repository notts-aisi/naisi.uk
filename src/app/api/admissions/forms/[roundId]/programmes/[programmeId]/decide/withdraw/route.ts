import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseWithdraw } from "@/lib/applications/intakes/decide/parse";
import { withdrawOffer } from "@/lib/applications/intakes/decide/withdraw";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Withdraw an offer the person has not answered: `{ uid, reason, message }`,
 * the team's reason (kept, never sent) and the message to them. The intake's
 * lead may, as an admin may (`withdrawOffer` says what it refuses).
 *
 * What it writes, in one transaction: a further entry on the decision's
 * `sent` (outcome `withdrawn`, who, when, the reason, the message and its
 * copy) with its `outcome`; the person's `result`, a withdrawn one (its day,
 * the day it was offered and the day it asked for, never a staff id); and
 * their row on the run closed (`withdrawn`), never deleted, with the run's
 * counts. Then the email, once, behind the decision's own marker.
 *
 * In order: a view-as session is refused; the session (401); the ids; the body
 * (400); a throttle; then a transaction that asks again who may (an admin or
 * the intake's lead, never on their own application: "Not found" for anybody
 * else), whether the term takes writes, whether the offer still waits for
 * their answer, then whether an admin decides this one alone (403 with the
 * marker's words and the marker, its showing recorded, for anybody who is not
 * an admin: `decide/adminFirst.ts`), the reason and the message, a day to
 * reply by, the email's test, and a seat in a group.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseWithdraw(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-chase-withdraw:${user.uid}:${clientIp(req)}`, 60, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const { uid, reason, message } = parsed.value;
    const done = await withdrawOffer(db, user, roundId, programmeId, uid, { reason, message });
    // A press refused because an admin decides it carries the marker, so the dialog turns to it at once.
    if (!done.ok) return NextResponse.json({ error: done.error, ...(done.marker ? { marker: done.marker } : {}) }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, emailed: done.value.emailed, why: done.value.why, placeGivenBack: done.value.placeGivenBack }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-chase] a withdrawal failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
