import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { groupWeekRef } from "@/lib/courses/groupResolve";
import { liveGroupsOfRun } from "@/lib/courses/weeksTab/load";
import { instantOf } from "@/lib/courses/writtenAnswers/model";
import { normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { isOwnBoxResponse } from "@/lib/firestore/courseExercises";
import { COURSE_MATERIAL_NOTES_COLLECTION } from "@/lib/firestore/courseMaterialNotes";
import { COURSE_PACKS_AND_CASES_COLLECTION } from "@/lib/firestore/coursePacksAndCases";
import { COURSE_PAIRS_COLLECTION } from "@/lib/firestore/coursePairs";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { allBlocks, weekItems, type ChooseOneBlock, type WeekBlock } from "../weekBlocks/model";
import type { SaveReach } from "./history";
import { emptyHeldWork, hold, holdIn, type HeldWork } from "./stillShown";

/**
 * WHAT PEOPLE HAVE DONE ON A WEEK, BY COUNT, AND WHO THE WEEK REACHES: what
 * the in-place editor shows beside each block ("3 people have ticked it",
 * "2 sent"), what a save records it kept, and who a notice about it can go
 * to. COUNTS ONLY: no name and no word of anybody's work leaves this module.
 *
 * Read with one equality on the run per collection, filtered here to the
 * week, as the paste's count of answers on removed items reads them
 * (`answersOnRemoved` in `src/lib/courses/weekPaste.ts`), so nothing needs
 * a declared index:
 *  - ticks: `courseProgress` rows ticked (`completed`) on the week's items;
 *  - answers: `courseExerciseResponses` rows of this week with words in them
 *    (a reflection box, a fill-in box, a written answer, a task's link or
 *    short answer, a link box's link), and of the written answers and tasks,
 *    the ones sent or finished (a task finished by a tick alone holds no
 *    words, and counts as finished all the same);
 *  - picks: `coursePacksAndCases` rows of this week (a pack picked or given,
 *    a case given, a talk marked ready); and, for the paste's check, how
 *    many people hold a pack in a Choose one whose chooser the paste changes
 *    (`packHolders`);
 *  - for the question the editor's Save asks before it stops showing anything
 *    somebody has done (`readSaveWork`, `heldWorkOf`): every row of the
 *    stores keyed on ids inside a week, facilitators' notes on a source and
 *    pairs among them, as sets of people by the key each row is found by.
 *
 * Every row of the run is counted, a group with its own copy of the week
 * included: a count that can only be too high never tells an editor a
 * change touches nobody when it touches some, and the paste's check says so.
 */

/** Distinct people per item id. */
type ByItem = Map<string, Set<string>>;

export type WeekWork = {
  /** Item id to the people who have ticked it. */
  ticks: ByItem;
  /**
   * Item id (a prompt, a fill-in box, a written answer, a task, a link box)
   * to the people with words in it; and a written answer's box, by the box's
   * own id, to the people with words in that box.
   */
  answers: ByItem;
  /** A written answer's id to the people who have sent theirs; a task's to the people who finished it. */
  sent: ByItem;
  /**
   * What people hold in the week's Choose ones and talks: a pack's id to the
   * people who picked it or were given it, a case's id to the people given
   * it, and a talk's (Cases block's) id to the people who marked themselves
   * ready for it. Only a pack or a case still in the block its record names
   * counts, as every reader of the packs' store reads it.
   */
  holds: ByItem;
  /** Everybody with anything of theirs on the week: a tick, a word, a pick. */
  started: Set<string>;
};

function add(map: ByItem, id: string, uid: string): void {
  const set = map.get(id) ?? new Set<string>();
  set.add(uid);
  map.set(id, set);
}

function hasWords(row: Record<string, unknown>): boolean {
  if (typeof row.text === "string" && row.text.trim()) return true;
  if (typeof row.linkUrl === "string" && row.linkUrl.trim()) return true;
  if (row.boxes && typeof row.boxes === "object" && !Array.isArray(row.boxes)) {
    return Object.values(row.boxes as Record<string, unknown>).some((value) => typeof value === "string" && value.trim() !== "");
  }
  return false;
}

/** What everybody on the run has done on this week's items. */
export async function readWeekWork(db: Firestore, runId: string, weekId: string, blocks: readonly WeekBlock[]): Promise<WeekWork> {
  const [progress, responses, picks] = await Promise.all([
    db.collection("courseProgress").where("runId", "==", runId).get(),
    db.collection("courseExerciseResponses").where("runId", "==", runId).get(),
    db.collection(COURSE_PACKS_AND_CASES_COLLECTION).where("runId", "==", runId).get(),
  ]);
  return weekWorkOf(rowsOf(progress), rowsOf(responses), rowsOf(picks), weekId, blocks);
}

type Row = Record<string, unknown>;

/** A query's rows, as stored. */
function rowsOf(snap: { docs: ReadonlyArray<{ data: () => Row | undefined }> }): Row[] {
  return snap.docs.map((doc) => doc.data() ?? {});
}

/** `readWeekWork`'s fold of the run's rows, by the week's items as `blocks` holds them. */
function weekWorkOf(progressRows: readonly Row[], responseRows: readonly Row[], pickRows: readonly Row[], weekId: string, blocks: readonly WeekBlock[]): WeekWork {
  const ids = new Set(weekItems(blocks).map((item) => item.id));
  // Which block each pack and case sits in, and which blocks are talks: what a record in the packs' store may hold.
  const packIn = new Map<string, string>();
  const caseIn = new Map<string, string>();
  const talks = new Set<string>();
  for (const block of allBlocks(blocks)) {
    if (block.type === "chooseOne") for (const pack of block.packs) packIn.set(pack.id, block.id);
    if (block.type === "cases") {
      talks.add(block.id);
      for (const group of block.groups) for (const item of group.cases) caseIn.set(item.id, block.id);
    }
  }
  const work: WeekWork = { ticks: new Map(), answers: new Map(), sent: new Map(), holds: new Map(), started: new Set() };
  for (const row of progressRows) {
    const uid = typeof row.uid === "string" ? row.uid : "";
    const itemId = typeof row.itemId === "string" ? row.itemId : "";
    if (!uid || !ids.has(itemId) || row.completed !== true) continue;
    add(work.ticks, itemId, uid);
    work.started.add(uid);
  }
  for (const row of responseRows) {
    const uid = typeof row.uid === "string" ? row.uid : "";
    const itemId = typeof row.exerciseId === "string" ? row.exerciseId : "";
    const sent = instantOf(row.firstSentAt) || instantOf(row.submittedAt);
    if (!uid || row.weekId !== weekId || !itemId || !(hasWords(row) || sent)) continue;
    if (hasWords(row)) add(work.answers, itemId, uid);
    work.started.add(uid);
    if (sent) add(work.sent, itemId, uid);
    // A written answer in boxes keeps each box's words on the one row, by the box's id.
    if (row.boxes && typeof row.boxes === "object" && !Array.isArray(row.boxes)) {
      for (const [boxId, value] of Object.entries(row.boxes as Record<string, unknown>)) {
        if (ids.has(boxId) && typeof value === "string" && value.trim() !== "") add(work.answers, boxId, uid);
      }
    }
  }
  for (const row of pickRows) {
    const uid = typeof row.uid === "string" ? row.uid : "";
    if (!uid || row.weekId !== weekId) continue;
    work.started.add(uid);
    const blockId = typeof row.blockId === "string" ? row.blockId : "";
    if (row.kind === "pack" && typeof row.packId === "string" && packIn.get(row.packId) === blockId) add(work.holds, row.packId, uid);
    if (row.kind === "talk" && talks.has(blockId)) {
      if (typeof row.caseId === "string" && caseIn.get(row.caseId) === blockId) add(work.holds, row.caseId, uid);
      if (row.ready === true) add(work.holds, blockId, uid);
    }
  }
  return work;
}

/**
 * WHO HAS SENT EACH WRITTEN ANSWER OF A WEEK, by its id, read exactly as
 * `readWeekWork`'s `sent` is (a row of this week with a first send or a
 * submission), from the answers alone: no ticks, no picks. What a save of a
 * week's blocks, and Read it before it, ask `dueLockedChanges` with.
 * `owners` narrows it to the people who read the week being saved (a group's
 * own copy: its people and its facilitators); null for everybody on the run.
 */
export async function readSentAnswers(db: Firestore, runId: string, weekId: string, owners: ReadonlySet<string> | null = null): Promise<ByItem> {
  const sent: ByItem = new Map();
  const responses = await db.collection("courseExerciseResponses").where("runId", "==", runId).get();
  for (const doc of responses.docs) {
    const row = doc.data() ?? {};
    const uid = typeof row.uid === "string" ? row.uid : "";
    const itemId = typeof row.exerciseId === "string" ? row.exerciseId : "";
    if (!uid || row.weekId !== weekId || !itemId || !(instantOf(row.firstSentAt) || instantOf(row.submittedAt))) continue;
    if (owners === null || owners.has(uid)) add(sent, itemId, uid);
  }
  return sent;
}

/**
 * EVERYTHING A SAVE FROM THE WEEK EDITOR ASKS ABOUT, read once: what
 * `readWeekWork` reads, for the counts the record keeps, and every row of the
 * stores `SAVE_STORES` (`stillShown.ts`) marks as read, the ones keyed on
 * ids inside a week, folded by the key each is found by (`heldWorkOf`), for
 * the question (`lostOnSave`). One equality on the run per store, filtered
 * here, so no read needs a declared index. Sets of people, for counts; never
 * whose. `tests/course-week-save-stores.test.mjs` holds the two lists equal.
 */
export async function readSaveWork(db: Firestore, runId: string, weekId: string, blocks: readonly WeekBlock[]): Promise<{ work: WeekWork; held: HeldWork }> {
  const [progress, responses, picks, notes, pairs] = await Promise.all([
    db.collection("courseProgress").where("runId", "==", runId).get(),
    db.collection("courseExerciseResponses").where("runId", "==", runId).get(),
    db.collection(COURSE_PACKS_AND_CASES_COLLECTION).where("runId", "==", runId).get(),
    db.collection(COURSE_MATERIAL_NOTES_COLLECTION).where("runId", "==", runId).get(),
    db.collection(COURSE_PAIRS_COLLECTION).where("runId", "==", runId).get(),
  ]);
  const rows: HeldRows = {
    courseProgress: rowsOf(progress),
    courseExerciseResponses: rowsOf(responses),
    coursePacksAndCases: rowsOf(picks),
    courseMaterialNotes: rowsOf(notes),
    coursePairs: rowsOf(pairs),
  };
  return {
    work: weekWorkOf(rows.courseProgress, rows.courseExerciseResponses, rows.coursePacksAndCases, weekId, blocks),
    held: heldWorkOf(rows, weekId),
  };
}

/**
 * What people have written in some written answers of the week, read INSIDE
 * a save's transaction (`tx`), for the one check that reads words typed
 * after the question was worked out: a written answer changed between one
 * box and labelled boxes, which the Save refuses once anybody has written in
 * it (`writtenAnswerReshaped`). One query per answer,
 * on the run and the answer's id, filtered here to the week; nothing is read
 * when no answer is asked about. A word that lands meanwhile makes the
 * transaction run again, or is read. Sets of people; never whose words.
 */
export async function heldOnAnswersIn(
  tx: Transaction,
  db: Firestore,
  runId: string,
  weekId: string,
  answerIds: readonly string[],
): Promise<HeldWork> {
  const snaps = await Promise.all(
    answerIds.map((id) => tx.get(db.collection("courseExerciseResponses").where("runId", "==", runId).where("exerciseId", "==", id))),
  );
  const rows = snaps.flatMap((snap) => rowsOf(snap));
  return heldWorkOf({ courseProgress: [], courseExerciseResponses: rows, coursePacksAndCases: [], courseMaterialNotes: [], coursePairs: [] }, weekId);
}

/** Each store the Save's question reads, its rows as stored, by the store's name. */
export type HeldRows = {
  courseProgress: readonly Row[];
  courseExerciseResponses: readonly Row[];
  coursePacksAndCases: readonly Row[];
  courseMaterialNotes: readonly Row[];
  coursePairs: readonly Row[];
};

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * The rows of the stores the Save's question reads, by the key a page finds
 * each by (`HeldWork`). Every row counts that the paste's own count counts
 * (`answersOnRemoved`: any progress row, any answers row of the week, any
 * facilitator's note), and beside them what the paste does not read: picks,
 * cases given and ready marks by their block, a written answer's words by
 * its shape, a task's link and short answer, and pairs with the laptops noted
 * on them. Whether a row holds
 * something, never what.
 */
export function heldWorkOf(rows: HeldRows, weekId: string): HeldWork {
  const held = emptyHeldWork();
  const who = (row: Row) => (typeof row.uid === "string" ? row.uid : "");
  for (const row of rows.courseProgress) {
    if (who(row) && typeof row.itemId === "string" && row.itemId) hold(held.byId, row.itemId, who(row));
  }
  for (const row of rows.courseExerciseResponses) {
    const uid = who(row);
    const id = typeof row.exerciseId === "string" ? row.exerciseId : "";
    if (!uid || !id || row.weekId !== weekId) continue;
    hold(held.byId, id, uid);
    if (row.kind === "task") {
      if (hasText(row.linkUrl)) hold(held.taskLinks, id, uid);
      if (hasText(row.text)) hold(held.taskAnswers, id, uid);
      continue;
    }
    if (isOwnBoxResponse(row)) continue;
    // A written answer (or an older exercise's answer): its words in one box, or by box.
    if (hasText(row.text)) hold(held.oneBox, id, uid);
    if (row.boxes && typeof row.boxes === "object" && !Array.isArray(row.boxes)) {
      for (const [boxId, words] of Object.entries(row.boxes as Row)) if (hasText(words)) holdIn(held.boxes, id, boxId, uid);
    }
  }
  for (const row of rows.coursePacksAndCases) {
    const uid = who(row);
    const blockId = typeof row.blockId === "string" ? row.blockId : "";
    if (!uid || !blockId || row.weekId !== weekId) continue;
    if (row.kind === "pack" && typeof row.packId === "string" && row.packId) holdIn(held.packs, blockId, row.packId, uid);
    if (row.kind === "talk") {
      if (typeof row.caseId === "string" && row.caseId) holdIn(held.cases, blockId, row.caseId, uid);
      if (row.ready === true) hold(held.byId, blockId, uid);
    }
  }
  for (const row of rows.courseMaterialNotes) {
    if (who(row) && typeof row.itemId === "string" && row.itemId) hold(held.byId, row.itemId, who(row));
  }
  for (const row of rows.coursePairs) {
    if (!who(row) || typeof row.blockId !== "string" || !row.blockId) continue;
    hold(held.pairs, row.blockId, who(row));
    if (row.laptop === true) hold(held.laptops, row.blockId, who(row));
  }
  return held;
}

/** How many people hold a pack in one Choose one. */
export type PackHolders = { people: number };

/**
 * How many people hold a pack in each of `blocks` (Choose ones whose chooser
 * a paste changes), by block id, every block asked for named (0 when nobody):
 * picked by them or given out to them, which is one record either way. A
 * record whose pack is no longer in its block holds none, as every reader
 * reads it. `owners` narrows the count to the people who read the week being
 * pasted, as `answersOnRemoved` does: null for the run's own week (every row
 * of the run, which can only over-count), a group's people and facilitators
 * for a group's own copy. Somebody who facilitates is counted as anybody
 * else. Nothing is read when no block is asked for. Numbers for the check;
 * never whose.
 */
export async function packHolders(
  db: Firestore,
  runId: string,
  blocks: readonly ChooseOneBlock[],
  owners: ReadonlySet<string> | null = null,
): Promise<Map<string, PackHolders>> {
  const holders = new Map<string, PackHolders>();
  if (blocks.length === 0) return holders;
  const packs = new Map(blocks.map((block) => [block.id, new Set(block.packs.map((pack) => pack.id))]));
  const people = new Map<string, Set<string>>(blocks.map((block) => [block.id, new Set<string>()]));
  const snap = await db.collection(COURSE_PACKS_AND_CASES_COLLECTION).where("runId", "==", runId).get();
  for (const doc of snap.docs) {
    const row = doc.data() ?? {};
    const uid = typeof row.uid === "string" ? row.uid : "";
    const blockId = typeof row.blockId === "string" ? row.blockId : "";
    const ids = packs.get(blockId);
    if (!uid || !ids || row.kind !== "pack" || typeof row.packId !== "string" || !ids.has(row.packId)) continue;
    if (owners !== null && !owners.has(uid)) continue;
    people.get(blockId)?.add(uid);
  }
  for (const [blockId, set] of people) {
    holders.set(blockId, { people: set.size });
  }
  return holders;
}

/** What people have done on one block, by count: people who ticked it, answers in it, people who sent it. */
export type BlockCounts = { ticks: number; answers: number; sent: number };

const NONE: BlockCounts = { ticks: 0, answers: 0, sent: 0 };

function people(map: ByItem, ids: readonly string[]): number {
  const all = new Set<string>();
  for (const id of ids) for (const uid of map.get(id) ?? []) all.add(uid);
  return all.size;
}

function rows(map: ByItem, ids: readonly string[]): number {
  return ids.reduce((sum, id) => sum + (map.get(id)?.size ?? 0), 0);
}

/**
 * One block's counts: a source's, a pack's or a checklist's ticks (people);
 * a reflection's and fill-in boxes' answers (one per box written in); a
 * written answer's or a task's answers and sends (people; a task's send is
 * "Finish the task"); a link box's links (people). Zero for a block nobody
 * ticks or answers.
 */
export function blockCounts(block: WeekBlock, work: WeekWork): BlockCounts {
  switch (block.type) {
    case "source":
      return { ...NONE, ticks: people(work.ticks, [block.id]) };
    case "chooseOne":
      return { ...NONE, ticks: people(work.ticks, block.packs.map((pack) => pack.id)) };
    case "checklist":
      return { ...NONE, ticks: people(work.ticks, block.items.map((item) => item.id)) };
    case "reflection":
      return { ...NONE, answers: rows(work.answers, block.prompts.map((prompt) => prompt.id)) };
    case "fillIn":
      return { ...NONE, answers: rows(work.answers, block.groups.flatMap((group) => group.boxes.map((box) => box.id))) };
    case "writtenAnswer":
    case "task":
      return { ...NONE, answers: people(work.answers, [block.id]), sent: people(work.sent, [block.id]) };
    case "linkBox":
      return { ...NONE, answers: people(work.answers, [block.id]) };
    default:
      return NONE;
  }
}

/** Every tick and answer on a week's blocks, summed: what a paste or a restore kept. */
export function weekCounts(blocks: readonly WeekBlock[], work: WeekWork): { ticks: number; answers: number } {
  let ticks = 0;
  let answers = 0;
  for (const block of allBlocks(blocks)) {
    const counts = blockCounts(block, work);
    ticks += counts.ticks;
    answers += counts.answers;
  }
  return { ticks, answers };
}

/** One live group of the run, and whether it reads its own copy of this week. */
export type ReachGroup = { id: string; name: string; ownCopy: boolean };

export type WeekReach = {
  groups: ReachGroup[];
  /** Groups that read the run's week, so see a save of it. */
  reading: number;
  /** People holding a told, active place in a group that reads the run's week. */
  people: number;
  /** As a save records it. */
  saveReach: SaveReach;
};

const UNNAMED = "Untitled group";

/**
 * Who a save of the run's week reaches: the run's live groups, each with
 * whether it has its own full copy of the week (which a save does not
 * reach), and how many people hold a told, active place in the groups that
 * read the run's.
 */
export async function readWeekReach(db: Firestore, runId: string, weekId: string, groups?: readonly CourseGroupDoc[]): Promise<WeekReach> {
  const live = groups ?? (await liveGroupsOfRun(db, runId));
  const copies = await Promise.all(live.map((group) => groupWeekRef(db, group.id, weekId).get()));
  const reachGroups: ReachGroup[] = live.map((group, at) => {
    // A group's own copy is a whole week of its own (made by its fork), so its existence is the answer.
    return { id: group.id, name: group.name.trim() || UNNAMED, ownCopy: copies[at].exists };
  });
  const readingIds = new Set(reachGroups.filter((group) => !group.ownCopy).map((group) => group.id));
  // One equality on the run, as the notice's own audience reads places.
  const places = await db.collection("courseEnrolments").where("runId", "==", runId).get();
  let people = 0;
  for (const doc of places.docs) {
    const place = normalizeCourseEnrolment(doc.id, doc.data() ?? {});
    if (place.runId !== runId || place.role !== "learner" || place.status !== "active" || !placementIsTold(place)) continue;
    if (place.groupId && readingIds.has(place.groupId)) people += 1;
  }
  const except = reachGroups.filter((group) => group.ownCopy);
  return {
    groups: reachGroups,
    reading: readingIds.size,
    people,
    saveReach: { groups: readingIds.size, exceptGroupIds: except.map((group) => group.id), exceptNames: except.map((group) => group.name) },
  };
}
