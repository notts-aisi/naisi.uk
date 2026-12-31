import { NextResponse } from "next/server";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { prepareFacilitatorTest, recordFacilitatorTest } from "@/lib/applications/intakes/byHand/facilitatorTest";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { NOT_DELIVERED_ME, testAddressFor } from "@/lib/applications/intakes/testDestination";
import { sendFacilitatorAddedTest } from "@/lib/courses/facilitating/addEmail";
import * as W from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { rateLimit } from "@/lib/rateLimit";

/**
 * Send the caller the email to somebody added as a facilitator by hand ("You’re
 * a facilitator for …") as a test, and record that they did.
 *
 *   POST - no body. The test goes to the address on the CALLER'S session and
 *          nowhere else, its subject marked as a test.
 *
 * It is what lets the email go from this intake: "Add and email {Name}" and
 * "Ask for their availability" are refused until a test of the email as it is
 * worded now is on record (`intakeSettings.emailTests["facilitator-added"]`),
 * and the record goes stale the moment a sentence of the email changes.
 *
 * In order: a view-as session is refused (the address would be the member's);
 * the session (401); who may, read from the term (404, the one answer for no
 * term, no intake, a combined form's programme and anybody who is not an admin
 * or that intake's lead); a limit (429); who may again, by the test's own
 * record (`prepareFacilitatorTest`). Only when the message was delivered is it
 * recorded, in a transaction that asks again who may and whether the words
 * are still the ones sent. Nobody but the caller is emailed.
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
  const gate = await readAddGate(db, user, roundId, programmeId);
  if (!gate) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404 });

  const hit = rateLimit(`intake-facilitator-test:${user.uid}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  try {
    const prepared = await prepareFacilitatorTest(db, user, roundId, programmeId);
    if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: prepared.status });
    const where = testAddressFor("me", user.email, "Your account has no email address to send a test to.");
    if (!where.ok) return NextResponse.json({ error: where.error }, { status: where.status });
    const delivered = await sendFacilitatorAddedTest({
      to: where.address,
      byUid: user.uid,
      runId: gate.entry.runId ?? "",
      termId: roundId,
      intakeId: programmeId,
      courseName: prepared.courseName,
    });
    if (!delivered) return NextResponse.json({ error: NOT_DELIVERED_ME }, { status: 409 });
    const recorded = await recordFacilitatorTest(db, user, roundId, programmeId, prepared.fingerprint);
    if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status });
    return NextResponse.json({ ok: true, sentTo: where.address, said: W.testWent(where.address), standing: "fresh" });
  } catch (err) {
    console.error("[add a facilitator] the test did not go", roundId, programmeId, mailFailureCodes(err));
    return NextResponse.json({ error: W.TEST_NOT_SENT }, { status: 500 });
  }
}
