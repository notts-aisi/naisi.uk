import { askingLeftOut } from "../apply/groupAskWords";
import { groupUntestedLeftOut, mostRemindedAboutGroup, movedSinceToldLeftOut } from "./groupChaseWords";

/**
 * THE WORDS OF CHASING AN OFFER NOBODY HAS ANSWERED, for an intake's deciders
 * alone (its lead and admins): Needs you on the Offers view, the dialog behind
 * its three buttons, "Remind everyone who hasn't answered", the history on the
 * decide panel, the Place pill's line for a withdrawn offer, and every refusal
 * the three presses can meet. Pure, so the loader, the routes, the screens and
 * a test read the same ones. Applicants read none of them: the three emails'
 * own words are in `./words.ts`, beside every other email a decision sends.
 */

/** "Remind", "Give more time", "Withdraw the offer": the three choices. */
export type ChaseChoice = "remind" | "more-time" | "withdraw";

export const CHASE_WORDS = {
  needsYou: "Needs you",
  remind: "Remind",
  moreTime: "Give more time",
  withdraw: "Withdraw the offer",
  remindEveryone: "Remind everyone who hasn’t answered",
  /** The dialog's line under the three choices. */
  stands: "Until you choose, the offer stands.",
  leave: "Leave it for now",
  sent: "Sent",
  replyBy: "Reply by",
  reminders: "Reminders",
  moreTimeGiven: "More time",
  noneYet: "None yet",
  noReplyBy: "No day was set",
  /** "Sent {day}, an offer with the group to follow". */
  readTheEmail: "Read the email",
  newDate: "New date",
  reasonLabel: "Why, for the team",
  reasonHint: "Kept with the decision and read by this course’s lead and admins. It is never sent.",
  emailTitle: "The email",
  subject: "Subject",
  message: "Your message to them",
  testFirstButton: "Send me the Offer withdrawn test",
  cancel: "Cancel",
  /** The Remind everyone dialog. */
  lastEmailed: "Last emailed more than",
  whoGetsIt: "Who gets it",
  lastSent: "Last sent",
  when: "When",
  thisWillBe: "This will be",
  ownPage: "Each person’s button opens their own page.",
  /** What the people it reaches are sent, said once: each gets Remind's own email, and no other words. */
  whatTheyGet: "Each person gets their own offer again, with one line above it: “A reminder: we haven’t had your answer yet.”",
  nobodyToRemind: "Nobody is left to remind at this many hours.",
} as const;

/** "{n} things. Nothing moves or lapses by itself." */
export function needsYouCount(lines: number): string {
  return `${lines === 1 ? "1 thing" : `${lines} things`}. Nothing moves or lapses by itself.`;
}

/** "{n} days past the date", "1 day past the date". */
const pastTheDate = (days: number) => (days === 1 ? "1 day past the date" : `${days} days past the date`);

/** A Needs you line for somebody past their day to reply by: "{name} hasn’t answered, {n} days past the date". */
export function pastDueTitle(name: string, daysPast: number): string {
  return `${name.trim() || "Somebody"} hasn’t answered, ${pastTheDate(daysPast)}`;
}

/** A Needs you line for somebody who has had the most reminders anybody gets: "{name} hasn’t answered after 3 reminders". */
export function mostRemindedTitle(name: string, most: number): string {
  return `${name.trim() || "Somebody"} hasn’t answered after ${most} reminders`;
}

/**
 * The line under either: "Offered {day}. The reply was due {day}.", "… The reply is due {day}." while it is to come,
 * "Offered {day}." with no day to reply by. With no day the place went on record, the second sentence alone.
 */
export function offeredLine(offeredOn: string | null, replyBy: string | null, past: boolean): string {
  const first = offeredOn ? `Offered ${offeredOn}.` : "";
  const second = replyBy ? (past ? `The reply was due ${replyBy}.` : `The reply is due ${replyBy}.`) : "";
  return [first, second].filter(Boolean).join(" ") || "Offered a place.";
}

