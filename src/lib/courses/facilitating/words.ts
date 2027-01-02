import { testFirst } from "@/lib/applications/intakes/decide/model";
import { goByNameOf } from "@/lib/names/staffName";

/**
 * EVERY SENTENCE OF ADDING A FACILITATOR BY HAND AND ASKING FOR THEIR
 * AVAILABILITY, in one place: the dialog, the list of facilitators with no
 * group, the routes' refusals, and the email. Pure, so a client component and
 * a route say the same words.
 *
 * The email's body is the owner's, exactly. Its subject, greeting and button
 * are each here once (`ADDED_SUBJECT`, `addedGreeting`, `TELL_US_WHEN`), so a
 * change of words is one line.
 */

// ---------------------------------------------------------------------------
// Somebody whose account holds no name at all
// ---------------------------------------------------------------------------

/** What a staff screen, and an invitation as it is kept, call an account that holds no name at all, where its whole name goes. */
export const NO_NAME = "That person";

/**
 * The first name a sentence uses, from a name a staff screen was shown: its first word, or "" for no name at all (the
 * stand-in above, or nothing). Never a word cut from the stand-in.
 */
export function sentenceFirstOf(name: string): string {
  const shown = name.trim();
  return shown && shown !== NO_NAME ? (shown.split(/\s+/)[0] ?? "") : "";
}

/**
 * WHERE A SENTENCE PUTS A FIRST NAME AND THE ACCOUNT HOLDS NONE (a first name of ""): "this person" inside the
 * sentence, "This person" where the name opens it, and so "this person’s" where it owns something. One rule, said by
 * the routes and by the dialogs alike, for every sentence of inviting a facilitator that names the person and for the
 * sentences of adding one that the invitation and the two dialogs share. The dialogs take the first name the server
 * answers and cut nothing from a name themselves.
 */
export const nameInside = (first: string) => (first.trim() ? first : "this person");
export const nameOpening = (first: string) => (first.trim() ? first : "This person");

// ---------------------------------------------------------------------------
// The email: "You’re a facilitator for {course}"
// ---------------------------------------------------------------------------

/** The subject. */
export const addedSubject = (course: string) => `You’re a facilitator for ${course}`;
/** The greeting, its own paragraph. */
export const addedGreeting = (firstName: string) => `Hi ${firstName.trim() || "there"},`;
/**
 * The first name the email greets, read off the person's account: the first
 * word of the name they go by, or "" when it holds none (the greeting is then
 * "Hi there,"). The email and the list's preview of it both take it from
 * here, so the preview greets the person as the email will.
 */
export function greetedFirstNameOf(account: unknown): string {
  return (goByNameOf(account) ?? "").trim().split(/\s+/)[0] ?? "";
}
/** The body, the owner's words: the button after it is the link. */
export const addedBody = (course: string) =>
  `You've been added as a facilitator for ${course}. Tell us when you're free and which campuses you can get to, so we can give you a group:`;
/** The button, which opens their own page for when they are free. */
export const TELL_US_WHEN = "Tell us when you’re free";

/** One email as it is drawn: its subject, its paragraphs and its one button. */
export type FacilitatorAddedEmail = { subject: string; paragraphs: string[]; button: { label: string; href: string }; after: string[] };

/** The email, whole, for one person on one course. */
export function facilitatorAddedEmail(values: { firstName: string; courseName: string; link: string }): FacilitatorAddedEmail {
  return {
    subject: addedSubject(values.courseName),
    paragraphs: [addedGreeting(values.firstName), addedBody(values.courseName)],
    button: { label: TELL_US_WHEN, href: values.link },
    after: [],
  };
}

/** The fixed values a test is drawn with, where a person's own would go: its fingerprint is taken with these. */
export const ADDED_SAMPLE = { firstName: "Sample", courseName: "Sample course", link: "https://example.org/applications/sample-term/sample-course/free" };

// ---------------------------------------------------------------------------
// The test to yourself
// ---------------------------------------------------------------------------

/** The email as a test names it. */
export const TEST_LABEL = "“You’re a facilitator”";
/** The house refusal of an email not tested for this intake as it is worded now. */
export const TEST_FIRST = testFirst(TEST_LABEL);
export const SEND_ME_THE_TEST = `Send me the ${TEST_LABEL} test`;
export const testWent = (to: string) => `The ${TEST_LABEL} test went to ${to}.`;
export const TEST_NOT_SENT = "Could not send the test. Try again.";

// ---------------------------------------------------------------------------
// The dialog "Add a facilitator"
// ---------------------------------------------------------------------------

export const ADD_A_FACILITATOR = "Add a facilitator";
export const NAME_OR_EMAIL = "Name or email";
export const COURSE = "Course";
/** The dialog's course line: "{course} · {term}", or the course alone when the term has no label. */
export const courseAndTerm = (course: string, term: string) => (term.trim() ? `${course} · ${term.trim()}` : course);
/** "{Name} is a facilitator at once, with no application." */
export const atOnce = (name: string) => `${nameOpening(name)} is a facilitator at once, with no application.`;
/** What adding by hand means for giving them a group. */
export const groupOnceKnown = (name: string) =>
  `You can give ${nameInside(name)} a group once we know when they’re free and their main campus. Until then they show as “Availability needed”.`;
