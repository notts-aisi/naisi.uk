import { SOCIETY_ADDRESS } from "@/lib/applications/intakes/apply/replyRules";
/** A place that named a group that no longer meets, said on their page in place of the box and the choices. */
export { OFFER_GROUP_GONE } from "@/lib/applications/intakes/apply/replyRules";
import { OFFER_CONFIRMED_BY, OFFER_WELCOME } from "@/lib/applications/intakes/apply/outcome";

/**
 * EVERY SENTENCE THE OUTCOME CARDS AND THE REPLIES SAY, in one place, so they
 * can be read together and held to the words applicants never see
 * (`tests/intake-apply-words.test.mjs`). Pure, and written for a person
 * reading about their own application.
 *
 * The waiting list's card and an interview with a day and a time say what
 * their emails say (the sentences both share are written once, in
 * `src/lib/applications/intakes/apply/outcome.ts`). Where the email says
 * "reply to this email", the page gives the address a reply reaches.
 */

export const CHIP = {
  accept: "Accepted",
  interview: "Let’s talk",
  suggest: "Another course",
  invitation: "Invitation",
  notThisTime: "Not this time",
} as const;

// A place
export const ACCEPT_TITLE = "You’re in.";
export const acceptBody = (course: string) =>
  `You have a place on ${course}. We’ll put you in a group using your availability, and you’ll hear about times before week 1.`;
export const COMING = "I’m coming";
export const CANNOT = "I can’t make it";
export const ACCEPT_HINT = "Saying you’re coming is optional. If you can’t make it, we’ll ask once more and ask why.";

// A place, offered before the groups are made (its email says the same days)
export { ACCEPT_MY_PLACE, DECLINE_THE_PLACE } from "@/lib/applications/intakes/apply/outcome";
/** "You’re in, {first name}", or "You’re in" with no name. */
export const offerTitle = (firstName: string) => (firstName.trim() ? `You’re in, ${firstName.trim()}` : "You’re in");
/** "{Course} · {Term}", beside the course's crest. */
export const courseAndTerm = (course: string, term: string) => `${course} · ${term}`;
/** "We’d love you to join us. The course starts in the week of Mon 15 Feb." */
export const offerLead = (week1: string | null) => (week1 ? `${OFFER_WELCOME} The course starts in the week of ${week1}.` : OFFER_WELCOME);
/** "Your group’s day, time and campus will be confirmed by Wed 10 Feb", or, with no day to promise, by email. */
export const OFFER_CONFIRMED_BY_EMAIL = "Your group’s day, time and campus will be confirmed by email.";
export const groupPromise = (day: string | null) => (day ? `${OFFER_CONFIRMED_BY} ${day}` : OFFER_CONFIRMED_BY_EMAIL);
export const OFFER_STEPS = ["Accept, then check when you’re free.", "We’ll email your group. You can accept it or ask for a different one."] as const;
/** "Please answer by", before the day in bold. */
export const PLEASE_ANSWER_BY = "Please answer by";
/** "You accepted your place on Thu 21 Jan." */
export const acceptedOn = (label: string | null) => (label ? `You accepted your place on ${label}.` : "You accepted your place.");
export const YOUR_PLACE = "Your place";

// Their group, once Send groups asks them to accept it (the email says the same buttons)
export { ACCEPT_THIS_GROUP, DIFFERENT_GROUP, GROUP_READY, OFFER_ACCEPT_PLACE_AND_GROUP } from "@/lib/applications/intakes/apply/outcome";
/** "You accepted your place on {day}. This is when and where you’d meet.", the first sentence `acceptedOn`'s. */
export const groupReadyLead = (label: string | null) => `${acceptedOn(label)} This is when and where you’d meet.`;
/** "You accepted your group on {day}.", at the top of the card once they have. */
export const acceptedGroupOn = (label: string | null) => (label ? `You accepted your group on ${label}.` : "You accepted your group.");
/** Over the group a person's own yes to the offer that named it settled: "You accepted your place and {group} on {day}." */
export const acceptedPlaceAndGroupOn = (group: string, label: string | null) =>
  label ? `You accepted your place and ${group} on ${label}.` : `You accepted your place and ${group}.`;
