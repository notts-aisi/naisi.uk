import type { AskReason } from "../askAgain/model";
import { londonClockLabel, londonDayLabel } from "../londonLabels";
import type { PieceKind } from "./pieceState";
import { READING_STATE_LABEL, pieceNameWords } from "./pieceStateWords";

/**
 * THE WORDS OF THE READING VIEW OF ONE PERSON'S WEEK ON A COURSE OF A
 * PER-COURSE TERM (`src/features/courses/coursework/desk/`), for staff alone:
 * the list of who is left, the person's week, the panel beside it, the keys
 * and the phone's bar. A piece's state and its words come from
 * `./pieceStateWords.ts`, never from here; what the person reads of an ask
 * comes from the asks' own words (`../askAgain/words.ts`).
 *
 * Never "grade" or "score", never "flag", and never a word saying a tool
 * found anything in somebody's writing: a person read the work and decided.
 * Days as "Tue 3 Nov" and times as "4pm", in London. Pure.
 */

export const DESK_WORDS = {
  byPerson: "By person",
  byQuestion: "By question",
  toRead: "To read",
  // The list's two headings are the states' own words, from their one home.
  askedAgain: READING_STATE_LABEL["asked-again"],
  read: READING_STATE_LABEL.read,
  notRated: "Not rated",
  order: "A new version comes first, then whoever has waited longest.",
  writtenAnswer: "Written answer",
  people: "People",
  ratingLabel: "Rating for the written answer",
  ratingHint: "1 is weak, 10 is exceptional. Only the lead and admins see this.",
  teamSaid: "What the team said",
  noteForTheTeam: "Note for the team",
  // A note for the team is kept with its rating: Save and next saves neither without a number.
  noteNeedsRating: "Choose a rating to save the note for the team, or clear the note.",
  saveAndNext: "Save and next",
  keysPeople: "next person, or back",
  keysRate: "rate it: 0 is 10",
  keysSave: "save and next",
  keysTo: "to",
  checks: "Checks (admins only)",
  askAgain: "Ask for it again",
  why: "Why",
  wanted: "What you’d like to see",
  newVersionBy: "New version by",
  whichPiece: "Which piece",
  saveWithoutAsking: "Save and next, without asking",
  forTheTeam: "For the team",
  forTheTeamLine: "Only the lead and admins see the rating, the note and what you point out.",
  note: "Note",
  pointOut: "Point out",
  readByQuestion: "Read by question instead",
  previousPerson: "Previous person",
  nextPerson: "Next person",
  readings: "Readings",
  reflections: "Reflections",
  facilitatorsNotes: "Facilitators’ notes",
} as const;

/** Why somebody asks for a piece again, as the four choices say it. */
export const ASK_WHY_WORDS: Record<AskReason, string> = {
  question: "It doesn’t answer the question",
  "own-work": "It doesn’t read as your own work",
  readings: "It doesn’t show you’ve done the readings",
  other: "Something else",
};

/** "Rated 7": the reader's own rating, in the list. */
export function ratedWords(rating: number): string {
  return `Rated ${rating}`;
}

/** "Rating: 7", the phone's menu; "Not rated" with none. */
export function ratingMenuWords(rating: number | null): string {
  return rating === null ? DESK_WORDS.notRated : `Rating: ${rating}`;
}

/** "Thursday group with Odile Marsh", or "Thursday group with Odile Marsh and Ike Obi"; the group alone with nobody facilitating. */
export function groupWithWords(group: string, facilitators: readonly string[]): string {
  if (facilitators.length === 0) return group;
  const names = facilitators.length === 1 ? facilitators[0] : `${facilitators.slice(0, -1).join(", ")} and ${facilitators[facilitators.length - 1]}`;
  return `${group} with ${names}`;
}

/** "4pm", or "4:30pm". */
function clockWords(at: Date): string {
  return londonClockLabel(at).replace(/:00(?=[ap]m$)/, "");
}

/**
 * "Sent Tue 3 Nov, 8:15pm. Thursday group met on Mon 2 Nov at 4pm. 1 of 4
 * readings ticked." (or "All 4 readings ticked."): each part left out when it has
 * nothing to say.
 */
