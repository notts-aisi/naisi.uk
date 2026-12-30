import { pairsAskOf } from "../pairs/model";
import {
  allBlocks,
  closesWithAnswer,
  closesWithLink,
  weekItems,
  type BlockType,
  type ItemKind,
  type WeekBlock,
} from "../weekBlocks/model";

/**
 * WHAT A CHANGE TO A WEEK WOULD STOP SHOWING: the one answer to "after this
 * Save, would anything a person made in this week no longer be shown to them
 * where it was?", for the question the week editor's Save asks first
 * (`saveWeek.ts`, `takeOutOf`).
 *
 * People's work on a week is kept in a few stores, each keyed on ids inside
 * the week (`SAVE_STORES` below says which, and how each is found again).
 * A Save deletes none of it. What it can do is leave a row where no page
 * looks for it any more, and that happens in four ways:
 *
 *  1. A BLOCK GOES, or turns into another kind of block, or a different
 *     reading takes a source's place: everything keyed on its ids is no
 *     longer found.
 *  2. SOMETHING INSIDE A BLOCK THAT STAYS GOES: a prompt, a pack, a box, a
 *     checklist item, a case.
 *  3. SOMETHING MOVES TO ANOTHER BLOCK WHERE ITS ROWS ARE KEYED BY THE BLOCK
 *     IT WAS IN: a pick or a case given is kept on the Choose one's or the
 *     talk's record, and a written answer's box words on the written
 *     answer's row, so a pack, a case or a box moved elsewhere keeps its id
 *     and loses what people did with it. (A prompt, a fill-in box, a
 *     checklist item, a source and a block are found by their own id
 *     wherever they move, so moving them loses nothing.)
 *  4. HOW SOMETHING IS ANSWERED CHANGES so what is stored no longer fits:
 *     a task that no longer asks for a link or a short answer (the link or
 *     the answer is kept and not drawn); a written answer turned from one
 *     box into labelled boxes, or back; a session in pairs whose words no
 *     longer pair people (the pairs are kept and not drawn).
 *
 * `lostOnSave` answers all four, by block, with how many PEOPLE, and never
 * who: what is passed in is sets of uids, and what comes out is counts.
 *
 * Pure: no reads, no clock, nothing server-only. The rows are read and
 * folded into `HeldWork` on the server (`readSaveWork` and `heldWorkOf` in
 * `counts.ts`).
 */

// ---------------------------------------------------------------------------
// The stores, and how each is found again
// ---------------------------------------------------------------------------

/**
 * Every store a run's weeks keep rows in, and whether the Save's question
 * reads it. `read: true`: rows keyed on ids inside a week, read for the
 * question, with the key and what the member's page needs to find a row
 * again. `read: false`: why a Save can never stop one of its rows being shown
 * where it was. `tests/course-week-save-stores.test.mjs` walks the tree for
 * every such store (the week plan's lists, every store module naming an id a
 * week mints, every address, query and write naming one, read by the
 * compiler's parser, and every id builder taking one) and holds this table to
 * it both ways, fails on an address it cannot read, and holds the stores
 * marked `read: true` to exactly the ones `readSaveWork` in `counts.ts` reads
 * and folds. A name another part of the site also uses (the committee task
 * board's `tasks`, `activity`, `comments` and `attachments`) is here too, with
 * why it is not a week's.
 */
