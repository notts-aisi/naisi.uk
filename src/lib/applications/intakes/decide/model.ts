import type { MeetingMode } from "../apply/outcome";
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
 *  - AFTER AN INTERVIEW: inviting somebody to interview is an entry in
 *    `sent`, written with the decision in one press from its own dialog, with
 *    a day, a time and a place or a link (`./interview.ts`); it never waits
 *    in Ready to send. When a decider ticks "Met" and chooses what happens
 *    next, that outcome is PENDING (it is not the last thing sent) and goes
 *    through Ready to send, as a further entry. An interview sent the older
 *    way, with a booking link, reads as it always did.
 *  - ON THE WAITING LIST: "Waiting list" is chosen like any outcome and SENT
 *    through Ready to send, and the person is emailed. Like an interview it
 *    is not final: the same person can then be offered a place, told there
 *    is none, pointed to another course or invited to interview, by any
 *    decider, with no reversal. Somebody on it holds no place.
 *  - AN OFFER WITHDRAWN: a place the person never answered, withdrawn by a
 *    decider (the intake's lead as well as an admin) with a reason for the
 *    team and an email to the person (`./withdraw.ts`). It is a further entry
 *    in `sent` (outcome `withdrawn`), and the decision's `outcome` says the
 *    same, as the waiting list's does. Like the waiting list it is not final:
 *    the same person can be decided again by any decider, with no reversal.
 *    The person holds no place. Nothing in `sent` is taken away.
 *  - REVERSED: an admin takes a sent decision back with a reason and a message
 *    to the person. The decision returns to unsent and blank, and the person's
 *    `result` is cleared.
 */

export type DecideOutcome = "accept" | "interview" | "suggest" | "waiting-list" | "not-this-time" | "decline";

/**
 * Every outcome a decision can hold. "Decline" and "Not this time" are
 * different: only the second is an email. "Invite to interview" is not chosen
 * here: it has its own dialog, which sends at once (`./interview.ts`).
 */
export const DECIDE_OUTCOMES: readonly DecideOutcome[] = ["accept", "interview", "suggest", "waiting-list", "not-this-time", "decline"];

/**
 * The outcomes a sent decision stays open after: the same person can be decided again with no reversal. A withdrawn
 * offer is one: it is never chosen here, and is a send of its own (`./withdraw.ts`).
 */
export const NOT_FINAL_OUTCOMES: readonly (DecideOutcome | "withdrawn")[] = ["interview", "waiting-list", "withdrawn"];

/** The email kind each outcome sends, or null for the one that never emails. */
export const EMAIL_KIND_OF: Record<DecideOutcome, OutcomeEmailKind | null> = {
  accept: "accept",
  // An interview chosen the older way, with a booking link, and still waiting: the Let’s talk email. One sent from
  // its dialog, with a day and a time, is the Interview email (`./interview.ts`).
  interview: "lets-talk",
  suggest: "another-course",
  "waiting-list": "waiting-list",
  "not-this-time": "not-this-time",
  decline: null,
};

export const OUTCOME_LABEL: Record<DecideOutcome, string> = {
  accept: "Accept",
  interview: "Invite to interview",
  suggest: "Suggest another course",
  "waiting-list": "Waiting list",
  "not-this-time": "Not this time",
  decline: "Decline (spam or not eligible)",
};

export const DECIDE_LIMITS = {
  /** The decider's own words to a person, and an admin's message with a reversal or a second place. */
  message: 4_000,
  bookingLink: 500,
  holdReason: 200,
  reversalReason: 500,
  /** The team's reason for withdrawing an offer nobody answered: kept, never sent. */
  withdrawalReason: 500,
  interviewNotes: 4_000,
  /** Where an interview in person is held. */
  meetingPlace: 200,
  /** Applications one "Send all" may carry. */
  maxSendAll: 600,
} as const;

/** What a decider sends to decide one application. Parsed in `./parse.ts`. */
export type DecideChange =
  | { kind: "decide"; outcome: DecideOutcome; message: string; suggestedIntakeId: string | null; groupId: string | null }
  | { kind: "hold"; reason: string; lookAgainOn: string | null }
  | { kind: "clear" }
  | { kind: "met"; notes: string };

/**
 * What a decider sends to invite one person to interview, read in
 * `./parse.ts`: the day and time as an instant (they typed it in London
 * time), in person or remote, the place or the link, and their line to the
 * person. Sent at once by `./interview.ts`.
 */
export type InterviewInvite = {
  uid: string;
  message: string;
  meeting: { at: Date; mode: MeetingMode; place: string; link: string };
  /**
   * How many sends the caller's screen saw on the decision when the dialog opened, or null when it did not say.
   * A press made from a screen that is out of date (a double press, or another decider's send since) is refused.
   */
  seen: number | null;
};

export const NOT_FOUND_ERROR = "Not found";
export const BODY_NOT_READ = "That could not be read. Reload the page and try again.";
export const COULD_NOT_DECIDE = "We could not save that. Try again in a moment.";
export const COULD_NOT_SEND_DECISION = "We could not send that. Try again in a moment.";
export const NEEDS_YOUR_MESSAGE = "Write your message to them first.";
export const NEEDS_A_SUGGESTED_COURSE = "Choose which course to suggest.";
export const SUGGESTED_COURSE_NOT_HERE = "That course is not one of this term’s.";
export const SUGGESTED_COURSE_IS_THIS = "Suggest a different course from this one.";
export const NEEDS_A_HOLD_REASON = "Say why you are putting this on hold.";
export const LOOK_AGAIN_NOT_A_DATE = "Look-again date should be a day, like 2027-02-01.";
export const ALREADY_SENT_NO_CHANGE = "That decision has been sent, so it can no longer be changed here.";
export const NOTHING_DECIDED = "Nothing has been decided on this application.";
export const NOTHING_TO_SEND = "There is nothing waiting to be sent for this application.";
export const NOT_SENT_APPLICATION = "That application has not been sent, so it cannot be decided.";
export const NO_INTERVIEW_TO_TICK = "A Let’s talk email has to be sent before a person can be marked as met.";
export const FINAL_AFTER_MET = "Mark them as met before choosing what happens next.";
export const ON_THE_WAITING_LIST_ALREADY = "They are on the waiting list already. Choose what happens next.";
export const INTERVIEW_FROM_ITS_DIALOG = "Invite them to interview from its own dialog, which sends it straight away.";
export const CHOOSE_THE_DAY = "Choose the day.";
export const CHOOSE_THE_TIME = "Choose the time.";
export const NOT_A_LONDON_TIME = "That time doesn’t happen in London on that day, because the clocks change. Choose another time.";
export const SAY_WHERE = "Say where you’ll meet.";
export const MEET_LINK_NOT_OPENABLE = "That link could not be opened from here. Paste the full Meet link, starting with https://.";
export const INTERVIEW_HAS_PASSED = "That day and time have passed. Choose one still to come.";
export const INTERVIEW_MET_ALREADY = "You have marked them as met. Choose what happens next.";
export const INTERVIEW_SAME_AS_BEFORE = "They already have that day, time and place. Change one of them first.";
export const INTERVIEW_CHANGED_SINCE = "This application changed since you opened it. Close this and open it again.";
export const INTERVIEW_TIME_GONE_RESEND = "That interview’s time has passed, so its email is not sent again. Change the interview to a new time instead.";
export const SENT_TOO_OFTEN = "This application has had twelve decisions sent. Ask an admin to look at the record.";
/** An offer would ask to be answered by a day already gone in London: "The day to reply by, Fri 22 Jan, has passed. …" */
export const replyByGone = (day: string) => `The day to reply by, ${day}, has passed. Change it on Ready to send, then send this again.`;
/** A place's email that may already have reached the person is not sent again asking for a day that has gone. */
export const replyByGoneResend = (day: string) => `That offer’s day to reply by, ${day}, has passed, so its email is not sent again.`;
/**
 * "Read the email" for a place sent before the site kept a copy of each one: the email is drawn from today's words,
 * under this line.
 */
export const SENT_BEFORE_A_COPY = "Sent before the site kept a copy. This is how that email reads today.";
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

/** Its last sentence names an admin alone: the invited course's own lead cannot open this intake's Ready to send. */
export const ONLY_THE_INVITED_COURSES_DECIDERS =
  "That course is by invitation, and only an admin or its own lead can invite somebody to it. Ask an admin to send this one.";
export const IN_A_GROUP_STILL = "They are in a group on this course’s run. Take them off the run first, then reverse the decision.";
export const NEEDS_NO_MESSAGE_FOR_A_DECLINE = "They were never told anything, so there is no message to send.";
export const NOTHING_TO_SEND_AGAIN = "There is no email waiting to be sent again for this application.";
/** A place's email is not sent again once the person has answered it on their own page. */
export const ANSWERED_NO_RESEND = "They have already answered about this place on their page, so its email is not sent again.";
/** A place's email is not sent again once staff have ended the place (taken off the course, or recorded as having left it). */
export const ENDED_NO_RESEND = "Their place has ended, so its email is not sent again.";
export const NOT_DELIVERED_PREFIX = "The email did not go";

/**
 * A send that would take the places held past the number set on the intake:
 * the places it would make held (`offers`) and the number set (`places`).
 * Whoever is sending is asked, a lead as well as an admin, and the send goes
 * only when it is made again with an explicit yes. No number set, no question.
 */
export type OverPlaces = {
  offers: number;
  places: number;
  /**
   * A place that names a group whose group would go over too: that group's offers and places, and its name, asked in
   * the same question so one yes sends past both. Absent otherwise.
   */
  group?: { offers: number; places: number; name: string };
  /**
   * "Send n now": every group the press's places would take past its size, each with its id, its offers and places and
   * its name, asked in the same question as the intake's (whose line is then said only while the intake would go over
   * too). Absent otherwise.
   */
  groups?: { id: string; offers: number; places: number; name: string }[];
};

/**
 * A PLACE THAT NAMES A GROUP, as staff read it on the decide panel and Ready to send. The choice is labelled "Group",
 * starts on "No group yet" while groups have not gone out, and lists the intake's run's groups that still meet.
 */
export const OFFER_GROUP_LABEL = "Group";
export const NO_GROUP_YET = "No group yet";
/** The choice's first option once a place must name a group: nothing chosen yet. */
export const CHOOSE_A_GROUP = "Choose a group";
/** A group chosen for an offer that has since been closed, or is not one of the intake's run's groups. */
export const groupNoLongerMeets = (group: string) => `${group.trim() || "That group"} no longer meets. Choose another group.`;
/**
 * A place that names a group whose group has since closed: Remind, Give more time and sending its email again each
 * refuse it, since the email would ask them to accept a group that no longer meets.
 */
export const offerGroupGoneNoChase = (group: string) => `${group.trim() || "That group"} no longer meets, so this offer can’t be sent again.`;
/** A group chosen for an offer whose first session no calendar can date yet: the email names that day. */
export const groupHasNoFirstSession = (group: string) =>
  `${group.trim() || "That group"} has no first session the email can name yet. Set its weekly day and time, or choose another group.`;
/** The offer's confirm, one line: "Group: {group}, {weekdays} {start} to {end}, {campus}". */
export const offerGroupLine = (group: { name: string; when: string; campus: string | null }) =>
  `Group: ${[group.name, group.when.replace(/, /, " "), group.campus].filter(Boolean).join(", ")}`;
/** A group's places in the choice: "{n} places left", "1 place left", "{n} over". */
export const groupPlacesWords = (left: number) =>
  left >= 0 ? `${left} ${left === 1 ? "place" : "places"} left` : `${-left} over`;

const offersFor = (offers: number, places: number) => `${offers} ${offers === 1 ? "offer" : "offers"} for ${places} ${places === 1 ? "place" : "places"}`;

/**
 * "That’s 13 offers for 12 places. Send anyway?"; when the group a place names would go over as well, both in the one
 * question: "That’s 13 offers for 12 places. That’s 2 offers for 1 place in {group}. Send anyway?" "Send n now" may
 * name several groups (`groups`), each in its own line, after the intake's while the intake would go over too.
 */
export function overPlacesQuestion({ offers, places, group, groups }: OverPlaces): string {
  const named = [...(group ? [group] : []), ...(groups ?? [])];
  const inGroups = named.map((each) => `That’s ${offersFor(each.offers, each.places)} in ${each.name.trim() || "that group"}.`);
  const lines = [...(offers > places || named.length === 0 ? [`That’s ${offersFor(offers, places)}.`] : []), ...inGroups];
  return `${lines.join(" ")} Send anyway?`;
}

/** The yes to that question, on a button that emails: "Send anyway and email <their name>", "Send anyway and email 7 people". */
export function sendAnywayLabel(emailing: { name: string } | { count: number }): string {
  if ("name" in emailing) return `Send anyway and email ${emailing.name.trim() || "them"}`;
  return `Send anyway and email ${emailing.count} ${emailing.count === 1 ? "person" : "people"}`;
}

/**
 * "Offer a place" on one application, and the dialog "Offer and send now" opens: a place decided and sent in one press,
 * after asking once more. The day, the counts and the name are filled in from what the server read.
 */
export const OFFER_PLACE = {
  title: "Offer a place",
  sendNow: "Offer and send now",
  addToReady: "Add to Ready to send",
  how: "Send now emails 1 person, after asking you once more. Ready to send emails nobody until you send it from there.",
  /** "{n} places are left after this one, counting the {m} offers in Ready to send." */
  placesLeft: (left: number, ready: number) =>
    `${placesLeftAfter(left)}${ready > 0 ? `, counting the ${ready} ${ready === 1 ? "offer" : "offers"} in Ready to send` : ""}.`,
  secondPlace: "This is a second place, so it goes from Ready to send, where an admin writes the message to them.",
} as const;

/** "{n} places are left after this one", "1 place is left after this one", "No places are left after this one". */
function placesLeftAfter(left: number): string {
  if (left <= 0) return "No places are left after this one";
  return `${left} ${left === 1 ? "place is" : "places are"} left after this one`;
}

export const OFFER_DIALOG = {
  title: (name: string) => `Offer ${name.trim() || "them"} a place and email them now?`,
  onPeople: "They appear on People as Offered.",
  /** "They have until Fri 22 Jan to say they’re coming, or that they can’t make it." Only when a day to reply by is set. */
  until: (day: string) => `They have until ${day} to say they’re coming, or that they can’t make it.`,
  stayOpen: "Applications stay open.",
  /** "{n} places are left after this one, counting the {m} ready to send." */
  placesLeft: (left: number, ready: number) => `${placesLeftAfter(left)}${ready > 0 ? `, counting the ${ready} ready to send` : ""}.`,
  theEmail: "The email",
  readAll: "Read all of it",
  /** "You sent yourself a test of this email on Tue 12 Jan." */
  testedByYou: (day: string) => `You sent yourself a test of this email on ${day}.`,
  /** Somebody else's test, which counts for every decider of the intake. */
  testedOn: (day: string) => `This email was tested on ${day}.`,
  back: "Back",
  /** A button that emails one person names them: "Offer and email {first name}". */
  send: (firstName: string) => `Offer and email ${firstName.trim() || "them"}`,
} as const;

/** What staff read of a place once it is sent: the day it asked to be answered by, and the email as it went. */
export const SENT_OFFER = {
  /** "Reply by Fri 22 Jan." */
  replyBy: (day: string) => `Reply by ${day}.`,
  noReplyBy: "No day to reply by was set.",
  readTheEmail: "Read the email",
  close: "Close",
} as const;

/** Ready to send's day to reply by, which every place sent from now asks for. */
export const REPLY_BY_SETTING = {
  label: "Reply by",
  hint: "Places sent from now ask to be answered by this day. Places already sent keep their own day. Nothing lapses on it.",
  none: "No day is set: places sent now ask for no day.",
  save: "Save the day",
  clear: "Clear it",
  saved: (day: string) => `Places sent from now ask for an answer by ${day}.`,
  cleared: "Places sent from now ask for no day.",
} as const;

/** The words of "Invite to interview", the dialog a decider sends it from. */
export const INTERVIEW_DIALOG = {
  title: (name: string) => `Invite ${name.trim() || "them"} to interview`,
  inPerson: "In person",
  inPersonHint: "You say where.",
  remote: "Remote",
  remoteHint: "You paste a Meet link instead.",
  day: "Day",
  time: "Time",
  place: "Place",
  link: "Meet link",
  line: (firstName: string) => `A line to ${firstName.trim() || "them"}`,
  emailGives: "The email gives the day, time and place, and asks them to reply if they can’t make it.",
  emailGivesRemote: "The email gives the day, time and link, and asks them to reply if they can’t make it.",
  pill: "Their Decision pill reads “Interview” until you decide.",
  cancel: "Cancel",
  send: (firstName: string) => `Invite ${firstName.trim() || "them"} by email`,
  /** Changing an interview that is still open: the same dialog, filled with what it says now. */
  changeTitle: (name: string) => (name.trim() ? `Change ${name.trim()}’s interview` : "Change the interview"),
  changeButton: "Change the interview",
  changeSend: (firstName: string) => `Change it and email ${firstName.trim() || "them"}`,
  changeNote: "Their page then shows the new day, time and place only. If they were emailed about it, the email starts by saying it is a new time.",
  testSent: (to: string) => `The Interview test went to ${to}, as two emails: one in person, and one remote at a new time.`,
} as const;
