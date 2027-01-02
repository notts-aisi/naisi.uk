import "server-only";
import FacilitatorDecisionEmail from "@/emails/FacilitatorDecisionEmail";
import { handoverAfter } from "@/lib/applications/decisionDay/emailState";
import { sendEmail } from "@/lib/email/send";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import type { DecisionEmailFate } from "./applicationEmails";
import { answerEmail, putBackEmail, type CoFacilitatorAnswer } from "./coFacilitatorWords";

/**
 * THE CO-FACILITATOR'S OWN TWO EMAILS, each to that one person at their
 * account's address and to nobody else. The words are
 * `./coFacilitatorWords.ts`'s, the owner's exactly; they are drawn by
 * `src/emails/FacilitatorDecisionEmail.tsx` (paragraphs, signed NAISI, no
 * button).
 *
 *  - The confirmation of their answer to an offer to co-facilitate ("You’re
 *    co-facilitating {course}" or "Your place on {course}"): sent once, by
 *    their own answer (`./coFacilitatorAnswer.ts`), after the answer is
 *    written. The page says the same sentence from the record, so an email
 *    that did not go loses them nothing.
 *  - "Your part in {course}": sent ALWAYS when an admin or the course's lead
 *    puts a co-facilitator back to a participant
 *    (`./coFacilitatorPutBack.ts`), with the sender's own words as a paragraph
 *    when there are some; it goes only once its test to yourself is on record
 *    for the intake, as every email of an intake does.
 *
 * TRANSACTIONAL: each is about the person's own place and consults no
 * notification preference (`tests/notification-classification.test.mjs`). A
 * uid is logged, never an address. Neither throws.
 */

/** The confirmation of their own answer. Whether it went. */
export async function sendCoFacilitatorAnswerEmail(input: {
  answer: CoFacilitatorAnswer;
  to: string;
  firstName: string;
  courseName: string;
  /** The person themselves, whose own press sends it. */
  byUid: string;
  runId: string;
}): Promise<boolean> {
  try {
    const email = answerEmail(input.answer, { firstName: input.firstName, courseName: input.courseName });
    const result = await sendEmail({
      to: input.to,
      subject: email.subject,
      react: FacilitatorDecisionEmail({ email }),
      kind: "course-co-facilitator-answer",
      actorUid: input.byUid,
      referenceId: input.runId,
    });
    return result.delivered.length > 0;
  } catch (err) {
    console.error("[co-facilitator] the answer's email did not go", input.runId, mailFailureCodes(err));
    return false;
  }
}

/** "Your part in {course}", to the one person put back. What became of it: it went, it did not, or nobody can say. */
export async function sendPutBackEmail(input: {
  to: string;
  firstName: string;
  courseName: string;
  group: string;
  note: string;
  byUid: string;
  runId: string;
}): Promise<DecisionEmailFate> {
  let mailing = false;
  try {
    const email = putBackEmail({ firstName: input.firstName, courseName: input.courseName, group: input.group, note: input.note });
    const react = FacilitatorDecisionEmail({ email });
    mailing = true;
    const result = await sendEmail({
      to: input.to,
      subject: email.subject,
      react,
      kind: "course-co-facilitator-put-back",
      actorUid: input.byUid,
      referenceId: input.runId,
    });
    return result.delivered.length > 0 ? "went" : "not-sent";
  } catch (err) {
    console.error("[co-facilitator] the put-back email did not go", input.runId, mailFailureCodes(err));
    if (!mailing || handoverAfter(err) === "not-handed-over") return "not-sent";
    return "may-have-gone";
  }
}
