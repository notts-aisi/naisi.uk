/**
 * ASKING ONE PERSON WHETHER THEY CAN GET TO ANOTHER CAMPUS ("Ask if they can
 * get elsewhere", on an intake's placing board, for somebody with no group
 * possible at their main campus): one small record per person and course
 * run, in `courseNudges`, kept so two presses at once email nobody twice and
 * nobody more often than the caps.
 *
 *   courseNudges/freeelsewhere__{runId}__{uid}
 *
 * The record has the shape of the ask to check a week and campuses
 * (`./courseFreeAsks.ts`), and is read with its reader and held to the same
 * pair of caps (`FREE_ASKS_PER_DAY` a London day, `FREE_ASKS_IN_ALL` in
 * all, to one person for one course): only its id's prefix and its `kind`
 * are its own, so the two asks are counted apart. Browsers are refused
 * `courseNudges` both ways, it is read by id and needs no index, and it
 * holds no address and no word of the email.
 *
 * DELETED WITH THE PERSON'S ACCOUNT (`deleteCourseHandReminders` in
 * `./accountDeletion.ts`, found by the one equality on `uid` and told apart
 * by its `kind`), and with the run's other markers when the run is destroyed.
 * Pure: it imports only the pure `./courseFreeAsks.ts`.
 */

export { FREE_ASKS_COLLECTION as ELSEWHERE_ASKS_COLLECTION } from "./courseFreeAsks";

/** The kind every record here carries, so a sweep by `uid` touches nothing else in the collection. */
export const ELSEWHERE_ASK_KIND = "campus-elsewhere-ask";

/** The record for one person on one run. CONSTRUCT-ONLY, NEVER PARSE: run ids already contain `__`. */
export function elsewhereAskId(runId: string, uid: string): string {
  return `freeelsewhere__${runId}__${uid}`;
}
