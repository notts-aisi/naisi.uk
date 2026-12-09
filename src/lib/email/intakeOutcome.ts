import "server-only";
import ApplicationOutcomeEmail from "@/emails/ApplicationOutcomeEmail";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { intakeApplicationUrl, NO_SITE_ADDRESS } from "@/lib/email/intakeConfirmation";
import { outcomeLines, type OutcomeEmailKind, type OutcomeValues } from "@/lib/applications/intakes/decide/words";
import type { EmailWording } from "@/lib/applications/model";
import { admissionApplicationUrl } from "@/lib/email/admissionEmails";
import { sendEmail } from "@/lib/email/send";

/**
 * THE SEVEN EMAILS A DECISION SENDS, and the two ways each is sent: to the
 * person, when a send commits (`sendIntakeOutcome`), and as a test to a
 * decider's own address (`sendIntakeOutcomeTest`). Both draw the same email
 * from the same words (`outcomeLines`), so a test is exactly what a person
 * would get, down to the subject, apart from the mark on it.
 *
 * TRANSACTIONAL: each answers a decision somebody pressed send on, and
 * consults no notification preference (`tests/notification-classification.test.mjs`).
 * None is sent for a hold or a decline.
 */

type Args = {
  kind: OutcomeEmailKind;
  to: string;
  termId: string;
  intakeId: string;
  course: string;
  term: string;
  message: string;
  bookingLink: string;
  otherCourse: string;
  wording: Pick<EmailWording, "subject" | "body"> | null;
  actorUid?: string;
};

function valuesOf(args: Args): OutcomeValues {
  const applicationUrl = intakeApplicationUrl(args.termId, args.intakeId);
  if (!applicationUrl) throw new Error(NO_SITE_ADDRESS);
  return {
    course: args.course,
    term: args.term,
    applicationUrl,
    message: args.message,
    bookingLink: args.bookingLink,
    otherCourse: args.otherCourse,
  };
}

/** The email as it is drawn for these values: the words, and the address they carry. */
export function drawOutcome(args: Args) {
  const values = valuesOf(args);
  return { values, lines: outcomeLines(args.kind, values, args.wording) };
}

/** The one email, to the one address the caller names. Never to anybody else. */
export async function sendIntakeOutcome(args: Args) {
  const { values, lines } = drawOutcome(args);
  return sendEmail({
    to: args.to,
    subject: lines.subject,
    react: ApplicationOutcomeEmail({ lines, applicationUrl: values.applicationUrl }),
    kind: "application",
    actorUid: args.actorUid,
    referenceId: `${args.termId}__${args.intakeId}`,
  });
}

/** The same email, its subject marked as a test, for a decider to send to their own address. */
export async function sendIntakeOutcomeTest(args: Args & { byUid: string }) {
  const { values, lines } = drawOutcome(args);
  const subject = `${TEST_SUBJECT_MARK}${lines.subject}`;
  return sendEmail({
    to: args.to,
    subject,
    react: ApplicationOutcomeEmail({ lines: { ...lines, subject }, applicationUrl: values.applicationUrl }),
    kind: "application-test",
    actorUid: args.byUid,
    referenceId: `${args.termId}__${args.intakeId}`,
  });
}

/**
 * The admin's own message about a second place on Autumn's combined form, to
 * the person, when the place is given. The same email as a per-course second
 * place (`second-place`), drawn from the same words, linking to the person's
 * application page on the combined form. Never sent for a place taken back.
 */
export async function sendSecondPlaceMessage(args: { to: string; roundId: string; course: string; term: string; message: string; actorUid: string }) {
  const applicationUrl = admissionApplicationUrl(args.roundId, "status");
  if (!applicationUrl) throw new Error(NO_SITE_ADDRESS);
  const values: OutcomeValues = { course: args.course, term: args.term, applicationUrl, message: args.message, bookingLink: "", otherCourse: "" };
  const lines = outcomeLines("second-place", values, null);
  return sendEmail({
    to: args.to,
    subject: lines.subject,
    react: ApplicationOutcomeEmail({ lines, applicationUrl }),
    kind: "application",
    actorUid: args.actorUid,
    referenceId: args.roundId,
  });
}
