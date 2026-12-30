import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { CourseWeekDoc } from "@/lib/firestore/courses";
import { accountNamesOf, nameForViewer, type NameViewer } from "@/lib/names/staffName";
import { isBlockWeek, partsOf } from "../weekBlocks/model";
import { weekReadiness } from "../weekBlocks/reader";
import { heldByAnother, readHold, weekLockRef } from "../weekEdit/lock";
import { missingOf } from "../weekEditor/missing";
import { weekMinutesWords } from "../weekEditor/outline";
import { weekOpensTo } from "../weekOpens";
import type { WeeksTab } from "./load";
import { OUTLINE_WORDS } from "./outlineWords";

/**
 * AN INTAKE'S WEEKS TAB AS AN OUTLINE: what each week of the run holds, in
 * the words its row draws, worked out on the server from what is stored.
 * Nothing here is stored and nothing is written.
 *
 * Each week's row says:
 *  - its title, or "" for the row to say it has none yet;
 *  - what is in it: "{n} sections · {time}", the time in the editor's rail's
 *    own minutes words ("so far" while a block that takes time has none,
 *    `weekMinutesWords`), with "No sections yet" in the count's place while
 *    every block sits outside a section; or "Nothing in it" for a week with
 *    no page or no blocks; nothing for a week written the older way, which
 *    has no sections to count;
 *  - where it stands for participants: Ready, Draft or Empty
 *    (`weekReadiness`, the same as every list of weeks), with what a draft
 *    still lacks, by name, from the one list of what a week lacks
 *    (`missingOf`, its short words), and whether participants can open it,
 *    asked of the one function that decides it (`weekOpensTo`), so a later
 *    rule follows here with no change;
 *  - who has it open in the editor, when somebody other than the reader
 *    holds a live hold on it (`heldByAnother`), named for the reader by the
 *    names rule (`nameForViewer`).
 *
 * WHO READS IT: the Weeks tab's page, for an intake's run, after the tab's
 * own gate (`loadHubProgrammeRun`) has admitted an admin or the intake's
 * lead. A programme on a combined form keeps its list of weeks as it is.
 *
 * Reads, for the tab's weeks: each week's edit lock, in one `getAll`, then
 * the account of each person holding a week, in one `getAll`. The week
 * documents are the ones the tab's own loader read (`loadWeeksTabRead`),
 * handed in beside the tab, so no week is read twice. No query, so no index.
 */

/** What one week's row says, before anybody's hold on it. */
export type OutlineFacts = {
  /** The week's own title, or "" while it has none. */
  title: string;
  /** "{n} sections · {time}", "No sections yet · {time}", "Nothing in it", or null for a week written the older way. */
  contents: string | null;
  state: "ready" | "draft" | "empty";
  /** For a draft: "{n} things missing: {list}", each thing in `missingOf`'s short words; null when nothing is. */
  missing: string | null;
  /** Participants can open it now, by the one function. */
  open: boolean;
};

/** Somebody other than the reader with the week open in the editor. */
export type OutlineEditor = { uid: string; name: string };

/** One week's row, with who has it open. */
export type OutlineRow = OutlineFacts & { weekId: string; weekNumber: number; editing: OutlineEditor | null };

/**
 * A week's row from its stored document (null when the week has no page),
 * on a run an intake names (`perCourse`) or not. Pure: no reads, no clock.
 */
export function outlineFactsOf(week: CourseWeekDoc | null, perCourse: boolean): OutlineFacts {
  const state = week ? weekReadiness(week) : "empty";
  const open = weekOpensTo(week, "participant", perCourse);
  const title = week?.title.trim() ?? "";
  const blocks = week && isBlockWeek(week) ? week.blocks : null;
  if (blocks === null || blocks.length === 0) {
    // A week with no page or no blocks holds nothing, unless it was written the older way: that has no sections to count.
    const older = week !== null && state !== "empty" && blocks === null;
    return { title, contents: older ? null : OUTLINE_WORDS.nothingInIt, state, missing: null, open };
  }
  const sections = partsOf(blocks).length;
  // Blocks and no section (only the week's top, say): "No sections yet" where the count would be, never "0 sections".
  const count = sections > 0 ? OUTLINE_WORDS.sections(sections) : OUTLINE_WORDS.noSectionsYet;
  const contents = OUTLINE_WORDS.contents(count, weekMinutesWords(blocks));
  const lacks = state === "draft" ? missingOf(blocks).map((thing) => thing.short) : [];
  return { title, contents, state, missing: lacks.length > 0 ? OUTLINE_WORDS.missing(lacks) : null, open };
}

/**
 * Every week of the tab as its outline row, by the week's document id, for
 * `viewer` (who is named nobody's hold of their own) at `now`, from the week
 * documents the tab's loader read (`weekDocs`, by document id; a week with
 * none has no page).
 */
export async function loadOutline(
  db: Firestore,
  tab: Pick<WeeksTab, "runId" | "weeks">,
  weekDocs: ReadonlyMap<string, CourseWeekDoc>,
  viewer: { uid: string } & NonNullable<NameViewer>,
  perCourse: boolean,
  now: Date,
): Promise<Map<string, OutlineRow>> {
  const rows = new Map<string, OutlineRow>();
  if (tab.weeks.length === 0) return rows;
  const locks = await db.getAll(...tab.weeks.map((week) => weekLockRef(db, tab.runId, week.weekId)));
  const holders = new Map<string, string>();
  tab.weeks.forEach((week, at) => {
    const hold = heldByAnother(readHold(locks[at]), viewer.uid, now);
    if (hold) holders.set(week.weekId, hold.holderUid);
  });
  const uids = [...new Set(holders.values())];
  const accounts = uids.length > 0 ? await db.getAll(...uids.map((uid) => db.collection("users").doc(uid))) : [];
  const nameOf = (data: Record<string, unknown>) => nameForViewer(viewer, accountNamesOf(data), "Somebody");
  const names = new Map(accounts.map((snap) => [snap.id, snap.exists ? nameOf((snap.data() ?? {}) as Record<string, unknown>) : "Somebody"] as const));
  for (const week of tab.weeks) {
    const doc = weekDocs.get(week.weekId) ?? null;
    const holder = holders.get(week.weekId) ?? null;
    rows.set(week.weekId, {
      ...outlineFactsOf(doc, perCourse),
      weekId: week.weekId,
      weekNumber: week.weekNumber,
      editing: holder ? { uid: holder, name: names.get(holder) ?? "Somebody" } : null,
    });
  }
  return rows;
}
