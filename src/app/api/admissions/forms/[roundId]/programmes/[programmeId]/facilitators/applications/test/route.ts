import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { prepareDecisionTest, recordDecisionTest } from "@/lib/applications/intakes/decide/facilitatorDecisionTest";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { NOT_DELIVERED_ME, testAddressFor } from "@/lib/applications/intakes/testDestination";
import { sendFacilitatorDecisionTest } from "@/lib/courses/facilitating/applicationEmails";
import { decides, readFacilitatorGate } from "@/lib/courses/facilitating/applicationRead";
import * as D from "@/lib/courses/facilitating/decideWords";
import { TOO_MANY } from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { rateLimit } from "@/lib/rateLimit";

/**
 * Send the caller one of the emails a decision on an application to
 * facilitate sends, or the one putting a co-facilitator back sends, as a
 * test, and record that they did: "Send a test to yourself" on the decision
 * panel and on the list of co-facilitators.
 *
 *   POST - `{ email: "yes" | "no" | "co-facilitator" | "put-back" }`:
 *          "You're facilitating …", "Your application to facilitate …", "An
 *          offer for …" or "Your part in …". The test goes to the address on
 *          the CALLER'S session and nowhere else, its subject marked as a
 *          test.
 *
 * It is what lets the email go from this intake: each decision is refused
 * until a test of its email as it is worded now is on record
 * (`intakeSettings.emailTests["facilitator-application-yes"]` and
 * `["facilitator-application-no"]`), and the record goes stale the moment a
 * sentence of the email changes.
 *
 * In order: a view-as session is refused (the address would be the member's);
 * the session (401); who may, read from the term (404, the one answer for no
 * term, no intake, a combined form's programme and anybody who is not an admin
 * or that intake's lead); the body (400); a limit (429); who may again, by the
 * test's own record. Only when the message was delivered is it recorded, in
 * a transaction that asks again who may and whether the words are still the
 * ones sent. Nobody but the caller is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!idsOk(roundId, programmeId)) return notFound();
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const gate = await readFacilitatorGate(db, user, roundId, programmeId);
  if (!gate || !decides(gate.role)) return NextResponse.json({ error: D.NOT_FOUND }, { status: 404 });

  const body = await readJsonBody(req);
  const kind = D.TESTED_EMAIL_KINDS.find((each) => each === body?.email);
  if (!kind) return NextResponse.json({ error: D.SAY_WHICH_EMAIL }, { status: 400 });

  const hit = rateLimit(`intake-facilitator-decision-test:${user.uid}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: TOO_MANY }, { status: 429 });

  try {
    const prepared = await prepareDecisionTest(db, user, roundId, programmeId, kind);
    if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: prepared.status });
    const where = testAddressFor("me", user.email, "Your account has no email address to send a test to.");
    if (!where.ok) return NextResponse.json({ error: where.error }, { status: where.status });
    const delivered = await sendFacilitatorDecisionTest({ kind, to: where.address, byUid: user.uid, termId: roundId, intakeId: programmeId, courseName: prepared.courseName });
    if (!delivered) return NextResponse.json({ error: NOT_DELIVERED_ME }, { status: 409 });
    const recorded = await recordDecisionTest(db, user, roundId, programmeId, kind, prepared.fingerprint);
    if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status });
    return NextResponse.json({ ok: true, sentTo: where.address, said: D.testWent(kind, where.address) });
  } catch (err) {
    console.error("[facilitator decision] the test did not go", roundId, programmeId, mailFailureCodes(err));
    return NextResponse.json({ error: D.TEST_NOT_SENT }, { status: 500 });
  }
}
