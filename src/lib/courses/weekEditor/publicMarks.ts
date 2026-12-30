import { allBlocks, type WeekBlock } from "../weekBlocks/model";
import { publicBlockWeek } from "../weekBlocks/publicWeek";

/**
 * WHAT OF A WEEK THE COURSE'S PUBLIC PAGE SHOWS TOO, for the editor's quiet
 * marker "Also on the public page".
 *
 * The public page draws its weeks from ONE run, the course's showcase run,
 * and only while the course is published and that run is neither a draft nor
 * archived (`getPublishedCourse` in `src/features/courses/fetchCourses.ts`,
 * whose own line the archive protocol's guard pins; `runShowsWeeksPublicly`
 * below says the same, and `tests/week-editor-page.test.mjs` holds the two
 * together). Of that run it reads only the weeks stored `published`
 * (`listPublishedWeeks` there), so a week that is not published shows
 * nothing, whatever it holds.
 *
 * Of a published week of that run it shows what `publicBlockWeek`
 * (`src/lib/courses/weekBlocks/publicWeek.ts`) draws. Which blocks those are
 * is ASKED OF THAT FUNCTION, never listed here: a block is marked when
 * blanking its own words changes what the public page would draw. So the
 * marker follows the public page exactly (Why this week, the outcomes, the
 * time Before the session gives, and each section that holds something to
 * read with its title and time, its readings and its Choose one), and
 * follows the week as it is typed: a Text typed into Why this week is
 * marked at once.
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

/** What tells blocks of one kind apart, and a section's blocks: kept as they are when a block's own words are blanked. */
const KEPT = new Set(["id", "type", "role", "kind", "form", "blocks"]);

/** A block with its own words blanked: every string emptied and every list cleared, but what says which block it is. */
function blanked(block: WeekBlock): WeekBlock {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(block)) {
    if (KEPT.has(key)) out[key] = value;
    else if (typeof value === "string") out[key] = "";
    else if (Array.isArray(value)) out[key] = [];
    else out[key] = value;
  }
  return out as WeekBlock;
}

/** The week with one block, at the top or in a section, blanked. */
function withBlanked(blocks: readonly WeekBlock[], id: string): WeekBlock[] {
  return blocks.map((block) => {
    if (block.id === id) return blanked(block);
    if (block.type === "part" && block.blocks.some((child) => child.id === id)) {
      return { ...block, blocks: block.blocks.map((child) => (child.id === id ? (blanked(child) as typeof child) : child)) };
    }
    return block;
  });
}

/** The ids of the blocks the public page draws something of, as `publicBlockWeek` draws the week, in page order. */
export function publicBlockIds(blocks: readonly WeekBlock[]): string[] {
  const drawn = JSON.stringify(publicBlockWeek(blocks));
  return allBlocks(blocks)
    .filter((block) => JSON.stringify(publicBlockWeek(withBlanked(blocks, block.id))) !== drawn)
    .map((block) => block.id);
}

/** What the page knows of the public page: whether it draws this run's weeks. */
export type PublicPageFacts = { drawsWeeks: boolean };

/** The blocks marked "Also on the public page": none unless the public page draws this run's weeks and this week is published. */
export function publicMarksOf(page: PublicPageFacts, published: boolean, blocks: readonly WeekBlock[]): string[] {
  return page.drawsWeeks && published ? publicBlockIds(blocks) : [];
}
