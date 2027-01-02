import "server-only";
import FacilitatorDecisionEmail from "@/emails/FacilitatorDecisionEmail";
import { handoverAfter } from "@/lib/applications/decisionDay/emailState";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { sendEmail } from "@/lib/email/send";
import type { EmailSendKind } from "@/lib/firestore/emailSends";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { facilitatePath } from "./application";
import {
  DECISION_EMAIL,
  DECISION_SAMPLE,
  LINKS_HOME,
  TESTED_EMAIL,
  type DecisionEmail,
  type DecisionEmailKind,
  type DecisionEmailValues,
  type TestedEmailKind,
} from "./decideWords";

/**
 * THE THREE EMAILS A DECISION ON AN APPLICATION TO FACILITATE SENDS, AND THEIR
 * TESTS: "You're facilitating {course}" to somebody made a facilitator, with
 * one button to their own Home; "Your application to facilitate {course}" to
 * somebody told no, with the decider's note as a paragraph when there is one;
 * and "An offer for {course}" to somebody offered a place as a co-facilitator,
 * with the day to answer by and two buttons that both open their own page of
 * the application, where the answer is given. The words are
 * `./decideWords.ts`'s and `./coFacilitatorWords.ts`'s, the owner's exactly;
 * they are drawn by `src/emails/FacilitatorDecisionEmail.tsx`. The test of
 * "Your part in {course}" (putting a co-facilitator back) goes from here too;
 * that email itself goes from `./coFacilitatorEmails.ts`.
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

/** Their own page of their application to facilitate this intake's course, as an address, or "" when the site has none. */
export function offerPageUrl(termId: string, intakeId: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return base ? `${base}${facilitatePath(termId, intakeId)}` : "";
}

/** The page each email's button opens, by its kind: their Home, or for an offer their own page of the application. */
const LINK_OF: Record<DecisionEmailKind, (termId: string, intakeId: string) => string> = {
  yes: () => homeUrl(),
  no: () => homeUrl(),
  "co-facilitator": offerPageUrl,
};

/** The email for a decision, drawn for one person. */
export function decisionEmailFor(kind: DecisionEmailKind, values: DecisionEmailValues): DecisionEmail {
  return DECISION_EMAIL[kind](values);
}

/** What became of the email: it went; it did not; or nobody can say. */
export type DecisionEmailFate = "went" | "not-sent" | "may-have-gone";

/** Send one decision's email to the person it is about. Never throws. */
export async function sendFacilitatorDecisionEmail(input: {
  kind: DecisionEmailKind;
  to: string;
  firstName: string;
  courseName: string;
  note: string;
  /** The day an offer asks them to answer by, as the site says a day; "" for the other decisions. */
  answerBy: string;
  byUid: string;
  runId: string;
  termId: string;
  intakeId: string;
}): Promise<DecisionEmailFate> {
  const link = LINK_OF[input.kind](input.termId, input.intakeId);
  if (LINKS_HOME[input.kind] && !link) return "not-sent";
  let mailing = false;
  try {
    const email = decisionEmailFor(input.kind, {
      firstName: input.firstName,
      courseName: input.courseName,
      note: input.note,
      link,
      answerBy: input.answerBy,
      group: "",
    });
    const react = FacilitatorDecisionEmail({ email });
    mailing = true;
    const result = await sendEmail({
      to: input.to,
      subject: email.subject,
      react,
      // Each kind's log line, written where it is sent; a kind with none fails the typecheck.
      kind: (
        {
          yes: "course-facilitator-application-yes",
          no: "course-facilitator-application-no",
          "co-facilitator": "course-facilitator-application-co-facilitator",
        } satisfies Record<DecisionEmailKind, EmailSendKind>
      )[input.kind],
      actorUid: input.byUid,
      referenceId: input.runId,
    });
    return result.delivered.length > 0 ? "went" : "not-sent";
  } catch (err) {
    console.error("[facilitator decision] the email did not go", input.runId, input.kind, mailFailureCodes(err));
    if (!mailing || handoverAfter(err) === "not-handed-over") return "not-sent";
    return "may-have-gone";
  }
}

/** The page a test's button opens, by its kind (putting a co-facilitator back has no button). */
const TEST_LINK_OF: Record<TestedEmailKind, (termId: string, intakeId: string) => string> = { ...LINK_OF, "put-back": () => "" };

/**
 * The test, to the caller's own address alone, its subject marked as a test,
 * drawn by the same function as the email with the intake's course and a
 * sample first name. Whether it was delivered; the route records the test only
 * then.
 */
export async function sendFacilitatorDecisionTest(input: { kind: TestedEmailKind; to: string; byUid: string; termId: string; intakeId: string; courseName: string }): Promise<boolean> {
  const email = TESTED_EMAIL[input.kind]({
    ...DECISION_SAMPLE,
    courseName: input.courseName,
    link: TEST_LINK_OF[input.kind](input.termId, input.intakeId) || DECISION_SAMPLE.link,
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
