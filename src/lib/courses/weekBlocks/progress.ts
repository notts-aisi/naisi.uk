import {
  partsOf,
  type CasesBlock,
  type PartBlock,
  type ThisWeekRow,
  type WeekBlock,
} from "./model";

/**
 * HOW "DONE" COUNTS ON A WEEK WRITTEN AS BLOCKS: by the rows of This week,
 * each with what it needs. Which rows those are is decided in one place,
 * `thisWeekRows.ts`: the task rows of a This week its author wrote, or, on a
 * week in sections with no such table, each section (and a case study at the
 * top of the week). A week whose one row covers three parts reads "0 of 1
 * done" until that row is done.
 *
 * THE ONE PLACE DONE IS WORKED OUT. The overview payload hands each block
 * week's rows with what each one needs (ids only), and every surface that
 * says "N of M done" asks `taskDone` or `tasksDone` here: the week page's
 * This week, the programme page's This week card and its list of weeks, and
 * Home's card. A week written before blocks keeps its own count (its
 * readings and checklist items, `countableIds`) and never reaches this
 * module.
 *
 * WHAT A TABLE'S TASK NEEDS is everything it covers (`ThisWeekTask.covers`,
 * the ids of parts, written answers, Cases blocks and In the session, the
 * model's `COVERABLE_TYPES`, worked out from the task's words when a week is
 * pasted in, `readPastedWeek`); a section needs its own blocks
 * (`partNeeds`). A part stands for its own blocks:
 *  - a SOURCE on a part's path, ticked (the member's own `courseProgress`
 *    row for the source's id);
 *  - a CHECKLIST item in a part, ticked the same way;
 *  - a REFLECTION box, with something written in it;
 *  - the WRITTEN ANSWER, sent (its first-sent time stored): editing it
 *    after sending, or a reviewer opening it, changes nothing here;
 *  - a CHOOSE ONE: the pack the person has, picked or given out, and
 *    ticked. Only that pack counts: the others are not on their path, and
 *    until they have one the task is not done (`chooseOneIds`, read with the
 *    person's own pack, `DoneState.packOf`);
 *  - a TALK (the case study, or a talk inside a part): the person marked
 *    themselves ready for it, their own mark and nobody else's (`talkIds`,
 *    `DoneState.isReady`); once the session they are due at that week has
 *    started, a mark not ticked is no longer asked for (`neededAfterSession`);
 *  - every box of a FILL-IN block (week 6's action plan), with something
 *    written in it: "A part is done when you’ve ticked what’s in it and
 *    written in its boxes", so a plan with some boxes
 *    still empty is a draft and not done;
 *  - a TASK, finished: the person pressed "Finish the task" (its first
 *    finish stored), whatever it asks for, a tick alone or a link and a short
 *    answer. A link or an answer typed and not finished is not done;
 *  - a LINK BOX, holding a link. Both are "handed in" (`handInIds`,
 *    `DoneState.isHandedIn`), one read for either kind;
 *  - anything a later block brings before a page can see it finished (none
 *    today): UNSEEN. A task holding something unseen is counted and is never
 *    done, because no page can see it done yet. Each later page brings its
 *    own way of seeing it and is added here, to `taskNeeds` and `taskDone`,
 *    so the count stays in one place and never claims a task is done that is
 *    not.
 * Text, tables and In the session (its "Before you come" is words to read,
 * with nothing to tick or write) need nothing. Go further and the hands-on
 * route are never covered and never count, and nor does This week's row
 * that is only offered (`ThisWeekOptional`).
 *
 * A TASK THAT NEEDS NOTHING (it covers nothing, or only text) has nothing
 * anybody could see done: it is left out of the count rather than shown done
 * from the start or never. A "none" row ("None this week") is never counted.
 *
 * Pure: no reads, no clock. Imported by the overview route and by the pages
 * in the browser, so it imports nothing but the model.
 */

/** What one task needs before it is done. Ids only. */
export type TaskNeeds = {
  /** Sources and checklist items to tick: the ids their `courseProgress` rows key on. */
  tickIds: string[];
  /** Reflection boxes to write in, by prompt id. */
  promptIds: string[];
  /** Written answers to send, by block id. */
  answerIds: string[];
  /** Choose ones whose pack the person has must be ticked, by the Choose one's id. */
  chooseOneIds: string[];
  /** Talks the person marks themselves ready for, by the Cases block's id. */
  talkIds: string[];
  /** Fill-in boxes to write in, by box id: every box of each Fill-in block covered. */
  fillInIds: string[];
  /**
   * Tasks to finish and link boxes to leave a link in, by block id: what is
   * handed in. Optional so a list built before the two kinds reads as none.
   */
  handInIds?: string[];
  /** What a later page decides how to finish, by block id: never done while any is here. */
  unseenIds: string[];
};

