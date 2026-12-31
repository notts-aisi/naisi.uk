import "server-only";
import PlaceByHandEmail from "@/emails/PlaceByHandEmail";
import { handoverAfter } from "@/lib/applications/decisionDay/emailState";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { sendEmail } from "@/lib/email/send";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { invitationPath, type SentInvitationEmail } from "./invitation";
import { INVITATION_SAMPLE, invitationEmail, type InvitationEmailValues } from "./invitationWords";

/**
 * THE INVITATION TO FACILITATE AND ITS REMINDER, AS EMAILS: "Would you
 * facilitate {course} this term?", with one button, "Answer", to the person's
 * own page for the invitation (`invitationPath`, built from the invitation's
 * id). The reminder is the same email, as it went, with one line above it.
 * Their words are `./invitationWords.ts`'s; they are drawn by the shape the
 * emails of giving a place by hand use (`src/emails/PlaceByHandEmail.tsx`:
 * the paragraphs, one button, signed NAISI).
 *
 * TRANSACTIONAL: each is about the person's own invitation and consults no
 * notification preference (`tests/notification-classification.test.mjs`).
 * Each goes to that one person, from "Invite and email {Name}" or from the
 * reminder's "Email {Name}", only once a test of the words for THIS intake is
 * on record (`src/lib/applications/intakes/byHand/invitationTest.ts`). A uid
 * is logged, never an address.
 *
 * What became of a send: it went; it did not (the mail service refused it,
 * was never reached, or stopped before the message); or nobody can say (the
 * mail call threw in any other way, so it may have gone). The caller settles
 * the claim it made by that.
 */

export type MailFate = "went" | "not-sent" | "may-have-gone";

/** The person's page for an invitation, as an address, or "" when the site has no address of its own. */
export function invitationUrl(inviteId: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}${invitationPath(inviteId)}` : "";
}

/** Hand one invitation or reminder to the mail door. Never throws. */
export async function sendInvitationEmail(input: { to: string; message: SentInvitationEmail; byUid: string; runId: string; inviteId: string }): Promise<MailFate> {
  let mailing = false;
  try {
    const react = PlaceByHandEmail({ email: input.message });
    mailing = true;
    const result = await sendEmail({
      to: input.to,
      subject: input.message.subject,
      react,
      kind: "course-facilitator-invitation",
      actorUid: input.byUid,
      referenceId: input.runId,
    });
    return result.delivered.length > 0 ? "went" : "not-sent";
  } catch (err) {
    console.error("[facilitator invitation] the email did not go", input.runId, input.inviteId, mailFailureCodes(err));
    return !mailing || handoverAfter(err) === "not-handed-over" ? "not-sent" : "may-have-gone";
  }
}

/**
 * The test, to the caller's own address alone, its subject marked as a test,
 * drawn by the same function as the email with the intake's course, its weeks
 * and week 1 where they are set, and sample values for the rest. Whether it
 * was delivered; the route records the test only then.
 */
export async function sendInvitationTest(input: {
  to: string;
  byUid: string;
  termId: string;
  intakeId: string;
  values: Pick<InvitationEmailValues, "courseName"> & Partial<Pick<InvitationEmailValues, "weeks" | "from">>;
}): Promise<boolean> {
  const email = invitationEmail({ ...INVITATION_SAMPLE, ...input.values, link: INVITATION_SAMPLE.link });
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