export const EMAIL_THEM_A_LINK = "Email them a link to give their availability and main campus";
export const UNTICK_IT = "Untick it and nobody is emailed. You can ask later from People.";
export const NOT_NOW = "Not now";
/** The add's button: "Add and email {Name}" while the box is ticked, "Add {Name}" when it is not. */
export const addButton = (name: string, emailing: boolean) => (emailing ? `Add and email ${nameInside(name)}` : `Add ${nameInside(name)}`);

/** The found card's line, by where the person stands on this course. */
export const FOUND_FREE = "Has an account. Not on this course yet.";
/** Somebody who takes part in the course: the card's first sentence alone, so nothing untrue is said of them. */
export const FOUND_TAKES_PART = "Has an account.";
export const FOUND_ALREADY = "Already a facilitator on this course.";
export const foundFacilitates = (group: string) => `Already facilitates ${group}.`;

/** After an add. */
export const added = (first: string, emailed: boolean) => (emailed ? `Added ${first} and emailed them.` : `Added ${first}. Nobody was emailed.`);
export const addedNotEmailed = (first: string) => `Added ${first}. The email didn’t go, so ask for their availability again later.`;
export const addedMayHaveGone = (first: string) => `Added ${first}. Nobody can say whether the email to ${first} went, so it won’t be sent again today.`;
export const addedNoAddress = (first: string) => `Added ${first}. There’s no email address on their account, so nobody was emailed.`;

// ---------------------------------------------------------------------------
// A facilitator's own Home before they have a group (one card a course)
// ---------------------------------------------------------------------------

/** While Availability needed: the email's second sentence, on screen, then `TELL_US_WHEN` to their own free page. */
export const TELL_US_FOR_A_GROUP = "Tell us when you’re free and which campuses you can get to, so we can give you a group.";
/** Once it is given (or never needed): the words the yes to an application to facilitate says. */
export const GROUP_ONCE_WE_HAVE_TIMES = "We’ll give you a group once we have the groups’ times, and tell you its day, time and campus then.";

// ---------------------------------------------------------------------------
// The list "Facilitators with no group yet"
// ---------------------------------------------------------------------------

export const WITH_NO_GROUP_YET = "Facilitators with no group yet";
export const addedByHandOn = (day: string | null) => (day ? `Added by hand, ${day}` : "Added by hand");
export const AVAILABILITY_NEEDED = "Availability needed";
export const emailedNoAnswer = (day: string) => `Emailed ${day}, no answer`;
export const availabilityGivenOn = (day: string) => `Availability given ${day}`;
export const NOT_KNOWN_YET = "Not known yet";
export const NO_GROUP_YET = "No group yet";
export const NEEDS_AVAILABILITY_FIRST = "Needs availability first";
export const ASK_FOR_THEIR_AVAILABILITY = "Ask for their availability";
export const REMINDERS_OPEN_FIRST = "Each reminder opens first, so you can read it before it goes.";
/** The ask dialog's button: one person, named. */
export const emailName = (name: string) => `Email ${nameInside(name)}`;
export const askMayHaveGone = (first: string) => `Nobody can say whether the email to ${first} went, so it won’t be sent again today.`;
export const asked = (first: string, emailed: boolean) =>
  emailed ? `Emailed ${first} to ask for their availability.` : `The email to ${first} didn’t go. Try again later.`;

// ---------------------------------------------------------------------------
// Refusals
// ---------------------------------------------------------------------------

export const NOT_FOUND = "Not found";
export const SAY_WHO = "Choose somebody to add.";
export const SAY_HOW = "Say whether to email them.";
export const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";
export const COULD_NOT_ADD = "We could not add them. Try again in a moment.";
export const COULD_NOT_ASK = "We could not send that. Try again in a moment.";
export const NO_RUN = "This course isn’t set up on the site yet, so nobody can facilitate it.";
/** An account that is there and not approved (waiting, or turned down). */
export const notApproved = (name: string) => `${name} can’t be added: their account isn’t approved.`;
/** Asking somebody whose account is no longer approved. */
export const askNotApproved = (name: string) => `${nameOpening(name)} can’t be emailed: their account isn’t approved.`;
/** Asking somebody whose account holds no address: trying again never helps. */
export const noAddress = (name: string) => `There’s no email address on ${nameInside(name)}’s account, so they can’t be emailed.`;
export const alreadyAFacilitator = (name: string) => `${nameOpening(name)} is already a facilitator on this course.`;
export const alreadyFacilitates = (name: string, group: string) => `${nameOpening(name)} already facilitates ${group}.`;
/** Naming somebody on a group while their availability is needed. */
export const cantBeGivenAGroupYet = (name: string) =>
  `${name} can’t be given a group yet: we don’t know when they’re free and their main campus. Ask for their availability from the facilitators’ list.`;
export const askedToday = (name: string) => `${name} was asked today. You can ask again tomorrow.`;
export const availabilityAlreadyGiven = (name: string) => `${name} has given their availability already.`;
export const notAFacilitatorHere = (name: string) => `${name} isn’t a facilitator on this course.`;
export const NO_SITE_ADDRESS = "This copy of the site doesn’t know its own address, so the email can’t link to the page.";
