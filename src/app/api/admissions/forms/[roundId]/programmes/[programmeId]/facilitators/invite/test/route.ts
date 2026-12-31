import { NextResponse } from "next/server";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { prepareInvitationTest, recordInvitationTest } from "@/lib/applications/intakes/byHand/invitationTest";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { NOT_DELIVERED_ME, testAddressFor } from "@/lib/applications/intakes/testDestination";
import { dayLabel, sessionWeeksOf } from "@/lib/courses/facilitating/invitation";
import { sendInvitationTest } from "@/lib/courses/facilitating/invitationEmail";
import * as I from "@/lib/courses/facilitating/invitationWords";
import * as W from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { rateLimit } from "@/lib/rateLimit";

/**
 * Send the caller the invitation to facilitate ("Would you facilitate … this
 * term?") as a test, and record that they did.
 *
 *   POST - no body. The test goes to the address on the CALLER'S session and
 *          nowhere else, its subject marked as a test.
 *
 * It is what lets the invitation, and its reminder, go from this intake:
 * "Invite and email {Name}" and a reminder's "Email {Name}" are refused until
 * a test of the words as they are now is on record
 * (`intakeSettings.emailTests["facilitator-invitation"]`, whose fingerprint
 * takes the reminder's line too), and the record goes stale the moment a
 * sentence of either changes.
 *
 * In order: a view-as session is refused (the address would be the member's);
 * the session (401); who may, read from the term (404, the one answer for no
 * term, no intake, a combined form's programme and anybody who is not an admin
 * or that intake's lead); a limit (429); who may again, by the test's own
 * record (`prepareInvitationTest`). Only when the message was delivered is it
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

  const hit = rateLimit(`intake-facilitator-invite-test:${user.uid}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  try {
    const prepared = await prepareInvitationTest(db, user, roundId, programmeId);
    if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: prepared.status });
    const where = testAddressFor("me", user.email, "Your account has no email address to send a test to.");
    if (!where.ok) return NextResponse.json({ error: where.error }, { status: where.status });
    // The course's own weeks and week 1 where they are set; the sample's where they are not.
    const runSnap = prepared.runId ? await db.collection("courseRuns").doc(prepared.runId).get() : null;
    const weeks = runSnap?.exists ? sessionWeeksOf(normalizeCourseRun(runSnap.id, runSnap.data() ?? {}).weekPlan) : 0;
    const from = dayLabel(prepared.week1);
    const delivered = await sendInvitationTest({
      to: where.address,
      byUid: user.uid,
      termId: roundId,
      intakeId: programmeId,
      values: { courseName: prepared.courseName, ...(weeks > 0 ? { weeks } : {}), ...(from ? { from } : {}) },
    });
    if (!delivered) return NextResponse.json({ error: NOT_DELIVERED_ME }, { status: 409 });
    const recorded = await recordInvitationTest(db, user, roundId, programmeId, prepared.fingerprint);
    if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status });
    return NextResponse.json({ ok: true, sentTo: where.address, said: I.testWent(where.address) });
  } catch (err) {
    console.error("[invite to facilitate] the test did not go", roundId, programmeId, mailFailureCodes(err));
    return NextResponse.json({ error: W.TEST_NOT_SENT }, { status: 500 });
  }
}
