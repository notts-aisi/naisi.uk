import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseSendOne } from "@/lib/applications/intakes/decide/parse";
import { deliverSentDecision, sendDecision } from "@/lib/applications/intakes/decide/sendOne";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Send one decided application: `{ uid, message, confirmOverPlaces?, offerNow?, groupId? }`,
 * where `message` is the admin's own words and is only read for a second
 * place. `offerNow: true` is "Offer and send now" on one application: a place
 * decided and sent in the same transaction, where a place could be chosen, with
 * every check below asked of it as of any send.
 *
 * ONE TRANSACTION writes the decision's stamp and the person's own `result`
 * together (and, for an accept, hands them onto the intake's run), asking
 * again who may, whether the term takes writes, whether the decision is
 * waiting, whether that kind's email has been tested for this intake, and
 * whether it is a second place (an admin's alone, with their message). An
 * acceptance that would take the places held past the number set on the
 * intake is not sent: the answer is a 409 whose sentence is the question and
 * whose `overPlaces` carries the two numbers, and the same send goes when it
 * is made again with `confirmOverPlaces: true`. The email goes AFTER the
 * commit, once, behind a claimed marker. A decline sends nobody anything.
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
  const parsed = parseSendOne(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-decide-send:${user.uid}:${clientIp(req)}`, 120, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const sent = await sendDecision(db, user, roundId, programmeId, parsed.value.uid, {
      message: parsed.value.message,
      confirmOverPlaces: parsed.value.confirmOverPlaces,
      offerNow: parsed.value.offerNow,
      groupId: parsed.value.groupId,
    });
    if (!sent.ok) {
      // The places question carries its two numbers; a press an admin decides alone carries the marker.
      return NextResponse.json(
        { error: sent.error, ...(sent.overPlaces ? { overPlaces: sent.overPlaces } : {}), ...(sent.marker ? { marker: sent.marker } : {}) },
        { status: sent.status, headers: NOT_KEPT },
      );
    }
    const delivery = await deliverSentDecision(db, user, roundId, programmeId, parsed.value.uid, sent.value);
    return NextResponse.json({ ok: true, emailed: delivery.emailed, why: delivery.why, ...(sent.value.accountStillWaiting ? { accountStillWaiting: true } : {}) }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] a send failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
