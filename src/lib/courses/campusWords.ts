/**
 * THE WORDS OF A CAMPUS: a group's four (Jubilee, University Park, Sutton
 * Bonington and Online), the control that sets a group's, how a page or an
 * email says where a group meets when it has a campus and no room yet, the
 * question that asks a person for their main campus, and the two under it
 * that ask where else they can get to on weekdays and at weekends.
 *
 * Pure, with no imports but the campus type, so the group editor and the
 * campus picker in the browser, the server pages, the calendar, the
 * availability forms and the tests all read the same words.
 */

import type { GroupCampus } from "./campus";

/** Each campus as a page names it. */
export const CAMPUS_LABEL: Record<GroupCampus, string> = {
  jubilee: "Jubilee",
  "university-park": "University Park",
  "sutton-bonington": "Sutton Bonington",
  online: "Online",
};

/** The control's label, in the run editor's group card and the campus picker. */
export const CAMPUS = "Campus";

/**
 * Under a group's four campuses, wherever a group's own campus is set: the
 * campus picker (its route emails nobody) and the run editor's group card (a
 * write from the browser, which emails nobody).
 */
export const GROUP_CAMPUS_LINE = "Changing the campus emails nobody. It shows in the next email that names the group.";

/** The accessible name of the campus picker: "Campus for Group B". */
export function campusControlLabel(groupName: string): string {
  return `Campus for ${groupName || "this group"}`;
}

/** What the page says once a campus is saved: "Group B meets at Jubilee." */
export function campusSavedWords(groupName: string, campus: GroupCampus | null): string {
  const name = groupName || "The group";
  if (campus === null) return `${name} has no campus chosen now.`;
  if (campus === "online") return `${name} meets online.`;
  return `${name} meets at ${CAMPUS_LABEL[campus]}.`;
}

/** Saving, on the campus picker. */
export const CAMPUS_SAVING = "Saving…";

/**
 * WHERE A GROUP MEETS, FOR AN EMAIL'S SENTENCE (the "Your group" email's
 * campus line, which the coordinator wires): "on University Park campus",
 * "on Jubilee campus", "online". Written to follow "Your group meets".
 */
export function campusWhereWords(campus: GroupCampus): string {
  return campus === "online" ? "online" : `on ${CAMPUS_LABEL[campus]} campus`;
}

/** "Your group meets on Jubilee campus.": the email's whole line, for a group with a campus. */
export function campusSentence(campus: GroupCampus): string {
  return `Your group meets ${campusWhereWords(campus)}.`;
}

// ---------------------------------------------------------------------------
// The route's refusals
// ---------------------------------------------------------------------------

/**
 * The campus route's refusals. Where the times route refuses the same thing,
 * the sentence is its own (`REFUSAL` in `./groupTimes/words.ts`), so the two
 * controls of the Groups tab say one thing one way.
 */
export const CAMPUS_REFUSAL = {
  body: "Expected a JSON object body.",
  notACampus: "Choose Jubilee, University Park, Sutton Bonington or Online, or no campus.",
  notYours: "Only the programme’s lead and admins can change a group’s campus.",
  noProgramme: "That programme is not on this form.",
  noRun: "This programme doesn’t name a course run yet, so it has no groups.",
  runGone: "The course run this programme names is no longer on the site.",
  noGroup: "That group isn’t one of this programme’s groups.",
  archived: "That group has been archived, so its campus can’t change.",
} as const;

// ---------------------------------------------------------------------------
// A person's main campus
// ---------------------------------------------------------------------------

/** The question's heading, on the application's time step and on When you're free. */
export const MAIN_CAMPUS_TITLE = "Your main campus";

/** The line under the heading. */
export const MAIN_CAMPUS_LINE = "We’ll try to place you there.";

/** What is missing, on the application's time step and its Check and send, until a campus is chosen. */
export const MAIN_CAMPUS_NEEDED = "Choose your main campus.";

/** On When you're free, when a save is pressed with no campus chosen. */
export const MAIN_CAMPUS_NEEDED_TO_SAVE = "Choose your main campus before you save.";

/** A route's refusal of a main campus that is missing or is not one of the three. */
export const MAIN_CAMPUS_REFUSED = "Choose your main campus: Jubilee, University Park or Sutton Bonington.";

// ---------------------------------------------------------------------------
// Where else a person can get to, under the main campus
// ---------------------------------------------------------------------------

/** The weekday question's heading: the campuses other than the main one, as ticks. */
export const WEEKDAY_CAMPUSES_TITLE = "On weekdays, I can also get to";

/** The line under it. */
export const WEEKDAY_CAMPUSES_LINE = "Free buses run between campuses on weekdays.";

/** The weekend question's heading: all three campuses, as ticks. */
export const WEEKEND_CAMPUSES_TITLE = "At weekends, I can get to";

/** The line under it. */
export const WEEKEND_CAMPUSES_LINE = "The free buses don’t run at weekends.";

/**
 * Above the grid of times, wherever the questions are asked: what a tick
 * means. One week of times for every campus ticked.
 */
export const WEEK_FOR_TICKED_CAMPUSES = "One week for every campus you ticked: you can be there in these times.";
