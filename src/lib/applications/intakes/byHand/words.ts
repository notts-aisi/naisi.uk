import { testFirst } from "../decide/model";

/**
 * EVERY WORD OF GIVING SOMEBODY A PLACE BY HAND: the dialog "Add somebody" on
 * an intake's People tab, the route's refusals and questions, the email the
 * person is sent ("You have a place on …"), the sentences their own page says
 * about the place, and the email that asks somebody with no account to make
 * one first ("Join NAISI").
 *
 * The two emails' words are the approved ones, exactly, with the slots filled
 * from records; the page says the email's sentences but its last. Pure and
 * client safe: the dialog, the route, the page and the tests read the same
 * sentences.
 */

// ---------------------------------------------------------------------------
// The email: "You have a place on [course], [term]"
// ---------------------------------------------------------------------------

/** The email's subject. */
export const addedSubject = (course: string, term: string) => `You have a place on ${course}, ${term}`;

/** The email's one button, which only opens the person's own page. */
export const SEE_YOUR_PLACE = "See your place";

/** "[who] has given you a place on [course] this term." The giver as staff are named to applicants: their first name, or NAISI. */
export const givenYouAPlace = (who: string, course: string) => `${who.trim() || "NAISI"} has given you a place on ${course} this term.`;

/** "Week 1 starts on [day].", said only while week 1 is still to come. */
export const weekOneStarts = (day: string) => `Week 1 starts on ${day}.`;

/** "Your group is [group], [day and time], [campus].": a group they have been told, each part only when it is set. */
export function yourGroupIs(group: { name: string; when: string | null; campus: string | null }): string {
  return `Your group is ${[group.name, group.when, group.campus].filter((part): part is string => Boolean(part && part.trim())).join(", ")}.`;
}

/** "We’ll confirm your group’s day, time and campus by [day].": before the groups have gone out. */
export const confirmGroupBy = (day: string) => `We’ll confirm your group’s day, time and campus by ${day}.`;

export const NOTHING_TO_DO_NOW = "You don’t need to do anything now.";
export const IF_YOU_CANT = "If you can’t take the place, press the button and tell us.";

/** What one place given by hand says, to its email and its page: each part only when it applies. */
export type AddedFacts = {
  /** The giver's first name, as staff are named to applicants. */
  who: string;
  courseName: string;
  /** "{day}" while week 1 is still to come; null once it has started, or with no day set. */
  week1: string | null;
  /** A group they have been told, or null. */
  group: { name: string; when: string | null; campus: string | null } | null;
  /** The day their group will be confirmed by, before the groups go out; null otherwise. */
  groupsBy: string | null;
};

/** The sentences the email and the page share, in order: everything the email says but its greeting and last sentence. */
export function addedSentences(facts: AddedFacts): string[] {
  return [
    givenYouAPlace(facts.who, facts.courseName),
    ...(facts.week1 ? [weekOneStarts(facts.week1)] : []),
    ...(facts.group ? [yourGroupIs(facts.group)] : facts.groupsBy ? [confirmGroupBy(facts.groupsBy)] : []),
    NOTHING_TO_DO_NOW,
  ];
}

/** The email's one paragraph: "Hi [first name]," then the sentences, then the last one. */
export function addedParagraph(firstName: string, facts: AddedFacts): string {
  return `Hi ${firstName.trim() || "there"}, ${[...addedSentences(facts), IF_YOU_CANT].join(" ")}`;
}

// ---------------------------------------------------------------------------
// The email: "Join NAISI"
// ---------------------------------------------------------------------------

export const JOIN_SUBJECT = "Join NAISI";
export const MAKE_AN_ACCOUNT = "Make an account";
/** "Hi, [who] at NAISI would like to add you to [course]. You’ll need an account first: …" */
export const joinFirstParagraph = (who: string, course: string) =>
  `Hi, ${who.trim() || "Somebody"} at NAISI would like to add you to ${course}. You’ll need an account first: it takes a few minutes and asks for your university email.`;
export const JOIN_IGNORE = "If you weren’t expecting this, you can ignore it.";

// ---------------------------------------------------------------------------
// The test to yourself, before either email can go from an intake
// ---------------------------------------------------------------------------

/** Each email as a test names it: its subject, or the part of it every course shares. */
export const TEST_LABEL = { added: "“You have a place”", "join-link": "“Join NAISI”" } as const;
/** "Send yourself the “You have a place” test first. …": the refusal every intake email's test gives (`testFirst`). */
export const testFirstFor = (email: keyof typeof TEST_LABEL) => testFirst(TEST_LABEL[email]);
/** The button that sends the test, in the form the decide dialogs use: "Send me the {label} test". */
export const sendMeTheTest = (email: keyof typeof TEST_LABEL) => `Send me the ${TEST_LABEL[email]} test`;
/** After a test went. "You have a place" is two emails, its two forms, as the Interview test is two. */
export const testWent = (email: keyof typeof TEST_LABEL, to: string) =>
  email === "added"
    ? `The ${TEST_LABEL.added} test went to ${to}, as two emails: one before the groups go out, and one with a group.`
    : `The ${TEST_LABEL["join-link"]} test went to ${to}.`;
