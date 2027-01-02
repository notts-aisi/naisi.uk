/**
 * THE WORDS OF A PARTICIPANT'S FOUR CHOICES ON AN INTAKE'S COURSE: going to
 * another session this week, joining online, missing a week and moving to
 * another group for good. The server's refusals, and the short facts the
 * session card draws beside each choice.
 *
 * Pure, with no import but the leads' names in words (pure, no imports of its
 * own), so the routes on the server, the card in the browser and the tests
 * read the same sentences. Every name and number is a slot filled from a
 * record. No dash of either kind.
 */
import { leadsInWords, leadsVerb, type LeadNames } from "@/lib/courses/leadNames";

/** What the swap route answers, each a sentence the card shows as it is. */
export const SWAP_REFUSAL = {
  /** Everything that is not a place of theirs on an intake's course that can go to another session: never a word about the run. */
  nothing: "There’s no session that week you can go to instead.",
  body: "Send the week and the session to go to, and nothing else.",
  week: "Choose the week.",
  group: "Choose the session to go to.",
  full: "That session is full this week.",
  started: "That session has started.",
  alreadyGoing: "You’re already going to another session that week.",
  came: "You came to your own session that week, so there’s nothing to swap.",
  notHappening: "That session isn’t happening that week.",
  ownGroup: "That’s your own group’s session.",
  noOwnSession: "Your group has no session that week to swap.",
  /** An older request of theirs about that week still waits. */
  asked: "You asked about that week before, and it hasn’t been answered yet.",
  /**
   * The press is held to how often it emails (the visit's limit, ten a day on
   * the course), a count shared with the changes staff make for the person,
   * so the sentence says the sessions were changed, never who changed them.
   */
  limit: "Your sessions have been changed too many times today. Try again tomorrow.",
} as const;

/** Somebody asked to accept their group who has not yet: the group answer comes first. */
export const ACCEPT_GROUP_FIRST = "Accept your group first.";

/** The two request forms on an intake's course, from an old open page. */
export const NO_MORE_REQUESTS = "You don’t need to ask any more: use Can’t make it on your session’s card.";

/** Joining online, on a course that meets in person. */
export const MEETS_IN_PERSON = "This course meets in person, so there’s no joining online.";

/**
 * When the course's kind cannot be read just now: what every press about a
 * person's own sessions answers (being excused, another session, joining
 * online, moving for good), with nothing saved, and what the card and the
 * pages draw in place of those choices.
 */
export const COURSE_NOT_CHECKED = "We couldn’t check your course just now. Try again in a moment.";

/** A session of the week with no room left. */
export const FULL_THIS_WEEK = "Full this week";

/** A session of the week that has started. */
export const ALREADY_OVER = "Already over";

/** A session whose group has no facilitator yet. */
export const FACILITATOR_TO_BE_CONFIRMED = "Facilitator to be confirmed";

/** "1 place", "3 places". */
export function placesWords(n: number): string {
  return `${n} ${n === 1 ? "place" : "places"}`;
}

/** "Ines", "Ines and Bram", "Ines, Bram and Juno". */
export function namesWords(names: readonly string[]): string {
  const said = names.map((name) => name.trim()).filter(Boolean);
  if (said.length <= 1) return said[0] ?? "";
  return `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}`;
}

/**
 * Beside "Miss this week" and "Go to this one": who is told, and that nobody
 * decides. "Ines is told. Nobody has to approve it." With nobody to tell, the
 * second sentence alone.
 */
export function toldNobodyApprovesWords(names: readonly string[]): string {
  const said = names.map((name) => name.trim()).filter(Boolean);
  if (said.length === 0) return "Nobody has to approve it.";
  return `${namesWords(said)} ${said.length === 1 ? "is" : "are"} told. Nobody has to approve it.`;
}

/**
 * Beside "Move to another group for good": "You ask, and Tamsin decides." Every
 * lead who stands is named, the lead first and an intake's co-leads after, with
 * the verb agreeing. With no lead named, an admin decides.
 */
export function youAskDecidesWords(lead: LeadNames): string {
  const leads = leadsInWords(lead);
  return leads ? `You ask, and ${leads} ${leadsVerb(lead, "decides", "decide")}.` : "You ask, and an admin decides.";
}

/** After an absence: "You missed Tuesday’s session." */
export function missedSessionWords(weekday: string): string {
  return weekday.trim() ? `You missed ${weekday.trim()}’s session.` : "You missed your session.";
}

/** What the email to a group's facilitators about a missed week says. */
export type MissedWeekEmailWords = { subject: string; lines: string[]; button: string; footnote: string };

/**
 * TO EACH OF THE GROUP'S FACILITATORS, when somebody says they will miss
 * their session on an intake's course: "Ines Halvorsen can’t make week 2’s
 * session". Never a reason (none is asked for or kept). The person is named
 * as the register names them to its readers: the name they go by.
 */
export function missedWeekEmailWords(input: { personName: string; weekNumber: number; day: string }): MissedWeekEmailWords {
  const name = input.personName.trim() || "Somebody";
  return {
    subject: `${name} can’t make week ${input.weekNumber}’s session`,
    lines: [
      `${name} has told us they can’t make your week ${input.weekNumber} session${input.day ? ` on ${input.day}` : ""}.`,
      "You don’t need to do anything. If they come after all, mark them as you would anybody.",
    ],
    button: "Open your group",
    footnote: "",
  };
}
