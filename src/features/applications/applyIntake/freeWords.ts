import type { SessionsMode } from "@/lib/applications/intakes/model";
import { lengthWords } from "@/lib/courses/sessionLength";

/**
 * EVERY SENTENCE ON THE PAGE THAT ASKS A PERSON WITH A PLACE WHETHER THEIR
 * WEEK IS STILL RIGHT (`/applications/<term>/<course>/free`), and the link to
 * it from their application's own page, in one place. The campus questions'
 * words are the campus questions' own (`src/lib/courses/campusWords.ts`), and
 * a refusal is the route's or When you're free's.
 *
 * Pure, with no server import: the server page and its client part read the
 * same words, and `tests/intake-apply-words.test.mjs` reads them for the words
 * an applicant never sees.
 */

export const FREE_CONFIRM_TITLE = "Is this still when you’re free?";
/** The title for somebody with no times on file (`hasTimesOnFile`): nothing to check is "still" when. */
export const FREE_CONFIRM_TITLE_NO_TIMES = "When are you free?";
export const YOUR_WEEK = "Your week";
/** The key beside "Your week": what a filled cell means. */
export const FREE_KEY = "Free";
/** Under the week, while the usual week still reads exactly as the copy sent with their application. */
export const FROM_YOUR_APPLICATION = "The times are from your application.";
export const CHANGE_MY_WEEK = "Change my week";
export const YES_THIS_IS_RIGHT = "Yes, this is right";
/** "We’ll place you in a group by", before the day in bold. */
export const PLACE_YOU_BY = "We’ll place you in a group by";
/** After "Yes, this is right", and whenever their mark counts for this place: "You confirmed this on Thu 17 Jun." */
export const confirmedOn = (day: string) => `You confirmed this on ${day}.`;
/** The link from their application's page to this one. */
export const CHECK_WHEN_FREE = "Check when you’re free";

/**
 * The line under the title: how long a session is, where it meets, and that
 * it is at the same time each week. `minutes` is the one length every group
 * of the course's run with a time lasts, or null when there is no such length
 * yet (no group has a time, or the groups differ). An intake held in person,
 * or in person with joining online, meets on campus; one held online alone
 * meets online. With no length known, an online course has no line.
 */
export function sessionLine(minutes: number | null, mode: SessionsMode): string | null {
  const length = minutes !== null && Number.isInteger(minutes) && minutes > 0 ? lengthWords(minutes) : null;
  if (mode === "online") return length ? `A session is ${length}, online, at the same time each week.` : null;
  return length ? `A session is ${length}, on campus, at the same time each week.` : "A session is on campus, at the same time each week.";
}
