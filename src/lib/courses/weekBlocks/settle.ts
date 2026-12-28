import { takesTime, type PartBlock, type When, type WeekBlock } from "./model";
import { timeTextFor } from "./minutes";
import { wholeMinutesOf } from "./sections";
import { sectionWhen } from "./thisWeekRows";

/**
 * WHAT THE SERVER WRITES AT EVERY SAVE OF A WEEK'S BLOCKS, FROM THE NUMBERS
 * AND THE DUES SET ON THEM, so that every reader of the words reads the same
 * thing as every reader of the numbers. One function, `settleWeekBlocks`,
 * which every route that saves a week's blocks runs on what it is about to
 * store (the paste reads it in, `readPastedWeek`; the in-place edit runs it
 * on the edited week):
 *
 *  1. A source's and a pack's time in words from its minutes
 *     (`timeTextFor`): its own words while they already say that number, the
 *     house's ("About 20 minutes") otherwise. A block with no minutes keeps
 *     the words it was written with.
 *  2. A written answer inside a section with a Due of its own takes that
 *     Due, so the card, "late", the reading view and the reminders, which all
 *     read the answer's due, read the section's.
 *  3. A section's time in words from its minutes, once every block of it
 *     that takes time carries them (`wholeMinutesOf`): nobody types a
 *     section's total. A sum with a block left out of it is never written.
 *  4. Before the session's time in words from the sections it is before:
 *     when every section due before the session that takes any time carries
 *     its minutes, their sum; otherwise its written time stands.
 *
 * A week stored before minutes and Dues existed has neither, so settling it
 * changes nothing: it is written back exactly as it was. Nothing here is run
 * over stored weeks by itself; a week is settled when it is next saved.
 *
 * And `dueLockedChanges`: once anybody has sent a written answer, the rule it
 * is due by stays as it is, whether it is the answer's own or its section's,
 * because it is what their answer was sent against. Every route that saves a
 * week's blocks asks it before it writes, and refuses with
 * `EDIT_REFUSAL.dueAfterSent` (`src/lib/courses/weekEdit/words.ts`).
 *
 * Pure: no reads, no clock.
 */

/** Steps 1 to 4, on a copy: `blocks` is not changed. */
export function settleWeekBlocks(blocks: readonly WeekBlock[]): WeekBlock[] {
  // 1 and 2: each block's own words, and each answer's due.
  const own = blocks.map((block): WeekBlock => {
    if (block.type !== "part") return settleOwnTime(block);
    const children = block.blocks.map((child) => {
      const settled = settleOwnTime(child);
      return settled.type === "writtenAnswer" && block.due && settled.due !== block.due ? { ...settled, due: block.due } : settled;
    });
    return { ...block, blocks: children as PartBlock["blocks"] };
  });
  // 3: each section's time, from what it now holds.
  const sectioned = own.map((block): WeekBlock => {
    if (block.type !== "part") return block;
    const time = timeTextFor(wholeMinutesOf(block), block.time);
    return time === block.time ? block : { ...block, time };
  });
  // 4: Before the session, from the sections it is before.
  const sum = beforeMinutes(sectioned);
  if (sum === null) return sectioned;
  let done = false;
  return sectioned.map((block): WeekBlock => {
    if (done || block.type !== "text" || block.role !== "before") return block;
    done = true;
    const time = timeTextFor(sum, block.time);
    return time === block.time ? block : { ...block, time };
  });
}

/** A source's or a Choose one's packs' time in words, from their minutes. Any other block as it is. */
function settleOwnTime<T extends WeekBlock>(block: T): T {
  if (block.type === "source") {
    const time = timeTextFor(block.minutes, block.time);
    return time === block.time ? block : { ...block, time };
  }
  if (block.type === "chooseOne") {
    let changed = false;
    const packs = block.packs.map((pack) => {
      const time = timeTextFor(pack.minutes, pack.time);
      if (time === pack.time) return pack;
      changed = true;
      return { ...pack, time };
    });
    return changed ? { ...block, packs } : block;
  }
  return block;
}

/**
 * The minutes Before the session adds up to: every section due before the
 * session (by its own Due, or as worked out: anything but "at the session")
 * that takes any time, when every one of them carries its minutes. Null when
 * there is none, or one does not.
 */
function beforeMinutes(blocks: readonly WeekBlock[]): number | null {
  let sum: number | null = null;
  for (const block of blocks) {
    if (block.type !== "part" || sectionWhen(block) === "atSession") continue;
    if (!block.blocks.some(takesTime)) continue;
    const minutes = wholeMinutesOf(block);
    if (minutes === null) return null;
    sum = (sum ?? 0) + minutes;
  }
  return sum;
}

/**
 * The Due a written answer takes from the section it sits in, or null when it
 * sits in none or its section has no Due of its own: then the answer's own due
 * is its rule, and can be changed on the answer.
 */
export function answerDueSetBySection(blocks: readonly WeekBlock[], answerId: string): When | null {
  for (const block of blocks) {
    if (block.type !== "part" || !block.due) continue;
    if (block.blocks.some((child) => child.type === "writtenAnswer" && child.id === answerId)) return block.due;
  }
  return null;
}

/** One written answer whose due rule a save would change after somebody sent it. */
export type DueLock = {
  answerId: string;
  /** The rule it was sent against, and the one the save would give it. */
  before: When;
  after: When;
  /** How many people have sent it. */
  sent: number;
};

/** The rule each written answer is due by, by its id: its section's Due where its section has one, its own otherwise. */
function answerDues(blocks: readonly WeekBlock[]): Map<string, When> {
  const out = new Map<string, When>();
  for (const block of blocks) {
    const children = block.type === "part" ? block.blocks : [block];
    const sectionDue = block.type === "part" ? (block.due ?? null) : null;
    for (const child of children) if (child.type === "writtenAnswer") out.set(child.id, sectionDue ?? child.due);
  }
  return out;
}

/**
 * EVERY WRITTEN ANSWER WHOSE DUE RULE A SAVE WOULD CHANGE AFTER ANYBODY SENT
 * IT: the stored week against the week about to be stored, answer by answer
 * (by id, wherever it now sits). Its rule is its section's Due where its
 * section has one, its own otherwise, so a section's Due changed, set or
 * taken off counts exactly when it changes what the answer is due by. Empty
 * when the save may go ahead. `sent` is how many people have sent each answer
 * (a count, or the set of who: `readWeekWork`'s `sent`).
 */
export function dueLockedChanges(
  stored: readonly WeekBlock[] | null | undefined,
  next: readonly WeekBlock[],
  sent: ReadonlyMap<string, number | ReadonlySet<string>>,
): DueLock[] {
  const before = answerDues(stored ?? []);
  const after = answerDues(next);
  const out: DueLock[] = [];
  for (const [answerId, rule] of after) {
    const was = before.get(answerId);
    if (was === undefined || was === rule) continue;
    const people = sent.get(answerId);
    const count = typeof people === "number" ? people : (people?.size ?? 0);
    if (count > 0) out.push({ answerId, before: was, after: rule, sent: count });
  }
  return out;
}
