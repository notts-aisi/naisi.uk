import { lengthWords } from "@/lib/courses/sessionLength";
import { NO_WEEK_ON_FILE, numberWords } from "../whenFree/words";
import type { SendFacts, SendStops } from "./sendFacts";
import { listWords, sendClausesWords } from "./words";

/**
 * EVERY WORD OF SENDING AN INTAKE'S GROUPS AND OF REMOVING AN EMPTY GROUP, on
 * its placing board: the button in the foot, the dialog that asks before the
 * press, the press's refusal, and the button and question that remove a
 * group nobody is in.
 *
 * Each is filled with the course's own names, groups and counts. The
 * people's and facilitators' emails are never said here: the dialog shows the
 * email itself, as Publish's own page draws it, and counts the rest with
 * Publish's own words.
 *
 * Pure, with no server import.
 */

/** "Send groups to {n} people", "Send groups to 1 person": the foot's button and the dialog's. */
export function sendGroupsWords(n: number): string {
  return `Send groups to ${n} ${n === 1 ? "person" : "people"}`;
}

/** The dialog's title: "Send groups to {n} people?". */
export function sendGroupsQuestion(n: number): string {
  return `${sendGroupsWords(n)}?`;
}

/**
 * Over the email shown: "Each person gets one email with their own group.
 * {name}’s says:" with the name of the person whose email it is. On an
 * incubator, whose people are told the weekly session and no group, in
 * Publish's own words for that email ("with the weekly session"): "Each
 * person gets one email with the weekly session. {name}’s says:".
 */
export function eachPersonWords(name: string, incubator = false): string {
  return `Each person gets one email with ${incubator ? "the weekly session" : "their own group"}. ${name}’s says:`;
}

/**
 * Over each example when a press sends two kinds of email about a group: the
 * group email that takes an answer, to people who accepted an offer that
 * named no group, and the group's own email to everybody else placed.
 */
export function askedKindWords(name: string): string {
  return `People who accepted an offer that named no group get this one. ${name}’s says:`;
}
/**
 * In place of the people's email while a press would ask somebody to accept
 * their group and no day to answer by is chosen: that email is drawn only
 * with a day, and no other email stands in for it.
 */
export const CHOOSE_DAY_TO_SEE = "Choose the day to answer by to see the email that asks people to accept their group.";
export function othersKindWords(name: string): string {
  return `Everybody else placed gets this one. ${name}’s says:`;
}

/** The day field, shown while a press would ask anybody to accept their group. */
export const ANSWER_BY = "Answer by";
export const ANSWER_BY_HINT = "Everybody this press asks to accept their group answers by this day.";

/** The heading over what was checked. */
export const CHECKED_JUST_NOW = "Checked just now";

/** "Everybody is placed or held back: {n} placed, {k} held back.", or with nobody held back, "Everybody is placed: {n} placed." */
export function everybodyPlacedWords(placed: number, held: number): string {
  return held > 0 ? `Everybody is placed or held back: ${placed} placed, ${held} held back.` : `Everybody is placed: ${placed} placed.`;
}

/**
 * The line about rooms and facilitators, once every group that needs a room
 * has one: "All {five} groups have a room and a facilitator." ("Both groups
 * …" for two, "The group …" for one), "Every group has
 * a room, or meets online, and a facilitator." when one meets online, and
 * without "and a facilitator" while a group has none (each such group then
 * has its own warning).
 */
export function roomsLineWords(facts: Pick<SendFacts, "groups" | "online" | "noFacilitator">): string {
  const facilitators = facts.noFacilitator.length === 0;
  if (facts.online) return facilitators ? "Every group has a room, or meets online, and a facilitator." : "Every group has a room, or meets online.";
  const groups = facts.groups === 1 ? "The group has" : facts.groups === 2 ? "Both groups have" : `All ${numberWords(facts.groups)} groups have`;
  return facilitators ? `${groups} a room and a facilitator.` : `${groups} a room.`;
}

/** After each warning. */
const YOU_CAN_STILL_SEND = "You can still send.";

/** "{group} has no facilitator yet. You can still send." */
export function noFacilitatorWarning(group: string): string {
  return `${group} has no facilitator yet. ${YOU_CAN_STILL_SEND}`;
}

/** "{names} can only make {1 hour} of their group’s session. You can still send." */
export function partFitWarning(names: readonly string[], minutes: number): string {
  return `${listWords(names)} can only make ${lengthWords(minutes)} of their group’s session. ${YOU_CAN_STILL_SEND}`;
}

/** "None of {group}’s session falls in {name}’s time. You can still send." */
export function clashWarning(group: string, name: string): string {
  return `None of ${group}’s session falls in ${name}’s time. ${YOU_CAN_STILL_SEND}`;
}

