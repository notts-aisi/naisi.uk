import type { DecisionEmail } from "./decideWords";

/**
 * EVERY SENTENCE OF THE CO-FACILITATOR ROLE, in one place: the third outcome
 * on the decision panel of an application to facilitate, the offer the
 * person answers on their own page, their answer's confirmation, and putting
 * a co-facilitator back to a participant. Pure, so a client component, a
 * route and a test say the same words.
 *
 * A co-facilitator is a participant in a group who also reads the
 * facilitators' side of each week; it is NOT what the rest of the code means
 * by "co-facilitators" of a group (its other facilitators).
 *
 * The emails are the owner's words exactly, as he typed them (straight
 * apostrophes included); their subjects and greetings where he gave none are
 * the ones he approved. Each part is here once, so a change of words is one
 * line and its test to yourself stops counting.
 */

const greetingName = (firstName: string) => firstName.trim() || "there";

// ---------------------------------------------------------------------------
// The third outcome on the decision panel
// ---------------------------------------------------------------------------

export const CO_FACILITATOR = "Co-facilitator";
/** The choice's two lines, as the panel draws them under its word: a paragraph each. */
export const CO_FACILITATOR_LINES: readonly string[] = [
  "Takes part in a group like anybody else, with the same register, work and certificate.",
  "Can also read the facilitators’ side of each week, and is placed with an experienced facilitator.",
];
/** The card's third paragraph, under its two lines: what choosing it does. */
export const isAnOffer = (name: string) => `This is an offer. ${name} answers yes, or chooses to take part as a regular participant.`;
/** Everything the Co-facilitator card says under its word, three paragraphs, naming the person. */
export const coFacilitatorCard = (name: string): readonly string[] => [...CO_FACILITATOR_LINES, isAnOffer(name)];
export const offerCoFacilitator = (name: string) => `Offer ${name} co-facilitator and email them`;
/** The day the person is asked to answer by: the invitation's own label. */
export const ANSWER_BY = "Answer by";
export const CHOOSE_ANSWER_BY = "Choose a day to answer by, tomorrow or later.";

/** Beside "Emails 1 person.": the place the offer takes when they answer, or the one they hold. */
export const takesAPlace = (name: string, left: number) =>
  left === 1 ? `${name} takes the 1 place left on the course.` : `${name} takes 1 of the ${left} places left on the course.`;
export const holdsAPlaceAlready = (name: string) => `${name} already holds a place on the course.`;

/** Who may not be offered it, each with nothing written. */
export const decideTheirCourseFirst = (name: string) => `Decide ${name}’s application to the course first.`;
export const offerWaiting = (name: string) => `${name} has an offer of a place waiting for an answer.`;
export const placeEnded = (name: string) => `${name}’s place on this course has ended.`;
/** A lead's offer to somebody who holds a place on another course of the term: a second place is an admin's to give. */
export const SECOND_PLACE_OFFER = "This would be a second place this term, which only an admin can give. Ask an admin to make this offer.";

/** "Decided: Co-facilitator, offered by {name}, {day}.": the decided line of this outcome. */
export const offeredLine = (by: string, day: string) => `Decided: ${CO_FACILITATOR}, offered by ${by}, ${day}.`;
/** Under it, to a decider, once they answered. */
export const saidYesOn = (day: string) => `Said yes, ${day}`;
export const choseParticipantOn = (day: string) => `Chose to take part as a participant, ${day}`;

/** The decider is told, after the press. */
export const offeredAndEmailed = (first: string) => `Offered ${first} co-facilitator and emailed them.`;

// ---------------------------------------------------------------------------
// Email 11: the offer
// ---------------------------------------------------------------------------

/** The offer's words between the greeting and the buttons: the email's, and the card's on the person's own page. */
export const offerMiddle = (answerBy: string) => [
  "We'd like to offer you something a little different: to co-facilitate.",
  "You'd take part in a group like everybody else, with the same sessions, work and certificate, and you'd also see the facilitators' plan for each week and help an experienced facilitator run the session.",
  "If you'd rather simply take part, you can choose that and you'll have an ordinary place.",
  ...(answerBy ? [`Please answer by ${answerBy}.`] : []),
];
export const offerSubject = (courseName: string) => `An offer for ${courseName}`;

/** "An offer for [course]": the owner's words, with two buttons that both open the person's own page. */
export function coFacilitatorOfferEmail(values: { firstName: string; courseName: string; link: string; answerBy: string }): DecisionEmail {
  return {
    subject: offerSubject(values.courseName),
    paragraphs: [`Hi ${greetingName(values.firstName)}, thank you for applying to facilitate. ${offerMiddle(values.answerBy).join(" ")}`],
    button: { label: "Yes, I'll co-facilitate", href: values.link },
    secondButton: { label: "I'd rather take part as a participant", href: values.link },
  };
}

