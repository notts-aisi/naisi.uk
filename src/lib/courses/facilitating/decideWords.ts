import { COULD_NOT_SEND_DECISION, testFirst } from "@/lib/applications/intakes/decide/model";
import { peopleWords } from "@/lib/words/emails";
import type { FacilitatorDecision } from "./application";
import * as C from "./coFacilitatorWords";

/**
 * EVERY SENTENCE OF READING AND DECIDING AN APPLICATION TO FACILITATE, in one
 * place: the page staff read one on, its decision panel, the list on the
 * Facilitators view, the routes' refusals, and the two emails a decision
 * sends. Pure, so a client component, a route and a test say the same words.
 *
 * The two emails are the owner's words exactly, as he typed them (straight
 * apostrophes included); each part is here once, so a change of words is one
 * line and its test stops counting (`emailTests`).
 */

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export const BACK_TO_FACILITATORS = "Back to facilitators";
/** A reviewer's way back: the intake's Review tab, their own page (the Facilitators view is the lead's and an admin's). */
export const BACK_TO_REVIEW = "Back to review";
export const TO_DECIDE = "To decide";
/** In place of "To decide", to a decider, for an undecided application whose person holds a standing on the run. */
export const ALREADY_A_FACILITATOR = "Already a facilitator";
export const appliedToFacilitateOn = (day: string) => `Applied to facilitate, ${day}`;
/** Where this application stands among those still to decide, oldest sent first. */
export const toDecideCount = (n: number, of: number) => `${n} of ${of} to decide`;
export const NEXT = "Next";
export const ABOUT_THEM = "About them";
export const STUDYING = "Studying";
export const DONE_THIS_COURSE = "Done this course";
export const MAIN_CAMPUS = "Main campus";
export const WHEN_THEYRE_FREE = "When they’re free";
/** The groups of the run they can make, said together ("Groups A and C"). */
export const canMakeGroups = (groups: string) => `Can make ${groups}`;
export const THEIR_ANSWERS = "Their answers";
/** Over the panel a decider chooses on. */
export const YOUR_DECISION = "Your decision";
/** Over a decision already made, or one nobody can make, which every reader reads. */
export const DECISION = "Decision";
export const YES = "Yes";
export const NO = "No";
/** What the course's own decide page says of an About you with nothing in it. */
export const NOTHING_SAID = "Nothing said.";

/**
 * Who a sentence names when their account holds no name: "This person" at a sentence's start, "this person" inside
 * one, so it reads rightly wherever it lands.
 */
export const THIS_PERSON_START = "This person";
export const THIS_PERSON = "this person";
/** A name handed in as it sits inside a sentence, as it starts one: "This person" for "this person", any other as it is. */
export const atSentenceStart = (name: string) => (name === THIS_PERSON ? THIS_PERSON_START : name);

/** Who decided, when their account has been deleted since. */
export const DECIDER_GONE = "an account since deleted";
/** "Decided: Facilitator, by {name}, {day}." once a decision is on the record; an offer says who offered it. */
export const decidedLine = (decision: FacilitatorDecision, by: string, day: string) =>
  decision === "co-facilitator" ? C.offeredLine(by, day) : `Decided: ${DECISION_WORD[decision]}, by ${by}, ${day}.`;

/**
 * THE DECISION PANEL'S CHOICES, IN ORDER: one entry each, so another outcome is
 * one more entry here (its word, its line and its button) and one more case
 * in the decision's writer, never a new panel.
 */
export type DecisionChoice = {
  decision: FacilitatorDecision;
  label: string;
  /** What the card says under its word, naming the person as a sentence starts with them: a line, or paragraphs. */
  line: (name: string) => string | readonly string[];
  /** The button once it is chosen, naming the person. */
  button: (name: string) => string;
  /** Whether the decider may write a note to the person with it. */
  note: boolean;
};

export const DECISION_WORD: Record<FacilitatorDecision, string> = {
  facilitator: "Facilitator",
  "co-facilitator": "Co-facilitator",
  no: "No",
};

export const makeFacilitator = (name: string) => `Make ${name} a facilitator and email them`;
export const sayNo = (name: string) => `Say no and email ${name}`;