export const TEST_NOT_SENT = "Could not send the test. Try again.";
export const SAY_WHICH_TEST = "Say which email to test.";

// ---------------------------------------------------------------------------
// The dialog
// ---------------------------------------------------------------------------

export const ADD_SOMEBODY = "Add somebody";
export const WHO = "Who";
export const FIND_PLACEHOLDER = "Type a name or an email address";
export const THEYLL_BE_A = "They’ll be a";
export const PARTICIPANT = "Participant";
export const PARTICIPANT_LINE = "Holds a place on the course";
export const GROUP = "Group";
export const CHOOSE_NOW = "Choose now";
export const PLACE_LATER = "Place later";
export const CHOOSE_A_GROUP = "Choose a group";
export const ADD_WITHOUT_EMAILING = "Add without emailing";
export const CANCEL = "Cancel";
export const GO_BACK = "Go back";
/** "Add and email {first name}": a button that emails names the one person. */
export const addAndEmail = (firstName: string) => `Add and email ${firstName.trim() || "them"}`;
export const NO_ACCOUNT = "No account?";
export const SEND_A_LINK_FIRST = "Send them a link to join first";
export const THEIR_ADDRESS = "Their email address";
export const SEND_THEM_A_LINK = "Send them a link";
/** What the link to join first emails: the one address typed. */
export const linkSent = (address: string) => `Sent a link to ${address}. Add them here once they have joined.`;
export const FINDING = "Finding…";
export const NOBODY_FOUND = "Nobody with an account matches that.";
export const TYPE_TWO_LETTERS = "Type at least two letters of their name, or their whole email address.";

/**
 * The line under a found account's name, by where they stand on this course: what the add will do with them. Each
 * standing the add refuses (`./standing.ts`) has its line here, said as the refusal says it.
 */
export const FOUND_LINE = {
  free: "Has an account. Not on this course yet.",
  waiting: "Waiting for their account to be approved. Not on this course yet.",
  here: "Already on this course.",
  applied: "Has applied to this course. Decide it on their application.",
  started: "Has started an application to this course. Decide their place once they send it.",
  invited: "Has been invited to this course and hasn’t answered yet.",
  "gave-up": "Gave up their place on this course, so it can’t be given again by hand.",
  ended: "Their place on this course has ended, so it can’t be given again by hand.",
} as const;
export type FoundState = keyof typeof FOUND_LINE;

/** The group's choice: "{group} · {day} {time} · {n} places left". */
export function groupChoiceWords(name: string, when: string | null, left: string): string {
  return [name, when, left].filter((part): part is string => Boolean(part && part.trim())).join(" · ");
}

/** "Added by hand, {day}": the Offers view's line under the name. */
export const addedOn = (day: string | null) => (day ? `Added by hand, ${day}` : "Added by hand");
/** The outline mark on a person given a place by hand. */
export const ADDED_BY_HAND = "Added by hand";

// ---------------------------------------------------------------------------
// What the route answers
// ---------------------------------------------------------------------------

export const NOT_FOUND = "Not found";
export const SAY_WHO = "Choose somebody to add.";
export const SAY_HOW = "Choose a group or none, and whether to email them.";
export const TYPE_AN_ADDRESS = "Type their email address.";
export const NOT_YOURSELF = "You can’t give yourself a place on a course you run.";
export const ACCOUNT_REFUSED = "That account was turned down in Approvals, so it can’t be given a place.";
/** A waiting account whose university email is not confirmed yet. */
export const waitingUnconfirmed = (first: string) =>
  `${first}’s account is waiting for approval and their university email isn’t confirmed yet, so they can’t be given a place until it is.`;
export const hasApplied = (first: string) => `${first} has applied to this course. Decide their place on their application.`;
export const hasStarted = (first: string) => `${first} has started an application to this course. Decide their place once they send it.`;
export const isInvited = (first: string) => `${first} has been invited to this course and hasn’t answered yet.`;
export const alreadyHere = (first: string) => `${first} already has a place on this course.`;
/** Somebody who gave the place back, or said no to an invitation, before any seat: not given it again by hand. */
export const gaveItUp = (first: string) => `${first} gave up their place on this course, so it can’t be given again by hand.`;
export const placeEndedHere = (first: string) => `${first}’s place on this course has ended, so it can’t be given again by hand.`;
export const NO_RUN = "This course has no run on the site yet, so nobody can be given a place on it.";
export const NOT_A_GROUP = "That group isn’t one of this course’s groups now. Reload and choose again.";
/** Once the groups have gone out, the email says their group: so it needs one. */
export const GROUP_TO_EMAIL = "The groups have gone out, so choose their group to email them, or add them without emailing.";
/**
 * A place given by hand, with or without its email, while the intake's week 1 is not set: the place says the day week
 * 1 starts, to the email and the person's own page. The pair of DAY_TO_EMAIL, and of the refusal an offer meets.
 */