export const SAVE_STORES: Readonly<Record<string, { read: boolean; why: string }>> = {
  courseProgress: {
    read: true,
    why:
      "run, person and item id (a source, a pack, a checklist item): the tick, the rating, the comment and the private note on it. " +
      "Found by the item's own id anywhere in the week, so only that id leaving the week loses it. Every row is counted, as the paste counts them",
  },
  courseExerciseResponses: {
    read: true,
    why:
      "run, person, week and item id (a reflection's prompt, a fill-in box, a written answer, a task, a link box). Found by its own id; " +
      "but a written answer's box words sit on the written answer's row under the box's id (shown only while that box is in that answer), " +
      "one box's words in its text (shown only while the answer has no boxes), and a task's link and short answer show only while it asks for them",
  },
  coursePacksAndCases: {
    read: true,
    why:
      "run, person and the Choose one's or the talk's block id, holding a pack id, a case id and a ready mark. A pick or a case given is " +
      "shown only while that pack or case is in that same block; the ready mark while the talk is in the week",
  },
  courseMaterialNotes: {
    read: true,
    why: "run, item id and the facilitator who wrote it: a note on how a source landed, found by the source's own id anywhere in the week",
  },
  coursePairs: {
    read: true,
    why:
      "run, group, person and the In the session block's id: a pair and a laptop, shown only while that block is the week's session in pairs " +
      "(`pairsAskOf`: its switches or words still pair people), and a laptop only while it still asks for laptops",
  },
  courseFeedback: {
    read: false,
    why:
      "feedback on a person's week is shown in the week's Feedback by the week, whatever its blocks hold; feedback given before pieces existed " +
      "is on the written answer's own row, which is counted there",
  },
  courseFeedbackSends: {
    read: false,
    why: "who pressed Send on a run's feedback and when: a record of a press, never shown by anything inside a week",
  },
  courseWorkRatings: {
    read: false,
    why:
      "a rating for the team is given on a written answer's words, only once they are readable (sent, or after the session), and from then " +
      "on the answer's row is never deleted (a sent answer cannot be emptied, and one emptied after the session keeps its version), so the " +
      "person it is about is always counted on the written answer through that row. The person is never shown it",
  },
  courseWorkLog: {
    read: false,
    why: "what a person did and when, one line each, never changed and read by no page yet: a Save cannot stop a row being shown",
  },
  courseWeekWork: {
    read: false,
    why:
      "one record per person per week, by the week's address: the old Submit, reopens, which version feedback was about and when an answer " +
      "was first read. Pointers and times kept by the week, never somebody's work shown by a block",
  },
  courseBestAnswers: {
    read: false,
    why: "Claude's pick of a week's strongest answers, for admins alone, kept by the week's address; never a person's own work",
  },
  coursePangramChecks: {
    read: false,
    why:
      "Pangram's reading of a person's answers, for admins alone: about a written answer somebody wrote, whose own row puts them in the " +
      "count on that answer",
  },
  coursePredictions: {
    read: false,
    why: "one person's sealed predictions on a run, by the run and the course's card, never by an id inside a week",
  },
  coursePitches: {
    read: false,
    why:
      "a pitch in the pitching week, by the week's address; a pitch on one of the week's readings keeps that reading's title as it was " +
      "sent, so it reads the same whatever the week holds",
  },
  courseTeamEntries: {
    read: false,
    why: "a team's entry on the team page, made from pitches, never keyed on an id inside a week",
  },
  courseAttendance: {
    read: false,
    why: "a register, by the group's session, never by an id inside a week",
  },
  courseWeekReviews: {
    read: false,
    why: "what Claude last said about a week, for admins alone, kept by the week's address",
  },
  courseNoteDrafts: {
    read: false,
    why: "Claude's draft of a note about one person, for admins alone, kept by the week's address",
  },
  courseExplainers: {
    read: false,
    why: "an explainer an admin scheduled for a session, by the group's session, never by an id inside a week",
  },
  courseSessionReports: {
    read: false,
    why: "a facilitator's report on a session, by the group's session, never by an id inside a week",
  },
  courseGroupSharedNotes: {
    read: false,
    why: "a note shared with a group, which remembers the week it was written on by its number and is shown on every week's page",
  },
  courseRequests: {
    read: false,
    why: "a request about a week (a missed week, a swap), by the week's number, never by an id inside it",
  },
  checkInWeeks: {
    read: false,
    why: "a check-in survey's week, by the week's number, never by an id inside it",
  },
  courseNudges: {
    read: false,
    why: "a reminder by hand about a person's week, by the week's address, never by an id inside it",
  },
  tasks: {
    read: false,
    why:
      "a person's My Work card for a week, made once from the week's checklist and its own from then on: nothing a Save does to the week " +
      "changes what the card shows",
  },
  courseTemplates: {
    read: false,
    why: "a course's saved weeks, copied into a run when it starts; nobody's work is kept against them",
  },
  worksheets: {
    read: false,
    why: "a worksheet in the committee's library, whose items carry ids of the worksheet's own, never ids a course's week mints",
  },
  worksheetFolders: {
    read: false,
    why: "a folder of the worksheet library, declared beside the worksheets; nothing in it is keyed on an id inside a week",
  },
  circulations: {
    read: false,
    why: "one sending of a worksheet with its own copy of the worksheet's items and its recipients' answers, keyed by the worksheet's ids, never a week's",
  },
  surveyAnswers: {
    read: false,
    why: "answers to a survey, keyed by the survey and its own questions; a check-in names a week only by its number, never by an id inside it",
  },
  activity: {
    read: false,
    why: "the committee task board's log under one of its tasks (`tasks/{id}/activity`): the task, block and subtask ids it names are the board's own, never ids a course's week mints",
  },
  attachments: {
    read: false,
    why: "files attached to one of the committee task board's tasks (`tasks/{id}/attachments`), keyed by that task's own id, never by anything inside a course's week",
  },
  comments: {
    read: false,
    why: "comments on one of the committee task board's tasks (`tasks/{id}/comments`), keyed by that task's own id, never by anything inside a course's week",
  },
  history: {
    read: false,
    why: "a run's week's own saved versions (`courseRuns/{runId}/weeks/{weekId}/history`), keyed by save number: they hold the week's blocks and the words its questions had, never a person's work",
  },
  responses: {
    read: false,
    why: "one recipient's answers to a circulated worksheet (`circulations/{id}/responses/{uid}`), keyed by the worksheet's own item ids, never a week's",
  },
  courseEmailTemplates: {
    read: false,
    why: "the admins' designs for a course's emails, built of blocks with ids of the design's own (`newBlockId` there), never anything a week mints; nobody's work is kept against them",
  },
  sourceSheets: {
    read: false,
    why: "the bibliography behind a printed poster or flyer (`/sources`): its numbered rows carry ids of the sheet's own (`newSourceItemId`), never a week's, and nobody's work is kept against them",
  },
};

