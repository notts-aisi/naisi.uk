import { COURSE_FIELD_LIMITS } from "@/lib/firestore/courses";
import { facilitatorMaterialIn } from "../facilitatorGuide/recognise";
import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { weekToMarkdown } from "../weekBlocks/markdownWrite";
import {
  ID_PREFIX,
  allBlocks,
  blockLabel,
  isWeekItemId,
  newWeekItemId,
  sanitizeWeekBlocks,
  weekBlocksProblems,
  weekItems,
  type BlockType,
  type IdPrefix,
  type ItemKind,
  type SourceBlock,
  type WeekBlock,
  type WeekItem,
} from "../weekBlocks/model";
import { safeSourceUrl } from "../weekBlocks/prose";
import { SUMMARY_LONG, TITLE_EMPTY, TITLE_LONG } from "../weekSettings/words";
import { compareWeeks, comparisonLine } from "./compare";
import { READING_CHOICES, linkChanged, type ReadingChoice } from "./model";
import { EDIT_REFUSAL, HISTORY_WORDS, SAVE_WORDS, type TakeOutLine } from "./words";

/**
 * SAVING THE WHOLE WEEK FROM THE WEEK EDITOR: the pure half of
 * `PUT /api/courses/runs/[runId]/weeks/[weekId]/save`.
 *
 * The editor holds the week as blocks while somebody types, and nothing is
 * stored until they press Save. Then the week goes, whole, through the one
 * save every change to a week goes through (`save.ts`): live at once, on any
 * week, ready or not, open or not, with one record in its history. Nothing
 * waits and nothing is approved. This module decides what that Save is:
 *
 *  1. THE BODY: the blocks as the editor holds them, the week's title and its
 *     one-line summary, and the mark of the week the editor opened (the
 *     week's fingerprint as the editor's own read hands it over), with, when
 *     asked for, the number the one question showed and, for each reading
 *     whose link changed, which of the two it is.
 *  2. THE IDS (`settleIds`). People's ticks and answers hang on the ids in a
 *     week, so an edit and a move keep every one. Each id sent is checked:
 *     well formed, used once in the week, and never already used in this
 *     week, as it is stored or in any version in its history, for a
 *     different kind of thing. One that fails gets a new id with its kind's
 *     prefix (`newWeekItemId`, the function the page mints with), and the
 *     answer says which and where, so the page can follow. A thing with no
 *     id gets one here. An id stored as one kind that arrives as another is
 *     a change of kind: the stored thing is taken out (and asked about) and
 *     the new one gets a new id. What points at a re-minted id inside the
 *     week (This week's covers, a talk's pack) follows it.
 *  3. A READING'S NEW LINK. A source whose link changed must say whether it
 *     is the same reading at a new address (its id kept, every tick stays)
 *     or a different reading (the old one is taken out, asked about when
 *     anybody ticked it, and the new one gets a new id), so a tick never
 *     moves to another reading. Saying neither is refused, in the words the
 *     Change panel uses.
 *  4. WHAT IS STORED (`readSentWeek`) is what the reader of weeks makes of
 *     the blocks, and the Save is refused unless that is exactly what was
 *     sent: nothing the page holds is cut or dropped on the way in. It is
 *     held to the paste's checks (`weekBlocksProblems`; only a problem the
 *     Save brings refuses it) and the paste's refusal of facilitator
 *     material. Text is the week's typed runs, never HTML.
 *  5. THE ONE QUESTION (`takeOutOf`). A Save that would take out, or change
 *     the kind of, anything somebody has done something on (ticked, written
 *     in, sent, finished, left a link in, picked, been given) is refused
 *     until it carries the total it was shown: for each block, its kind, its
 *     title or first words and how many people. The route works it out
 *     again from what is stored at every Save, and a total that differs
 *     asks again. Nothing is deleted: their ticks and answers stay where
 *     they are stored, no page shows them while the block is gone, and a
 *     restore of the version before brings the block back with its ids.
 *  6. A WRITTEN ANSWER'S DUE RULE stays as it is once anybody has sent it
 *     (`dueChangedAfterSent`), as it does in the Change panel: it decides
 *     whether the answers already sent were late.
 *  7. THE HISTORY'S ONE LINE (`saveLine`): the comparison of the week before
 *     and after (`compare.ts`), then a new title or summary.
 *
 * Pure: no reads, no clock. The route reads the week, its history and
 * people's work, and passes in what it read.
 */

