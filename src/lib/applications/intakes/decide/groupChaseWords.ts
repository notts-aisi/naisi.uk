/**
 * THE WORDS OF CHASING A GROUP ANSWER, for an intake's deciders alone (its
 * lead and admins): the row's flag on the Offers view, the Needs you lines
 * about somebody who has not answered about their group, the dialog behind
 * its Remind, Remind everyone's group half, and every refusal a group
 * Remind can meet. Pure. The person reads none of these: their reminder is
 * the group email (`src/lib/courses/sendGroups/answerEmail.ts`) with the
 * approved line above it (`OFFER_REMINDER_LINE` in `./words.ts`).
 */

/** Under the Place pill, "Accepted", while their group answer waits: they keep the place either way. */
export const PLACE_KEPT = "Place kept";

/**
 * Above the group's line on the Group pill, once their day to answer by has passed: "{n} days past the day to answer",
 * counted from that day (never from the group email), and said so.
 */
export const daysNoAnswer = (days: number) => (days === 1 ? "1 day past the day to answer" : `${days} days past the day to answer`);

/** A Needs you line for somebody past their day to answer about their group: "{name} hasn’t answered about their group, {n} days past the date". */
export function groupPastDueTitle(name: string, daysPast: number): string {
  return `${name.trim() || "Somebody"} hasn’t answered about their group, ${daysPast === 1 ? "1 day past the date" : `${daysPast} days past the date`}`;
}

/** A Needs you line for somebody reminded about their group the most anybody is: "{name} hasn’t answered about their group after 3 reminders". */
export function groupMostRemindedTitle(name: string, most: number): string {
  return `${name.trim() || "Somebody"} hasn’t answered about their group after ${most} reminders`;
}

/** The line under either: "Told {day}. The answer was due {day}.", "… The answer is due {day}." while it is to come. */
export function toldLine(toldOn: string | null, replyBy: string | null, past: boolean): string {
  const first = toldOn ? `Told ${toldOn}.` : "";
  const second = replyBy ? (past ? `The answer was due ${replyBy}.` : `The answer is due ${replyBy}.`) : "";
  return [first, second].filter(Boolean).join(" ");
}

/** The dialog's title: "{name} hasn’t answered about their group". */
export const groupChaseTitle = (name: string) => `${name.trim() || "They"} hasn’t answered about their group`;

/** The Sent row of the dialog: "{day}, the group email". */
export const sentTheGroupEmail = (day: string | null) => (day ? `${day}, the group email` : "The group email");

/** Remind's card line: "Sends the group email again. The date stays {day}." */
export const groupRemindCardLine = (replyBy: string) => `Sends the group email again. The date stays ${replyBy}.`;

/** The dialog's line under its one choice, in place of the offer's "Until you choose, the offer stands.". */
export const KEEP_THEIR_PLACE = "They keep their place either way. Nothing lapses by itself.";

/** What each was last sent, in Remind everyone's list, beside the offer's "The offer": the group email itself. */
export const LAST_SENT_GROUP_EMAIL = "The group email";

/** What the people Remind everyone reaches are sent, once some of them are waiting for their group answer. */
export const WHAT_THEY_GET_BOTH =
  "Each person gets their own offer or group email again, with one line above it: “A reminder: we haven’t had your answer yet.”";

/** Needs you's second sentence under Remind everyone: "{n} accepted early and haven’t answered about their group: they keep the place." */
export const acceptedEarlyNoAnswer = (people: number) =>
  people === 1
    ? "1 accepted early and hasn’t answered about their group: they keep the place."
    : `${people} accepted early and haven’t answered about their group: they keep the place.`;

/** Remind everyone's reason for leaving out somebody reminded about their group three times. */
export const mostRemindedAboutGroup = (people: number) =>
  `${people} ${people === 1 ? "has" : "have"} already had 3 reminders about their group, the most anybody gets`;

/** Remind everyone's reason for leaving out somebody moved since they were told: Send groups tells them first. */
export const movedSinceToldLeftOut = (people: number) => `${people} ${people === 1 ? "was" : "were"} moved since they were told`;

/** Remind everyone's reason for leaving out everybody waiting about their group while the group email has no current test. */
export const groupUntestedLeftOut = (people: number) => `${people} about their group, until you send yourself a test of the group email`;

/** In a group Remind's dialog while the group email has no current test: the button, matching the site's other tests to yourself. */
export const SEND_ME_A_TEST = "Send me a test";
/** After that test went, as an ask's decision says it: Remind is offered next. */
export const GROUP_TEST_SENT = "Test sent to your own address. You can remind them now.";
/** After that test did not go: "The test did not go: {why}." */
export const groupTestDidNotGo = (why: string | null) => `The test did not go${why ? `: ${why}` : ""}.`;

// ---------------------------------------------------------------------------
// What a press is told
// ---------------------------------------------------------------------------

/** Remind on somebody not waiting for a group answer (never asked, answered, given back, ended, or asking for another). */
export const NOT_WAITING_FOR_A_GROUP_ANSWER = "They are not waiting for an answer about their group.";
/** Remind past the most anybody gets for one group email. */
export const GROUP_REMINDED_THE_MOST = "They have already had 3 reminders about their group, the most anybody gets.";
/** Remind on somebody whose ask for a different group is open: that ask is decided first. */
export const ASK_OPEN_NO_REMIND = "They asked for a different group, so they aren’t reminded while that waits for an answer. Decide it under Needs you.";
/** Remind while the intake's week 1 has no day: the group email names its first session. */
export const GROUP_REMIND_WAITS_FOR_WEEK_ONE =
  "Week 1 has no day set yet, so their group email can’t name their first session. Set when week 1 starts, in Settings under Dates.";
/**
 * Remind with no current test of the group email: the reminder is that email, so its test covers it. Said above the
 * dialog's own "Send me a test", which sends it; a Send groups test of the group email counts too.
 */
export const GROUP_EMAIL_TEST_FIRST = "Send yourself a test of their reminder first: it is the group email with one line above it.";
/** Remind on somebody moved on the board since Send groups told them: the reminder would name a group nobody has told them of. */
export const GROUP_MOVED_SINCE_TOLD = "They were moved since they were told. Send groups tells them first.";
/** Remind once every session of their group is over: the email would name a first session long gone. */
export const GROUP_NO_SESSION_LEFT = "Their group has no session left, so there is nothing to remind them about. Nobody was emailed.";
/** Remind when the group email can't be written as it stands. */
export const GROUP_EMAIL_UNWRITTEN =
  "Their group email can’t be written as it stands: the group needs a name and a first session, and this copy of the site its own address. Nobody was emailed.";
