import { NextResponse } from "next/server";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { prepareConfirmationTest, recordConfirmationTest } from "@/lib/applications/intakes/confirmationRecord";
import { sendIntakeConfirmationTest } from "@/lib/email/intakeConfirmation";
import { NOT_DELIVERED_ME, NOT_DELIVERED_SHARED, parseTestTo, testAddressFor } from "@/lib/applications/intakes/testDestination";
import { rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Send the caller the confirmation email of one intake as a test, and record
 * that they did.
 *
 *   POST - `{ kind: "confirmation", to? }`: which email to test, and where it goes: the word `me` (the default) or
 *          `shared` (the society's shared inbox), never an address. The body is checked before any
 *          document is read, as the combined form's own test route does, so a request that says
 *          nothing is a 400 for every session and sends nothing.
 *
 * It is the one thing that lets an intake open: the switch refuses until a
 * test of the email AS IT IS WORDED NOW is on record
 * (`confirmationTestIsCurrent`), and the record goes stale the moment a
 * sentence of the email changes.
 *
 * In order: a view-as session is refused (the session would be the member's,
 * and the address the test goes to would be theirs); the session (401); who
 * may, decided before anything is sent (403): an admin or that intake's lead,
 * not a reviewer, not the lead of another intake, not a member. The email goes
 * to the address on the CALLER'S session and nowhere else, its subject marked
 * as a test. Only when it was delivered is it recorded, in a transaction that
 * asks again who may and whether the wording is still the one that was sent.
 * Nobody but the caller is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const body = (await readJsonBody(req)) as { kind?: unknown; to?: unknown } | null;
  if (!body || body.kind !== "confirmation") {
    return NextResponse.json({ error: "Say which email to test." }, { status: 400 });
  }
  // Where it goes is one of two words, never an address: anything else is a 400 before anything is read.
  const to = parseTestTo(body.to);
  if (!to.ok) return NextResponse.json({ error: to.error }, { status: 400 });

  const hit = rateLimit(`intake-confirmation-test:${user.uid}`, 10, 10 * 60 * 1000);
  if (!hit.ok) {
    return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429 });
  }

  try {
    const prepared = await prepareConfirmationTest(db, user, roundId, programmeId);
    if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: prepared.status });
    const where = testAddressFor(to.value, user.email, "Your account has no email address to send a test to.");
    if (!where.ok) return NextResponse.json({ error: where.error }, { status: where.status });

    const sent = await sendIntakeConfirmationTest({
      to: where.address,
      byUid: user.uid,
      termId: roundId,
      intakeId: programmeId,
      course: prepared.course,
      term: prepared.term,
      wording: prepared.settings.outcomeWording.confirmation ?? null,
    });
    if (sent.delivered.length === 0) {
      return NextResponse.json(
        { error: to.value === "shared" ? NOT_DELIVERED_SHARED : NOT_DELIVERED_ME },
        { status: 409 },
      );
    }
    const recorded = await recordConfirmationTest(db, user, roundId, programmeId, prepared.fingerprint, to.value);
    if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status });
    return NextResponse.json({ ok: true, sentTo: where.address, to: to.value, standing: "fresh" });
  } catch (err) {
    console.error("[intake] the confirmation test did not go", roundId, programmeId, mailFailureCodes(err));
    return NextResponse.json({ error: "Could not send the test. Try again." }, { status: 500 });
  }
}
