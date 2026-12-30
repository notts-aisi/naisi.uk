import { partsOf, type WeekBlock } from "../weekBlocks/model";

/**
 * WHAT OF A WEEK THE COURSE'S PUBLIC PAGE SHOWS TOO, for the editor's quiet
 * marker "Also on the public page".
 *
 * The public page draws its weeks from ONE run, the course's showcase run,
 * and only while the course is published and that run is neither a draft nor
 * archived (`getPublishedCourse` in `src/features/courses/fetchCourses.ts`,
 * whose own line the archive protocol's guard pins; `runShowsWeeksPublicly`
 * below says the same, and `tests/week-editor-page.test.mjs` holds the two
 * together). Of a week of that run it shows
 * what `publicBlockWeek` (`src/lib/courses/weekBlocks/publicWeek.ts`) takes:
 * the first Why this week, the first list of outcomes, and every reading in
 * a section. `publicBlockIds` names exactly those blocks; on any other run it
 * names none.
 *
 * Pure: no reads.
 */

/** A run the public page may draw weeks from: not a draft, not archived, as the public page decides it. */
export function runShowsWeeksPublicly(run: { status: string; archived: boolean }): boolean {
  return run.status !== "draft" && !run.archived;
}

/** Whether the course's public page draws its weeks from this run. */
export function publicPageDrawsWeeksOf(
  course: { status: string; showcaseRunId: string | null } | null,
  run: { id: string; status: string; archived: boolean },
): boolean {
  return course !== null && course.status === "published" && course.showcaseRunId === run.id && runShowsWeeksPublicly(run);
}

/** The ids of the blocks the public page shows of this week: Why this week, the outcomes, and every reading in a section. */
export function publicBlockIds(blocks: readonly WeekBlock[]): string[] {
  const why = blocks.find((block) => block.type === "text" && block.role === "why");
  const outcomes = blocks.find((block) => block.type === "outcomes");
  const readings = partsOf(blocks).flatMap((part) => part.blocks.filter((child) => child.type === "source").map((child) => child.id));
  return [...(why ? [why.id] : []), ...(outcomes ? [outcomes.id] : []), ...readings];
}
