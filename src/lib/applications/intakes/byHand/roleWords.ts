/**
 * THE WORDS OF GIVING A ROLE FROM PEOPLE: the reviewer and lead cards of "Add
 * somebody", and what making somebody a lead says before it is done. Nobody is
 * emailed by a role. Pure: shared by the dialog and its tests.
 */

export const REVIEWER = "Reviewer";
export const REVIEWER_LINE = "Reads and scores applications";
export const LEAD = "Lead";
export const LEAD_LINE = "Runs this intake";
/** Said on a role's card that somebody below the bar a lead and a reviewer stand behind cannot take. */
export const NOT_ON_THE_LIST = "Not on the SU’s committee list";
export const ALREADY_REVIEWS = "Already reviews this intake";
export const ALREADY_LEADS = "Already leads this intake";
export const NO_ROOM_FOR_A_LEAD = "This intake has 4 leads already";

export const addAsReviewer = (first: string) => `Add ${first} as a reviewer`;
export const makeALead = (first: string) => `Make ${first} a lead`;
export const NOBODY_EMAILED = "Nobody is emailed.";
export const KEEP_AS_REVIEWER = "Keep as reviewer";

/** "Make {name} a lead of this intake?" */
export const makeLeadTitle = (name: string) => `Make ${name} a lead of this intake?`;

/**
 * "Reviewer now. {first} will be Lead and Reviewer.", "Facilitator and
 * Participant now. {first} will be Lead, Facilitator and Participant.", or
 * "{first} will be Lead." with no role now.
 */
export function nowAndAfter(first: string, now: readonly string[]): string {
  if (now.length === 0) return `${first} will be Lead.`;
  return `${andList(now)} now. ${first} will be ${andList(["Lead", ...now])}.`;
}

/** "On {course}, {term}, a lead can" */
export const leadCanTitle = (course: string, term: string) => `On ${course}, ${term}, a lead can`;

/**
 * What a lead can do on an intake: only the lines whose every action exists.
 * Deciding who gets a certificate and who audited is not built, so it is not said.
 */
export const LEAD_CAN: readonly string[] = [
  "Offer places and decide applications",
  "Place and move people, add somebody, or take somebody off",
  "Open any session, find cover, and take or correct its register",
  "Read everybody’s work, the feedback and the facilitators’ reports",
];

/** "{name} stays a lead too.", "{a} and {b} stay leads too.", or nothing with no lead now. */
export function staysALead(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  return names.length === 1 ? `${names[0]} stays a lead too.` : `${andList(names)} stay leads too.`;
}

/** Why they can lead: on the SU's committee list, or an admin. */
export const canLeadBecause = (first: string, admin: boolean) =>
  admin ? `${first} is an admin, so they can lead.` : `${first} is on the SU’s committee list, so they can lead.`;

export const findsItUnderCourses = (first: string) => `Nobody is emailed. ${first} will find this intake under Courses in the menu.`;

/** After it is done. */
export const madeALead = (first: string) => `${first} is now a lead of this intake.`;
export const addedAsReviewer = (first: string) => `${first} now reviews this intake.`;
export const COULD_NOT_GIVE = "That didn’t save. Try again.";

function andList(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
