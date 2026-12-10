/**
 * EMAIL BY STAGE: the shapes, limits and sentences, in one place. No
 * behaviour that reads a database and no server import, so a screen, a route
 * and a test read the same ones.
 *
 * A decider of an intake (an admin, or that intake's lead) writes one message
 * to everybody in one of five groups and sends it, after testing it on
 * themselves. The groups are worked out, never stored (`./groups.ts`). What is
 * stored is the message that was written and what happened to it:
 * `intakeStageEmails/{autoId}`, staff only, named by account id and never by
 * address.
 *
 * ## The life of one record
 *
 *  - TESTED, UNSENT: the decider sent themselves a test. The record holds the
 *    words and a fingerprint of them (`test`), and no `sentAt`.
 *  - SENT: a press of Send worked the group out again, stamped `sentAt` and
 *    `sentByUid`, and named everybody it planned to reach in `recipientUids`.
 *    Each person then has a claim under `claims.<uid>`: `claimedAt` while an
 *    email is being sent, `doneAt` once it has gone (`outcome` says whether it
 *    went or was held back by the suppression list), `failedAt` when it did
 *    not go and can be tried again.
 *  - A second press, or a press of "Send to the n it missed", works the group
 *    out again and sends to nobody whose claim is done.
 */

export type StageGroup = "started" | "in-review" | "on-hold" | "accepted-no-reply" | "everyone";

export const STAGE_GROUPS: readonly StageGroup[] = ["started", "in-review", "on-hold", "accepted-no-reply", "everyone"];

/** The words the screen uses for each group. */
export const STAGE_GROUP_LABEL: Record<StageGroup, string> = {
  started: "Started, not sent",
  "in-review": "Sent, still in review",
  "on-hold": "On hold",
  "accepted-no-reply": "Accepted, no reply yet",
  everyone: "Everyone who sent one",
};

/** Said beside the on-hold group, because nothing in the email may say it. */
export const ON_HOLD_NOTE = "They don’t know they’re on hold. Write as you would to anybody whose application we’re still reading.";

export const STAGE_FILL_INS = ["{first name}", "{link to their application}"] as const;

/** The line under the message: the two fill-ins, and the address replies go to when the site is set to one. */
export const fillInNote = (replyTo: string | null) =>
  `Each person’s first name and their own link are filled in.${replyTo ? ` Reply-to: ${replyTo}.` : ""}`;

/** What a decider may use this for, said beside the marker every one of these emails carries. */
export const NOTICE_USE_NOTE = "Use it for things about their application. It is not for promoting anything else.";

/** The sentence for people an email could not be sent to. */
export const heldWords = (n: number) => `${n} could not be emailed: their address is not accepting email, or this copy of the site only emails its own testers.`;

/** The most of a press's time spent sending, in milliseconds, well inside the backend's 300 seconds. */
export const STAGE_SEND_BUDGET_MS = 200_000;

export const STAGE_EMAIL_LIMITS = {
  subject: 150,
  body: 5_000,
  /** The most people one press may email: the notice lane's outer bound, held on the server too. */
  maxRecipients: 300,
  /** The sent records the screen lists. */
  listed: 50,
} as const;

/** What a person's claim says. */
export type StageClaim = {
  claimedAt: Date | null;
  doneAt: Date | null;
  failedAt: Date | null;
  /** "held" when the email was kept back by the suppression list or this copy of the site's limits. Otherwise a done claim went. */
  outcome: "held" | "went" | null;
};

export type StageTest = { byUid: string | null; at: Date | null; fingerprint: string; /** Where the test went, as a word. */ to: "me" | "shared" };

/** `intakeStageEmails/{id}`, as this system reads it. */
export type IntakeStageEmailDoc = {
  id: string;
  termId: string;
  intakeId: string;
  /** Null when the stored group cannot be read: such a record is never sent to. */
  group: StageGroup | null;
  subject: string;
  body: string;
  /** Null when there is no test, or one that cannot be read: fail closed, Send stays locked. */
  test: StageTest | null;
  sentByUid: string | null;
  sentAt: Date | null;
  /** True when the record reads as sent in ANY way. Never stored. */
  wasSent: boolean;
  sentCount: number;
  recipientUids: string[];
  claims: Record<string, StageClaim>;
  createdAt: Date | null;
};

// ---------------------------------------------------------------------------
// Sentences a refusal is made of
// ---------------------------------------------------------------------------

export const NOT_FOUND_ERROR = "Not found";
export const BODY_NOT_READ = "That could not be read. Reload the page and try again.";
export const NEEDS_A_SUBJECT = "Write a subject first.";
export const NEEDS_A_MESSAGE = "Write your message first.";
export const SUBJECT_TOO_LONG = `The subject can be at most ${STAGE_EMAIL_LIMITS.subject} characters.`;
export const MESSAGE_TOO_LONG = `The message can be at most ${STAGE_EMAIL_LIMITS.body} characters.`;
export const unknownFillIn = (found: string) =>
  `“${found}” isn’t something we can fill in. Use ${STAGE_FILL_INS[0]} or ${STAGE_FILL_INS[1]}, or take it out.`;
export const NOBODY_TO_TEST_AS = "Nobody is in that group yet, so there is nobody to write the test as.";
export const NOBODY_TO_SEND_TO = "Nobody is in that group, so nothing was sent.";
export const TEST_NOT_DELIVERED = "The test was not delivered to your address, so nothing was recorded.";
export const NO_ADDRESS_FOR_TEST = "Your account has no email address to send a test to.";
export const SEND_TEST_FIRST = "Send yourself a test of these words first. Edit a word and the test has to be sent again.";
export const NO_SUCH_RECORD = "That email is not on this course. Send yourself a test first.";
export const ALREADY_SENT_USE_MISSED = "That email has been sent. Use “Send to the people it missed” to try the people it did not reach.";
export const GROUP_MOVED = "That email was sent to a different group. Write a new one for this group.";
export const RECORD_UNREADABLE = "That email’s record cannot be read, so it cannot be sent. Write it again.";
export const COULD_NOT_TEST_STAGE = "Could not send the test. Try again.";
export const COULD_NOT_SEND_STAGE = "We could not send that. Try again in a moment.";
export const THROTTLE_UNREADABLE = "The sending limit could not be read, so nothing was sent. Try again in a moment.";
export const NO_SITE_ADDRESS_STAGE = "The site’s own address is not set, so the email cannot carry its link and was not sent.";
export const overTheCeiling = (count: number) =>
  `This would go to ${count} people, over the ${STAGE_EMAIL_LIMITS.maxRecipients}-person limit for one email. Nothing was sent. Choose a smaller group.`;
export const tooManyForNow = (hourly: boolean) =>
  hourly
    ? "You have already sent this group three emails in the last hour. Nothing was sent. Try again shortly."
    : "This group has already had ten emails today. Nothing was sent. Try again tomorrow, or ask an admin.";