/** What a page knows of the reader's own week. */
export type DoneState = {
  /** The reader's own tick on a source or a checklist item. */
  isTicked: (itemId: string) => boolean;
  /**
   * The reader has written something in this box: a reflection box (by its
   * prompt's id) or a fill-in box (by its own id). Both are rows of the
   * reader's own, keyed by the item's id.
   */
  isWritten: (boxId: string) => boolean;
  /** The reader has sent this written answer. */
  isSent: (answerId: string) => boolean;
  /**
   * The reader has handed this in: a task finished ("Finish the task"
   * pressed), a link box holding a link. Both are rows of the reader's own,
   * keyed by the block's id.
   */
  isHandedIn: (blockId: string) => boolean;
  /**
   * The pack the reader has in this Choose one, picked or given out, or null
   * for none. A page that cannot know leaves it out, and the Choose one is
   * then not done.
   */
  packOf?: (chooseOneId: string) => string | null;
  /** The reader marked themselves ready for this talk. Left out: not ready. */
  isReady?: (talkId: string) => boolean;
  /**
   * The case the reader was given in this talk, or null for none. Read only
   * by whether a part waits on the facilitator (`weekWork/waiting.ts`);
   * nothing here counts it. Left out: the page cannot know, and no talk waits.
   */
  caseOf?: (talkId: string) => string | null;
};

/** The blocks no page can see finished yet. Each later page moves its kind out of here. */
const UNSEEN_TYPES: ReadonlySet<WeekBlock["type"]> = new Set<WeekBlock["type"]>([]);

function addOnce(list: string[], seen: Set<string>, id: string): void {
  if (seen.has(id)) return;
  seen.add(id);
  list.push(id);
}

/** One block's needs, into the lists. */
function addBlockNeeds(block: WeekBlock, needs: TaskNeeds, seen: Set<string>): void {
  if (block.type === "source") addOnce(needs.tickIds, seen, block.id);
  else if (block.type === "checklist") for (const item of block.items) addOnce(needs.tickIds, seen, item.id);
  else if (block.type === "reflection") for (const prompt of block.prompts) addOnce(needs.promptIds, seen, prompt.id);
  else if (block.type === "writtenAnswer") addOnce(needs.answerIds, seen, block.id);
  else if (block.type === "chooseOne") addOnce(needs.chooseOneIds, seen, block.id);
  else if (block.type === "cases") addOnce(needs.talkIds, seen, block.id);
  else if (block.type === "fillIn") {
    for (const group of block.groups) for (const box of group.boxes) addOnce(needs.fillInIds, seen, box.id);
  } else if (block.type === "task" || block.type === "linkBox") addOnce(handInsOf(needs), seen, block.id);
  else if (UNSEEN_TYPES.has(block.type)) addOnce(needs.unseenIds, seen, block.id);
}

/** A needs' list of what is handed in, made where it is not there yet. */
export function handInsOf(needs: TaskNeeds): string[] {
  if (!needs.handInIds) needs.handInIds = [];
  return needs.handInIds;
}

/** What is handed in that these needs ask for: none for a list built before the two kinds. */
export function handInIdsOf(needs: TaskNeeds): readonly string[] {
  return needs.handInIds ?? [];
}

/**
 * An empty list of needs. Its list of what is handed in is made only when
 * something is (`handInsOf`), so a week with no task and no link box hands
 * every page exactly the needs it always did.
 */
export function noNeeds(): TaskNeeds {
  return { tickIds: [], promptIds: [], answerIds: [], chooseOneIds: [], talkIds: [], fillInIds: [], unseenIds: [] };
}

/** Every block of a week by id, a part's own blocks included. */
function blocksById(blocks: readonly WeekBlock[]): Map<string, WeekBlock> {
  const out = new Map<string, WeekBlock>();
  for (const block of blocks) {
    out.set(block.id, block);
    if (block.type === "part") for (const child of block.blocks) out.set(child.id, child);
  }
  return out;
}

/** What one This week task needs, from the week's blocks. */
export function taskNeeds(blocks: readonly WeekBlock[], row: Extract<ThisWeekRow, { type: "task" }>): TaskNeeds {
  const byId = blocksById(blocks);
  const needs = noNeeds();
  const seen = new Set<string>();
  for (const id of row.covers) {
    const block = byId.get(id);
    if (!block) continue;
    if (block.type === "part") for (const child of block.blocks) addBlockNeeds(child, needs, seen);
    else addBlockNeeds(block, needs, seen);
  }
  return needs;
}

