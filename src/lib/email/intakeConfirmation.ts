import "server-only";
import { sendEmail } from "@/lib/email/send";
import ApplicationReceivedEmail from "@/emails/ApplicationReceivedEmail";
import {
  TEST_SUBJECT_MARK,
  confirmationLines,
  type ConfirmationValues,
} from "@/lib/applications/intakes/confirmationWords";
import type { EmailWording } from "@/lib/applications/model";

/**
 * THE CONFIRMATION EMAIL OF AN INTAKE, and the two ways it is sent: to an
 * applicant when they send an application, and as a test to a decider's own
 * address (`sendIntakeConfirmationTest`). Both draw the same email from the
 * same words (`confirmationLines`), so a test is exactly what an applicant
 * would get, down to the subject, apart from the mark on it.
 *
 * TRANSACTIONAL: it answers the applicant's own send, and consults no
 * notification preference (`tests/notification-classification.test.mjs`).
 */

/** The absolute address of one application's page, or "" when the site has no address of its own. */
export function intakeApplicationUrl(termId: string, intakeId: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  if (!base) return "";
  return `${base}/applications/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`;
}

/**
 * The receipt always carries its link, so one that cannot be given a link is
 * not sent at all and says so, rather than going without it unnoticed: the
 * send route logs the refusal and the application stays sent, and the test
 * route tells the decider it could not be sent. Every backend sets
 * `NEXT_PUBLIC_APP_URL`.
 */
export const NO_SITE_ADDRESS = "The site's own address is not set, so the confirmation email cannot carry its link and was not sent.";

type Args = {
  to: string;
  termId: string;
  intakeId: string;
  course: string;
  term: string;
  wording: Pick<EmailWording, "subject" | "body"> | null;
  actorUid?: string;
};

/** The one email, to the one address the caller names. Never to anybody else. */
export async function sendIntakeConfirmation(args: Args) {
  const values: ConfirmationValues = {
    course: args.course,
    term: args.term,
    applicationUrl: intakeApplicationUrl(args.termId, args.intakeId),
  };
  if (!values.applicationUrl) throw new Error(NO_SITE_ADDRESS);
  const lines = confirmationLines(values, args.wording);
  return sendEmail({
    to: args.to,
    subject: lines.subject,
    react: ApplicationReceivedEmail({ lines, applicationUrl: values.applicationUrl }),
    kind: "application",
    actorUid: args.actorUid,
    referenceId: `${args.termId}__${args.intakeId}`,
  });
}

/** The same email, its subject marked as a test, for a decider to send to their own address. */
export async function sendIntakeConfirmationTest(args: Args & { byUid: string }) {
  const values: ConfirmationValues = {
    course: args.course,
    term: args.term,
    applicationUrl: intakeApplicationUrl(args.termId, args.intakeId),
  };
  if (!values.applicationUrl) throw new Error(NO_SITE_ADDRESS);
  const lines = confirmationLines(values, args.wording);
  const subject = `${TEST_SUBJECT_MARK}${lines.subject}`;
  return sendEmail({
    to: args.to,
    subject,
    react: ApplicationReceivedEmail({ lines: { ...lines, subject }, applicationUrl: values.applicationUrl }),
    kind: "application-test",
    actorUid: args.byUid,
    referenceId: `${args.termId}__${args.intakeId}`,
  });
}
