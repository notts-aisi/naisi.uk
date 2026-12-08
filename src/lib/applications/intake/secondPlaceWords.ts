import { APPLICATION_LIMITS } from "../model";

/**
 * EVERY SENTENCE A SECOND PLACE SAYS (`./secondPlace.ts`), for the routes and
 * the box beside an application alike. No server import: the box draws the
 * ones it says after a press from here.
 */

export const ONLY_ADMINS_SECOND_PLACE = "Only an admin can give or take back a second place.";
export const NOT_YET_DECISION_DAY =
  "Decisions haven’t gone out yet, so a second place waits for decision day. Until then, where somebody goes is decided on each programme as usual.";
export const CHOOSE_A_PROGRAMME = "Choose the programme for their second place.";
export const SAY_WHY = "Say why they are getting a second place.";
export const SAY_YOUR_MESSAGE = "A second place goes with your message to them. Write it first.";
export const MESSAGE_TOO_LONG = "Keep the message to 4,000 characters.";
export const SAY_WHY_BACK = "Say why the second place is being taken back.";
export const REASON_TOO_LONG = `Keep the reason to ${APPLICATION_LIMITS.exceptionReason} characters.`;
export const NOT_ON_THE_FORM = "That programme isn’t on this form. Choose one of the form’s programmes.";

/** The message box's first words, pre-filled for the admin to edit. They press send themselves. */
export function secondPlaceMessageTemplate(input: { firstName: string; programme: string; term: string }): string {
  return [
    `Hello ${input.firstName},`,
    `We would like to offer you a place on ${input.programme}, ${input.term}. This is a second place this term, beside the one you already hold.`,
    "Your application on the site has the details.",
  ].join("\n\n");
}

export function hasWithdrawn(name: string): string {
  return `${name} has withdrawn from this term, so there is no place to give a second one beside. Withdrawing can’t be undone from here.`;
}

export function holdsNoPlace(name: string): string {
  return (
    `${name} holds no place by their own ranking this term, so a second place has nothing to go beside. ` +
    "Somebody told no offer this time can be offered a freed place from a programme’s Applications tab."
  );
}

export function alreadyHolds(shortName: string): string {
  return `${shortName} is the place they already hold. Choose another programme.`;
}

export function alreadySecond(shortName: string): string {
  return `They already hold a second place on ${shortName}. Choose another programme, or take that one back first.`;
}

export function rankedAbove(shortName: string, held: string): string {
  return (
    `They ranked ${shortName} above ${held}, so an Accept there would move their place rather than add one. ` +
    "A second place can be given on a programme they ranked lower or did not rank."
  );
}

export function runCannotTake(shortName: string, why: string): string {
  return `${shortName}: ${why}`;
}

export function notASecondPlace(shortName: string): string {
  return `${shortName} isn’t a second place of theirs, so there is nothing to take back.`;
}

export function inAGroupStill(shortName: string): string {
  return `They are in a group on ${shortName}’s run. Take them off the run on ${shortName}’s Groups tab first, then take the second place back here.`;
}

/** What the box says once a second place is given. Nobody is emailed. */
export function givenWords(shortName: string): string {
  return `They hold a place on ${shortName}. Hand them over from the Course run panel on its Settings tab, then put them in a group. Nobody has been emailed.`;
}

/** What the box says once one is taken back. */
export function takenBackWords(shortName: string): string {
  return `The second place on ${shortName} has been taken back. Nobody has been emailed.`;
}