/** Whether a task with these needs is counted at all: it has something somebody could finish. */
export function isCounted(needs: TaskNeeds): boolean {
  return (
    needs.tickIds.length +
      needs.promptIds.length +
      needs.answerIds.length +
      needs.chooseOneIds.length +
      needs.talkIds.length +
      needs.fillInIds.length +
      handInIdsOf(needs).length +
      needs.unseenIds.length >
    0
  );
}

/** Is a task with these needs done, for this reader? */
export function taskDone(needs: TaskNeeds, state: DoneState): boolean {
  if (!isCounted(needs) || needs.unseenIds.length > 0) return false;
  const packOf = state.packOf ?? (() => null);
  const isReady = state.isReady ?? (() => false);
  return (
    needs.tickIds.every((id) => state.isTicked(id)) &&
    needs.promptIds.every((id) => state.isWritten(id)) &&
    needs.fillInIds.every((id) => state.isWritten(id)) &&
    needs.answerIds.every((id) => state.isSent(id)) &&
    handInIdsOf(needs).every((id) => state.isHandedIn(id)) &&
    needs.chooseOneIds.every((id) => {
      const pack = packOf(id);
      return pack !== null && state.isTicked(pack);
    }) &&
    needs.talkIds.every((id) => isReady(id))
  );
}

/** "N of M done" for a week's tasks: M counts only the tasks somebody could finish. */
export function tasksDone(all: readonly TaskNeeds[], state: DoneState): { done: number; of: number } {
  const counted = all.filter(isCounted);
  return { done: counted.filter((needs) => taskDone(needs, state)).length, of: counted.length };
}

/**
 * A task as the overview payload hands it (`OverviewThisWeekRow`): its needs,
 * the boxes the reader had written in (reflection prompts and fill-in boxes,
 * each by its own id) and the written answers they had sent when the page
 * loaded, the pack the reader has in each Choose one it covers and the talks
 * they marked themselves ready for. The pages that count a week without
 * drawing it (the programme home, Home) ask these two with the reader's own
 * live ticks.
 */
export type HandedTask = {
  needs: TaskNeeds;
  written: readonly string[];
  sent: readonly string[];
  /** The reader's pack in each Choose one of `needs.chooseOneIds`, by the Choose one's id. */
  packs?: Readonly<Record<string, string>>;
  /** Which of `needs.talkIds` the reader marked themselves ready for. */
  ready?: readonly string[];
  /** Which of `needs.handInIds` the reader had handed in (a task finished, a link box holding a link). */
  handedIn?: readonly string[];
  /**
   * Every part of it that waits on the facilitator's slip, as the server read
   * it (`waitingPartsIn`, `weekWork/waiting.ts`): a pack given out not given
   * yet (with its word, "pathway"), or a case. Whether the task itself waits
   * is decided with the reader's live ticks (`handedTaskWaitsOn`), only for
   * its row's words: nothing counts it differently. Absent: nothing waits.
   */
  waiting?: ReadonlyArray<{ kind: "pack"; id: string; word: string } | { kind: "case"; id: string }>;
};

/** Is a task, as the overview hands it, done for this reader? */
export function handedTaskDone(task: HandedTask, isTicked: (itemId: string) => boolean): boolean {
  return taskDone(task.needs, {
    isTicked,
    isWritten: (boxId) => task.written.includes(boxId),
    isSent: (answerId) => task.sent.includes(answerId),
    packOf: (chooseOneId) => task.packs?.[chooseOneId] ?? null,
    isReady: (talkId) => task.ready?.includes(talkId) ?? false,
    isHandedIn: (blockId) => task.handedIn?.includes(blockId) ?? false,
  });
}

/**
 * ONCE THE SESSION HAS HAPPENED, ONE RULE FOR DONE. Before the session the
 * person is due at that week, a talk's ready mark ("Ready for my talk") is
 * something to do on their own pages, as it always was; the done that staff
 * pages and the reminders read (`weekDone`) never asks it. Once their
 * group's session that week has happened (`sessionHeldOf`,
 * `weekWork/pageFacts.ts`: the session they are due at has started, the one
 * moment late is told against, `weekDueOf`; or it had started before they
 * were told their group), a mark NOT ticked counts towards done nowhere: a
 * task or a section no longer needs a talk the person did not mark themselves
 * ready for, so a week whose only open item is that mark is done, on the
 * person's own pages as for staff.
 *
 * A row that needed nothing but that mark then has nothing anybody could
 * finish: it is left out of the count and carries no Done or Next mark, as a
 * row with nothing to do never does, so the count reads "6 of 6" and never
 * "7 of 7" beside a mark not ticked. A mark that WAS ticked stays counted and
 * Done exactly as before the session, so nobody's Done goes away, and the
 * total after the session can differ between two people. What can be pressed
 * does not change. With no session to have happened (no group yet, or no
 * session to date that week) the mark counts as it always did.
 *
 * Every page that works out a person's own done hands each row's needs
 * through here: the week page, the programme page's This week card and its
 * list of weeks, Home's card and the progress page.
 */
