import { blockLabel, blockMinutes, takesTime, type BlockType, type PartBlock, type WeekBlock } from "../weekBlocks/model";
import { proseText } from "../weekBlocks/prose";
import { minutesOf } from "../weekBlocks/sections";
import { minutesWords } from "../weekBlocks/sectionWords";
import { thisWeekRows } from "../weekBlocks/thisWeekRows";
import { EDITOR_WORDS, KIND_NAMES } from "./words/page";

/**
 * WHAT IS IN A WEEK, AS THE EDITOR'S RAIL LISTS IT, and the week's minutes.
 *
 * Worked out from the blocks the page holds on every draw, typed or saved, so
 * the rail follows what is typed at once. Nothing here is stored.
 *
 * Pure: no reads, no clock.
 */

/** A block's title or first words, as the rail and the panel's head name it; "" when it has none. */
export function titleOf(block: WeekBlock): string {
  switch (block.type) {
    case "writtenAnswer":
      return proseText(block.prompt).split("\n")[0]?.trim() ?? "";
    case "inTheSession":
      return proseText(block.body).split("\n")[0]?.trim() ?? "";
    case "part":
      return block.title.trim();
    default:
      return blockLabel(block).trim();
  }
}

/** The kind's name ("Task", "Link box"). */
export function kindOf(type: BlockType): string {
  return KIND_NAMES[type];
}

/**
 * A week's minutes: every block in its sections that takes time, added up.
 * `complete` is false while any of them has none yet; `minutes` is null when
 * none has any.
 */
export function weekMinutesOf(blocks: readonly WeekBlock[]): { minutes: number | null; complete: boolean } {
  let minutes: number | null = null;
  let complete = true;
  for (const block of blocks) {
    if (block.type !== "part") continue;
    for (const child of block.blocks) {
      if (!takesTime(child)) continue;
      const own = blockMinutes(child);
      if (own === null) complete = false;
      else minutes = (minutes ?? 0) + own;
    }
  }
  return { minutes, complete };
}

/** "2 hours 10 min", "2 hours 10 min so far", or "No minutes yet". */
export function weekMinutesWords(blocks: readonly WeekBlock[]): string {
  const { minutes, complete } = weekMinutesOf(blocks);
  if (minutes === null) return EDITOR_WORDS.noMinutesYet;
  return complete ? minutesWords(minutes) : EDITOR_WORDS.soFar(minutesWords(minutes));
}

/** A section's minutes, short ("30 min"), or null when it has none to add up yet. */
export function sectionMinutesWords(part: PartBlock): string | null {
  const minutes = minutesOf(part);
  return minutes === null ? null : minutesWords(minutes);
}

/** One row of the rail. */
export type RailRow =
  /** "This week", worked out from the sections ("Writes itself") or the author's own. */
  | { kind: "summary"; writesItself: boolean; blockId: string | null }
  /** Why this week, and After this week you can: a block of the week's top. */
  | { kind: "top"; blockId: string; title: string }
  /** A section: "1. title", its minutes or none yet. */
  | { kind: "section"; blockId: string; number: number; title: string; minutes: string | null }
  /** A block of a section, or another block at the top: its kind, and its title or first words or what it still lacks. */
  | { kind: "block"; blockId: string; kindName: string; title: string; missing: string | null; inSection: boolean };

/**
 * THE PAGE'S CARDS, IN THE PAGE'S ORDER: each run of blocks at the week's top
 * shares one, each with its block's place in the week's own list; each
 * section is a card of its own. The week's own order, as stored or typed,
 * and nothing moved: the editor's page draws these, and the rail lists them
 * (`railOf`), so the two can never disagree about what comes first.
 */
export type Card = { kind: "top"; blocks: { block: WeekBlock; index: number }[] } | { kind: "section"; block: PartBlock; number: number };

export function cardsOf(blocks: readonly WeekBlock[]): Card[] {
  const cards: Card[] = [];
  let number = 0;
  blocks.forEach((block, index) => {
    if (block.type === "part") {
      number += 1;
      cards.push({ kind: "section", block, number });
      return;
    }
    const last = cards[cards.length - 1];
    if (last?.kind === "top") last.blocks.push({ block, index });
    else cards.push({ kind: "top", blocks: [{ block, index }] });
  });
  return cards;
}

/**
 * The rail, top to bottom: This week first where the page draws it first
 * (worked out from the sections, `ThisWeekBox`), then every card of the page
 * in the page's own order (`cardsOf`): a block of the week's top where it
 * stands (the author's own This week, Why this week and After this week you
 * can named as such), and each section with its blocks.
 */
export function railOf(blocks: readonly WeekBlock[]): RailRow[] {
  const rows: RailRow[] = [];
  // Which This week the week has is the one reader's to say (`thisWeekRows`): worked out from its sections, or its author's own table.
  const read = thisWeekRows(blocks);
  const own = read.table;
  if (read.shape === "sections") rows.push({ kind: "summary", writesItself: true, blockId: null });
  for (const card of cardsOf(blocks)) {
    if (card.kind === "section") {
      const part = card.block;
      rows.push({ kind: "section", blockId: part.id, number: card.number, title: part.title.trim(), minutes: sectionMinutesWords(part) });
      for (const child of part.blocks) rows.push(blockRow(child, true));
      continue;
    }
    for (const { block } of card.blocks) {
      if (block === own) rows.push({ kind: "summary", writesItself: false, blockId: own.id });
      else if (block.type === "text" && block.role === "why") rows.push({ kind: "top", blockId: block.id, title: EDITOR_WORDS.whyThisWeek });
      else if (block.type === "outcomes") rows.push({ kind: "top", blockId: block.id, title: EDITOR_WORDS.afterThisWeek });
      else rows.push(blockRow(block, false));
    }
  }
  return rows;
}

function blockRow(block: WeekBlock, inSection: boolean): RailRow {
  const title = titleOf(block);
  const missing = block.type === "writtenAnswer" && !title ? EDITOR_WORDS.noQuestionYet : null;
  return { kind: "block", blockId: block.id, kindName: kindOf(block.type), title, missing, inSection };
}

/** Every block of the week, the sections' own included, by id. */
export function blockById(blocks: readonly WeekBlock[], id: string | null): WeekBlock | null {
  if (id === null) return null;
  for (const block of blocks) {
    if (block.id === id) return block;
    if (block.type === "part") {
      const found = block.blocks.find((child) => child.id === id);
      if (found) return found;
    }
  }
  return null;
}