export const DECISION_CHOICES: readonly DecisionChoice[] = [
  { decision: "facilitator", label: DECISION_WORD.facilitator, line: () => "Runs a group of their own.", button: makeFacilitator, note: false },
  { decision: "co-facilitator", label: DECISION_WORD["co-facilitator"], line: C.coFacilitatorCard, button: C.offerCoFacilitator, note: false },
  { decision: "no", label: DECISION_WORD.no, line: () => "Tells them kindly, with your note if you add one.", button: sayNo, note: true },
];

/** The line under every button that emails one person. */
export const EMAILS_ONE = `Emails ${peopleWords(1)}.`;
/** The note's label: it is a message to the person, who reads it in the email. */
export const noteLabel = (name: string) => `Your note to ${name} (optional)`;
/** The most a note holds, in characters. */
export const NOTE_MAX = 1000;

// ---------------------------------------------------------------------------
// The list on the Facilitators view
// ---------------------------------------------------------------------------

export const APPLICATIONS_TO_FACILITATE = "Applications to facilitate";
export const appliedOn = (day: string) => `Applied ${day}`;
export const READ_THEIR_APPLICATION = "Read their application";

// ---------------------------------------------------------------------------
// The emails
// ---------------------------------------------------------------------------

/** One email as it is drawn: its subject, its paragraphs, a button or none, and a second button beside it (the offer's alone). */
export type DecisionEmail = {
  subject: string;
  paragraphs: string[];
  button: { label: string; href: string } | null;
  secondButton?: { label: string; href: string };
};

const greetingName = (firstName: string) => firstName.trim() || "there";

/** "You're facilitating [course]": the owner's words, to somebody made a facilitator. */
export function facilitatorYesEmail(values: { firstName: string; courseName: string; link: string }): DecisionEmail {
  return {
    subject: `You're facilitating ${values.courseName}`,
    paragraphs: [
      `Hi ${greetingName(values.firstName)}, thank you for applying. We'd like you to run a group on ${values.courseName} this term. We'll give you a group once we have the groups' times, and tell you its day, time and campus then.`,
    ],
    button: { label: "See what happens next", href: values.link },
  };
}

/** "Your application to facilitate [course]": the owner's words, with the decider's own words where they wrote some. */
export function facilitatorNoEmail(values: { firstName: string; courseName: string; note: string }): DecisionEmail {
  const note = values.note.trim();
  return {
    subject: `Your application to facilitate ${values.courseName}`,
    paragraphs: [
      `Hi ${greetingName(values.firstName)}, thank you for applying to facilitate. We won't be asking you to run a group this term.`,
      ...(note ? [note] : []),
      "You're very welcome to take part in a course, and to apply again another term.",
    ],
    button: null,
  };
}

/**
 * What one decision's email is drawn with: the person's first name, the course, the decider's note, the page its
 * button opens (their Home, or for an offer their own page of the application), the day an offer asks them to answer
 * by, and (putting a co-facilitator back) their group.
 */
export type DecisionEmailValues = { firstName: string; courseName: string; note: string; link: string; answerBy: string; group: string };

/**
 * EACH EMAIL, BY ITS KIND: what draws it, and whether it has a button to a page of this site (their Home, or the offer's
 * own page), so it cannot go from a copy of the site that does not know its own address. Records over every kind, so a
 * kind added to `DecisionEmailKind` without its email fails the typecheck, never falls through to another's.
 */
export const DECISION_EMAIL: Record<DecisionEmailKind, (values: DecisionEmailValues) => DecisionEmail> = {
  yes: facilitatorYesEmail,
  no: facilitatorNoEmail,
  "co-facilitator": C.coFacilitatorOfferEmail,
};
export const LINKS_HOME: Record<DecisionEmailKind, boolean> = { yes: true, no: false, "co-facilitator": true };

/**
 * EVERY EMAIL A TEST TO YOURSELF IS TAKEN OF ON THIS PAGE'S TESTS: each decision's, and putting a co-facilitator back to
 * a participant ("Your part in …"), which the Facilitators view's list of co-facilitators sends.
 */
export const TESTED_EMAIL: Record<TestedEmailKind, (values: DecisionEmailValues) => DecisionEmail> = { ...DECISION_EMAIL, "put-back": C.putBackEmail };