/** "Your group: {group}", over when it meets. */
export const yourGroup = (name: string) => `Your group: ${name}`;
export const YOUR_GROUP = "Your group";
export const CAMPUS = "Campus";
export const FACILITATOR = "Facilitator";
export const FIRST_SESSION = "First session";
/** The facilitators' names in a row: "Priya", "Priya and Sam", "Priya, Sam and Ola". */
export const namesInARow = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
export const DECLINING_GIVES_IT_BACK = "Declining gives it back.";
export const GROUP_CHOICES_NOTE = `Asking for a different group doesn’t risk your place. ${DECLINING_GIVES_IT_BACK}`;

// Giving the place back
export const GIVE_BACK_TITLE = "Give your place back?";
export const GIVE_BACK_BODY = "Your place goes back, and we may offer it to somebody else. You can’t change this afterwards.";
export const WHY_LABEL = "Why can’t you make it? (optional)";
export const CONFIRM_CANNOT = "Yes, I can’t make it";
export const GO_BACK = "Go back";

// An invitation
export const inviteTitle = (course: string) => `Join the ${course}`;
export const INVITE_BODY = "There’s no application: accepting takes the place.";
export const ACCEPT_INVITE = "Accept the invitation";
export const NO_THANKS = "No thanks";
export const INVITE_HINT = "Accepting takes the place, and you can’t change your mind afterwards. No thanks is final too.";

// A meeting
export const INTERVIEW_TITLE = "We’d like to meet you";
export { bookATimeOn } from "@/lib/applications/intakes/apply/outcome";
// A meeting with a day and a time
export { INTERVIEW_FIRST, MEETING_HOW } from "@/lib/applications/intakes/apply/outcome";
export const INTERVIEW_CANT_MAKE_IT = `If you can’t make it, email ${SOCIETY_ADDRESS} and we’ll find another time.`;

// The waiting list
export { WAITING_LIST_FIRST, WAITING_LIST_WE_WILL_EMAIL } from "@/lib/applications/intakes/apply/outcome";
export const WAITING_LIST_NO_LONGER = `If you no longer want a place, email ${SOCIETY_ADDRESS} and tell us.`;

// Another course
export const suggestTitle = (course: string | null) =>
  course ? `We think ${course} suits you better` : "We think another course suits you better";
export const SAVED_ANSWERS_LINE = "Your saved answers are already filled in, so it’s only that course’s own questions left.";
export const applyFor = (course: string) => `Apply for ${course}`;
export const TELL_ME_WHEN_OPEN = "Tell me when it opens";
export const TELL_ME_NEXT = "Tell me about the next intake";
export const LEAVE_FROM_COURSE_PAGE = "Leave from your course page.";
export const SEE_INVITATION = "See your invitation";

// Not this time
export const NOT_THIS_TIME_TITLE = "Not this time";
export const NOT_THIS_TIME_TAIL = "We’d love you at our events in the meantime, and we’ll tell you when the next intake opens.";
export const SEE_EVENTS = "See upcoming events";

// Closed
export const CLOSED_LINE = "This application is closed.";

// What a person said, after they said it
const on = (label: string | null) => (label ? ` on ${label}` : "");
export const saidComing = (label: string | null) => `You told us you’re coming${on(label)}.`;
export const saidCannot = (label: string | null, placeGone: boolean) =>
  placeGone ? `You told us you can’t make it${on(label)}. We’ve given your place back.` : `You told us you can’t make it${on(label)}.`;
export const saidAccepted = (label: string | null) => `You accepted the invitation${on(label)}.`;
export const saidDeclined = (label: string | null) => `You said no thanks${on(label)}.`;

// Pressing
export const SENDING = "Sending…";
export const COULD_NOT_REACH = "We couldn’t reach the site, so nothing was recorded. Check your connection and try again.";
export const COULD_NOT_RECORD = "We couldn’t record that. Try again in a moment.";