type Raw = Record<string, unknown>;

function asRaw(value: unknown): Raw | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
}

// ---------------------------------------------------------------------------
// 1. The body
// ---------------------------------------------------------------------------

/** The longest body a Save may send, before it is read: twice what a week's blocks may hold, and room for the rest. */
export const MAX_SAVE_CHARS = L.maxWeekBlocksChars * 2 + 20_000;

export type SaveBody = {
  /** The week's fingerprint as the editor opened it (`weekFingerprint`, the editor's read's `fingerprint`). */
  mark: string;
  title: string;
  summary: string;
  /** The blocks as the page holds them, not yet read. */
  blocks: unknown[];
  /** The total the one question showed, sent with the yes; null before anybody was asked. */
  confirmTakesOut: number | null;
  /** For each reading whose link changed, by its id: the same reading at a new address, or a different one. */
  readings: Map<string, ReadingChoice>;
};

/** A Save's body, or the sentence that says what is wrong with it. Nothing about the week is read here. */
export function parseSaveBody(raw: unknown): SaveBody | { error: string } {
  const body = asRaw(raw);
  if (!body) return { error: SAVE_WORDS.body };
  if (typeof body.mark !== "string" || !/^[0-9a-f]{16}$/.test(body.mark)) return { error: SAVE_WORDS.mark };
  if (typeof body.title !== "string" || typeof body.summary !== "string") return { error: SAVE_WORDS.body };
  if (!Array.isArray(body.blocks)) return { error: SAVE_WORDS.blocks };
  const confirm = body.confirmTakesOut;
  if (confirm !== undefined && confirm !== null && !(typeof confirm === "number" && Number.isInteger(confirm) && confirm >= 0)) {
    return { error: SAVE_WORDS.confirm };
  }
  const readings = new Map<string, ReadingChoice>();
  if (body.readings !== undefined && body.readings !== null) {
    const sent = asRaw(body.readings);
    if (!sent) return { error: EDIT_REFUSAL.readingChoice };
    for (const [id, choice] of Object.entries(sent)) {
      if (!READING_CHOICES.includes(choice as ReadingChoice)) return { error: EDIT_REFUSAL.readingChoice };
      readings.set(id, choice as ReadingChoice);
    }
  }
  return {
    mark: body.mark,
    title: body.title,
    summary: body.summary,
    blocks: body.blocks,
    confirmTakesOut: typeof confirm === "number" ? confirm : null,
    readings,
  };
}

/** The title and the summary, checked as the week's settings check them: a title, trimmed, never empty. */
export function titleAndSummary(body: Pick<SaveBody, "title" | "summary">): { ok: true; title: string; summary: string } | { ok: false; error: string } {
  const title = body.title.trim();
  if (!title) return { ok: false, error: TITLE_EMPTY };
  if (title.length > COURSE_FIELD_LIMITS.weekTitle) return { ok: false, error: TITLE_LONG };
  const summary = body.summary.trim();
  if (summary.length > COURSE_FIELD_LIMITS.weekSummary) return { ok: false, error: SUMMARY_LONG };
  return { ok: true, title, summary };
}

// ---------------------------------------------------------------------------
// 2 and 3. The ids, and a reading's new link
// ---------------------------------------------------------------------------

/** Why an id was replaced: none sent, not one the site can use, used twice, once used for another kind of thing, a different reading. */
export type ReMintReason = "none" | "unusable" | "repeated" | "otherKind" | "differentReading";

export type ReMinted = {
  /** Where it is in the blocks as sent, as a JSON pointer: "/4/blocks/0/prompts/1". */
  at: string;
  /** The id it came with; null when it had none. */
  from: string | null;
  to: string;
  why: ReMintReason;
  /** What it is: "block:task", "prompt". */
  kind: ItemKind;
};

type RawHolder = { holder: Raw; kind: ItemKind; at: string };

