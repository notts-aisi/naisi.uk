import "server-only";
import FacilitatorDecisionEmail from "@/emails/FacilitatorDecisionEmail";
import { handoverAfter } from "@/lib/applications/decisionDay/emailState";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { sendEmail } from "@/lib/email/send";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { DECISION_SAMPLE, facilitatorNoEmail, facilitatorYesEmail, type DecisionEmail, type DecisionEmailKind } from "./decideWords";

/**
 * THE TWO EMAILS A DECISION ON AN APPLICATION TO FACILITATE SENDS, AND THEIR
 * TESTS: "You're facilitating {course}" to somebody made a facilitator, with
 * one button to their own Home, and "Your application to facilitate
 * {course}" to somebody told no, with the decider's note as a paragraph when
 * there is one. The words are `./decideWords.ts`'s, the owner's exactly; they
 * are drawn by `src/emails/FacilitatorDecisionEmail.tsx`.
 *
 * TRANSACTIONAL: each is about the person's own application and consults no
 * notification preference (`tests/notification-classification.test.mjs`).
 * Each goes once, to that one person, from the press that wrote the decision
 * (`./applicationDecide.ts`): the decision written once is its claim, so a
 * second press finds it decided and sends nothing. It goes only once a test
 * of its words for THIS intake is on record
 * (`src/lib/applications/intakes/decide/facilitatorDecisionTest.ts`). A uid is
 * logged, never an address.
 */

/** Their own Home on this site, as an address, or "" when the site has no address of its own. */
export function homeUrl(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}/dashboard` : "";
}

/** The email for a decision, drawn for one person. */
export function decisionEmailFor(kind: DecisionEmailKind, values: { firstName: string; courseName: string; note: string; link: string }): DecisionEmail {
  return kind === "yes" ? facilitatorYesEmail(values) : facilitatorNoEmail(values);
}

const SEND_KIND: Record<DecisionEmailKind, "course-facilitator-application-yes" | "course-facilitator-application-no"> = {
  yes: "course-facilitator-application-yes",
  no: "course-facilitator-application-no",
};

/** What became of the email: it went; it did not; or nobody can say. */
export type DecisionEmailFate = "went" | "not-sent" | "may-have-gone";

/** Send one decision's email to the person it is about. Never throws. */
export async function sendFacilitatorDecisionEmail(input: {
  kind: DecisionEmailKind;
  to: string;
  firstName: string;
  courseName: string;
  note: string;
  byUid: string;
  runId: string;
  uid: string;
}): Promise<DecisionEmailFate> {
  const link = homeUrl();
  if (input.kind === "yes" && !link) return "not-sent";
  let mailing = false;
  try {
    const email = decisionEmailFor(input.kind, { firstName: input.firstName, courseName: input.courseName, note: input.note, link });
    const react = FacilitatorDecisionEmail({ email });
    mailing = true;
    const result = await sendEmail({
      to: input.to,
      subject: email.subject,
      react,
      kind: SEND_KIND[input.kind],
      actorUid: input.byUid,
      referenceId: input.runId,
    });
    return result.delivered.length > 0 ? "went" : "not-sent";
  } catch (err) {
    console.error("[facilitator decision] the email did not go", input.runId, input.uid, mailFailureCodes(err));
    if (!mailing || handoverAfter(err) === "not-handed-over") return "not-sent";
    return "may-have-gone";
  }
}

/**
 * The test, to the caller's own address alone, its subject marked as a test,
 * drawn by the same function as the email with the intake's course and a
 * sample first name. Whether it was delivered; the route records the test only
 * then.
 */
export async function sendFacilitatorDecisionTest(input: { kind: DecisionEmailKind; to: string; byUid: string; termId: string; intakeId: string; courseName: string }): Promise<boolean> {
  const email = decisionEmailFor(input.kind, {
    firstName: DECISION_SAMPLE.firstName,
    courseName: input.courseName,
    note: DECISION_SAMPLE.note,
    link: homeUrl() || DECISION_SAMPLE.link,
  });
  const subject = `${TEST_SUBJECT_MARK}${email.subject}`;
  const result = await sendEmail({
    to: input.to,
    subject,
    react: FacilitatorDecisionEmail({ email: { ...email, subject } }),
    kind: "application-test",
    actorUid: input.byUid,
    referenceId: `${input.termId}__${input.intakeId}`,
  });
  return result.delivered.length > 0;
}
