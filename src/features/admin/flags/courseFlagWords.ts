import { numberWords } from "@/lib/applications/intakes/stands";

/**
 * THE WORDS OF AN ADMIN'S FLAG COLUMNS beside a course's lists: an intake's
 * All applications and a course's People tab. Admins read every one; none
 * reaches a lead, a reviewer or the person. Pure, so a test can pin them.
 */

/** The column's heading on All applications and on a People tab of a course still running. */
export const FLAG_COLUMN = "Flag";

/** The two filters on All applications, each with its count. */
export const PRIORITISED = "Prioritised";
export const DEPRIORITISED = "Deprioritised";

/** What the two filters are, for a screen reader. */
export const FLAG_FILTERS_LABEL = "Show the prioritised or the deprioritised";

/** The line under All applications, for an admin alone. */
export const FLAG_LIST_FOOT =
  "A flag doesn’t change an average or the order. Only admins see the Flag column and these two filters. To read a reason, open the person’s record.";

/** The strip's way to the first prioritised person still waiting for a decision to go out. */
export const OPEN_THE_FIRST = "Open the first";

/** The People tab's column, once its course is over. */
export const FOR_NEXT_TIME = "For next time";

/** Under the bar's button. */
export const BAR_FOOT = "Nobody is emailed. Each flag is about this course.";

/** By the reason box, for several people: the form's line about personal data, for more than one. */
export const PERSONAL_DATA_LINE_SEVERAL =
  "This is personal data about named people, and they can ask to see it. Leave out health information and allegations of crimes.";

/** What a row's tick is called, for a screen reader: "Choose Bea Lindqvist". */
export const chooseWords = (name: string) => `Choose ${name}`;

/** "3 people chosen". */
export const chosenWords = (n: number) => (n === 1 ? "1 person chosen" : `${n} people chosen`);

/** The first names of the people chosen, at most four, then how many more: "Bea, Ines and Cora". */
export function chosenNames(firstNames: readonly string[]): string {
  const named = firstNames.filter((name) => name.trim() !== "");
  const shown = named.slice(0, 4);
  const more = firstNames.length - shown.length;
  const parts = more > 0 ? [...shown, more === 1 ? "1 other" : `${more} others`] : shown;
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** The reason box's label: "One reason for all three", or "Reason" for one person. */
export const reasonLabel = (n: number) => (n === 1 ? "Reason" : `One reason for all ${numberWords(n)}`);

/** The bar's button: "Flag 3 people". */
export const flagButton = (n: number) => (n === 1 ? "Flag 1 person" : `Flag ${n} people`);

/** What the press did: "Flagged 3 people.", or "Flagged 2 of 3 people." when some could not be. */
export function flaggedWords(added: number, notAdded: number): string {
  const total = added + notAdded;
  if (notAdded === 0) return total === 1 ? "Flagged 1 person." : `Flagged ${total} people.`;
  return `Flagged ${added} of ${total} ${total === 1 ? "person" : "people"}.`;
}

/** The most people one press of the bar flags, as the route holds it. */
export const SEVERAL_MOST = 50;

/** The route's refusal of none or of more than fifty, which the bar also shows by its button past fifty ticks. */
export const CHOOSE_PEOPLE = "Choose between 1 and 50 people.";

/**
 * A press that stopped part way, after the first `n` of the people chosen:
 * "This stopped part way. The first three are done and no longer ticked.
 * Press again for the rest."
 */
export function stoppedWords(n: number): string {
  const first = n === 1 ? "The first person is done" : `The first ${numberWords(n)} are done`;
  return `This stopped part way. ${first} and no longer ticked. Press again for the rest.`;
}

/** Where people prioritised on All applications stand while no place has been offered to them. */
export type NotOfferedCounts = {
  toDecide: number;
  onHold: number;
  /**
   * Told a decision that is still open, none of them a place offered: invited to an interview still to come; an
   * interview held and nothing decided since (the row's "Interview done"); or on the waiting list.
   */
  interview: number;
  interviewDone: number;
  waitingList: number;
  offersReady: number;
  othersReady: number;
};

const total = (counts: NotOfferedCounts) =>
  counts.toDecide + counts.onHold + counts.interview + counts.interviewDone + counts.waitingList + counts.offersReady + counts.othersReady;

const capital = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/** "3 prioritised applicants haven’t been offered a place yet." */
export function notOfferedHead(counts: NotOfferedCounts): string {
  const n = total(counts);
  return n === 1 ? "1 prioritised applicant hasn’t been offered a place yet." : `${n} prioritised applicants haven’t been offered a place yet.`;
}

/**
 * Where they stand: "One is to decide, one is on hold, and one offer is ready
 * to send." For one person, where their application is.
 */
export function notOfferedLine(counts: NotOfferedCounts): string {
  if (total(counts) === 1) {
    if (counts.toDecide === 1) return "Their application is to decide.";
    if (counts.onHold === 1) return "Their application is on hold.";
    if (counts.interview === 1) return "They are invited to interview.";
    if (counts.interviewDone === 1) return "Their interview is done.";
    if (counts.waitingList === 1) return "They are on the waiting list.";
    if (counts.offersReady === 1) return "Their offer is ready to send.";
    return "Their decision is ready to send.";
  }
  const is = (n: number) => (n === 1 ? "is" : "are");
  const parts: string[] = [];
  if (counts.toDecide > 0) parts.push(`${numberWords(counts.toDecide)} ${is(counts.toDecide)} to decide`);
  if (counts.onHold > 0) parts.push(`${numberWords(counts.onHold)} ${is(counts.onHold)} on hold`);
  if (counts.interview > 0) parts.push(`${numberWords(counts.interview)} ${is(counts.interview)} invited to interview`);
  if (counts.interviewDone > 0) {
    parts.push(`${numberWords(counts.interviewDone)} ${counts.interviewDone === 1 ? "interview is" : "interviews are"} done`);
  }
  if (counts.waitingList > 0) parts.push(`${numberWords(counts.waitingList)} ${is(counts.waitingList)} on the waiting list`);
  if (counts.offersReady > 0) {
    parts.push(`${numberWords(counts.offersReady)} ${counts.offersReady === 1 ? "offer is" : "offers are"} ready to send`);
  }
  if (counts.othersReady > 0) {
    parts.push(`${numberWords(counts.othersReady)} other ${counts.othersReady === 1 ? "decision is" : "decisions are"} ready to send`);
  }
  const joined =
    parts.length <= 1 ? (parts[0] ?? "") : parts.length === 2 ? `${parts[0]} and ${parts[1]}` : `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
  return `${capital(joined)}.`;
}