export function sentLineWords(input: { sentAt: Date | null; group: string | null; metAt: Date | null; ticked: number; of: number }): string {
  const parts: string[] = [];
  if (input.sentAt) parts.push(`Sent ${londonDayLabel(input.sentAt)}, ${londonClockLabel(input.sentAt)}.`);
  if (input.group && input.metAt) parts.push(`${input.group} met on ${londonDayLabel(input.metAt)} at ${clockWords(input.metAt)}.`);
  if (input.of > 0) parts.push(input.ticked === input.of ? `All ${input.of} readings ticked.` : `${input.ticked} of ${input.of} readings ticked.`);
  return parts.join(" ");
}

/** "Task · Find a case", or "Task" with no title. */
export function taskHeadingWords(title: string): string {
  return title.trim() ? `Task · ${title.trim()}` : "Task";
}

/** "Done Tue 3 Nov", or "Done Tue 3 Nov, late". */
export function doneWords(at: Date, late: boolean): string {
  return `Done ${londonDayLabel(at)}${late ? ", late" : ""}`;
}

/** "Reflection 2 of 3". */
export function reflectionOfWords(index: number, of: number): string {
  return `Reflection ${index} of ${of}`;
}

/** "Saved Mon 2 Nov". */
export function savedWords(at: Date): string {
  return `Saved ${londonDayLabel(at)}`;
}

/** "Odile’s other weeks". */
export function otherWeeksWords(firstName: string): string {
  return `${firstName}’s other weeks`;
}

/** "Week 1: Read". */
export function otherWeekWords(weekNumber: number, label: string): string {
  return `Week ${weekNumber}: ${label}`;
}

/** "Feedback to Odile". */
export function feedbackToWords(firstName: string): string {
  return `Feedback to ${firstName}`;
}

/** The line under feedback: shown at once, emailed later in the admins' batch. */
export function feedbackLineWords(firstName: string, weekNumber: number): string {
  return `${firstName} reads this on the week ${weekNumber} page as soon as you save, with your name. Nobody is emailed yet.`;
}

/** "Ike’s week 5 report", "Ike and Odile’s week 5 report". */
export function reportFoldWords(firstNames: readonly string[], weekNumber: number): string {
  const names = firstNames.length <= 1 ? (firstNames[0] ?? "The facilitator") : `${firstNames.slice(0, -1).join(", ")} and ${firstNames[firstNames.length - 1]}`;
  return `${names}’s week ${weekNumber} report`;
}

/** "The written answer. The rest of the week stays as it is." */
export function askPieceLineWords(kind: PieceKind, title: string): string {
  return `${pieceNameWords(kind, title)}. The rest of the week stays as it is.`;
}

/** The press that asks and emails the one person: the house's rule for a button that emails. */
export function askButtonWords(firstName: string): string {
  return `Ask for a new version and email ${firstName}`;
}

/** "Odile reads", over what the person will read. */
export function readsWords(firstName: string): string {
  return `${firstName} reads`;
}

/** "Odile sees it in Thursday group’s coursework." or "Odile and Ike see it in Thursday group’s coursework." */
export function othersSeeWords(firstNames: readonly string[], group: string): string {
  if (firstNames.length === 0) return "";
  if (firstNames.length === 1) return `${firstNames[0]} sees it in ${group}’s coursework.`;
  return `${firstNames.slice(0, -1).join(", ")} and ${firstNames[firstNames.length - 1]} see it in ${group}’s coursework.`;
}

/** "Asked again on Tue 3 Nov by Odile Marsh". */
export function askedOnWords(at: Date, name: string): string {
  return `Asked again on ${londonDayLabel(at)} by ${name}`;
}

/** The phone's head: "Thursday group · 4 left to read". */
export function leftToReadWords(group: string, left: number): string {
  return `${group} · ${left} left to read`;
}

/** The middle, for a week with nothing in it to read. */
export function nothingToReadWords(firstName: string): string {
  return `Nothing to read for ${firstName} this week.`;
}

/** Said at the end of the list, once Save and next has nobody left to open. */
export function everybodyReadWords(group: string, weekNumber: number): string {
  return `That’s everybody in ${group} for week ${weekNumber}.`;
}

/** The word for the key held with Enter: Cmd on a Mac, else Ctrl. */
export function modifierWords(mac: boolean): string {
  return mac ? "Cmd" : "Ctrl";
}

/** What a link box or a task's link opens in, by its host. */
export function openLinkWords(host: string): string {
  if (host === "docs.google.com") return "Open in Google Docs";
  if (host === "drive.google.com") return "Open in Google Drive";
  return "Open";
}
