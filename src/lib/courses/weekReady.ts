/**
 * WHETHER A WEEK IS READY: the one answer, for every
 * page and route that asks.
 *
 * Ready is the lead's word that a week is finished, stored on the RUN's week
 * by one route (`PUT /api/courses/runs/[runId]/weeks/[weekId]/ready`, for the
 * programme's lead and admins) and by nothing else: the rules keep every
 * browser off `ready`, `readyAt` and `readyByUid`. It counts only on a
 * PUBLISHED week, whoever wrote what, so a week taken down is not ready
 * however it was marked (`normalizeCourseWeek` reads it the same way).
 * Marking a week ready publishes it in the same write (Zach, 26 October
 * 2026), and a week with nothing in it cannot be marked.
 *
 * WHAT IT OPENS. Week 1, to everybody holding a place, before groups go out
 * (`src/lib/courses/weekOne/door.ts`). After groups go out every week
 * opens on Published, all of them at once (Zach, 27 October 2026), so a week
 * that is published and not ready still opens to its groups.
 *
 * Who asks: week 1's door, the programme's Overview ("Week 1 isn’t ready"),
 * the run's week editor, the lead's list of weeks (`weekReadiness` in
 * `weekBlocks/reader.ts`), and the readiness check and checklist that come
 * later. Each asks this function and nothing else, so no page can count a
 * week ready that another page counts not ready.
 *
 * Pure, with no server import, so a page and a route ask the same function.
 */
export function weekIsReady(week: { published?: boolean; ready?: boolean } | null | undefined): boolean {
  return week !== null && week !== undefined && week.published === true && week.ready === true;
}

/** The Weeks tab's words for the press. */
export const MARK_READY = "Mark ready";

/**
 * Taking it back. The boards draw nothing for it: listed in the build notes
 * for the boards' designers to confirm.
 */
export const NOT_READY = "Not ready";

/**
 * The Weeks tab's line beside the weeks, and the run's week editor's under Ready:
 * what Ready opens, and when the other weeks open. The first sentence is the
 * board's. The board's second ("Each later week opens to a group straight
 * after its previous session.") named a rule that was taken away on 27
 * October 2026, so the second sentence says what the pages do now
 * (`weekSchedule[].open` in the overview route, and week 1's door): before
 * groups go out, week 1 alone, once it is ready; after, every published week,
 * ready or not. Listed in the build notes for the boards' designers to
 * confirm.
 */
export const READY_OPENS =
  "Week 1 opens to everyone holding a place once it’s marked ready. Once groups go out, every published week opens to every group.";

/**
 * The same line for the run of an intake of a per-course term, where a week
 * opens to everybody holding a place on the course, with a group or not, from
 * the moment it is marked ready, and a week not marked ready is shut to them,
 * whatever `published` says and whatever its dates: no day opens anything,
 * and groups going out opens nothing. Staff only.
 */
export const READY_OPENS_PER_COURSE =
  "Each week opens to everybody with a place once it’s marked ready, whether or not their group has gone out. A week not marked ready is shut to them.";