// ---------------------------------------------------------------------------
// What is held against the week
// ---------------------------------------------------------------------------

/** Distinct people, by uid. Never handed out: only its size is. */
export type People = Set<string>;

/** What people have stored against one week, by the key each store finds a row by. */
export type HeldWork = {
  /**
   * An id inside the week to the people with any row found by that id alone:
   * a tick, rating, comment or note on a source, a pack or a checklist item;
   * a reflection's or a fill-in box's words; a written answer's, a task's or
   * a link box's row; a facilitator's note; a talk's ready mark.
   */
  byId: Map<string, People>;
  /** A Choose one's id, then a pack's id: the people whose record in that Choose one holds that pack. */
  packs: Map<string, Map<string, People>>;
  /** A talk's id, then a case's id: the people given that case in that talk. */
  cases: Map<string, Map<string, People>>;
  /** A written answer's id, then a box's id: the people whose answer holds words in that box. */
  boxes: Map<string, Map<string, People>>;
  /** A written answer's id: the people whose answer holds words in its one box. */
  oneBox: Map<string, People>;
  /** A task's id: the people whose row holds a link. */
  taskLinks: Map<string, People>;
  /** A task's id: the people whose row holds a short answer. */
  taskAnswers: Map<string, People>;
  /** An In the session block's id: the people with a pair recorded on it. */
  pairs: Map<string, People>;
  /** An In the session block's id: the people recorded on it as bringing a laptop. */
  laptops: Map<string, People>;
};