/** The line for everybody Remind everyone reaches: "{n} people haven’t answered, and were last emailed over 48 hours ago". */
export function remindEveryoneTitle(people: number, hours: number): string {
  return people === 1
    ? `1 person hasn’t answered, and was last emailed over ${hours} hours ago`
    : `${people} people haven’t answered, and were last emailed over ${hours} hours ago`;
}

/** "{a} about their place." */
export const aboutTheirPlace = (people: number) => `${people} about their place.`;

/** The dialog's title: "{name} hasn’t answered". */
export const chaseTitle = (name: string) => `${name.trim() || "They"} hasn’t answered`;

/** The Sent row: "{day}, an offer with the group to follow". */
export const sentAnOffer = (day: string | null) => (day ? `${day}, an offer with the group to follow` : "An offer with the group to follow");

/** How long ago the day to reply by was, beside it: "{n} days ago", "1 day ago", "Today". */
export function daysAgo(days: number): string {
  if (days <= 0) return "Today";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** One reminder, as the history says it: "Thu 21 Jan, by Tess Okoro". */
export const remindedOn = (day: string | null, by: string) => `${day ?? "A day not on record"}, by ${by}`;

/** One more time, as the history says it: "To Thu 11 Mar, given Thu 21 Jan by Tess Okoro". */
export const moreTimeOn = (to: string | null, day: string | null, by: string) => `To ${to ?? "a later day"}, given ${day ?? "on a day not on record"} by ${by}`;

/** The three cards' lines. */
export function remindCardLine(replyBy: string | null): string {
  return replyBy ? `Sends the offer again. The date stays ${replyBy}.` : "Sends the offer again.";
}
export const MORE_TIME_CARD_LINE = "Sends the offer again with the new date.";

/**
 * The withdraw card's line: "Tells {first name}, and the place goes back: {left after} left, not {left now}. Next, you
 * can offer it by hand to {name}, first on the waiting list." The count only with a number of places set; the second
 * sentence only with somebody on the waiting list.
 */
export function withdrawCardLine(input: { firstName: string; places: { now: number } | null; waitingFirst: string | null }): string {
  const who = input.firstName.trim() || "them";
  const back = input.places
    ? `Tells ${who}, and the place goes back: ${input.places.now + 1} left, not ${input.places.now}.`
    : `Tells ${who}, and the place goes back.`;
  return input.waitingFirst ? `${back} Next, you can offer it by hand to ${input.waitingFirst}, first on the waiting list.` : back;
}

/** The main button, following the choice: "<what it does> and email {first name}". */
export function chaseButton(choice: ChaseChoice, firstName: string): string {
  const who = firstName.trim() || "them";
  if (choice === "remind") return `Remind and email ${who}`;
  if (choice === "more-time") return `Give more time and email ${who}`;
  return `Withdraw the offer and email ${who}`;
}

/** "Remind 4 people", "Remind 1 person": the button says how many it emails. */
export const remindPeople = (people: number) => (people === 1 ? "Remind 1 person" : `Remind ${people} people`);

/** A window's choice: "48 hours ago" with "4 people" under it. */
export const hoursAgo = (hours: number) => `${hours} hours ago`;
export const peopleCount = (people: number) => (people === 1 ? "1 person" : `${people} people`);

/** "1st reminder", "2nd reminder", "3rd reminder". */
export function nthReminder(n: number): string {
  const suffix = n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th";
  return `${n}${suffix} reminder`;
}

/** What each was last sent, as the table says it, from the offer's own records. */
export const LAST_SENT = { offer: "The offer", reminder: "A reminder", moreTime: "More time" } as const;

/**
 * "{n} people are left out:" and each reason's count:
 * "{n} was emailed in the last {h} hours", "{n} has already had 3 reminders, the most anybody gets for one offer",
 * "{n} was promised their group by a day that has passed" (such an offer is not sent again),
 * "{n} was offered a group that no longer meets" (nor is such an offer), and
 * "{n} asked for a different group and is waiting for an answer" (`askingLeftOut`); for group answers, the most
 * reminders (`mostRemindedAboutGroup`), "{n} was moved since they were told" and "{n} about their group, until you
 * send yourself a test of the group email" (`./groupChaseWords.ts`).
 */
export function leftOutLine(
  input: { emailed: number; most: number; gone: number; asking?: number; closed?: number; mostGroup?: number; movedGroup?: number; untestedGroup?: number },
  hours: number,
): { lead: string; reasons: string } | null {
  const asking = input.asking ?? 0;
  const closed = input.closed ?? 0;
  // Reminded about their group three times (`mostRemindedAboutGroup`), said apart from an offer's.
  const mostGroup = input.mostGroup ?? 0;
  // Moved since Send groups told them (`movedSinceToldLeftOut`), and about their group while its email has no current test.
  const movedGroup = input.movedGroup ?? 0;
  const untestedGroup = input.untestedGroup ?? 0;
  const total = input.emailed + input.most + mostGroup + input.gone + closed + asking + movedGroup + untestedGroup;
  if (total === 0) return null;
  const reasons: string[] = [];
  if (input.emailed > 0) reasons.push(`${input.emailed} ${input.emailed === 1 ? "was" : "were"} emailed in the last ${hours} hours`);
  if (input.most > 0) reasons.push(`${input.most} ${input.most === 1 ? "has" : "have"} already had 3 reminders, the most anybody gets for one offer`);
  if (mostGroup > 0) reasons.push(mostRemindedAboutGroup(mostGroup));
  if (input.gone > 0) reasons.push(`${input.gone} ${input.gone === 1 ? "was" : "were"} promised their group by a day that has passed`);
  if (closed > 0) reasons.push(`${closed} ${closed === 1 ? "was" : "were"} offered a group that no longer meets`);
  if (asking > 0) reasons.push(askingLeftOut(asking));
  if (movedGroup > 0) reasons.push(movedSinceToldLeftOut(movedGroup));
  if (untestedGroup > 0) reasons.push(groupUntestedLeftOut(untestedGroup));
  const joined = reasons.length <= 1 ? reasons.join("") : `${reasons.slice(0, -1).join(", ")} and ${reasons[reasons.length - 1]}`;
  return { lead: total === 1 ? "1 person is left out:" : `${total} people are left out:`, reasons: `${joined}.` };
}

/** The Place pill's line for a withdrawn offer: "By {name}, {day}". */
export const withdrawnByLine = (name: string, day: string | null) => (day ? `By ${name}, ${day}` : `By ${name}`);

/** The decide panel's history of one offer, each line with who and when. */
export const HISTORY = {
  title: "Since it was sent",
  reminded: (day: string | null, by: string) => `Reminded ${day ?? "on a day not on record"} by ${by}.`,
  moreTime: (to: string | null, day: string | null, by: string) => `Given until ${to ?? "a later day"}, on ${day ?? "a day not on record"} by ${by}.`,
  withdrawn: (day: string | null, by: string) => `Offer withdrawn ${day ?? "on a day not on record"} by ${by}.`,
  reason: (reason: string) => `Why, for the team: ${reason}`,
} as const;

// ---------------------------------------------------------------------------
// What a press is told
// ---------------------------------------------------------------------------

/** A press on somebody whose place is no longer an offer waiting for their answer. */
export const NOT_WAITING_FOR_AN_ANSWER =
  "This place is no longer an offer waiting for their answer: they have answered, or it was changed. Reload the page to see where it stands.";
/** A press on somebody who has no offer here that could wait for an answer: nothing offered, an invitation, a second place. */
export const NOT_AN_OFFER_HERE = "This is not an offer of a place that waits for their answer here: nothing was offered, or it is an invitation or a second place.";
/** Remind past the most anybody gets for one offer. */
export const REMINDED_THE_MOST = "They have already had 3 reminders, the most anybody gets for one offer. Give more time or withdraw the offer instead.";
/** A second press while the first is still on its way. */
export const JUST_REMINDED = "They have just been reminded. Reload the page to see it.";
/** An offer that named no day its group would be confirmed by cannot be sent again. */
export const NO_PROMISED_DAY = "This offer named no day for their group, so it can’t be sent again from here.";
/** Withdraw on an offer that asked for no day: the email names one. */
export const NO_REPLY_BY_TO_WITHDRAW = "This offer asked for no day to reply by, so it can’t be withdrawn.";
/**
 * Withdraw on an offer that has reached nobody: its own email did not go, and no reminder or more time for it did.
 * The withdrawal's email says we offered a place and heard nothing back, which would not be true.
 */
export const OFFER_NOT_REACHED = "The email with this offer did not go, so it can’t be withdrawn. Send it again from Ready to send.";
/**
 * The same, where the email cannot be sent again: the address is held back from sending (the do-not-email list, or a
 * copy of the site that does not write to it), so a resend from Ready to send would be held back too.
 */
export const OFFER_NOT_REACHABLE =
  "The email with this offer could not be sent to their address, so the offer can’t be withdrawn. An admin can change the decision.";
/** Withdraw on somebody already seated in a group. */
export const SEATED_NO_WITHDRAW = "They are in a group on this course, so this offer can’t be withdrawn. Take them off the course first.";
export const WITHDRAW_NEEDS_REASON = "Say why you are withdrawing it, for the team.";
export const WITHDRAW_NEEDS_MESSAGE = "The email goes with your message to them. Write it first.";
export const WITHDRAW_REASON_TOO_LONG = "Keep the reason to 500 characters or fewer.";
/** More time to the day they already have. */
export const SAME_REPLY_BY = "They already have that day to reply by. Choose another day.";
/** More time to a day not to come. */
export const MORE_TIME_NOT_TO_COME = "Choose a day to reply by that is today or later.";
/** More time to a day earlier than the one they have: "Choose a day to reply by that is later than {day}, the day they have now." */
export const moreTimeNotLater = (day: string) => `Choose a day to reply by that is later than ${day}, the day they have now.`;
/**
 * An offer's email sent again from Ready to send once the person's own day, which a more time gave them, has passed:
 * the intake's day is not theirs, so the way on is Give more time.
 */
export const ownReplyByGone = (day: string) =>
  `Their own day to reply by, ${day}, has passed. Give more time from Offers instead, which sends the offer again with the new date.`;
/** More time past the bound kept on the record. */
export const MORE_TIME_TOO_OFTEN = "This offer has already been given more time twelve times, the most one offer can be given.";
/** A bad body. */
export const CHASE_BODY_NOT_READ = "That could not be read. Reload the page and try again.";

// ---------------------------------------------------------------------------
// What a press is told when it went
// ---------------------------------------------------------------------------

/** After Remind: "Bea was reminded by email.", or why it did not go and that it was not counted. */
export function remindedTold(firstName: string, emailed: boolean, why: string | null): string {
  if (emailed) return firstName.trim() ? `${firstName.trim()} was reminded by email.` : "They were reminded by email.";
  return `The email did not go${why ? `: ${why}` : ""}. It was not counted as a reminder.`;
}

/** After Give more time: "Bea has until Tue 9 Feb, and was emailed.", or that the email did not go. */
export function moreTimeTold(firstName: string, day: string, emailed: boolean, why: string | null): string {
  const who = firstName.trim();
  const has = who ? `${who} has until ${day}` : `They have until ${day}`;
  return emailed ? `${has}, and ${who ? "was" : "were"} emailed.` : `${has}. The email did not go${why ? `: ${why}` : ""}.`;
}

/** After Withdraw the offer: that it was, and whether the email went (if not, where it is sent again from). */
export function withdrawnTold(firstName: string, emailed: boolean, why: string | null): string {
  if (emailed) return firstName.trim() ? `The offer was withdrawn, and ${firstName.trim()} was emailed.` : "The offer was withdrawn, and they were emailed.";
  return `The offer was withdrawn. The email did not go${why ? `: ${why}` : ""}. Send it again from Ready to send.`;
}

// A decision on an ask for a different group, told once it went, in these same words.

/** What became of a decision's one email (the route's `emailed`). */
export type DecisionEmailed = "sent" | "held" | "suppressed" | "failed" | "no-address";

/** Why the email did not go, as the chase dialogs say it; null when it went. A group answer's Remind says it so too. */
export function didNotGoWhy(emailed: DecisionEmailed): string | null {
  if (emailed === "sent") return null;
  if (emailed === "held") return "mail is held on this copy of the site";
  if (emailed === "suppressed") return "that address is suppressed";
  if (emailed === "no-address") return "their account has no address";
  return "the mail service refused it";
}

/** "{what}, and was emailed." ("were" for nobody named), or "{what}. The email did not go: {why}." */
function toldLine(what: string, named: boolean, emailed: DecisionEmailed): string {
  const why = didNotGoWhy(emailed);
  return why === null ? `${what}, and ${named ? "was" : "were"} emailed.` : `${what}. The email did not go: ${why}.`;
}

/** After Move: "{first} was moved to {group}, and was emailed.", or "… The email did not go: {why}." */
export function movedTold(first: string, group: string, emailed: DecisionEmailed): string {
  const who = first.trim();
  return toldLine(`${who ? `${who} was` : "They were"} moved to ${group.trim() || "the group"}`, Boolean(who), emailed);
}

/** After Write back: "{first} keeps {group}, and was emailed.", or "… The email did not go: {why}." */
export function writtenBackTold(first: string, group: string, emailed: DecisionEmailed): string {
  const who = first.trim();
  return toldLine(`${who ? `${who} keeps` : "They keep"} ${group.trim() || "their group"}`, Boolean(who), emailed);
}

/** After Remind everyone: how many were emailed, and how many were not. */
export function remindedEveryoneTold(tally: { emailed: number; failed: number; skipped: number }): string {
  const first = tally.emailed === 1 ? "1 person was reminded by email." : `${tally.emailed} people were reminded by email.`;
  const failed = tally.failed > 0 ? ` ${tally.failed} ${tally.failed === 1 ? "email" : "emails"} did not go, and ${tally.failed === 1 ? "was" : "were"} not counted.` : "";
  const skipped = tally.skipped > 0 ? ` ${tally.skipped} ${tally.skipped === 1 ? "person was" : "people were"} left alone: they had just been reminded, or could not be reminded as things stand.` : "";
  return `${first}${failed}${skipped}`;
}

/** After the withdrawal's test went. */
export const withdrawnTestSent = (to: string) => `The Offer withdrawn test went to ${to}.`;

// ---------------------------------------------------------------------------
// The intake's home
// ---------------------------------------------------------------------------

/** "{name}’s reply is due tomorrow". */
export const replyDueTomorrow = (name: string) => `${name.trim() || "Somebody"}’s reply is due tomorrow`;
/** "Offered a place early on {day}. No answer yet." */
export const offeredEarlyNoAnswer = (day: string | null) => (day ? `Offered a place early on ${day}. No answer yet.` : "Offered a place early. No answer yet.");
/** "{n} offers are waiting for a reply", "1 offer is waiting for a reply". */
export const offersWaiting = (n: number) => (n === 1 ? "1 offer is waiting for a reply" : `${n} offers are waiting for a reply`);
/**
 * Who has until when: "Bea Lindqvist has until Fri 22 Jan.", "Bea Lindqvist and Ines Carvalho have until Fri 22 Jan.",
 * past two, "Bea Lindqvist, Ines Carvalho and 3 more have until Fri 22 Jan."; with days that differ, "The first reply
 * is due Fri 22 Jan."; with no day to reply by on any, "No day to reply by was set."
 */
export function haveUntil(names: readonly string[], days: readonly (string | null)[]): string {
  const set = days.filter((day): day is string => day !== null);
  if (set.length === 0) return "No day to reply by was set.";
  if (set.length !== days.length || new Set(set).size > 1) return `The first reply is due ${set[0]}.`;
  const day = set[0];
  if (names.length === 1) return `${names[0]} has until ${day}.`;
  if (names.length === 2) return `${names[0]} and ${names[1]} have until ${day}.`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more have until ${day}.`;
}
/** Where each line goes, the Offers view: "See the offer", "See both", "See the {n}". */
export const seeOffers = (n: number) => (n === 1 ? "See the offer" : n === 2 ? "See both" : `See the ${n}`);
