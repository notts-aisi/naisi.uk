import "server-only";
import JoiningOnlineEmail from "@/emails/JoiningOnlineEmail";
import type { MissedWeekEmailWords } from "@/lib/courses/fourChoices/words";
import { sendEmail } from "./send";

/**
 * THE EMAIL THAT TELLS A GROUP'S FACILITATORS SOMEBODY WILL MISS THEIR
 * SESSION, on an intake's course, behind one door: "Ines Halvorsen can’t make
 * week 2’s session", to each of the group's facilitators, when the person
 * says so with Can't make it (`src/lib/courses/fourChoices/missedWeekTell.ts`).
 *
 * It is laid out as the facilitators' other session email is
 * (`JoiningOnlineEmail`: a greeting, the lines, the one button to the group's
 * page on this site).
 *
 * TRANSACTIONAL: it is about a session its reader runs, so no setting of
 * theirs switches it off; the suppression list still holds it back. Its rows
 * in the log carry a kind of their own, `course-missed-week`, with the run as
 * the reference. It RETURNS an outcome and never throws: the person's word is
 * already written when it is called, and a failed email must not read as a
 * failed press. Never a reason: none exists.
 */

export type MissedWeekEmailOutcome = "sent" | "suppressed" | "failed";

export async function sendMissedWeekEmail(opts: {
  to: string;
  /** The facilitator's own first name, or "" for no name in the greeting. */
  name: string;
  /** Who said they will miss it: the send's actor in the log. */
  actorUid: string;
  runId: string;
  /** The group's page on this site, built by `joiningOnlineGroupUrl`, or "" for no button. */
  link: string;
  words: MissedWeekEmailWords;
}): Promise<MissedWeekEmailOutcome> {
  try {
    const result = await sendEmail({
      to: opts.to,
      subject: opts.words.subject,
      kind: "course-missed-week",
      actorUid: opts.actorUid,
      referenceId: opts.runId,
      react: JoiningOnlineEmail({
        subject: opts.words.subject,
        recipientName: opts.name,
        lines: opts.words.lines,
        buttonLabel: opts.words.button,
        link: opts.link,
        footnote: opts.words.footnote,
      }),
    });
    return result && Array.isArray(result.suppressed) && result.suppressed.length > 0 ? "suppressed" : "sent";
  } catch (err) {
    console.error("[missed week email] send failed", opts.runId, err instanceof Error ? err.message : "unknown");
    return "failed";
  }
}