/** The fixed values a test is drawn with, where a person's own would go: its fingerprint is taken with these. */
export const DECISION_SAMPLE = {
  firstName: "Sample",
  courseName: "Sample course",
  link: "https://example.org/dashboard",
  note: "",
  answerBy: "Sample day",
  group: "Sample group",
};

// ---------------------------------------------------------------------------
// The test to yourself
// ---------------------------------------------------------------------------

/** Which email a decision sends: the decision it goes with ("co-facilitator" is the offer's). */
export type DecisionEmailKind = "yes" | "no" | "co-facilitator";
export const DECISION_EMAIL_KINDS: readonly DecisionEmailKind[] = ["yes", "no", "co-facilitator"];
/** Which email a test is of: each decision's, and putting a co-facilitator back. */
export type TestedEmailKind = DecisionEmailKind | "put-back";
export const TESTED_EMAIL_KINDS: readonly TestedEmailKind[] = [...DECISION_EMAIL_KINDS, "put-back"];

/** The email each decision sends, every decision named. */
export const EMAIL_OF: Record<FacilitatorDecision, DecisionEmailKind | null> = { facilitator: "yes", "co-facilitator": "co-facilitator", no: "no" };

export const TEST_LABEL: Record<TestedEmailKind, string> = {
  yes: "“You're facilitating”",
  no: "“Your application to facilitate”",
  "co-facilitator": "“An offer for”",
  "put-back": "“Your part in”",
};
export const SEND_A_TEST = "Send a test to yourself";
/** The house refusal of an email not tested for this intake as it is worded now. */
export const testFirstOf = (kind: TestedEmailKind) => testFirst(TEST_LABEL[kind]);
export const testWent = (kind: TestedEmailKind, to: string) => `The ${TEST_LABEL[kind]} test went to ${to}.`;
export const TEST_NOT_SENT = "Could not send the test. Try again.";

// ---------------------------------------------------------------------------
// After a decision
// ---------------------------------------------------------------------------

const DECIDED_AND_EMAILED: Record<FacilitatorDecision, (first: string) => string> = {
  facilitator: (first) => `Made ${first} a facilitator and emailed them.`,
  "co-facilitator": C.offeredAndEmailed,
  no: (first) => `Said no and emailed ${first}.`,
};
export const decidedAndEmailed = (decision: FacilitatorDecision, first: string) => DECIDED_AND_EMAILED[decision](first);
export const decidedNotEmailed = (first: string) => `That’s decided, but the email to ${first} didn’t go.`;
/** Nobody can say whether the decision's email reached them: the second sentence of the answer after a send that threw, and the card's line while its stamp stands. */
export const emailMayHaveGone = (first: string) => `Nobody can say whether the email to ${first} went.`;
export const decidedMayHaveGone = (first: string) => `That’s decided. ${emailMayHaveGone(first)}`;

// ---------------------------------------------------------------------------
// An email that did not go, read from the record on every later read
// ---------------------------------------------------------------------------

/** Under "Decided: …" while the decision's email has not gone. */
export const emailDidntGo = (first: string) => `The email to ${first} didn’t go.`;
/** The same on the application's row on the Facilitators view. */
export const EMAIL_DIDNT_GO = "Email didn’t go";
/** On the row while nobody can say whether the email went (a send of it threw): the house's words for such a row. */
export const EMAIL_MAY_NOT_HAVE_GONE = "Email may not have gone";
/** The one press that sends that same email, for an admin or the intake's lead. */
export const SEND_THE_EMAIL_AGAIN = "Send the email again";
/** While a claim on the email stands: no press. */
export const BEING_SENT_NOW = "That email is being sent now.";
/** A press on an email that went since the page was drawn. */
export const GONE_ALREADY = "That email has gone already.";
/** A fault at our end on that press: the house's sentence for a send that failed. */
export const COULD_NOT_SEND = COULD_NOT_SEND_DECISION;

// ---------------------------------------------------------------------------
// Refusals
// ---------------------------------------------------------------------------

export const NOT_FOUND = "Not found";
export const SAY_WHICH = "Choose Facilitator, Co-facilitator or No.";
export const NOTE_TOO_LONG = "A note can be at most 1,000 characters.";
export const SAY_WHICH_EMAIL = "Say which email to test.";
export const ALREADY_DECIDED = "This application has been decided already.";
export const COULD_NOT_DECIDE = "We could not save that decision. Try again in a moment.";
