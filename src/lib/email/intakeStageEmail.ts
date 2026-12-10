import "server-only";
import MessageEmail from "@/emails/MessageEmail";
import { fillIn, subjectSafeName } from "@/lib/applications/intakes/stageEmail/message";
import { TEST_SUBJECT_MARK } from "@/lib/applications/intakes/confirmationWords";
import { intakeApplicationUrl } from "@/lib/email/intakeConfirmation";
import { staffMessageBlocks, staffPreheader } from "@/lib/email/courseFacilitatorEmails";
import { sendNotice } from "@/lib/email/notice";
import { sendEmail } from "@/lib/email/send";

/**
 * AN EMAIL A DECIDER WRITES TO EVERYBODY AT ONE STAGE OF THEIR INTAKE, and the
 * two ways it is sent: to each person, as a NOTICE (a decider addressing their
 * own applicants), and as a test to the decider's own address.
 *
 * THE FRAME SAYS NOTHING ABOUT A STAGE. Whatever the group, the email carries
 * the decider's own words with the two fill-ins done, the notice marker (why
 * it reached them, in terms that are true of every group) and a line saying it
 * came from NAISI about this course and term. No group name, no decision, no
 * word of where the application stands, in the subject, the body, the marker
 * or the receipt (`surface: "intake-applicants"`). In particular "on hold" is
 * never said to anybody it is true of, because the people on hold are not
 * told they are.
 *
 * NO HTML FROM THE DECIDER REACHES THE EMAIL: the words are drawn by the house
 * renderer for a person's own words, which escapes them.
 *
 * NOTICE, NOT GRID: an applicant has asked us something, and this is about
 * their own application, so it consults no notification preference
 * (`tests/notification-classification.test.mjs`). It carries no unsubscribe.
 * The test is not a notice: nobody's preferences were passed over, and it
 * reaches the decider's own address and nobody else.
 */

export type StageEmailArgs = {
  /** One address. Callers send one email per person. */
  to: string;
  termId: string;
  intakeId: string;
  courseName: string;
  termLabel: string;
  subject: string;
  body: string;
  firstName: string;
  /** The stage email's own record: the receipt's reference. */
  recordId: string;
  actorUid: string;
};

/** The mark on a test that went to the shared inbox, which names nobody: the first name in it is made up. */
export const SHARED_TEST_SUBJECT_MARK = "[Test, made-up first name] ";

export const NO_SITE_ADDRESS_FOR_STAGE = "The site's own address is not set, so the email cannot carry its link and was not sent.";

/** The email as one person gets it: their words, with their name and their own link put in. Never the request's address. */
export function drawStageEmail(args: Pick<StageEmailArgs, "termId" | "intakeId" | "courseName" | "termLabel" | "subject" | "body" | "firstName">) {
  const link = intakeApplicationUrl(args.termId, args.intakeId);
  if (!link) throw new Error(NO_SITE_ADDRESS_FOR_STAGE);
  const person = { firstName: args.firstName, link };
  const subject = fillIn(args.subject, { ...person, firstName: subjectSafeName(args.firstName) });
  const text = fillIn(args.body, person);
  const blocks = staffMessageBlocks(text, "NAISI", `${args.courseName}, ${args.termLabel}`);
  return { subject, text, blocks, preheader: staffPreheader(text) };
}

/** The one email to one applicant, as a notice. Never to anybody else. */
export async function sendIntakeStageEmail(args: StageEmailArgs) {
  const drawn = drawStageEmail(args);
  return sendNotice({
    to: args.to,
    subject: drawn.subject,
    surface: "intake-applicants",
    actorUid: args.actorUid,
    referenceId: args.recordId,
    render: (marker) => MessageEmail({ subject: drawn.subject, blocks: drawn.blocks, preheader: drawn.preheader, notice: marker }),
  });
}

/** The same email as the first person of the group would get it, its subject marked, to the decider's own address. */
export async function sendIntakeStageTest(args: StageEmailArgs & { madeUpName?: boolean }) {
  const drawn = drawStageEmail(args);
  // A test to the shared inbox carries a made-up first name, never the first person's, and the subject says so.
  const mark = args.madeUpName ? SHARED_TEST_SUBJECT_MARK : TEST_SUBJECT_MARK;
  const subject = `${mark}${drawn.subject}`;
  return sendEmail({
    to: args.to,
    subject,
    react: MessageEmail({ subject, blocks: drawn.blocks, preheader: drawn.preheader }),
    kind: "application-test",
    actorUid: args.actorUid,
    referenceId: args.recordId,
  });
}