export function neededAfterSession(needs: TaskNeeds, sessionHeld: boolean, isReady: (talkId: string) => boolean): TaskNeeds {
  if (!sessionHeld || needs.talkIds.length === 0) return needs;
  const talkIds = needs.talkIds.filter((talkId) => isReady(talkId));
  return talkIds.length === needs.talkIds.length ? needs : { ...needs, talkIds };
}

/** Tasks as the overview hands them, each needing what `neededAfterSession` says, by the marks it hands (`ready`). */
export function handedAfterSession<T extends HandedTask>(tasks: readonly T[], sessionHeld: boolean): T[] {
  return tasks.map((task) => ({ ...task, needs: neededAfterSession(task.needs, sessionHeld, (talkId) => task.ready?.includes(talkId) ?? false) }));
}

/** "N of M done" for tasks as the overview hands them. */
export function handedTasksDone(
  tasks: readonly HandedTask[],
  isTicked: (itemId: string) => boolean,
): { done: number; of: number } {
  const counted = tasks.filter((task) => isCounted(task.needs));
  return { done: counted.filter((task) => handedTaskDone(task, isTicked)).length, of: counted.length };
}

/** A part's own needs: what its Done chip and its place in "On this page" ask. */
export function partNeeds(part: PartBlock): TaskNeeds {
  const needs = noNeeds();
  const seen = new Set<string>();
  for (const child of part.blocks) addBlockNeeds(child, needs, seen);
  return needs;
}

/**
 * How many of a task's or a part's fill-in boxes hold something, of how many:
 * a draft's "6 of 12 filled". Zero of zero for one with none.
 */
export function boxesFilled(needs: TaskNeeds, isWritten: (boxId: string) => boolean): { filled: number; of: number } {
  return { filled: needs.fillInIds.filter((id) => isWritten(id)).length, of: needs.fillInIds.length };
}

/**
 * What a task is about, for the programme page's short line ("Parts 1 to
 * 3", "Your written answer", "Your case talk", "Your pitch",
 * on the programme page): the written answer when it covers one (or a single part
 * holding one), the talk when it covers a Cases block (with whether it hands
 * out cases, and the talk's own name, "pitch" for week 6's 2-minute pitch),
 * otherwise the numbers of the parts it covers (part N is the Nth part of the
 * week), or nothing to say.
 */
export type TaskSubject =
  | { kind: "writtenAnswer" }
  | { kind: "talk"; cases: boolean; name: string }
  | { kind: "parts"; numbers: number[] }
  | { kind: "other" };

/** A Cases block as the subject of a task: a case talk when it hands out cases, otherwise a talk by its own name. */
function talkSubject(block: CasesBlock): TaskSubject {
  return { kind: "talk", cases: block.groups.some((group) => group.cases.length > 0), name: block.talk?.name.trim() ?? "" };
}

export function taskSubject(blocks: readonly WeekBlock[], row: Extract<ThisWeekRow, { type: "task" }>): TaskSubject {
  const byId = blocksById(blocks);
  const covered = row.covers.map((id) => byId.get(id)).filter((block): block is WeekBlock => block !== undefined);
  const coveredTalk = covered.find((block): block is CasesBlock => block.type === "cases");
  if (coveredTalk) return talkSubject(coveredTalk);
  if (covered.some((block) => block.type === "writtenAnswer")) return { kind: "writtenAnswer" };
  const parts = covered.filter((block): block is PartBlock => block.type === "part");
  if (parts.length === 1 && parts[0].blocks.some((child) => child.type === "writtenAnswer")) return { kind: "writtenAnswer" };
  const partTalk = parts.length === 1 ? parts[0].blocks.find((child): child is CasesBlock => child.type === "cases") : undefined;
  if (partTalk) return talkSubject(partTalk);
  if (parts.length > 0) {
    const order = partsOf(blocks).map((part) => part.id);
    const numbers = parts
      .map((part) => order.indexOf(part.id) + 1)
      .filter((n) => n >= 1)
      .sort((a, b) => a - b);
    return numbers.length > 0 ? { kind: "parts", numbers: [...new Set(numbers)] } : { kind: "other" };
  }
  return { kind: "other" };
}