/** Every object holding an id in the blocks as sent, in page order, with the kind of thing it is and where it sits. */
function rawHolders(blocks: readonly unknown[]): RawHolder[] {
  const out: RawHolder[] = [];
  const each = (block: Raw, key: string, kind: ItemKind, at: string) => {
    const list = block[key];
    if (!Array.isArray(list)) return;
    list.forEach((value, index) => {
      const holder = asRaw(value);
      if (holder) out.push({ holder, kind, at: `${at}/${key}/${index}` });
    });
  };
  const inGroups = (block: Raw, key: string, kind: ItemKind, at: string) => {
    const groups = block.groups;
    if (!Array.isArray(groups)) return;
    groups.forEach((value, index) => {
      const group = asRaw(value);
      if (group) each(group, key, kind, `${at}/groups/${index}`);
    });
  };
  // A part holds blocks and never another part, so a part is walked into only at the top of the week.
  const visit = (value: unknown, at: string, inPart: boolean) => {
    const block = asRaw(value);
    if (!block || typeof block.type !== "string") return;
    out.push({ holder: block, kind: `block:${block.type}` as ItemKind, at });
    switch (block.type) {
      case "part":
        if (!inPart && Array.isArray(block.blocks)) block.blocks.forEach((child, index) => visit(child, `${at}/blocks/${index}`, true));
        break;
      case "reflection":
        each(block, "prompts", "prompt", at);
        break;
      case "chooseOne":
        each(block, "packs", "pack", at);
        break;
      case "writtenAnswer":
        each(block, "boxes", "answerBox", at);
        break;
      case "checklist":
        each(block, "items", "checkItem", at);
        break;
      case "cases":
        inGroups(block, "cases", "case", at);
        break;
      case "fillIn":
        inGroups(block, "boxes", "box", at);
        break;
      default:
        break;
    }
  };
  blocks.forEach((block, index) => visit(block, `/${index}`, false));
  return out;
}

/** The prefix a fresh id for this kind of thing takes. */
function prefixFor(kind: ItemKind): IdPrefix {
  const key = kind.startsWith("block:") ? kind.slice("block:".length) : kind;
  return (ID_PREFIX as Record<string, IdPrefix>)[key] ?? ID_PREFIX.text;
}

/** This Save's blocks with every id settled, what was given a new id and why; or the reading's question unanswered. */
export type SettledIds = { ok: true; blocks: unknown[]; reminted: ReMinted[] } | { ok: false; error: string };

/**
 * Settle the ids of the blocks a Save sends against the week as stored and
 * every id its history has held (`itemKindsInHistory`). See the module's
 * comment, parts 2 and 3. `mint` makes a fresh id; tests pass their own.
 */
export function settleIds(
  sent: readonly unknown[],
  stored: readonly WeekBlock[],
  history: ReadonlyMap<string, ReadonlySet<ItemKind>>,
  readings: ReadonlyMap<string, ReadingChoice>,
  mint: (prefix: IdPrefix) => string = newWeekItemId,
): SettledIds {
  const blocks = structuredClone(sent) as unknown[];
  const storedKinds = new Map(weekItems(stored).map((item) => [item.id, item.kind] as const));
  const storedSources = new Map(
    allBlocks(stored)
      .filter((block): block is SourceBlock => block.type === "source")
      .map((block) => [block.id, block] as const),
  );
  const holders = rawHolders(blocks);
  // How often each id is sent: only an id sent once can be followed where something points at it.
  const sentTimes = new Map<string, number>();
  for (const { holder } of holders) if (typeof holder.id === "string") sentTimes.set(holder.id, (sentTimes.get(holder.id) ?? 0) + 1);
  const used = new Set<string>();
  const renamed = new Map<string, string>();
  const reminted: ReMinted[] = [];
  for (const { holder, kind, at } of holders) {
    const wanted = holder.id;
    let why: ReMintReason | null = null;
    if (wanted === undefined || wanted === null || wanted === "") why = "none";
    else if (!isWeekItemId(wanted)) why = "unusable";
    else if (used.has(wanted)) why = "repeated";
    else if ((storedKinds.has(wanted) && storedKinds.get(wanted) !== kind) || [...(history.get(wanted) ?? [])].some((held) => held !== kind)) {
      why = "otherKind";
    } else if (kind === "block:source" && storedSources.has(wanted)) {
      const before = storedSources.get(wanted) as SourceBlock;
      if (linkChanged(before, { url: safeSourceUrl(holder.url) ?? "" })) {
        const choice = readings.get(wanted);
        if (!choice) return { ok: false, error: EDIT_REFUSAL.sayWhichReading };
        if (choice === "different") why = "differentReading";
      }
    }
    if (why === null) {
      used.add(wanted as string);
      continue;
    }
    let fresh = mint(prefixFor(kind));
    while (used.has(fresh) || storedKinds.has(fresh) || history.has(fresh) || sentTimes.has(fresh)) fresh = mint(prefixFor(kind));
    holder.id = fresh;
    used.add(fresh);
    const from = typeof wanted === "string" && wanted !== "" ? wanted : null;
    if (from !== null && why !== "repeated" && sentTimes.get(from) === 1) renamed.set(from, fresh);
    reminted.push({ at, from, to: fresh, why, kind });
  }
  followRenamed(blocks, renamed);
  return { ok: true, blocks, reminted };
}

