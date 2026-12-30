import type { ShownCrest } from "@/lib/crests/resolve";
import type { BlockCounts } from "../weekEdit/counts";
import type { WeekLockState } from "../weekEdit/lock";
import type { WeekOwner } from "../weeksTab/owners";
import type { PublicPageFacts } from "./publicMarks";
import type { StoredWeek, WeekFacts } from "./store";

/**
 * WHAT THE EDITOR'S PAGE IS HANDED BY ITS SERVER HALF: the week as stored
 * with the mark a Save sends back, where the week stands (published, ready,
 * its owner) and who its owner can be, how many people have done something
 * with each block (counts only), the words of its top bar, the lock as it
 * stands, and whether the course's public page draws this run's weeks.
 * About people: the lock holder's first name, and the names of the lead and
 * the run's helpers as the Weeks tab's Owner list shows them to the reader.
 *
 * Where the week stands is the store's from the moment the page opens
 * (`openEditor(stored, facts)`): a press that changes it tells the store,
 * so nothing here is read again for it.
 */
export type WeekEditorData = {
  runId: string;
  weekId: string;
  weekNumber: number;
  /** The taught weeks in the run's plan: "Week 3 of 10". */
  totalWeeks: number;
  /** The course's name and the term's, for the top bar. */
  courseName: string;
  termLabel: string;
  /** The resolver's answer for the course (`crestForCourse`), never a stored crest. */
  shownCrest: ShownCrest;
  /** The intake's Weeks tab: the way back. */
  weeksHref: string;
  stored: StoredWeek;
  /** Published, ready, and its owner as stored, as the page opened. */
  facts: WeekFacts;
  /** Who the week's owner can be: the course's lead first, then each of the run's helpers (`weekOwnersOf`). */
  owners: WeekOwner[];
  /**
   * For each block of the week as stored, by id: how many people have ticked
   * it, answered it or sent it (`blockCounts`, the editor's own read). Numbers
   * only, never who. A block with none has no entry.
   */
  counts: Record<string, BlockCounts>;
  lock: WeekLockState;
  /** Whether the course's public page draws this run's weeks: the marker is worked out in the page from this and the week as typed. */
  publicPage: PublicPageFacts;
  /** The most a title may hold: the week's, and a section's. */
  limits: { weekTitle: number; sectionTitle: number };
  /** The course's time for work due the day before a session ("12:00"), or null: what "Copy as Markdown" writes, as the paste's own copy does. */
  dayBeforeTime: string | null;
  /** Whether this copy of the site is not the live site (`isTestCopy`), decided on the server: the editor's one staff line about it. */
  testCopy: boolean;
  /**
   * The groups marking the week ready would send its weekly email to at the
   * next check (`groupsEmailedOnReady`, the Weeks tab's own read beside its
   * Mark ready), by name, as the page opened: said beside "Mark as ready"
   * while the week is not marked ready. None when there are none.
   */
  readyEmails: string[];
  /**
   * Every taught week in the run's plan, by its document id and number, in
   * order (this one among them): where a block can be copied to.
   */
  weeks: { weekId: string; weekNumber: number }[];
};

/** Nobody has done anything with a block. */
export const NO_COUNTS: BlockCounts = { ticks: 0, answers: 0, sent: 0 };

/** One block's counts, or none for a block nobody has done anything with (a block added on the page among them). */
export function countsFor(counts: Readonly<Record<string, BlockCounts>>, blockId: string): BlockCounts {
  return Object.hasOwn(counts, blockId) ? counts[blockId] : NO_COUNTS;
}