export function emptyHeldWork(): HeldWork {
  return { byId: new Map(), packs: new Map(), cases: new Map(), boxes: new Map(), oneBox: new Map(), taskLinks: new Map(), taskAnswers: new Map(), pairs: new Map(), laptops: new Map() };
}

/** Add a person under a key. */
export function hold(map: Map<string, People>, key: string, uid: string): void {
  const set = map.get(key) ?? new Set<string>();
  set.add(uid);
  map.set(key, set);
}

/** Add a person under two keys. */
export function holdIn(map: Map<string, Map<string, People>>, outer: string, inner: string, uid: string): void {
  const within = map.get(outer) ?? new Map<string, People>();
  hold(within, inner, uid);
  map.set(outer, within);
}

// ---------------------------------------------------------------------------
// What a Save would stop showing
// ---------------------------------------------------------------------------

/**
 * How a block loses what people did on it: it goes, it turns into another
 * kind, a different reading takes its place, something inside it goes,
 * something inside it moves to another block, how it is answered changes, or
 * more than one of the last three at once.
 */
export type LostChange = "removed" | "kind" | "reading" | "items" | "moved" | "shape" | "changed";

/**
 * Which change to how a block is answered: a task that no longer asks for a
 * link, a short answer, or either; a written answer turned into labelled
 * boxes, or into one box; a session that no longer pairs people, or that
 * still does and no longer asks who is bringing a laptop.
 */
export type ShapeChange = "link" | "answer" | "linkAndAnswer" | "boxes" | "oneBox" | "pairs" | "laptops";

/** One block of the week as stored whose people's work a Save would stop showing. */
export type LostRow = {
  blockId: string;
  type: BlockType;
  change: LostChange;
  /** How many people have something on it that would no longer be shown where it was. */
  people: number;
  /** For "items": how many things inside it, with something of somebody's on them, go. For "moved": how many go to another block. */
  items: number;
  /** For "kind": the kind of block it becomes. */
  now: BlockType | null;
  /** For "shape" (and "changed" when it is one of them): what changes about how it is answered. */
  shape: ShapeChange | null;
  /**
   * A pick or a case given stops showing in a block that stays: the person
   * (or the draw) can choose again there, and the new choice replaces the
   * one kept, so a restore would not bring the old one back for them.
   */
  repick: boolean;
  /** Exactly what inside the block is affected (the ids that go or move; the block's own for the rest), for the mark the yes carries. Never shown. */
  ids: string[];
};

/** An id the Save gave a new one, by the id it came with: why, and what it now names. */
export type Replaced = { why: string; kind: ItemKind; to: string };

function addAll(into: People, from: ReadonlySet<string> | undefined): void {
  for (const uid of from ?? []) into.add(uid);
}

/** A block's own ids, its children apart: what people's work on it is found by. */
function ownIds(block: WeekBlock): string[] {
  return block.type === "part" ? [block.id] : weekItems([block]).map((item) => item.id);
}

/** Everybody with something on a block as stored that is shown there now, by every key it is found by. */
function everythingOn(block: WeekBlock, held: HeldWork, pairsBlock: string | null): People {
  const people: People = new Set();
  for (const id of ownIds(block)) addAll(people, held.byId.get(id));
  switch (block.type) {
    case "chooseOne":
      for (const pack of block.packs) addAll(people, held.packs.get(block.id)?.get(pack.id));
      break;
    case "cases":
      for (const group of block.groups) for (const item of group.cases) addAll(people, held.cases.get(block.id)?.get(item.id));
      break;
    case "writtenAnswer":
      if (block.boxes.length === 0) addAll(people, held.oneBox.get(block.id));
      for (const box of block.boxes) addAll(people, held.boxes.get(block.id)?.get(box.id));
      break;
    case "task":
      if (closesWithLink(block.closes)) addAll(people, held.taskLinks.get(block.id));
      if (closesWithAnswer(block.closes)) addAll(people, held.taskAnswers.get(block.id));
      break;
    case "inTheSession":
      if (pairsBlock === block.id) addAll(people, held.pairs.get(block.id));
      break;
    default:
      break;
  }
  return people;
}