/** What points at an id inside the week follows it to its new one: This week's covers, a talk's pack. */
function followRenamed(blocks: unknown[], renamed: ReadonlyMap<string, string>): void {
  if (renamed.size === 0) return;
  const rename = (id: unknown) => (typeof id === "string" && renamed.has(id) ? renamed.get(id) : id);
  const visit = (value: unknown, inPart: boolean) => {
    const block = asRaw(value);
    if (!block) return;
    if (block.type === "thisWeek" && Array.isArray(block.rows)) {
      for (const row of block.rows) {
        const raw = asRaw(row);
        if (raw && Array.isArray(raw.covers)) raw.covers = raw.covers.map(rename);
      }
    }
    if (block.type === "cases" && Array.isArray(block.groups)) {
      for (const group of block.groups) {
        const raw = asRaw(group);
        if (raw && "packId" in raw) raw.packId = rename(raw.packId);
      }
    }
    if (!inPart && block.type === "part" && Array.isArray(block.blocks)) block.blocks.forEach((child) => visit(child, true));
  };
  blocks.forEach((block) => visit(block, false));
}

// ---------------------------------------------------------------------------
// 4. What is stored
// ---------------------------------------------------------------------------

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === "" || value === false || (Array.isArray(value) && value.length === 0);

/**
 * Whether what was sent is what the reader of weeks stores: every field the
 * reader keeps holds what was sent, in any key order, and a field it does not
 * keep was sent empty (an `undefined`, a `false` mark on a run, an empty
 * detail line).
 */
function sameAsRead(sent: unknown, read: unknown): boolean {
  if (Array.isArray(read)) return Array.isArray(sent) && sent.length === read.length && read.every((value, i) => sameAsRead(sent[i], value));
  if (read && typeof read === "object") {
    const raw = asRaw(sent);
    if (!raw) return false;
    const kept = read as Raw;
    for (const key of Object.keys(kept)) if (!sameAsRead(raw[key], kept[key])) return false;
    for (const key of Object.keys(raw)) if (!(key in kept) && !isEmpty(raw[key])) return false;
    return true;
  }
  return sent === read;
}

/** "A source in Part 2", "A text": where a block the reader would not keep as sent is. */
function whereSent(type: string, partNumber: number | null): string {
  const named = Object.hasOwn(SENT_KIND, type) ? SENT_KIND[type as BlockType] : "A block";
  return partNumber !== null ? `${named} in Part ${partNumber}` : named;
}

const SENT_KIND: Record<BlockType, string> = {
  thisWeek: "This week",
  text: "A text",
  outcomes: "The list of outcomes",
  contentNote: "The content note",
  part: "A section",
  source: "A source",
  reflection: "A reflection",
  chooseOne: "A choice of packs",
  table: "A table",
  writtenAnswer: "A written answer",
  cases: "A talk",
  fillIn: "A set of fill-in boxes",
  checklist: "A checklist",
  inTheSession: "In the session",
  goFurther: "Go further",
  handsOn: "The hands-on route",
  task: "A task",
  linkBox: "A link box",
};

/**
 * The first block sent that the reader would not store exactly as sent (cut,
 * changed or dropped), as `whereSent` words it; null when every one reads
 * back. The reader keeps the order it is given and never moves a block, so
 * each block sent is found in what it read by its id, or is gone.
 */
