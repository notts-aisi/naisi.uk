import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseRemind } from "@/lib/applications/intakes/decide/parse";
import { remindOffer } from "@/lib/applications/intakes/decide/remind";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Remind one person of the offer they have not answered: `{ uid }`. It sends
 * them the offer again with its days unchanged and one line above it, at most
 * three times for one offer, through a claim on the offer's chase record, so
 * two presses send one email (`remindOffer` says how).
 *
 * What it writes: the chase record (`courseNudges/offerremind__…`: the claim,
 * then the count, who and when once the email went). Nothing of the decision
 * or the application.
 *
 * In order: a view-as session is refused; the session (401); the ids; the body
 * (400); a throttle; then a transaction that asks again who may (an admin or
 * the intake's lead, never on their own application: "Not found" for anybody
 * else), whether the term takes writes, whether the offer still waits for
 * their answer, the Accepted email's test, the day their group was promised
 * by, and the cap.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseRemind(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-chase-remind:${user.uid}:${clientIp(req)}`, 60, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await remindOffer(db, user, roundId, programmeId, parsed.value.uid);
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, emailed: done.value.emailed, why: done.value.why, reminders: done.value.reminders }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-chase] a reminder failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
