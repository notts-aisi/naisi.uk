import { SOCIETY_ADDRESS } from "@/lib/applications/intakes/apply/replyRules";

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