/**
 * Every block of the week as stored whose people's work the week as it would
 * be saved stops showing where it was, in page order, with how many people.
 * `replaced` says which stored ids the Save gave new ones and why (a block
 * sent as another kind, a different reading), so a block that goes can be
 * told from one that changed kind. A block with nothing of anybody's lost is
 * not listed.
 */
export function lostOnSave(
  stored: readonly WeekBlock[],
  next: readonly WeekBlock[],
  held: HeldWork,
  replaced: ReadonlyMap<string, Replaced> = new Map(),
): LostRow[] {
  const nextIds = new Set(weekItems(next).map((item) => item.id));
  const nextById = new Map(allBlocks(next).map((block) => [block.id, block] as const));
  const askBefore = pairsAskOf(stored);
  const askAfter = pairsAskOf(next);
  const pairsBefore = askBefore?.blockId ?? null;
  const pairsAfter = askAfter?.blockId ?? null;
  const rows: LostRow[] = [];
  for (const block of allBlocks(stored)) {
    const after = nextById.get(block.id);
    // 1. The block goes, turns into another kind, or a different reading takes its place.
    if (!after || after.type !== block.type) {
      const people = everythingOn(block, held, pairsBefore);
      if (people.size === 0) continue;
      const swap = replaced.get(block.id);
      let change: LostChange = "removed";
      let now: BlockType | null = null;
      if (swap?.why === "differentReading") change = "reading";
      else if (swap?.why === "otherKind" && swap.kind.startsWith("block:")) {
        change = "kind";
        now = swap.kind.slice("block:".length) as BlockType;
      }
      rows.push({ blockId: block.id, type: block.type, change, people: people.size, items: 0, now, shape: null, repick: false, ids: [block.id] });
      continue;
    }
    // The block stays: what inside it goes, moves away from it, or no longer fits how it is answered.
    const gone: People = new Set();
    let goneItems = 0;
    const moved: People = new Set();
    let movedItems = 0;
    const reshaped: People = new Set();
    let shape: ShapeChange | null = null;
    const count = (into: People, from: ReadonlySet<string> | undefined): boolean => {
      if (!from || from.size === 0) return false;
      addAll(into, from);
      return true;
    };
    // What is found only in the block it was in: a pick of a pack, a case given, a box's words.
    const inThisBlock = (id: string): People | undefined => {
      if (block.type === "chooseOne") return held.packs.get(block.id)?.get(id);
      if (block.type === "cases") return held.cases.get(block.id)?.get(id);
      if (block.type === "writtenAnswer") return held.boxes.get(block.id)?.get(id);
      return undefined;
    };
    const stillHere = new Set(ownIds(after));
    // A written answer between one box and labelled boxes: its boxes are the change of shape, below.
    const answerReshaped = block.type === "writtenAnswer" && after.type === "writtenAnswer" && (block.boxes.length === 0) !== (after.boxes.length === 0);
    const affected: string[] = [];
    let repick = false;
    for (const id of ownIds(block)) {
      if (id === block.id || answerReshaped) continue;
      const onlyHere = inThisBlock(id);
      if (!nextIds.has(id)) {
        // 2. It leaves the week: everything found by it goes with it.
        const people: People = new Set();
        addAll(people, held.byId.get(id));
        addAll(people, onlyHere);
        if (count(gone, people)) {
          goneItems += 1;
          affected.push(id);
        }
      } else if (!stillHere.has(id)) {
        // 3. It moves to another block: what is found only in this one stays behind.
        if (count(moved, onlyHere)) {
          movedItems += 1;
          affected.push(id);
        }
      } else continue;
      // A pick or a case kept by this block, which stays: whoever holds it can be given or choose another here.
      if ((block.type === "chooseOne" || block.type === "cases") && onlyHere && onlyHere.size > 0) repick = true;
    }
    if (answerReshaped && block.type === "writtenAnswer") {
      // 4. One box turned into labelled boxes, or back: the words held in the old shape no longer fit.
      if (block.boxes.length === 0) {
        if (count(reshaped, held.oneBox.get(block.id))) shape = "boxes";
      } else {
        for (const box of block.boxes) if (count(reshaped, held.boxes.get(block.id)?.get(box.id))) shape = "oneBox";
      }
    }
    // 4. A task that no longer asks for what people left in it.
    if (block.type === "task" && after.type === "task") {
      const link = closesWithLink(block.closes) && !closesWithLink(after.closes) && count(reshaped, held.taskLinks.get(block.id));
      const answer = closesWithAnswer(block.closes) && !closesWithAnswer(after.closes) && count(reshaped, held.taskAnswers.get(block.id));
      if (link || answer) shape = link && answer ? "linkAndAnswer" : link ? "link" : "answer";
    }
    // 4. A session that no longer pairs people, or whose pairs another session now holds.
    if (block.type === "inTheSession" && pairsBefore === block.id && pairsAfter !== block.id) {
      if (count(reshaped, held.pairs.get(block.id))) shape = "pairs";
    }
    // 4. A session still in pairs that no longer asks who is bringing a laptop, where somebody is noted as bringing one.
    if (block.type === "inTheSession" && pairsBefore === block.id && pairsAfter === block.id && askBefore?.laptops === true && askAfter?.laptops === false) {
      if (count(reshaped, held.laptops.get(block.id))) shape = "laptops";
    }
    const parts: LostChange[] = [];
    if (gone.size > 0) parts.push("items");
    if (moved.size > 0) parts.push("moved");
    if (reshaped.size > 0) parts.push("shape");
    if (parts.length === 0) continue;
    const people: People = new Set([...gone, ...moved, ...reshaped]);
    const change: LostChange = parts.length === 1 ? parts[0] : "changed";
    rows.push({
      blockId: block.id,
      type: block.type,
      change,
      people: people.size,
      items: change === "items" ? goneItems : change === "moved" ? movedItems : 0,
      now: null,
      shape,
      repick,
      ids: [...affected, ...(reshaped.size > 0 ? [block.id] : [])].sort(),
    });
  }
  return rows;
}