// ---------------------------------------------------------------------------
// The person's own page: the card, and their answer
// ---------------------------------------------------------------------------

export type CoFacilitatorAnswer = "yes" | "participant";

/**
 * An offer to co-facilitate as the person's own page draws it: open, with its title and the words of its email between
 * the greeting and the buttons; answered, with the sentence their answer's email says; or closed, when an answer
 * could only be refused, with the sentence a press would be told and no buttons.
 */
export type SentOffer =
  | { state: "open"; title: string; paragraphs: string[] }
  | { state: "answered"; title: string; line: string }
  /**
   * Open, but an answer could only be refused (what they held changed since, or a place on another course of the term
   * beside which no admin gave a second place): the sentence a press would be told, no buttons.
   */
  | { state: "closed"; title: string; line: string };
export const CO_FACILITATOR_ANSWERS: readonly CoFacilitatorAnswer[] = ["yes", "participant"];

/** The card's title: the email's subject. */
export const offerTitle = offerSubject;
export const YES_I_WILL = "Yes, I’ll co-facilitate";
export const RATHER_TAKE_PART = "I’d rather take part as a participant";
/** A second answer, from another tab or a second press. */
export const ANSWERED_ALREADY = "You’ve answered this offer.";
/** No offer of theirs on this course: not theirs, never made, or not this outcome. */
export const NO_OFFER = "There is no offer here.";
/** What they had on the course when the offer was made has changed since (a new application, or a place that ended). */
export const PLACE_CHANGED = "Your place on this course has changed since this offer was made, so it can’t be answered here.";
export const SAY_WHICH_ANSWER = "Choose yes, or to take part as a participant.";
export const COULD_NOT_ANSWER = "We could not record that. Try again in a moment.";

/** Email 25's sentence for each answer: the owner's words, said by the email and, once answered, on the page. */
export const ANSWER_LINE: Record<CoFacilitatorAnswer, (courseName: string) => string> = {
  yes: (courseName) => `You're co-facilitating ${courseName}. We'll tell you your group and who you're paired with once groups are set.`,
  participant: (courseName) => `You have a place on ${courseName} as a participant. We'll tell you your group once groups are set.`,
};
const ANSWER_SUBJECT: Record<CoFacilitatorAnswer, (courseName: string) => string> = {
  yes: (courseName) => `You’re co-facilitating ${courseName}`,
  participant: (courseName) => `Your place on ${courseName}`,
};

/** Email 25, as the person's own answer sends it: the approved subject, "Hi {first name},", the owner's sentence. */
export function answerEmail(answer: CoFacilitatorAnswer, values: { firstName: string; courseName: string }): DecisionEmail {
  return {
    subject: ANSWER_SUBJECT[answer](values.courseName),
    paragraphs: [`Hi ${greetingName(values.firstName)},`, ANSWER_LINE[answer](values.courseName)],
    button: null,
  };
}

// ---------------------------------------------------------------------------
// Put back to a participant (email 13)
// ---------------------------------------------------------------------------

export const CO_FACILITATORS = "Co-facilitators";
/** One co-facilitator on the list: their name as the reader may see it, and the first name the button says. */
export type CoFacilitatorRow = { uid: string; name: string; first: string };
export const putBackButton = (name: string) => `Put ${name} back to a participant and email them`;
export const putBackDone = (first: string) => `Put ${first} back to a participant and emailed them.`;
export const putBackNotEmailed = (first: string) => `Put ${first} back to a participant, but the email to them didn’t go.`;
export const putBackMayHaveGone = (first: string) => `Put ${first} back to a participant. Nobody can say whether the email to them went.`;
export const notACoFacilitator = (name: string) => `${name} isn’t a co-facilitator on this course.`;
export const putBackAlready = (name: string) => `${name} was put back to a participant already.`;
export const COULD_NOT_PUT_BACK = "We could not put them back. Try again in a moment.";

/** "Your part in [course]": the owner's words, always sent, with the sender's own words where they wrote some. */
export function putBackEmail(values: { firstName: string; courseName: string; group: string; note: string }): DecisionEmail {
  const note = values.note.trim();
  return {
    subject: `Your part in ${values.courseName}`,
    paragraphs: [
      `Hi ${greetingName(values.firstName)}, from now on you're taking part in ${values.group.trim() || values.courseName} as a participant and are no longer co-facilitating.`,
      ...(note ? [note] : []),
      "Your place, your register and your work are unchanged.",
    ],
    button: null,
  };
}
