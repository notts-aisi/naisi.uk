import { COURSE_FIELD_LIMITS } from "@/lib/firestore/courses";
import { facilitatorMaterialIn } from "../facilitatorGuide/recognise";
import { WEEK_BLOCK_LIMITS as L } from "../weekBlocks/limits";
import { weekToMarkdown } from "../weekBlocks/markdownWrite";
import {
  ID_PREFIX,
  allBlocks,
  blockLabel,
  emptyOutcomeProblem,
  isWeekItemId,
  newWeekItemId,
  sanitizeWeekBlocks,
  weekBlocksProblems,
  weekItems,
  type BlockType,
  type IdPrefix,
  type ItemKind,
  type SourceBlock,
  type SourceKind,
  type WeekBlock,
} from "../weekBlocks/model";
import { timesWorkedOut } from "../weekBlocks/paste";
import { safeSourceUrl } from "../weekBlocks/prose";
import { hasSections } from "../weekBlocks/sections";
import { answerDueSetBySection, settleWeekBlocks } from "../weekBlocks/settle";
import { weekShape } from "../weekBlocks/thisWeekRows";
import { SUMMARY_LONG, TITLE_EMPTY, TITLE_LONG } from "../weekSettings/words";
import { compareWeeks, comparisonLine } from "./compare";
import { READING_CHOICES, fingerprintOf, linkChanged, weekFingerprint, type ReadingChoice } from "./model";
import { lostOnSave, type HeldWork, type LostRow, type Replaced } from "./stillShown";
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
 *     one-line summary, and the mark of the week the editor opened
 *     (`saveMarkOf`: its title, its summary and its blocks, so a Save from a
 *     week whose title or summary changed since is refused as one whose
 *     blocks changed is), with, when asked for, the mark the one question
 *     came with and, for each reading whose link changed, which of the two
 *     it is.
 *  2. THE IDS (`settleIds`). People's ticks and answers hang on the ids in a
 *     week, so an edit and a move keep every one. An id is kept only when the
 *     week as stored holds it now, for the same kind of thing. Any other id
 *     sent (one the page made for something new, one copied from another
 *     week, another run or a group's own copy, one this week held only in an
 *     earlier version) gets a new id with its kind's prefix
 *     (`newWeekItemId`), as one that is missing, unusable or used twice in
 *     the week does, and the answer says which and where, so the page can
 *     follow. So a tick or a note keyed on an id from elsewhere is never read
 *     against this week. An id stored as one kind that arrives as another is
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
 *     sent: nothing the page holds is cut or dropped on the way in. Then it
 *     is settled as every save of a week's blocks is, against the week as
 *     stored (`settleWeekBlocks`): a reading's and a pack's time in words
 *     follow their minutes, a section's time and Before the session's follow
 *     what they add up to where the Save changed that, and a written answer
 *     in a section with a Due takes the section's. The answer says every time
 *     in words it wrote, in the paste's own words (`timesWorkedOut`). It is
 *     held to the paste's checks (`weekBlocksProblems`; only a problem the
 *     Save brings refuses it) and the paste's refusal of facilitator
 *     material. Text is the week's typed runs, never HTML. A This week of
 *     the Save's own never goes on a week with sections: such a week's This
 *     week is worked out from its sections on every read, and only a week
 *     stored with a This week of its author's own keeps one.
 *  5. THE ONE QUESTION (`takeOutOf`, on `lostOnSave` in `stillShown.ts`). A
 *     Save after which anything a person made in the week would no longer
 *     be shown to them where it was (a block taken out or turned into
 *     another kind, a different reading in a source's place, something
 *     inside a block taken out or moved to a block where it is not found,
 *     a block whose way of being answered no longer fits what is stored) is
 *     refused until it carries the mark the question came with: for each
 *     block, its kind, its title or first words and how many people, never
 *     who. The mark is worked out from exactly that list, so the yes is to
 *     that list and no other. The route works it out again from what is
 *     stored at every Save, and a list that differs asks again. Nothing is
 *     deleted: what people did stays where it is stored, no page shows it
 *     while it is not found, and a restore of the version before brings it
 *     back.
 *  6. A WRITTEN ANSWER'S DUE RULE (its section's Due where its section has
 *     one, its own otherwise) stays as it is once anybody has sent it: it
 *     decides whether the answers already sent were late. The route asks
 *     the one check every writer of a week's blocks asks
 *     (`dueLockedChanges`, `weekBlocks/settle.ts`), of the week as it would
 *     be stored, so moving a sent answer into a section with another Due is
 *     refused too. An answer's own due is never changed where its section
 *     sets one (`ownDueOnSection`), as the Change panel refuses it. And a
 *     written answer somebody has written in never changes between one box
 *     and labelled boxes (`writtenAnswerReshaped`): their words fit the way
 *     it was asked. (The answer's own route would keep them, as an earlier
 *     version at the person's next save.)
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

/** A mark: sixteen hex characters. */
const MARK = /^[0-9a-f]{16}$/;

/**
 * The mark a Save carries of the week the editor opened: its title, its
 * one-line summary and its blocks, as stored. Everything a Save writes, so a
 * Save from a week that changed since in any of them is refused. Pure: the
 * editor's page works it out from the week it loaded (`loadEditWeek`), and a
 * Save's answer hands back the new one.
 */
export function saveMarkOf(week: { title: string; summary: string; blocks: readonly WeekBlock[] }): string {
  return fingerprintOf([week.title, week.summary, weekFingerprint(week.blocks)]);
}

export type SaveBody = {
  /** The mark of the week as the editor opened it (`saveMarkOf`). */
  mark: string;
  title: string;
  summary: string;
  /** The blocks as the page holds them, not yet read. */
  blocks: unknown[];
  /** The mark the one question came with (`confirmMarkOf`), sent with the yes; null before anybody was asked. */
  confirmTakesOut: string | null;
  /** For each reading whose link changed, by its id: the same reading at a new address, or a different one. */
  readings: Map<string, ReadingChoice>;
};

/** A Save's body, or the sentence that says what is wrong with it. Nothing about the week is read here. */
export function parseSaveBody(raw: unknown): SaveBody | { error: string } {
  const body = asRaw(raw);
  if (!body) return { error: SAVE_WORDS.body };
  if (typeof body.mark !== "string" || !MARK.test(body.mark)) return { error: SAVE_WORDS.mark };
  if (typeof body.title !== "string" || typeof body.summary !== "string") return { error: SAVE_WORDS.body };
  if (!Array.isArray(body.blocks)) return { error: SAVE_WORDS.blocks };
  const confirm = body.confirmTakesOut;
  if (confirm !== undefined && confirm !== null && !(typeof confirm === "string" && MARK.test(confirm))) {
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
    confirmTakesOut: typeof confirm === "string" ? confirm : null,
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

/**
 * Why an id was replaced: none sent; not one the site can use; used twice in
 * the week; not held by the week as stored (something new, or an id from
 * elsewhere); held by the week for another kind of thing; a different reading.
 */
export type ReMintReason = "none" | "unusable" | "repeated" | "notHere" | "otherKind" | "differentReading";

/** The reasons the Save says in words (`SAVE_WORDS.reminted`): an id that came wrong, not one the page made for something new. */
export const SAID_REMINTS: readonly ReMintReason[] = ["unusable", "repeated", "otherKind"];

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

/** A reading whose link changed with no word on which reading it is, that people have done something with: what the Save asks about. */
export type SayWhich = { blockId: string; sourceKind: SourceKind; label: string; people: number };

/** This Save's blocks with every id settled, what was given a new id and why; or the reading's question unanswered (with the readings it asks about, when counted). */
export type SettledIds = { ok: true; blocks: unknown[]; reminted: ReMinted[] } | { ok: false; error: string; sayWhich?: SayWhich[] };

/**
 * Settle the ids of the blocks a Save sends against the week as stored: an id
 * is kept only when the week holds it now, for the same kind of thing. See
 * the module's comment, parts 2 and 3. `mint` makes a fresh id; tests pass
 * their own.
 *
 * A reading whose link changed with no word on which reading it is: with
 * `heldOn` (how many people have ticked, rated or written a note on an id
 * now), it is kept as the same reading when nobody has, and asked about,
 * every such reading at once, when anybody has (`sayWhich`); without it, the
 * Save is refused until it says.
 */
export function settleIds(
  sent: readonly unknown[],
  stored: readonly WeekBlock[],
  readings: ReadonlyMap<string, ReadingChoice>,
  mint: (prefix: IdPrefix) => string = newWeekItemId,
  heldOn: ((id: string) => number) | null = null,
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
  const sayWhich: SayWhich[] = [];
  for (const { holder, kind, at } of holders) {
    const wanted = holder.id;
    let why: ReMintReason | null = null;
    if (wanted === undefined || wanted === null || wanted === "") why = "none";
    else if (!isWeekItemId(wanted)) why = "unusable";
    else if (used.has(wanted)) why = "repeated";
    else if (!storedKinds.has(wanted)) why = "notHere";
    else if (storedKinds.get(wanted) !== kind) why = "otherKind";
    else if (kind === "block:source" && storedSources.has(wanted)) {
      const before = storedSources.get(wanted) as SourceBlock;
      if (linkChanged(before, { url: safeSourceUrl(holder.url) ?? "" })) {
        const choice = readings.get(wanted);
        if (!choice) {
          if (heldOn === null) return { ok: false, error: EDIT_REFUSAL.sayWhichReading };
          // Nobody has done anything with it now: kept as the same reading. Anybody has: asked, below.
          const people = heldOn(wanted);
          if (people > 0) sayWhich.push({ blockId: wanted, sourceKind: before.kind, label: before.title, people });
        }
        if (choice === "different") why = "differentReading";
      }
    }
    if (why === null) {
      used.add(wanted as string);
      continue;
    }
    let fresh = mint(prefixFor(kind));
    while (used.has(fresh) || storedKinds.has(fresh) || sentTimes.has(fresh)) fresh = mint(prefixFor(kind));
    holder.id = fresh;
    used.add(fresh);
    const from = typeof wanted === "string" && wanted !== "" ? wanted : null;
    if (from !== null && why !== "repeated" && sentTimes.get(from) === 1) renamed.set(from, fresh);
    reminted.push({ at, from, to: fresh, why, kind });
  }
  if (sayWhich.length > 0) return { ok: false, error: SAVE_WORDS.sayWhich(sayWhich), sayWhich };
  followRenamed(blocks, renamed);
  return { ok: true, blocks, reminted };
}

/**
 * Why an id of a week copied from another term was replaced: none came; not
 * one the site can use; used twice in the copy; used by another week of this
 * run; held by the week it replaces for another kind of thing; held by the
 * week it replaces for a reading at another link that people are on; not
 * held by the week it replaces now, though people have work stored on it.
 */
export type CopiedReMintReason = "none" | "unusable" | "repeated" | "otherWeek" | "otherKind" | "differentReading" | "notHere";

export type CopiedReMinted = Omit<ReMinted, "why"> & { why: CopiedReMintReason };

/**
 * THE IDS OF A WEEK COPIED FROM ANOTHER TERM OF THE COURSE, or from a saved
 * set of it, into an empty week of this run ("Start from another term"):
 * KEPT, as every copy of a week from another run has kept them. Every store
 * of people's work is keyed by run, so an id from another run never meets
 * anything done on this one.
 *
 * Given a new one, with its kind's prefix (`newWeekItemId`), and listed with
 * where it sat and why, only when it is missing, is not one the site can use,
 * is used twice in the copy (the second and later), or is used already by
 * ANOTHER week of this run (`elsewhere`): a tick is kept by run and item id
 * with no week (`courseProgress`), so an id may appear in one week of a run
 * only. What points at a re-minted id inside the week follows it, as in
 * `settleIds`. Pure: `mint` makes a fresh id; tests pass their own.
 *
 * Not `settleIds`, which keeps only an id the week holds now: an empty week
 * holds none, so the editor's Save would give every copied id a new one.
 *
 * A WEEK REPLACED from another term passes `own`, every id the week holds now
 * with the kind of thing it is: an id it holds as the same kind is kept (the
 * same block, from the same earlier term, so work on it keeps showing), even
 * where another week holds it too; one it holds as another kind is given a
 * new one (`otherKind`), as the editor's Save gives one, so the thing it held
 * is taken out and asked about. A fresh id never takes one of `own`'s. With
 * no `own` (a fill), nothing changes.
 *
 * A replace passes two more sets, read from what people have stored on the
 * week (the editor's Save's own read). `different` names ids of `own` held as
 * a reading that the copy holds as a reading at another link, where people
 * have done something with it: each is a different reading, given a new id
 * (`differentReading`) as the editor's Save gives one when told so, so the
 * reading it held is taken out and asked about. `worked` names every id
 * people have work stored on that `own` does not hold (an id the week held
 * before an earlier save or replace took it out): each is given a new id
 * (`notHere`), as the editor's Save gives one to every id the week does not
 * hold now (`settleIds`), so that work never shows on what the copy brings.
 * An id the copy holds that nobody has work on, and the week does not hold,
 * is kept, as a fill keeps it.
 */
export function settleCopiedIds(
  sent: readonly unknown[],
  elsewhere: ReadonlySet<string>,
  mint: (prefix: IdPrefix) => string = newWeekItemId,
  own: ReadonlyMap<string, ItemKind> = new Map(),
  { different = new Set<string>(), worked = new Set<string>() }: { different?: ReadonlySet<string>; worked?: ReadonlySet<string> } = {},
): { blocks: unknown[]; reminted: CopiedReMinted[] } {
  const blocks = structuredClone(sent) as unknown[];
  const holders = rawHolders(blocks);
  const sentTimes = new Map<string, number>();
  for (const { holder } of holders) if (typeof holder.id === "string") sentTimes.set(holder.id, (sentTimes.get(holder.id) ?? 0) + 1);
  const used = new Set<string>();
  const renamed = new Map<string, string>();
  const reminted: CopiedReMinted[] = [];
  for (const { holder, kind, at } of holders) {
    const wanted = holder.id;
    let why: CopiedReMintReason | null = null;
    if (wanted === undefined || wanted === null || wanted === "") why = "none";
    else if (!isWeekItemId(wanted)) why = "unusable";
    else if (used.has(wanted)) why = "repeated";
    else if (own.has(wanted)) why = own.get(wanted) !== kind ? "otherKind" : different.has(wanted) ? "differentReading" : null;
    else if (elsewhere.has(wanted)) why = "otherWeek";
    else if (worked.has(wanted)) why = "notHere";
    if (why === null) {
      used.add(wanted as string);
      continue;
    }
    let fresh = mint(prefixFor(kind));
    while (used.has(fresh) || elsewhere.has(fresh) || sentTimes.has(fresh) || own.has(fresh) || worked.has(fresh)) fresh = mint(prefixFor(kind));
    holder.id = fresh;
    used.add(fresh);
    const from = typeof wanted === "string" && wanted !== "" ? wanted : null;
    if (from !== null && why !== "repeated" && sentTimes.get(from) === 1) renamed.set(from, fresh);
    reminted.push({ at, from, to: fresh, why, kind });
  }
  followRenamed(blocks, renamed);
  return { blocks, reminted };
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

/** "A source in section 2", "A text": where a block the reader would not keep as sent is. */
function whereSent(type: string, partNumber: number | null): string {
  const named = Object.hasOwn(SENT_KIND, type) ? SENT_KIND[type as BlockType] : "A block";
  return partNumber !== null ? `${named} in section ${partNumber}` : named;
}

/** "Section 3": a section the reader would not keep as sent. */
const sectionSent = (n: number) => `Section ${n}`;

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
    if (!raw || !got || got.type !== "part") return sectionSent(partNumber);
    const { blocks: children, ...own } = got;
    const { blocks: sentChildren, ...sentOwn } = raw;
    if (!sameAsRead(sentOwn, own)) return sectionSent(partNumber);
    const sentList = Array.isArray(sentChildren) ? sentChildren : [];
    if (sentChildren !== undefined && !Array.isArray(sentChildren)) return sectionSent(partNumber);
    for (const child of sentList) {
      const childRaw = asRaw(child);
      const childType = childRaw && typeof childRaw.type === "string" ? childRaw.type : "";
      const childGot = found(childRaw, childType);
      if (!childRaw || !childGot || !sameAsRead(childRaw, childGot)) return whereSent(childType, partNumber);
    }
    if (sentList.length !== children.length) return sectionSent(partNumber);
  }
  return null;
}

/**
 * The first written answer the Save keeps whose own due it changes while the
 * section it sits in sets one (`answerDueSetBySection`): refused, as the
 * Change panel refuses it (`EDIT_REFUSAL.dueOnSection`). An answer sent with
 * its section's Due, or with the due it was stored with, changes nothing of
 * its own, and the save writes the section's onto it; a new answer has no
 * due of its own yet, and takes the section's. Null when none.
 */
export function ownDueOnSection(stored: readonly WeekBlock[], next: readonly WeekBlock[]): string | null {
  const before = new Map(allBlocks(stored).map((block) => [block.id, block] as const));
  for (const block of allBlocks(next)) {
    if (block.type !== "writtenAnswer") continue;
    const section = answerDueSetBySection(next, block.id);
    if (section === null || block.due === section) continue;
    const was = before.get(block.id);
    if (was?.type === "writtenAnswer" && was.due !== block.due) return block.id;
  }
  return null;
}

/**
 * Whether the blocks bring a This week onto a week with sections that was not
 * stored with one of its author's own. Which shape a week is, the one reader
 * of This week says (`weekShape`): "table" for a week carrying its own.
 */
function bringsThisWeek(stored: readonly WeekBlock[], next: readonly WeekBlock[]): boolean {
  return hasSections(next) && weekShape(next) === "table" && weekShape(stored) !== "table";
}

/**
 * The blocks as they would be stored, settled (`settleWeekBlocks`), with
 * every time in words settling wrote, in the paste's own words; or the
 * sentence that says why they cannot be: a problem the Save brings
 * (`weekBlocksProblems`, read against the week as stored so a block nobody
 * touched never refuses it), a block the reader would cut or drop, an
 * answer's own due where its section sets one, a This week brought onto a
 * week with sections, or facilitator material. `stored` is the week's blocks
 * as stored, null for a week with none.
 */
export function readSentWeek(
  settled: readonly unknown[],
  stored: readonly WeekBlock[] | null,
  week: { weekNumber: number; title: string },
): { ok: true; blocks: WeekBlock[]; timesWritten: string[] } | { ok: false; error: string } {
  const already = new Set(weekBlocksProblems(stored ?? []));
  // The paste's checks on what was sent, as sent, where its shape lets them run: they say what to change.
  let sentProblems: string[] = [];
  try {
    sentProblems = weekBlocksProblems(settled as WeekBlock[]).filter((problem) => !already.has(problem));
  } catch {
    sentProblems = [];
  }
  const read = sanitizeWeekBlocks(settled);
  const wrong = firstNotReadBack(settled, read);
  if (wrong !== null) return { ok: false, error: sentProblems[0] ?? emptyOutcomeProblem(settled) ?? EDIT_REFUSAL.wouldNotRead(wrong) };
  if (bringsThisWeek(stored ?? [], read)) return { ok: false, error: SAVE_WORDS.thisWeekWorkedOut };
  if (ownDueOnSection(stored ?? [], read) !== null) return { ok: false, error: EDIT_REFUSAL.dueOnSection };
  // Settled as every save of a week's blocks is, then read once more, as the paste stores it: what is stored is what the reader gives back.
  const blocks = sanitizeWeekBlocks(settleWeekBlocks(read, stored));
  const brought = weekBlocksProblems(blocks).filter((problem) => !already.has(problem));
  if (brought.length > 0) return { ok: false, error: brought[0] };
  // Facilitator material never goes in a week: the paste's own refusal, asked of the week as its Markdown.
  const material = facilitatorMaterialIn(weekToMarkdown({ weekNumber: week.weekNumber, title: week.title, blocks }));
  if (material) return { ok: false, error: material };
  return { ok: true, blocks, timesWritten: timesWorkedOut(read, blocks, "Section") };
}

// ---------------------------------------------------------------------------
// 5. The one question
// ---------------------------------------------------------------------------

/** One block a Save would stop showing somebody's work on, as the question lists it. */
export type TakeOutRow = TakeOutLine & { blockId: string; line: string };

export type TakeOut = {
  /** The blocks, in page order, with how many people each. */
  rows: TakeOutRow[];
  /** The people on each row, summed: what the record keeps as taken out, and what the question says. */
  total: number;
  /** The mark of exactly this list (`confirmMarkOf`): what the yes must carry. */
  confirm: string;
  /** The question in words; null when nothing anybody made would stop being shown. */
  question: string | null;
};

function sourceKindOf(block: { type: string; kind?: unknown }) {
  return block.type === "source" && typeof block.kind === "string" ? (block.kind as SourceBlock["kind"]) : null;
}

/**
 * The mark of one question's list: each block, how it changes, how many
 * people, and exactly which things inside it (their ids, never shown). A yes
 * carries it back, so a Save that would now stop showing a different set of
 * blocks, different things inside one, or different counts, is asked again
 * even when the total is the same.
 */
export function confirmMarkOf(rows: ReadonlyArray<Pick<LostRow, "blockId" | "change" | "people" | "items" | "shape" | "ids">>): string {
  return fingerprintOf(rows.map((row) => [row.blockId, row.change, row.people, row.items, row.shape, row.ids]));
}

/**
 * The question a Save asks first: every block of the week as stored whose
 * people's work the week as it would be saved stops showing where it was
 * (`lostOnSave`), worded for the page, with the total and the mark the yes
 * must carry. `held` is what people have stored against the week now.
 */
export function takeOutOf(
  stored: readonly WeekBlock[],
  next: readonly WeekBlock[],
  reminted: readonly ReMinted[],
  held: HeldWork,
): TakeOut {
  const nextById = new Map(allBlocks(next).map((block) => [block.id, block] as const));
  const storedById = new Map(allBlocks(stored).map((block) => [block.id, block] as const));
  const replaced = new Map<string, Replaced>();
  for (const entry of reminted) if (entry.from !== null && !replaced.has(entry.from)) replaced.set(entry.from, entry);
  const lost = lostOnSave(stored, next, held, replaced);
  const rows: TakeOutRow[] = [];
  for (const row of lost) {
    const block = storedById.get(row.blockId) as WeekBlock;
    let now: TakeOutLine["now"] = null;
    if (row.change === "kind" && row.now) {
      const became = nextById.get(replaced.get(row.blockId)?.to ?? "");
      now = { type: row.now, sourceKind: became ? sourceKindOf(became) : null };
    }
    const line: TakeOutLine = {
      type: block.type,
      sourceKind: sourceKindOf(block),
      label: blockLabel(block),
      people: row.people,
      change: row.change,
      now,
      items: row.items,
      shape: row.shape,
      repick: row.repick,
    };
    rows.push({ ...line, blockId: block.id, line: SAVE_WORDS.takeOutLine(line) });
  }
  const total = rows.reduce((sum, row) => sum + row.people, 0);
  return { rows, total, confirm: confirmMarkOf(lost), question: rows.length > 0 ? SAVE_WORDS.question(rows) : null };
}

/** Whether the Save must wait for the yes: somebody's work would stop being shown, and the mark sent is not this list's. */
export function waitsForYes(takeOut: TakeOut, confirmTakesOut: string | null): boolean {
  return takeOut.rows.length > 0 && confirmTakesOut !== takeOut.confirm;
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