/** The written answers a Save keeps (same id) and turns from one box into labelled boxes, or back: what the check inside the save reads again. */
export function answersReshapedBy(stored: readonly WeekBlock[], next: readonly WeekBlock[]): string[] {
  const after = new Map(allBlocks(next).map((block) => [block.id, block] as const));
  return allBlocks(stored)
    .filter((block) => {
      const now = after.get(block.id);
      return block.type === "writtenAnswer" && now?.type === "writtenAnswer" && (block.boxes.length === 0) !== (now.boxes.length === 0);
    })
    .map((block) => block.id);
}

/**
 * A written answer the Save keeps whose way of being answered it turns from
 * one box into labelled boxes, or back, while somebody has words in it, with
 * how many people: refused, because their words fit the way it was asked.
 * Nothing would be lost if it were not: the answer's own route keeps the old
 * shape's words as an earlier version at the person's next save
 * (`written-answers/[answerId]`), and shows them above the box. Null when
 * there is none.
 */
export function writtenAnswerReshaped(stored: readonly WeekBlock[], next: readonly WeekBlock[], held: HeldWork): { id: string; people: number } | null {
  for (const row of lostOnSave(stored, next, held)) {
    if (row.type !== "writtenAnswer" || (row.shape !== "boxes" && row.shape !== "oneBox")) continue;
    const block = allBlocks(stored).find((each) => each.id === row.blockId);
    if (!block || block.type !== "writtenAnswer") continue;
    const people: People = new Set();
    if (block.boxes.length === 0) addAll(people, held.oneBox.get(block.id));
    for (const box of block.boxes) addAll(people, held.boxes.get(block.id)?.get(box.id));
    if (people.size > 0) return { id: block.id, people: people.size };
  }
  return null;
}
