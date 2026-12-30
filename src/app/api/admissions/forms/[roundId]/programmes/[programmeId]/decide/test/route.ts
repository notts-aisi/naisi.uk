import { NextResponse } from "next/server";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { parseTestKind, parseTestWhere } from "@/lib/applications/intakes/decide/parse";
import { prepareOutcomeTest, recordOutcomeTest } from "@/lib/applications/intakes/decide/outcomeRecord";
import {
  OUTCOME_EMAIL_KINDS,
  OUTCOME_SAMPLE,
  OUTCOME_SAMPLE_MOVED,
  OUTCOME_SAMPLE_WITH_GROUP,
  WITHDRAWN_SAMPLE,
  withdrawnMessageTemplate,
  type OutcomeEmailKind,
} from "@/lib/applications/intakes/decide/words";
import { sendIntakeOutcomeTest } from "@/lib/email/intakeOutcome";
import { NOT_DELIVERED_ME, NOT_DELIVERED_SHARED, testAddressFor } from "@/lib/applications/intakes/testDestination";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Send the caller one of an intake's outcome emails as a test, and record that
 * they did.
 *
 *   POST - `{ kind, to? }`: `to` is the word `me` (the default) or `shared`, never an address; one of "accept", "lets-talk", "interview",
 *          "another-course", "invitation", "waiting-list", "not-this-time", "reversal", "second-place", "withdrawn". The body
 *          is checked before any document is read, so a request that says
 *          nothing is a 400 for every session and sends nothing.
 *
 * It is what lets a kind be sent for this intake: a send of a kind with no test
 * on record for the words as they are now is refused
 * (`outcomeTestIsCurrent`), and the record goes stale the moment a sentence of
 * the email changes.
 *
 * In order: a view-as session is refused (the address would be the member's);
 * the session (401); the body (400); who may, decided before anything is sent
 * (404, the one answer for no term, no intake and anybody who is not an admin or that intake's lead). The email goes to the address on the
 * CALLER'S session and nowhere else, its subject marked as a test, drawn with
 * made-up sentences where a person's own words would go (a withdrawal's, the
 * approved words its message box starts from). The Interview kind and the
 * Accepted kind are two such emails each, their two forms, and are recorded
 * only when both went. Only when it was
 * delivered is it recorded, in a transaction that asks again who may and
 * whether the wording is still the one that was sent. Nobody but the caller is
 * emailed.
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

  const body = await readJsonBody(req);
  const parsed = parseTestKind(body, OUTCOME_EMAIL_KINDS);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const kind = parsed.value as OutcomeEmailKind;
  // Where it goes is one of two words, never an address: anything else is a 400 before anything is read.
  const to = parseTestWhere(body);
  if (!to.ok) return NextResponse.json({ error: to.error }, { status: 400 });

  const hit = rateLimit(`intake-outcome-test:${user.uid}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429 });

  try {
    const prepared = await prepareOutcomeTest(db, user, roundId, programmeId, kind);
    if (!prepared.ok) return NextResponse.json({ error: prepared.error }, { status: prepared.status });
    const where = testAddressFor(to.value, user.email, "Your account has no email address to send a test to.");
    if (!where.ok) return NextResponse.json({ error: where.error }, { status: where.status });

    // The Interview email has two forms, and its test sends both (in person; remote at a new time), so whichever form an
    // invitation then takes has reached the tester; so has the Accepted email (before the groups are made; naming a
    // group). Every other kind is one email. Recorded only when every one went.
    const samples = kind === "interview" ? [OUTCOME_SAMPLE, OUTCOME_SAMPLE_MOVED] : kind === "accept" ? [OUTCOME_SAMPLE, OUTCOME_SAMPLE_WITH_GROUP] : [OUTCOME_SAMPLE];
    for (const sample of samples) {
      const sent = await sendIntakeOutcomeTest({
        kind,
        to: where.address,
        byUid: user.uid,
        termId: roundId,
        intakeId: programmeId,
        course: prepared.course,
        term: prepared.term,
        // A withdrawal's test carries the approved words its message box starts from, with made-up days and name.
        message: kind === "withdrawn" ? withdrawnMessageTemplate({ ...WITHDRAWN_SAMPLE, course: prepared.course }) : sample.message,
        bookingLink: sample.bookingLink,
        otherCourse: sample.otherCourse,
        firstName: sample.firstName,
        meeting: sample.meeting,
        senderName: sample.senderName,
        moved: sample.moved,
        offer: sample.offer,
        wording: prepared.settings.outcomeWording[kind] ?? null,
      });
      if (sent.delivered.length === 0) {
        return NextResponse.json({ error: to.value === "shared" ? NOT_DELIVERED_SHARED : NOT_DELIVERED_ME }, { status: 409 });
      }
    }
    const recorded = await recordOutcomeTest(db, user, roundId, programmeId, kind, prepared.fingerprint, to.value);
    if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status });
    return NextResponse.json({ ok: true, sentTo: where.address, to: to.value, standing: "fresh" });
  } catch (err) {
    console.error("[intake-decide] the outcome test did not go", roundId, programmeId, kind, mailFailureCodes(err));
    return NextResponse.json({ error: "Could not send the test. Try again." }, { status: 500 });
  }
}