/** "{names} said they can’t get to their group’s campus. You can still send." */
export function cannotGetThereWarning(names: readonly string[]): string {
  return `${listWords(names)} said they can’t get to their group’s campus. ${YOU_CAN_STILL_SEND}`;
}

/** Every warning that holds, a sentence each, in the dialog's order. Each one warns and stops nothing. */
export function sendWarnings(facts: Pick<SendFacts, "noFacilitator" | "partFit" | "clashes" | "cannotGetThere">): string[] {
  return [
    ...facts.noFacilitator.map((group) => noFacilitatorWarning(group.name)),
    ...facts.partFit.map((part) => partFitWarning(part.people.map((person) => person.name), part.minutes)),
    ...facts.clashes.map((clash) => clashWarning(clash.group, clash.name)),
    ...(facts.cannotGetThere.length > 0 ? [cannotGetThereWarning(facts.cannotGetThere.map((person) => person.name))] : []),
  ];
}

/** "{name} is held back and gets nothing.", in bold, before the lines after it. */
export function heldBackGetsNothingWords(name: string): string {
  return `${name} is held back and gets nothing.`;
}

/** Only when no group that still meets has a time they are free for. */
export const NO_GROUP_FITS = "No group fits when they’re free.";

/** Somebody held back with no times on file: the tree's own words for that, as a sentence. */
export const NO_TIMES_GIVEN = `${NO_WEEK_ON_FILE}.`;

/** Only when some do, and every one of those is at a campus they said they cannot get to. */
export const NO_CAMPUS_FITS = "Every group that fits when they’re free is at a campus they said they can’t get to.";

export const STAY_IN_NOT_PLACED = "They stay in Not placed, and get their own email once you place them.";

/** The dialog's way out. */
export const NOT_YET = "Not yet";

/** Beside the button, when everybody placed has been told and nothing else is owed. */
export const NOBODY_TO_EMAIL = "Sending now emails nobody: everybody placed, and every facilitator of a group with people in it, has had theirs.";

/** A test this copy of the site held, or one to an address on the do-not-email list: neither counts. */
export const TEST_HELD =
  "The test was held, not sent: this copy of the site doesn’t email your address. A held test doesn’t count, so groups can’t be sent until one reaches you.";
export const TEST_SUPPRESSED = "Your address is on the do-not-email list, so the test was not sent. It doesn’t count as a test.";

/** While the press is on its way. */
export const SENDING_GROUPS = "Sending…";

/** The press's refusal when what it would send (its emails, or the people the button named) has changed since the page was read. */
export const SEND_GROUPS_CHANGED = "Nobody was emailed. Since this page loaded, what sending groups would send has changed. Reload the page and check again.";

/**
 * The press's refusal while the course's run is held: by another press of
 * Send groups, or by a place given by hand with a group and its email, which
 * holds the run the same way. True of either, as the add's own refusal is.
 */
export const SEND_GROUPS_HELD = "Nobody was emailed. Groups are being sent or somebody is being added. Wait a minute, then reload the page.";

/** Somebody seated before they answered their offer, in the dialog: told nothing until they say yes. */
export function unansweredWords(name: string): string {
  return `${name} hasn’t answered their offer yet, so gets nothing now. Send groups again once they say yes.`;
}

/** Under the button when the press would refuse the intake's lead for people on the run they are not served. */
export const ONLY_AN_ADMIN_SENDS_THESE = "Only an admin can send these groups: this course holds people you can’t see here.";

/** When what a press would send could not be read: the house's own words. */
export const LOAD_FAILED = "That didn’t load. Try again in a minute.";

/**
 * THE PRESS'S REFUSAL while something stops groups being sent, in the foot's
 * own clauses: "Nobody was emailed. To send groups, place or hold back the
 * {n}, give {group} a room, and fill or remove {group}." Null when nothing does.
 */
export function sendStoppedWords(stops: SendStops): string | null {
  const joined = sendClausesWords(stops);
  return joined === null ? null : `Nobody was emailed. To send groups, ${joined}.`;
}

// ---------------------------------------------------------------------------
// Removing an empty group
// ---------------------------------------------------------------------------

/** The button on an empty group's column and its short card: "Remove {group}". */
export function removeGroupWords(group: string): string {
  return `Remove ${group}`;
}

/** The question before a group nobody is in, that has never met, goes for good. */
export function removeQuestionTitle(group: string): string {
  return `Remove ${group}?`;
}
export const REMOVE_QUESTION_BODY = "Nobody is in it and it has never met, so it goes for good.";

/** While the press is on its way. */
export const REMOVING = "Removing…";

/** The route's answer when the group can no longer go for good: it has changed since the question was asked. Nothing is written. */
export function cannotGoForGoodWords(group: string): string {
  return `${group} can’t go for good: it has changed since you looked. Reload the board to see where it stands.`;
}
