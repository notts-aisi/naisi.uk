/**
 * ASKING FOR A DIFFERENT GROUP: every sentence the person's page, its route
 * and the staff who decide the ask say, each written once, here, so the
 * pages, the routes and their tests read the same words. The two emails are
 * written in `../decide/groupAskEmail.ts`. Pure, with no server import, so
 * the browser draws the same words.
 *
 * Words the request to change group during a course already says are that
 * kind's and are reused, never written again: "Full", "Tick it and we’ll ask"
 * and "That group can’t be chosen now. Choose another."
 * (`src/lib/courses/moveRequest/words.ts`).
 */

import { FULL, MOVE_ASK_REFUSAL, TICK_IT_AND_WE_ASK } from "@/lib/courses/moveRequest/words";

/** "A, B and C" ("A" alone, "A and B" for two). */
function andList(items: readonly string[]): string {
  const clean = items.map((each) => each.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  return `${clean.slice(0, -1).join(", ")} and ${clean[clean.length - 1]}`;
}

/** "A, B or C" ("A" alone, "A or B" for two). */
function orList(items: readonly string[]): string {
  const clean = items.map((each) => each.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  return `${clean.slice(0, -1).join(", ")}, or ${clean[clean.length - 1]}`;
}

// ---------------------------------------------------------------------------
// The person's page
// ---------------------------------------------------------------------------

/** The way back to the page they came from: their own application page, showing their group. */
export const BACK_TO_YOUR_GROUP = "Your group";
/** The way back for somebody who came from an offer that named a group. */
export const BACK_TO_YOUR_OFFER = "Your offer";
export const WHICH_GROUPS = "Which groups could you make?";
/** The page's title in the tab, and its heading once they have asked. */
export const A_DIFFERENT_GROUP = "A different group";
/** Where the form would be, when the course has no other group that still meets (the page reached by its address). */
export const NO_OTHER_GROUP = "There’s no other group of this course to ask for.";
/** "We gave you {group}, {weekdays} {start} to {end}. Tick every other one that works." */
export const weGaveYou = (group: string, when: string | null) =>
  when ? `We gave you ${group}, ${when}. Tick every other one that works.` : `We gave you ${group}. Tick every other one that works.`;
/** One group's places left, as its row says it: "3 places", "1 place". */
export const placesWords = (n: number) => (n === 1 ? "1 place" : `${n} places`);
export { FULL, TICK_IT_AND_WE_ASK };
export const ANYTHING_WE_SHOULD_KNOW = "Anything we should know?";
export const OPTIONAL = "(optional)";
export const SEND_MY_ASK = "Send my ask";
export const SENDING = "Sending…";

/** For somebody asking from an offer that named a group, over its button. */
export const SENDING_ACCEPTS = "Sending this accepts your place";

/** Who an ask goes to: "{name}, who leads the course,", "{a} and {b}, who lead the course,", or nobody named. */
function goesTo(leads: readonly string[]): string {
  const names = andList(leads);
  if (!names) return "Your ask goes to NAISI’s admins.";
  return `Your ask goes to ${names}, who ${leads.filter((each) => each.trim()).length > 1 ? "lead" : "leads"} the course, and NAISI’s admins.`;
}

/** Under "Sending this accepts your place", for somebody asking from an offer: "It’s safe while we sort out the group. …" */
export const offerAskNote = (leads: readonly string[]) => `It’s safe while we sort out the group. ${goesTo(leads)} One of them will email you.`;
/** For somebody asking from their group email, their place already accepted: "Your place is safe while we sort out the group. …" */
export const groupAskNote = (leads: readonly string[]) => `Your place is safe while we sort out the group. ${goesTo(leads)} One of them will email you.`;

/** While the ask is open, on this page and their own: "You asked for a different group on {day}. …" */
export const askedOn = (day: string | null) =>
  `You asked for a different group${day ? ` on ${day}` : ""}. Your place is safe while we sort it out, and one of us will email you.`;

/** Their own page once a move to a group they asked for settled it, over the group's box: "… we moved you to this one on {day}." */
export const movedAsAskedOn = (day: string | null) =>
  `You asked for a different group, and we moved you to this one${day ? ` on ${day}` : ""}.`;

/** The route, refusing: each one sentence, with nothing written. */
export const GROUP_ASK_REFUSAL = {
  body: "Expected a JSON object body.",
  alreadyAsked: "You’ve already asked. We’ll email you once it’s sorted out.",
  tickOne: "Tick at least one group.",
  notOffered: MOVE_ASK_REFUSAL.notOffered,
} as const;

// ---------------------------------------------------------------------------
// Staff: the line under Needs you, the decision opened in place, the pill
// ---------------------------------------------------------------------------

/** "{name} asked for a different group". */
export const askedTitle = (name: string) => `${name.trim() || "Somebody"} asked for a different group`;
/** "Asked today, {day}" when it is today; "Asked {day}" otherwise. */
export const askedLine = (day: string | null, today: boolean) => (day ? (today ? `Asked today, ${day}` : `Asked ${day}`) : "Asked");
/** "{group}, {campus}": a group and its campus, as the closed line names each. */
export const groupAndCampus = (group: string, campus: string | null) => (campus ? `${group}, ${campus}` : group);
/** How many of the groups they could make have places: "Both have places." for two. */
export function havePlacesWords(withPlaces: number, ticked: number): string {
  if (ticked === 1) return withPlaces === 1 ? "One has places." : "None has places.";
  if (ticked === 2) return withPlaces === 2 ? "Both have places." : withPlaces === 1 ? "One has places." : "Neither has places.";
  if (withPlaces === 0) return "None has places.";
  if (withPlaces === 1) return "One has places.";
  return `${withPlaces} have places.`;
}
/** When none of the groups they ticked still meets (each archived since): said in place of what they could make. */
export const NONE_TICKED_MEETS = "None of the groups they ticked still meets.";
/**
 * The closed line: "Given {group}, {campus}. Could make {group}, {campus}, or {group}, {campus}. Both have places.", or
 * "Given {group}, {campus}. None of the groups they ticked still meets." when none does.
 */
export const givenCouldMake = (given: string, could: readonly string[], withPlaces: number) =>
  could.length === 0 ? `Given ${given}. ${NONE_TICKED_MEETS}` : `Given ${given}. Could make ${orList(could)}. ${havePlacesWords(withPlaces, could.length)}`;
export const DECIDE = "Decide";
export const wasGiven = (first: string) => `${first.trim() || "They"} ${first.trim() ? "was" : "were"} given`;
export const couldMake = (first: string) => `${first.trim() || "They"} could make`;
/** "3 places left", "1 place left"; a group at or past its size says "Full". */
export const placesLeftWords = (n: number) => (n <= 0 ? FULL : n === 1 ? "1 place left" : `${n} places left`);
/** "Move to {group} and email {first}". */
export const moveAndEmail = (group: string, first: string) => `Move to ${group} and email ${first.trim() || "them"}`;
export const WRITE_BACK = "Write back";
export const keepsThePlace = (first: string) => `${first.trim() || "They"} ${first.trim() ? "keeps" : "keep"} the place either way.`;
/** Write back's dialog. */
export const writeBackTitle = (first: string) => `Write back to ${first.trim() || "them"}`;
export const yourWordsTo = (first: string) => `Your words to ${first.trim() || "them"}`;
export const writeBackHint = (first: string, group: string) =>
  `${first.trim() || "They"} ${first.trim() ? "keeps" : "keep"} ${group} and ${first.trim() ? "is" : "are"} asked again to accept it or ask for another.`;
export const writeBackAndEmail = (first: string) => `Write back and email ${first.trim() || "them"}`;

/** Until the two emails' test counts: the button that sends it, and what is said once it went. */
export const SEND_YOURSELF_A_TEST = "Send yourself a test";
export const TEST_SENT = "Test sent to your own address. You can decide it now.";
export const GO_BACK = "Go back";
/** A press that did not go through for want of an answer: the decide dialogs' own sentence. */
export const NOT_DONE = "That did not work. Try again in a moment.";

/** The Group pill while an ask is open, and the line under it: "From {group}". */
export const ASKED_TO_MOVE = "Asked to move";
export const fromGroup = (group: string) => `From ${group}`;

/** A decision refused: each one sentence, with nothing written and nobody emailed. */
export const DECIDE_REFUSAL = {
  body: "Expected a JSON object body.",
  notOpen: "This ask has been settled, or their group changed since. Reload the page to see where it stands.",
  notTicked: "Choose one of the groups they could make.",
  noWords: "Write a line to them first.",
  test: "Send yourself a test of the emails about a different group before you decide one.",
} as const;

/** "Remind everyone" leaving out an open ask: "{n} asked for a different group and {is or are} waiting for an answer". */
export const askingLeftOut = (n: number) => `${n} asked for a different group and ${n === 1 ? "is" : "are"} waiting for an answer`;
