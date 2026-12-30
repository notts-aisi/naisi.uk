import "server-only";
import ApplicationEmail from "@/emails/ApplicationEmail";
import { OFFER_REMINDER_LINE } from "@/lib/applications/intakes/decide/words";
import type { Block } from "@/lib/firestore/newsletterBlocks";
import { courseTestSubject } from "./courseApplicationEmails";
import { sendEmail } from "./send";

/**
 * A REMINDER OF A GROUP ANSWER, to the one person it is about: the group
 * email that asked them to accept their group (`composeGroupAnswerEmail`,
 * written from the facts the press writes it from), with the approved line
 * above it, "A reminder: we haven’t had your answer yet." (`OFFER_REMINDER_LINE`,
 * the offer's reminder's own line). Its subject is the group email's, the line
 * is also what a mail app shows beside the subject, and it goes from the site's
 * own sender, as the group email does.
 *
 * TRANSACTIONAL: it answers the group email they were sent, once per press of
 * Remind by the intake's lead or an admin, and consults no notification
 * preference, as the group email did not. Logged as what it is
 * (`group-reminder`), apart from the group email's own row, so "was Ola
 * reminded about their group, and how often" is answerable without reading
 * subject lines. Its `referenceId` is the run's, as the group email's is.
 */

/** The group email with the approved line above it: one block before the email's own. */
export function withReminderLine(email: { subject: string; blocks: Block[] }): { subject: string; blocks: Block[] } {
  return { subject: email.subject, blocks: [{ id: "group-reminder", type: "richText", html: `<p>${OFFER_REMINDER_LINE}</p>` }, ...email.blocks] };
}

/**
 * The one email, to the one address the caller names. Never to anybody else. `test`: "Send me a test" in a group
 * Remind's dialog, to the presser's own address: the same email, its subject marked as a test the way a Send groups
 * test marks one, and logged as `course-test`, as that test is.
 */
export async function sendGroupReminder(args: { to: string; email: { subject: string; blocks: Block[] }; actorUid: string; runId: string; test?: boolean }) {
  const reminder = withReminderLine(args.email);
  const subject = args.test === true ? courseTestSubject(reminder.subject) : reminder.subject;
  const { blocks } = reminder;
  return sendEmail({
    to: args.to,
    subject,
    react: ApplicationEmail({ subject, blocks, preheader: OFFER_REMINDER_LINE }),
    kind: args.test === true ? "course-test" : "group-reminder",
    actorUid: args.actorUid,
    referenceId: args.runId,
  });
}
