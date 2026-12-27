import type { OutcomeEmailKind } from "./words";

/**
 * DECIDING AND SENDING: the shapes, limits and sentences, in one place. No
 * behaviour and no server import, so a screen, a route and a test read the
 * same ones.
 *
 * ## The life of one decision (`intakeDecisions/{applicationId}`)
 *
 *  - DECIDED, UNSENT: `outcome` is one of the five, `decidedByUid` and
 *    `decidedAt` say who and when, and nothing has gone to the person. A
 *    decision can be changed or cleared until it is sent. Nothing is ever
 *    emailed by deciding.
 *  - ON HOLD: `hold` is set and `outcome` is not. A decider's parking spot.
 *    Never emailed, whatever happens to it.
 *  - SENT: a send wrote the person's own `result` and put an entry in `sent`.
 *  - AFTER AN INTERVIEW: sending "Let’s talk" is the first entry in `sent`;
 *    when a decider ticks "Met" and chooses a final outcome, that outcome is
 *    PENDING (it is not the last thing sent) and goes through Ready to send
 *    again, as a second entry.
 *  - REVERSED: an admin takes a sent decision back with a reason and a message
 *    to the person. The decision returns to unsent and blank, and the person's
 *    `result` is cleared.
 */

export type DecideOutcome = "accept" | "interview" | "suggest" | "not-this-time" | "decline";

/** What a decider may choose. "Decline" and "Not this time" are different: only the second is an email. */
export const DECIDE_OUTCOMES: readonly DecideOutcome[] = ["accept", "interview", "suggest", "not-this-time", "decline"];

/** The email kind each outcome sends, or null for the one that never emails. */
export const EMAIL_KIND_OF: Record<DecideOutcome, OutcomeEmailKind | null> = {
  accept: "accept",
  interview: "lets-talk",
  suggest: "another-course",
  "not-this-time": "not-this-time",
  decline: null,
};

export const OUTCOME_LABEL: Record<DecideOutcome, string> = {
  accept: "Accept",
  interview: "Invite to interview",
  suggest: "Suggest another course",
  "not-this-time": "Not this time",
  decline: "Decline (spam or not eligible)",
};

export const DECIDE_LIMITS = {
  /** The decider's own words to a person, and an admin's message with a reversal or a second place. */
  message: 4_000,
  bookingLink: 500,
  holdReason: 200,
  reversalReason: 500,
  interviewNotes: 4_000,
  /** Applications one "Send all" may carry. */
  maxSendAll: 600,
} as const;

/** What a decider sends to decide one application. Parsed in `./parse.ts`. */
export type DecideChange =
  | { kind: "decide"; outcome: DecideOutcome; message: string; bookingLink: string; suggestedIntakeId: string | null }
  | { kind: "hold"; reason: string; lookAgainOn: string | null }
  | { kind: "clear" }
  | { kind: "met"; notes: string };

export const NOT_FOUND_ERROR = "Not found";
export const BODY_NOT_READ = "That could not be read. Reload the page and try again.";
export const COULD_NOT_DECIDE = "We could not save that. Try again in a moment.";
export const COULD_NOT_SEND_DECISION = "We could not send that. Try again in a moment.";
export const NEEDS_YOUR_MESSAGE = "Write your message to them first.";
export const NEEDS_A_SUGGESTED_COURSE = "Choose which course to suggest.";
export const SUGGESTED_COURSE_NOT_HERE = "That course is not one of this term’s.";
export const SUGGESTED_COURSE_IS_THIS = "Suggest a different course from this one.";
export const BOOKING_LINK_NOT_OPENABLE = "That booking link could not be opened from here. Paste a full address that starts with https://.";
export const NEEDS_A_HOLD_REASON = "Say why you are putting this on hold.";
export const LOOK_AGAIN_NOT_A_DATE = "Look-again date should be a day, like 2027-02-01.";
export const ALREADY_SENT_NO_CHANGE = "That decision has been sent, so it can no longer be changed here.";
export const NOTHING_DECIDED = "Nothing has been decided on this application.";
export const NOTHING_TO_SEND = "There is nothing waiting to be sent for this application.";
export const NOT_SENT_APPLICATION = "That application has not been sent, so it cannot be decided.";
export const NO_INTERVIEW_TO_TICK = "A Let’s talk email has to be sent before a person can be marked as met.";
export const FINAL_AFTER_MET = "Mark them as met before choosing what happens next.";
export const INTERVIEW_AGAIN = "An interview has already been sent. Choose what happens next.";
export const DECIDED_OFFLINE = "This decision cannot be read, so it cannot be changed. Ask an admin.";
export const SECOND_PLACE_ADMIN_ONLY = "This is a second place this term, which only an admin can send. An admin will send it.";
export const NEEDS_THE_MESSAGE = "A second place goes with your message to them. Write it first.";
export const REVERSAL_NEEDS_REASON = "Say why you are reversing this decision.";
export const REVERSAL_NEEDS_MESSAGE = "A reversal goes with your message to them. Write it first.";
export const REVERSED_TOO_OFTEN = "This decision has been reversed twelve times. Ask an admin to look at the record.";
export const NOTHING_TO_REVERSE = "No decision has been sent on this application, so there is nothing to reverse.";
export const NO_SITE_ADDRESS_OUTCOME = "The site’s own address is not set, so the email cannot carry its link and was not sent.";
export const WORDS_MOVED_OUTCOME = "The wording changed while the test was going. Send it again.";
export const ONLY_DECIDERS_TEST = "Only an admin or this course’s lead can send a test of this email.";

/** "Each kind of email needs one test to yourself per intake." and what refuses a send for want of one. */
export const TEST_FIRST_RULE = "Each kind of email needs one test to yourself per intake.";
export const testFirst = (label: string) => `Send yourself the ${label} test first. Each kind of email needs one test to yourself per intake.`;

/** The most `sent` entries one decision holds, matching `DECISION_LIMITS.maxSent` in the decision's reader. */
export const MAX_SENDS = 12;

export const ONLY_THE_INVITED_COURSES_DECIDERS =
  "That course is by invitation, and only an admin or its own lead can invite somebody to it. Ask one of them to send this one.";
export const IN_A_GROUP_STILL = "They are in a group on this course’s run. Take them off the run first, then reverse the decision.";
export const NEEDS_NO_MESSAGE_FOR_A_DECLINE = "They were never told anything, so there is no message to send.";
export const NOTHING_TO_SEND_AGAIN = "There is no email waiting to be sent again for this application.";
export const NOT_DELIVERED_PREFIX = "The email did not go";

/**
 * A send that would take the places held past the number set on the intake:
 * the places it would make held (`offers`) and the number set (`places`).
 * Whoever is sending is asked, a lead as well as an admin, and the send goes
 * only when it is made again with an explicit yes. No number set, no question.
 */
export type OverPlaces = { offers: number; places: number };

/** "That’s 13 offers for 12 places. Send anyway?" */
export function overPlacesQuestion({ offers, places }: OverPlaces): string {
  return `That’s ${offers} ${offers === 1 ? "offer" : "offers"} for ${places} ${places === 1 ? "place" : "places"}. Send anyway?`;
}

/** The yes to that question, on a button that emails: "Send anyway and email <their name>", "Send anyway and email 7 people". */
export function sendAnywayLabel(emailing: { name: string } | { count: number }): string {
  if ("name" in emailing) return `Send anyway and email ${emailing.name.trim() || "them"}`;
  return `Send anyway and email ${emailing.count} ${emailing.count === 1 ? "person" : "people"}`;
}
