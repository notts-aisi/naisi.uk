import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import PlaceByHandEmail from "@/emails/PlaceByHandEmail";
import type { AvailabilityRecord } from "@/lib/applications/availability/model";
import { handoverAfter } from "@/lib/applications/decisionDay/emailState";
import { freeConfirmPath } from "@/lib/applications/intakes/apply/placing";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { sendEmail } from "@/lib/email/send";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import type { FacilitatorStanding } from "./standing";
import { claimAvailabilityAsk, releaseAvailabilityAsk } from "./standingStore";
import { ADDED_SAMPLE, facilitatorAddedEmail, greetedFirstNameOf } from "./words";

/**
 * THE EMAIL TO SOMEBODY ADDED AS A FACILITATOR BY HAND: "You’re a facilitator
 * for {course}", asking when they are free and which campuses they can get
 * to, with one button to their own page for it
 * (`/applications/<term>/<course>/free`, which opens to them while their
 * standing holds). Its words are `./words.ts`'s; it is drawn by the shape the
 * emails of giving a place by hand use (`src/emails/PlaceByHandEmail.tsx`: the
 * paragraphs, one button, signed NAISI).
 *
 * TRANSACTIONAL: it is about the person's own standing and consults no
 * notification preference (`tests/notification-classification.test.mjs`). It
 * goes from "Add and email {Name}" and from "Ask for their availability",
 * each to that one person, only once a test of its words for THIS intake is
 * on record, by whoever sent it
 * (`src/lib/applications/intakes/byHand/facilitatorTest.ts`), and only while
 * their availability is needed. An account with no address is never claimed
 * and never emailed (`no-address`).
 *
 * CLAIMED, THEN SENT, THEN SETTLED: the standing's `availabilityAskedAt` and
 * `availabilityAsks` are written in the claim (`claimAvailabilityAsk`), so two
 * presses send one email and a second ask on the same London day is refused.
 * An email that did not go (the mail service refused it, was never reached,
 * or stopped before the message) takes the claim back; one whose mail call
 * threw in any other way may have gone, so the claim stays and it is not sent
 * again that day. A uid is logged, never an address.
 */

/**
 * What became of the email: it went; it did not; nobody can say; their account
 * holds no address, so it never can (nothing claimed); or the claim refused
 * it, with why.
 */
export type AskFate =
  | { kind: "went" }
  | { kind: "not-sent" }
  | { kind: "may-have-gone" }
  | { kind: "no-address" }
  | { kind: "refused"; error: string };

/** The page they give their week on, as an address, or "" when the site has no address of its own. */
export function freePageUrl(termId: string, intakeId: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}${freeConfirmPath(termId, intakeId)}` : "";
}

/**
 * Ask one person when they are free: their address and first name from their
 * account, the claim (`check` refuses with a sentence, or null goes on), the
 * email, then settled. Never throws.
 */
export async function sendAvailabilityAsk(
  db: Firestore,
  input: { runId: string; termId: string; intakeId: string; uid: string; courseName: string; byUid: string },
  now: Date,
  check: (standing: FacilitatorStanding | null, record: AvailabilityRecord | null) => string | null,
): Promise<AskFate> {
  const link = freePageUrl(input.termId, input.intakeId);
  if (!link) return { kind: "not-sent" };
  let claimedAt: Date | null = null;
  let previous: { at: Date | null; asks: number } = { at: null, asks: 0 };
  let mailing = false;
  try {
    const account = await db.collection("users").doc(input.uid).get();
    const data: Record<string, unknown> = account.exists ? (account.data() ?? {}) : {};
    const to = typeof data.email === "string" ? data.email.trim() : "";
    if (!to) return { kind: "no-address" };
    const claim = await claimAvailabilityAsk(db, input.runId, input.uid, now, check);
    if (!claim.ok) return { kind: "refused", error: claim.refusal };
    claimedAt = claim.claimedAt;
    previous = claim.previous;
    const email = facilitatorAddedEmail({ firstName: greetedFirstNameOf(data), courseName: input.courseName, link });
    const react = PlaceByHandEmail({ email });
    mailing = true;
    const result = await sendEmail({
      to,
      subject: email.subject,
      react,
      kind: "course-facilitator-added",
      actorUid: input.byUid,
      referenceId: input.runId,
    });
    if (result.delivered.length === 0) {
      await releaseAvailabilityAsk(db, input.runId, input.uid, claimedAt, previous);
      return { kind: "not-sent" };
    }
    return { kind: "went" };
  } catch (err) {
    console.error("[facilitator added] the email did not go", input.runId, input.uid, mailFailureCodes(err));
    if (claimedAt === null) return { kind: "not-sent" };
    if (!mailing || handoverAfter(err) === "not-handed-over") {
      await releaseAvailabilityAsk(db, input.runId, input.uid, claimedAt, previous).catch((releaseErr) =>
        console.error("[facilitator added] the claim could not be taken back", input.runId, input.uid, releaseErr),
      );
      return { kind: "not-sent" };
    }
    return { kind: "may-have-gone" };
  }
}

/**
 * The test, to the caller's own address alone, its subject marked as a test,
 * drawn by the same function as the email with the intake's course and a
 * sample first name. Whether it was delivered; the route records the test only
 * then.
 */
export async function sendFacilitatorAddedTest(input: { to: string; byUid: string; runId: string; termId: string; intakeId: string; courseName: string }): Promise<boolean> {
  const email = facilitatorAddedEmail({
    firstName: ADDED_SAMPLE.firstName,
    courseName: input.courseName,
    link: freePageUrl(input.termId, input.intakeId) || ADDED_SAMPLE.link,
  });
  const subject = `${TEST_SUBJECT_MARK}${email.subject}`;
  const result = await sendEmail({
    to: input.to,
    subject,
    react: PlaceByHandEmail({ email: { ...email, subject } }),
    kind: "application-test",
    actorUid: input.byUid,
    referenceId: `${input.termId}__${input.intakeId}`,
  });
  return result.delivered.length > 0;
}
