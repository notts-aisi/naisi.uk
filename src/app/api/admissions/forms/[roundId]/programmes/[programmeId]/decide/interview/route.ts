import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseInterviewInvite } from "@/lib/applications/intakes/decide/parse";
import { inviteToInterview } from "@/lib/applications/intakes/decide/interview";
import { deliverSentDecision } from "@/lib/applications/intakes/decide/sendOne";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Invite one applicant to interview, or change an interview still open, and
 * email them, in one press: `{ uid, mode, day, time, place?, link?, message,
 * seen? }`. `mode` is "in-person" (with the place) or "remote" (with the link,
 * held to the site's link rule over https); `day` and `time` are the London
 * day and time ("2027-02-04", "14:00"); `seen` is how many sends the caller's
 * screen saw on the decision.
 *
 * ONE TRANSACTION decides and sends it together, asking again who may (an
 * admin, or this intake's lead, never on their own application), whether the
 * term takes writes, that nothing final has been sent, that the screen is not
 * out of date (`seen`), that an interview still open is not yet marked as met
 * and is changed to something new, that the time is still to come and that
 * the Interview email has been tested for this intake. It never waits in
 * Ready to send. The email goes after the commit, once, behind a claimed
 * marker.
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
  const parsed = parseInterviewInvite(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-decide-interview:${user.uid}:${clientIp(req)}`, 60, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await inviteToInterview(db, user, roundId, programmeId, parsed.value);
    // A press refused because an admin decides it carries the marker, so the screen turns to it at once.
    if (!done.ok) return NextResponse.json({ error: done.error, ...(done.marker ? { marker: done.marker } : {}) }, { status: done.status, headers: NOT_KEPT });
    const delivery = await deliverSentDecision(db, user, roundId, programmeId, parsed.value.uid, done.value);
    return NextResponse.json({ ok: true, emailed: delivery.emailed, why: delivery.why }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] an invitation to interview failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
