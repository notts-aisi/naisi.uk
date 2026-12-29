import { NextResponse } from "next/server";
import { sendFreeAskTest } from "@/lib/applications/intakes/whenFree/ask";
import { prepareFreeAskTest, recordFreeAskTest } from "@/lib/applications/intakes/whenFree/askTestRecord";
import { ASK_REFUSAL } from "@/lib/applications/intakes/whenFree/words";
import { NOT_DELIVERED_ME, testAddressFor } from "@/lib/applications/intakes/testDestination";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { rateLimit } from "@/lib/rateLimit";

/**
 * Send the caller "Ask N people"'s email as a test, and record that they did.
 *
 *   POST - no body is read. The test goes to the address on the CALLER'S
 *          session and nowhere else, its subject marked as a test: both
 *          versions, with times on file and without, one email each, and it
 *          is recorded only when both went.
 *
 * It is what lets "Ask N people" go for this intake: the press is refused
 * until a test of the email as it is worded now is on record
 * (`intakeSettings.emailTests["free-confirm"]`), and the record goes stale the
 * moment a sentence of the email changes.
 *
 * In order: a view-as session is refused (the address would be the
 * member's); the session (401); who may, decided before anything is sent
 * (404, the one answer for no term, no intake and anybody who is not an admin
 * or that intake's lead). Only when it was delivered is it recorded, in a
 * transaction that asks again who may and whether the words are still the
 * ones sent. Nobody but the caller is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!idsOk(roundId, programmeId)) return notFound();
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const hit = rateLimit(`intake-free-ask-test:${user.uid}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: ASK_REFUSAL.tooMany }, { status: 429 });

  try {
    const prepared = await prepareFreeAskTest(db, user, roundId, programmeId);
    if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: prepared.status });
    const where = testAddressFor("me", user.email, ASK_REFUSAL.noOwnAddress);
    if (!where.ok) return NextResponse.json({ error: where.error }, { status: where.status });
    const sent = await sendFreeAskTest({ to: where.address, courseName: prepared.courseName, byUid: user.uid, termId: roundId, intakeId: programmeId });
    if (!sent.delivered) return NextResponse.json({ error: NOT_DELIVERED_ME }, { status: 409 });
    const recorded = await recordFreeAskTest(db, user, roundId, programmeId, prepared.fingerprint);
    if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status });
    return NextResponse.json({ ok: true, sentTo: where.address, standing: "fresh" });
  } catch (err) {
    console.error("[intake free ask] the test did not go", roundId, programmeId, mailFailureCodes(err));
    return NextResponse.json({ error: ASK_REFUSAL.notTestSent }, { status: 500 });
  }
}
