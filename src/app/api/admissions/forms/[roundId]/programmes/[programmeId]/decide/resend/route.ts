import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseResend } from "@/lib/applications/intakes/decide/parse";
import { resendDecisionEmail } from "@/lib/applications/intakes/decide/resend";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Send a sent decision's email again, because the first did not go: `{ uid }`.
 * It rebuilds the email from what the send stored and sends it through the
 * same claim as the first try, so two presses send once, and it is refused
 * when the email went already.
 *
 * What it writes (`resendDecisionEmail` says why): always the email's own
 * marker. For a place whose first email told the person nothing, the days it
 * now goes with and its kept copy on the send's entry, and the same day to
 * reply by and promised day on the person's `result`; for a place whose email
 * may have reached them, a new kept copy only when today's words differ.
 * Nothing else of the decision or the application.
 *
 * In order: a view-as session is refused; the session (401); the ids; the body
 * (400); a throttle; then a transaction that asks again who may (a decider of
 * this intake, never the applicant: "Not found" for anybody else; a second
 * place, an admin alone), whether the term takes writes, and for a place
 * whether the person has answered it.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseResend(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-decide-resend:${user.uid}:${clientIp(req)}`, 60, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await resendDecisionEmail(db, user, roundId, programmeId, parsed.value.uid);
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, emailed: done.value.emailed, why: done.value.why }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] a resend failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