export const WEEK_ONE_TO_ADD =
  "Set when week 1 starts, in Settings under Dates, before you add somebody: a place tells them the day week 1 starts.";
/** Before the groups have gone out, the email promises a day: so it needs one. */
export const DAY_TO_EMAIL =
  "Set when groups go out, in Settings under Dates, to email them: the email tells them when they’ll hear about their group. Or add them without emailing.";
/** Before the groups have gone out, with the day they were due to go out already gone: said as the tree says a day gone. */
export const dayToEmailPassed = (day: string) =>
  `Groups were due to go out on ${day}, so this email can’t promise a day. Change when groups go out, in Settings under Dates, to email them, or add them without emailing.`;
export const NO_ADDRESS = "They have no email address on file, so add them without emailing.";
export const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";
export const COULD_NOT_ADD = "We could not add them. Try again in a moment.";
/**
 * An add with a group and its email while the course's run is held: by a press of Send groups, or by another such add,
 * which hold it the same way. Refused, nothing written. True of either.
 */
export const RUN_HELD = "Groups are being sent or somebody else is being added. Try again in a minute.";
/** After an add: who was added, and whether they were emailed. */
export const added = (first: string, emailed: boolean) => (emailed ? `Added ${first} and emailed them.` : `Added ${first}. Nobody was emailed.`);
export const addedNotEmailed = (first: string) => `Added ${first}. The email didn’t go, so tell them yourself.`;
/**
 * Placed in a group once the groups have gone out, and the email that would have told them did not go: they are still
 * owed it. Only an admin publishes the groups, so an admin is told publishing will tell them, and a lead that they
 * will be told when the groups are published.
 */
export const addedNotEmailedUntold = (first: string, admin = true) =>
  admin
    ? `Added ${first}. The email didn’t go, so they haven’t been told their group yet: publishing the groups will tell them, or tell them yourself.`
    : `Added ${first}. The email didn’t go, so they haven’t been told their group yet: they will be when the groups are published, or tell them yourself.`;
/**
 * The mail call threw in a way that may have handed the email over: said in the words the board that offers freed
 * places uses for an email nobody can vouch for, then what staff can do, as the add's other failures end. Nothing
 * sends it again, and a seat it named the group of is stamped told.
 */
export const addedMayHaveGone = (first: string) =>
  `Added ${first}. Nobody can say whether the email to ${first} went, so it won’t be sent again: tell them yourself.`;

/** The warning before an add past the places set on the intake: "That’s {n} people with a place, for {m} places." */
export const overPlacesLead = (holding: number, places: number) =>
  `That’s ${holding} ${holding === 1 ? "person" : "people"} with a place, for ${places} ${places === 1 ? "place" : "places"}.`;
/** The question an add asks with its warnings: each warning's sentence, then "Add anyway?". Warnings never refuse. */
export const addQuestion = (leads: readonly string[]) => `${leads.join(" ")} Add anyway?`;
export const TAKEN_OFF_TERM = "This course has been taken off its term, so nobody can be given a place on it.";
export const facilitatesHere = (first: string) =>
  `${first} facilitates a group on this course. Give them a place with Place later, then place them on the Groups tab.`;
/** The yes to every question an add asks: "Add anyway and email {first name}", or without emailing. */
export const addAnyway = (firstName: string, emailing: boolean) => (emailing ? `Add anyway and email ${firstName.trim() || "them"}` : "Add anyway");

/** The link to join first: what its route answers. */
export const NOT_AN_ADDRESS = "That isn’t an email address.";
export const ALREADY_LINKED_TODAY = "A link to join this course already went to that address today. Try again tomorrow.";
export const LINK_NOT_SENT = "The link didn’t go. Try again in a moment.";
export const NO_SITE_ADDRESS = "This copy of the site doesn’t know its own address, so the email can’t link to the page.";
/** A second place this term, given by somebody who is not an admin, between courses not held alongside. */
export const SECOND_PLACE_BY_HAND = "This would be a second place this term, which only an admin can give. Ask an admin to add them.";
export const GROUP_CHANGED = "That group changed while you were adding them. Try again.";
