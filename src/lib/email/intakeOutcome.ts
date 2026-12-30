import "server-only";
import { render } from "@react-email/render";
import ApplicationOutcomeEmail from "@/emails/ApplicationOutcomeEmail";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { intakeApplicationUrl, NO_SITE_ADDRESS } from "@/lib/email/intakeConfirmation";
import { outcomeLines, type OfferGroupSaid, type OutcomeEmailKind, type OutcomeValues } from "@/lib/applications/intakes/decide/words";
import type { EmailWording } from "@/lib/applications/model";
import type { ResultMeeting } from "@/lib/applications/intakes/apply/outcome";
import { admissionApplicationUrl } from "@/lib/email/admissionEmails";
import { sendEmail } from "@/lib/email/send";

/**
 * THE TEN EMAILS A DECISION SENDS, and the two ways each is sent: to the
 * person, when a send commits (`sendIntakeOutcome`), and as a test to a
 * decider's own address (`sendIntakeOutcomeTest`). Both draw the same email
 * from the same words (`outcomeLines`), so a test is exactly what a person
 * would get, down to the subject, apart from the mark on it.
 *
 * TRANSACTIONAL: each answers a decision somebody pressed send on, and
 * consults no notification preference (`tests/notification-classification.test.mjs`).
 * None is sent for a hold or a decline. A place sent again to chase an answer
 * (a reminder, more time) is the Accepted email with one line above it, and is
 * logged as what it is (`offer-reminder`, `offer-more-time`), as a withdrawn
 * offer's email is (`offer-withdrawn`). Every one goes with the site's own
 * reply address (`sendEmail`'s default), never a person's: a reply to the
 * waiting list or to an interview reaches the society's inbox.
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
  /** The person's first name, for the greeting of the waiting list and the interview. */
  firstName?: string;
  /** The interview's day, time and place or link: the Interview email is never drawn without it. */
  meeting?: ResultMeeting | null;
  /** The first name of whoever sent the interview, signed under their line. */
  senderName?: string;
  /** The interview changes one still open: its first sentence says it is a new time. */
  moved?: boolean;
  /**
   * A place's days, as the site says them, and the group it names: the Accepted email is never drawn without the day
   * its group is promised by or the group.
   */
  offer?: { week1: string; groupsBy: string; replyBy: string; group?: OfferGroupSaid | null } | null;
  /** A place's email sent again to chase an answer: the one line above it (a reminder's, or more time's). */
  above?: string;
  /**
   * What the log calls a place's email sent again to chase an answer: a reminder, or more time. Every other send of
   * these emails is an `application` row, and an offer withdrawn an `offer-withdrawn` one.
   */
  chase?: "reminder" | "more-time";
};

/** Said when an Interview email is asked for with no day, time and place: it is never drawn half. */
export const NO_MEETING = "no-meeting";
/** Said when an Accepted email is asked for with no day its group is promised by: it is never drawn half. */
export const NO_OFFER_DAY = "no-offer-day";

function valuesOf(args: Args): OutcomeValues {
  const applicationUrl = intakeApplicationUrl(args.termId, args.intakeId);
  if (!applicationUrl) throw new Error(NO_SITE_ADDRESS);
  if (args.kind === "interview" && !args.meeting) throw new Error(NO_MEETING);
  // A place names the day its group is promised by, or the group itself: never neither.
  if (args.kind === "accept" && !args.offer?.groupsBy.trim() && !args.offer?.group) throw new Error(NO_OFFER_DAY);
  return {
    course: args.course,
    term: args.term,
    applicationUrl,
    message: args.message,
    bookingLink: args.bookingLink,
    otherCourse: args.otherCourse,
    firstName: args.firstName ?? "",
    meeting: args.meeting ?? null,
    senderName: args.senderName ?? "",
    moved: args.moved === true,
    offer: args.offer ?? null,
    ...(args.above ? { above: args.above } : {}),
  };
}


/** The email as it is drawn for these values: the words, and the address they carry. */
export function drawOutcome(args: Args) {
  const values = valuesOf(args);
  return { values, lines: outcomeLines(args.kind, values, args.wording) };
}

/**
 * THE COPY A SEND OF A PLACE KEEPS: the email's subject and its plain-text part, drawn from the same values and the
 * same template as `sendIntakeOutcome` and turned to text the way the mail door turns it (`render`, plain text), so
 * "Read the email" shows the email as it went whatever its words or the course's name become later. Null when it
 * cannot be drawn (a copy of the site that does not know its own address, which cannot send it either).
 */
export async function outcomeCopy(args: Args): Promise<{ subject: string; text: string } | null> {
  let drawn: ReturnType<typeof drawOutcome>;
  try {
    drawn = drawOutcome(args);
  } catch {
    return null;
  }
  const text = await render(ApplicationOutcomeEmail({ lines: drawn.lines, applicationUrl: drawn.values.applicationUrl }), { plainText: true });
  return { subject: drawn.lines.subject, text };
}

/** The one email, to the one address the caller names. Never to anybody else. */
export async function sendIntakeOutcome(args: Args) {
  const { values, lines } = drawOutcome(args);
  return sendEmail({
    to: args.to,
    subject: lines.subject,
    react: ApplicationOutcomeEmail({ lines, applicationUrl: values.applicationUrl }),
    // The log says what each was without its subject: an offer withdrawn, a place sent again to chase an answer, or
    // the rest of a decision's emails.
    kind:
      args.kind === "withdrawn"
        ? "offer-withdrawn"
        : args.kind === "accept" && args.chase === "reminder"
          ? "offer-reminder"
          : args.kind === "accept" && args.chase === "more-time"
            ? "offer-more-time"
            : "application",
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
