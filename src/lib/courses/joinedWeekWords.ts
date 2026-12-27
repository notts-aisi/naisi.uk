/**
 * The words and the limit of "In the group since week N" (`./joinedWeek.ts`),
 * for the route and the admin's control alike. No server import.
 */

export const JOINED_WEEK_LIMITS = { reason: 500 } as const;

export const JOINED_WEEK_WORDS = {
  onlyAdmins: "Only an admin can set the week somebody has been in their group since.",
  noProgramme: "There’s no programme here.",
  noRun: "This programme has no course run yet.",
  noSeat: "They aren’t in a group on this run, so there’s no week to set.",
  /** On an intake of a per-course term, for somebody who holds no place on it, whatever their seat says. */
  notOnCourse: "They don’t hold a place on this course, so there’s no week to set.",
  chooseWeek: "Choose a week, from week 1.",
  sayWhy: "Say why the week is changing.",
  tooLong: `Keep the reason to ${JOINED_WEEK_LIMITS.reason} characters.`,
  runGone: "This run is no longer on the site.",
} as const;

/** "Group T is in week 3, so choose a week from 1 to 3." */
export function notReachedWords(groupName: string, reached: number): string {
  return `${groupName.trim() || "Their group"} is in week ${reached}, so choose a week from 1 to ${reached}.`;
}

/** The History row's sentence: "Dev Patel has been in the group since week 1 (it said week 3)." */
export function joinedWeekDetail(personName: string, weekNumber: number, before: number): string {
  return `${personName.trim() || "Somebody"} has been in the group since week ${weekNumber} (it said week ${before}).`;
}

/** What the page says once it is saved. */
export function joinedWeekSaved(weekNumber: number): string {
  return `Saved: in the group since week ${weekNumber}. Nobody has been emailed.`;
}