function firstNotReadBack(sent: readonly unknown[], read: readonly WeekBlock[]): string | null {
  const byId = new Map(allBlocks(read).map((block) => [block.id, block] as const));
  const found = (raw: Raw | null, type: string) => {
    const got = raw && typeof raw.id === "string" ? byId.get(raw.id) : undefined;
    return got && got.type === type ? got : null;
  };
  let partNumber = 0;
  for (const value of sent) {
    const raw = asRaw(value);
    const type = raw && typeof raw.type === "string" ? raw.type : "";
    if (type !== "part") {
      const got = found(raw, type);
      if (!raw || !got || !sameAsRead(raw, got)) return whereSent(type, null);
      continue;
    }
    partNumber += 1;
    const got = found(raw, "part");
    if (!raw || !got || got.type !== "part") return `Part ${partNumber}`;
    const { blocks: children, ...own } = got;
    const { blocks: sentChildren, ...sentOwn } = raw;
    if (!sameAsRead(sentOwn, own)) return `Part ${partNumber}`;
    const sentList = Array.isArray(sentChildren) ? sentChildren : [];
    if (sentChildren !== undefined && !Array.isArray(sentChildren)) return `Part ${partNumber}`;
    for (const child of sentList) {
      const childRaw = asRaw(child);
      const childType = childRaw && typeof childRaw.type === "string" ? childRaw.type : "";
      const childGot = found(childRaw, childType);
      if (!childRaw || !childGot || !sameAsRead(childRaw, childGot)) return whereSent(childType, partNumber);
    }
    if (sentList.length !== children.length) return `Part ${partNumber}`;
  }
  return null;
}

/**
 * The blocks as they would be stored, or the sentence that says why they
 * cannot be: a problem the Save brings (`weekBlocksProblems`, read against
 * the week as stored so a block nobody touched never refuses it), a block the
 * reader would cut or drop, or facilitator material.
 */
export function readSentWeek(
  settled: readonly unknown[],
  stored: readonly WeekBlock[],
  week: { weekNumber: number; title: string },
): { ok: true; blocks: WeekBlock[] } | { ok: false; error: string } {
  const already = new Set(weekBlocksProblems(stored));
  // The paste's checks on what was sent, as sent, where its shape lets them run: they say what to change.
  let sentProblems: string[] = [];
  try {
    sentProblems = weekBlocksProblems(settled as WeekBlock[]).filter((problem) => !already.has(problem));
  } catch {
    sentProblems = [];
  }
  const read = sanitizeWeekBlocks(settled);
  const wrong = firstNotReadBack(settled, read);
  if (wrong !== null) return { ok: false, error: sentProblems[0] ?? EDIT_REFUSAL.wouldNotRead(wrong) };
  const brought = weekBlocksProblems(read).filter((problem) => !already.has(problem));
  if (brought.length > 0) return { ok: false, error: brought[0] };
  // Facilitator material never goes in a week: the paste's own refusal, asked of the week as its Markdown.
  const material = facilitatorMaterialIn(weekToMarkdown({ weekNumber: week.weekNumber, title: week.title, blocks: read }));
  if (material) return { ok: false, error: material };
  return { ok: true, blocks: read };
}

// ---------------------------------------------------------------------------
// 5. The one question
// ---------------------------------------------------------------------------

/** One block a Save takes out or changes that somebody has answered, as the question lists it. */
export type TakeOutRow = TakeOutLine & { blockId: string; line: string };

export type TakeOut = {
  /** Every item the Save takes out, answered or not: what the record counts the answers on. */
  items: WeekItem[];
  /** The blocks somebody has answered, in page order. */
  rows: TakeOutRow[];
  /** The people on each row, summed: what the yes must carry. */
  total: number;
  /** The question in words; null when nothing answered goes. */
  question: string | null;
};

/** A block's own ids, its children apart: what people's work on it keys on. */
function ownIds(block: WeekBlock): string[] {
  return block.type === "part" ? [block.id] : weekItems([block]).map((item) => item.id);
}

function sourceKindOf(block: { type: string; kind?: unknown }) {
  return block.type === "source" && typeof block.kind === "string" ? (block.kind as SourceBlock["kind"]) : null;
}

/**
 * What a Save takes out of the week as stored, and the question it asks
 * first. `peopleFor` is how many people have anything of theirs on some
 * ids (`peopleOn` over the week's work as stored now). A row for each stored
 * block that loses any id somebody has done something on: the whole block
 * (taken out, turned into another kind, a different reading in its place) or
 * some of what is inside it.
 */
