import { testFirst } from "@/lib/applications/intakes/decide/model";
import { NO as CANT_THIS_TERM_BUTTON, OPEN_THE_GUIDE, SAID_NO_HEADING, WRONG_COUNT, saidNoText } from "../facilitatorAsks/words";
import { leadNamesOf, leadsInWords, type LeadNames } from "@/lib/courses/leadNames";
import { INVITATION_LIMITS, type SentInvitationEmail } from "./invitation";
import { addedGreeting, nameInside, nameOpening } from "./words";

/**
 * EVERY SENTENCE OF INVITING SOMEBODY TO FACILITATE, in one place: the email
 * and its reminder, the dialog "Invite somebody to facilitate", the invited
 * people on the Facilitators view, the person's own page and every refusal.
 * Pure, so a client component and a route say the same words.
 *
 * The email and its reminder line are the owner's words, kept with their
 * straight apostrophes as written. Signed NAISI by the template.
 */

export { CANT_THIS_TERM_BUTTON, OPEN_THE_GUIDE, SAID_NO_HEADING, WRONG_COUNT, saidNoText };

const weeksWord = (n: number) => `${n} ${n === 1 ? "week" : "weeks"}`;
/** A whole number with its thousands marked, as the site writes a limit ("1,000"). */
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

// ---------------------------------------------------------------------------
// The email: "Would you facilitate {course} this term?"
// ---------------------------------------------------------------------------

export const invitationSubject = (course: string) => `Would you facilitate ${course} this term?`;

/** The body after the greeting and the sender's own line. */
export const invitationBody = (values: { courseName: string; weeks: number; from: string; replyBy: string }) =>
  `We'd like you to run a group on ${values.courseName} this term: one session a week for ${weeksWord(values.weeks)}, from ${values.from}. ` +
  `There are three things: when you're free, which campuses you can get to, and why you'd like to do it. Please answer by ${values.replyBy}.`;

/** The button, which opens their own page for the invitation. */
export const ANSWER = "Answer";

/** The one line above the email that makes it the reminder. */
export const reminderLine = (replyBy: string) => `A reminder: we'd still love an answer by ${replyBy}.`;

export type InvitationEmailValues = {
  firstName: string;
  courseName: string;
  /** The sender's own line, or "". */
  line: string;
  /** How many weeks of the course have a session. */
  weeks: number;
  /** Week 1's first day, as the site says a day: "Mon 15 Feb". */
  from: string;
  /** The day to answer by, as the site says a day. */
  replyBy: string;
  link: string;
};

/** The email, whole, for one person. */
export function invitationEmail(values: InvitationEmailValues): SentInvitationEmail {
  const line = values.line.trim();
  return {
    subject: invitationSubject(values.courseName),
    paragraphs: [addedGreeting(values.firstName), ...(line ? [line] : []), invitationBody(values)],
    button: { label: ANSWER, href: values.link },
    after: [],
  };
}

/** The reminder: the same email, as it went, with its one line above it. */
export function reminderOf(email: SentInvitationEmail, replyBy: string): SentInvitationEmail {
  return { ...email, paragraphs: [reminderLine(replyBy), ...email.paragraphs] };
}

/** The fixed values a test's fingerprint is taken with, where a person's own would go. */
export const INVITATION_SAMPLE: InvitationEmailValues = {
  firstName: "Sample",
  courseName: "Sample course",
  line: "",
  weeks: 4,
  from: "Mon 7 Jun",
  replyBy: "Fri 28 May",
  link: "https://example.org/learn/facilitate/invited/sample",
};

// ---------------------------------------------------------------------------
// The test to yourself
// ---------------------------------------------------------------------------

export const TEST_LABEL = "“Would you facilitate”";
/** The house refusal of an email not tested for this intake as it is worded now. */
export const TEST_FIRST = testFirst(TEST_LABEL);
export const SEND_ME_THE_TEST = `Send me the ${TEST_LABEL} test`;
export const testWent = (to: string) => `The ${TEST_LABEL} test went to ${to}.`;

// ---------------------------------------------------------------------------
// The dialog "Invite somebody to facilitate"
// ---------------------------------------------------------------------------

/** The button that opens the dialog. */
export const INVITE_TO_FACILITATE = "Invite to facilitate";
export const INVITE_SOMEBODY = "Invite somebody to facilitate";
/** In "Add a facilitator", for somebody better invited. */
export const INVITE_THEM_INSTEAD = "Invite them instead";
export const lineTo = (name: string) => `A line to ${nameInside(name)}`;
export const OPTIONAL = "(optional)";
export const ANSWER_BY = "Answer by";
export const willBeAsked = (name: string) => `What ${nameInside(name)} will be asked`;
export const WHEN_ARE_YOU_FREE = "When are you free?";
export const WHICH_CAMPUSES = "Which campuses can you get to?";
export const WHY_FACILITATE = "Why do you want to facilitate this term?";
/** The three things, fixed: the email names exactly these. */
export const THE_THREE_QUESTIONS = [WHEN_ARE_YOU_FREE, WHICH_CAMPUSES, WHY_FACILITATE] as const;
export const answersComeTo = (name: string) => `${nameOpening(name)}’s answers come to you and the admins.`;
/** The dialog's button: one person, named. */
export const inviteButton = (name: string) => `Invite and email ${nameInside(name)}`;

