import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { giverFirstName, sendByHandTest } from "@/lib/applications/intakes/byHand/email";
import { BY_HAND_EMAILS } from "@/lib/applications/intakes/byHand/emailTest";
import { prepareByHandTest, recordByHandTest } from "@/lib/applications/intakes/byHand/emailTestRecord";
import * as W from "@/lib/applications/intakes/byHand/words";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { NOT_DELIVERED_ME, testAddressFor } from "@/lib/applications/intakes/testDestination";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { rateLimit } from "@/lib/rateLimit";

/**
 * Send the caller one of the two emails of giving a place by hand as a test,
 * and record that they did.
 *
 *   POST - `{ kind: "added" | "join-link" }`: "You have a place on …" (two
 *          emails, its two forms) or "Join NAISI". The test goes to the
 *          address on the CALLER'S session and nowhere else, its subject
 *          marked as a test.
 *
 * It is what lets the email go from this intake: "Add and email" and "Send
 * them a link" are refused until a test of the email as it is worded now is on
 * record (`intakeSettings.emailTests["added-by-hand"]` or `["join-link"]`),
 * and the record goes stale the moment a sentence of the email changes.
 *
 * In order: a view-as session is refused (the address would be the
 * member's); the session (401); who may, read from the term before the body,
 * as the dialog's other routes ask it (404, the one answer for no term, no
 * intake, a combined form's programme and anybody who is not an admin or that
 * intake's lead); the body (400); who may again, by the test's own record
 * (`prepareByHandTest`). Only when every message
 * was delivered is it recorded, in a transaction that asks again who may and
 * whether the words are still the ones sent. Nobody but the caller is emailed.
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
  if (!(await readAddGate(db, user, roundId, programmeId))) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404 });

  const body = await readJsonBody(req);
  const kind = BY_HAND_EMAILS.find((each) => each === body?.kind);
  if (!kind) return NextResponse.json({ error: W.SAY_WHICH_TEST }, { status: 400 });

  const hit = rateLimit(`intake-add-by-hand-test:${user.uid}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  try {
    const prepared = await prepareByHandTest(db, user, roundId, programmeId, kind);
    if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: prepared.status });
    const where = testAddressFor("me", user.email, "Your account has no email address to send a test to.");
    if (!where.ok) return NextResponse.json({ error: where.error }, { status: where.status });
    const who = await giverFirstName(db, user);
    const delivered = await sendByHandTest({
      which: kind,
      to: where.address,
      byUid: user.uid,
      termId: roundId,
      intakeId: programmeId,
      courseName: prepared.courseName,
      term: prepared.term,
      who,
    });
    if (!delivered) return NextResponse.json({ error: NOT_DELIVERED_ME }, { status: 409 });
    const recorded = await recordByHandTest(db, user, roundId, programmeId, kind, prepared.fingerprint);
    if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status });
    return NextResponse.json({ ok: true, sentTo: where.address, said: W.testWent(kind, where.address), standing: "fresh" });
  } catch (err) {
    console.error("[add by hand] the test did not go", roundId, programmeId, kind, mailFailureCodes(err));
    return NextResponse.json({ error: W.TEST_NOT_SENT }, { status: 500 });
  }
}