export function takeOutOf(
  stored: readonly WeekBlock[],
  next: readonly WeekBlock[],
  reminted: readonly ReMinted[],
  peopleFor: (ids: readonly string[]) => number,
): TakeOut {
  const kept = new Set(weekItems(next).map((item) => item.id));
  const items = weekItems(stored).filter((item) => !kept.has(item.id));
  const nextById = new Map(allBlocks(next).map((block) => [block.id, block] as const));
  const replaced = new Map<string, ReMinted>();
  for (const entry of reminted) if (entry.from !== null && !replaced.has(entry.from)) replaced.set(entry.from, entry);
  const rows: TakeOutRow[] = [];
  for (const block of allBlocks(stored)) {
    const lost = ownIds(block).filter((id) => !kept.has(id));
    if (lost.length === 0) continue;
    const people = peopleFor(lost);
    if (people === 0) continue;
    const swap = replaced.get(block.id);
    let change: TakeOutLine["change"] = "removed";
    let now: TakeOutLine["now"] = null;
    if (kept.has(block.id)) change = "items";
    else if (swap?.why === "differentReading") change = "reading";
    else if (swap?.why === "otherKind" && swap.kind.startsWith("block:")) {
      change = "kind";
      const became = nextById.get(swap.to);
      const type = swap.kind.slice("block:".length) as BlockType;
      now = { type, sourceKind: became ? sourceKindOf(became) : null };
    }
    const line: TakeOutLine = {
      type: block.type,
      sourceKind: sourceKindOf(block),
      label: blockLabel(block),
      people,
      change,
      now,
      items: change === "items" ? lost.filter((id) => peopleFor([id]) > 0).length : 0,
    };
    rows.push({ ...line, blockId: block.id, line: SAVE_WORDS.takeOutLine(line) });
  }
  const total = rows.reduce((sum, row) => sum + row.people, 0);
  return { items, rows, total, question: rows.length > 0 ? SAVE_WORDS.question(rows) : null };
}

/** Whether the Save must wait for the yes: something answered goes and the total sent is not the total now. */
export function waitsForYes(takeOut: TakeOut, confirmTakesOut: number | null): boolean {
  return takeOut.total > 0 && confirmTakesOut !== takeOut.total;
}

// ---------------------------------------------------------------------------
// 6. A written answer's due rule, once anybody has sent it
// ---------------------------------------------------------------------------

/**
 * The first written answer the Save keeps whose due rule it changes while
 * somebody has sent it, with how many have: refused, as the Change panel
 * refuses it. `sentFor` is how many people have sent an answer, by its id.
 */
export function dueChangedAfterSent(
  stored: readonly WeekBlock[],
  next: readonly WeekBlock[],
  sentFor: (id: string) => number,
): { id: string; sent: number } | null {
  const before = new Map(allBlocks(stored).map((block) => [block.id, block] as const));
  for (const block of allBlocks(next)) {
    if (block.type !== "writtenAnswer") continue;
    const was = before.get(block.id);
    if (!was || was.type !== "writtenAnswer" || was.due === block.due) continue;
    const sent = sentFor(block.id);
    if (sent > 0) return { id: block.id, sent };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 7. The history's one line, and what the Save changed
// ---------------------------------------------------------------------------

export type WeekAsSaved = { title: string; summary: string; blocks: readonly WeekBlock[] };

/**
 * The record's one line: the comparison's line for the blocks ("Changed: 2 ·
 * Removed: 1, 3 answers kept with the people who wrote them"), then a new
 * title or summary ("New title"). `takenOut` is the answers on what it took
 * out, as the comparison counts them.
 */
export function saveLine(before: WeekAsSaved, after: WeekAsSaved, takenOut: number): string {
  const comparison = compareWeeks({ title: before.title, blocks: before.blocks }, { title: after.title, blocks: after.blocks });
  const blocksLine = comparison.rows.length > 0 || comparison.moved > 0 ? comparisonLine(comparison, takenOut) : "";
  const settings: Array<"title" | "summary"> = [];
  if (before.title.trim() !== after.title) settings.push("title");
  if (before.summary.trim() !== after.summary) settings.push("summary");
  return HISTORY_WORDS.editor(blocksLine, settings);
}

/** The blocks the Save changed and kept (same id, other words): what the record counts the ticks and answers kept on. */
export function blocksChanged(before: readonly WeekBlock[], after: readonly WeekBlock[]): WeekBlock[] {
  const comparison = compareWeeks({ title: "", blocks: before }, { title: "", blocks: after });
  const changed = new Set(comparison.rows.filter((row) => row.state === "changed").map((row) => row.blockId));
  return allBlocks(after).filter((block) => changed.has(block.id));
}

/** Nothing about the week would change: the same blocks, title and summary. */
export function changesNothing(before: WeekAsSaved, after: WeekAsSaved): boolean {
  return (
    JSON.stringify(before.blocks) === JSON.stringify(after.blocks) &&
    before.title.trim() === after.title &&
    before.summary.trim() === after.summary
  );
}