/** After the press. */
export const invitedWords = (first: string) => `Invited ${nameInside(first)} and emailed them.`;
export const invitedMayHaveGone = (first: string) => `Invited ${nameInside(first)}. Nobody can say whether the email went, so remind them if they don’t answer.`;
export const inviteNotSent = (first: string) => `The email to ${nameInside(first)} didn’t go, so ${nameInside(first)} hasn’t been invited. Try again in a moment.`;

// ---------------------------------------------------------------------------
// The invited people, on the Facilitators view
// ---------------------------------------------------------------------------

export const INVITED_TO_FACILITATE = "Invited to facilitate";
export const INVITED = "Invited";
export const invitedOn = (day: string) => `Invited ${day}`;
export const replyByOn = (day: string) => `Reply by ${day}`;
export const wasDueOn = (day: string) => `Was due ${day}`;
export const remindName = (name: string) => `Remind ${nameInside(name)}`;
export const CANT_THIS_TERM = "Can’t this term";
export const saidSoOn = (day: string) => `Said so ${day}`;
export const FACILITATOR = "Facilitator";
export const saidYesOn = (day: string) => `Said yes, ${day}`;

/** After a reminder. */
export const remindedWords = (first: string) => `Emailed ${nameInside(first)} a reminder.`;
export const reminderNotSent = (first: string) => `The reminder to ${nameInside(first)} didn’t go. Try again in a moment.`;
export const reminderMayHaveGone = (first: string) => `Nobody can say whether the reminder to ${nameInside(first)} went, so it counts as sent.`;

// ---------------------------------------------------------------------------
// Refusals to staff
// ---------------------------------------------------------------------------

export const alreadyInvited = (name: string) => `${nameOpening(name)} already has an invitation. Remind them instead.`;
export const notApprovedToInvite = (name: string) => `${nameOpening(name)} can’t be invited: their account isn’t approved.`;
export const remindersUsed = (name: string) => `${nameOpening(name)} has had ${INVITATION_LIMITS.maxReminders} reminders. You can’t send another.`;
export const remindAfter = (name: string, sent: string, next: string) => `Sent ${sent}. You can remind ${nameInside(name)} again after ${next}.`;
export const NOT_WAITING = "That invitation has been answered, so there is nobody to remind.";
export const NO_INVITATION_TO_REMIND = "There is no invitation here to remind anybody of.";
export const CHOOSE_REPLY_BY = "Choose a day to answer by, tomorrow or later.";
export const LINE_TOO_LONG = `Keep the line to ${thousands(INVITATION_LIMITS.line)} characters.`;
export const NO_SESSION_WEEKS = "The course’s weeks aren’t set up yet, so the email can’t say how many there are.";
export const TOO_MANY_INVITATIONS = "This course has as many invitations as it can keep.";
/** Refused until the intake's week 1 has a day: the email says when the course starts. */
export const WEEK_ONE_TO_INVITE = "Set the day week 1 starts before you invite somebody: the invitation tells them when the course starts.";

// ---------------------------------------------------------------------------
// The person's own page
// ---------------------------------------------------------------------------

export const PAGE_HEADING = "Would you run a group this term?";
/** The line under the heading, from the course as it stands. Without its facts, its last sentence alone. */
export function pageLede(weeks: number, from: string | null): string {
  const done = "Three things, and you’re done.";
  return weeks > 0 && from ? `One session a week for ${weeksWord(weeks)}, from ${from}. ${done}` : done;
}
/** Under the sender's line: "{name}, who leads the course" when they lead it, else the name alone. */
export const senderUnder = (name: string, leads: boolean) => (leads ? `${name}, who leads the course` : name);
export const WHY_HINT = "A few sentences is plenty.";
/**
 * Who reads the answers: the lead by first name, every lead where an intake has co-leads ("{a}, {b} and NAISI’s
 * admins read your answers."), or "The course’s lead" where the intake has none.
 */
export const readsYourAnswers = (leadFirst: LeadNames) => {
  const leads = leadNamesOf(leadFirst);
  return `${leadsInWords([...(leads.length > 0 ? leads : ["The course’s lead"]), "NAISI’s admins"])} read your answers.`;
};
export const SEND = "Send";
export const facilitatingHeading = (course: string) => `You’re facilitating ${course}.`;
/** The approved sentence of the facilitator's yes. */
export const GROUP_LATER = "We’ll give you a group once we have the groups’ times, and tell you its day, time and campus then.";
/** To anybody but the person invited: the ask page's own heading, and the invitation's own line under it. */
export const NOT_YOURS_HEADING = "Asked to facilitate";
export const NOT_YOURS = "This page is for the person we invited. If that’s you, sign in with the account the invitation was sent to.";

// ---------------------------------------------------------------------------
// Refusals to the person
// ---------------------------------------------------------------------------

export const NOT_AN_INVITATION = "There is no invitation here.";
export const ONLY_APPROVED = "Only an approved account can facilitate.";
export const SAY_YES_OR_NO = "Say yes or no.";
export const ANSWERED_ALREADY = "You’ve answered this already.";
export const CONFIRM_WEEK_FIRST = "Press “Yes, this is right” under your week first.";
export const SAY_WHY = "Say why you want to facilitate this term, then send.";
export const WHY_TOO_LONG = `Keep it to ${thousands(INVITATION_LIMITS.why)} characters.`;
export const CLOSED = "This course isn’t running on the site any more, so this has closed.";
export const COULD_NOT_ANSWER = "We couldn’t record that. Try again in a moment.";
