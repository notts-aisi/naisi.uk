import {
  closesWithAnswer,
  closesWithLink,
  ID_PREFIX,
  newWeekItemId,
  wordRangeProblem,
  type AnswerBox,
  type LinkBoxBlock,
  type TaskBlock,
  type TaskCloses,
  type WeekBlock,
  type When,
  type WordRange,
  type WrittenAnswerBlock,
} from "../weekBlocks/model";
import { answerDueSetBySection } from "../weekBlocks/settle";
import { blockById } from "./outline";

/**
 * WHAT THE EDITOR'S FORMS FOR A TASK, A LINK BOX AND A WRITTEN ANSWER DO TO A
 * BLOCK: each change worked out here, once, and handed to the page's store by
 * the form that asked for it. Nothing here is sent: the store holds what comes
 * back until Save, and the Save decides about people's work.
 *
 * Pure: no reads, no clock (a new box's id is drawn as every id is).
 */

// ---------------------------------------------------------------------------
// Words: "Fewest words" and "Most words"
// ---------------------------------------------------------------------------

/** A number of words as a field shows it: the number, or nothing. */
export function wordsShown(words: number | null | undefined): string {
  return words === null || words === undefined ? "" : String(words);
}

/**
 * Words as typed into "Fewest words" or "Most words": a whole number from 1
 * to `cap`, or null for nothing typed (that end left empty); `refused` for
 * anything else (a word, a point, 0, more than `cap`), which the field does
 * not take: it keeps what it had and says why.
 */
export function wordsTyped(text: string, cap: number): { words: number | null } | "refused" {
  const typed = text.trim();
  if (typed === "") return { words: null };
  if (!/^\d+$/.test(typed)) return "refused";
  const words = Number(typed);
  return words < 1 || words > cap ? "refused" : { words };
}

/**
 * Whether a fewest and a most are the wrong way round: the one check every
 * range is held to (`wordRangeProblem`). Taken as typed and said beside the
 * fields, so lowering the most a digit at a time never sticks; the Save
 * refuses it until it is put right.
 */
export function fewestOverMost(fewest: number | null, most: number | null, cap: number): boolean {
  return wordRangeProblem({ min: fewest, max: most }, cap) === "backwards";
}

// ---------------------------------------------------------------------------
// Minutes on a task and a link box (a number, or null: never a missing key)
// ---------------------------------------------------------------------------

/** A task or a link box with its minutes set, or null for none, as these two kinds keep them. */
export function withNullMinutes<B extends TaskBlock | LinkBoxBlock>(block: B, minutes: number | null): B {
  return { ...block, minutes };
}

// ---------------------------------------------------------------------------
// A task
// ---------------------------------------------------------------------------

/** The task as the week stores it, by its id, or null for one not stored yet. */
export function storedTaskOf(stored: readonly WeekBlock[], id: string): TaskBlock | null {
  const block = blockById(stored, id);
  return block?.type === "task" ? block : null;
}

/** What a task asks for with its link and its short answer, each part's settings, or null for a part it does not ask for. */
export type TaskAsks = {
  link: { linkLabel: string } | null;
  answer: { question: string; most: number | null; fewest: number | null } | null;
};

export const ASKS_NOTHING: TaskAsks = { link: null, answer: null };

/** The parts a task asks for now, with their settings. */
export function asksOf(task: TaskBlock): TaskAsks {
  return {
    link: closesWithLink(task.closes) ? { linkLabel: task.linkLabel } : null,
    answer: closesWithAnswer(task.closes) ? { question: task.question, most: task.answerWords, fewest: task.answerFewest ?? null } : null,
  };
}

/** What is kept aside for a task, brought up to date with what it asks for now: so a part it stops asking for comes back as it was. */
export function rememberAsks(kept: TaskAsks, task: TaskBlock): TaskAsks {
  const now = asksOf(task);
  return { link: now.link ?? kept.link, answer: now.answer ?? kept.answer };
}

/** A task with its short answer's fewest and most words: no `answerFewest` key for none (never null), `answerWords` null for no most. */
export function withTaskWords(task: TaskBlock, fewest: number | null, most: number | null): TaskBlock {
  const next: TaskBlock = { ...task, answerWords: most };
  if (fewest !== null) next.answerFewest = fewest;
  else delete next.answerFewest;
  return next;
}

/**
 * A task closed another way. A part it no longer asks for is emptied, as a
 * task keeps none (a label of "", no question, no words); a part it asks for
 * again comes back from `kept` (`rememberAsks`: what it held before, typed or
 * stored). Whether only Google Drive or Docs is taken is left as it is.
 */
export function withTaskCloses(task: TaskBlock, closes: TaskCloses, kept: TaskAsks): TaskBlock {
  const now = asksOf(task);
  const link = closesWithLink(closes) ? (now.link ?? kept.link ?? { linkLabel: "" }) : { linkLabel: "" };
  const answer = closesWithAnswer(closes) ? (now.answer ?? kept.answer ?? { question: "", most: null, fewest: null }) : { question: "", most: null, fewest: null };
  return withTaskWords({ ...task, closes, linkLabel: link.linkLabel, question: answer.question }, answer.fewest, answer.most);
}

/**
 * Whether a task as typed no longer asks for a part (its link, its short
 * answer) the task as stored asked for: what people left there stops being
 * shown, which the Save asks about first when anybody did.
 */
export function taskStopsAsking(stored: TaskBlock | null, task: TaskBlock): boolean {
  if (!stored) return false;
  return (closesWithLink(stored.closes) && !closesWithLink(task.closes)) || (closesWithAnswer(stored.closes) && !closesWithAnswer(task.closes));
}

// ---------------------------------------------------------------------------
// A written answer
// ---------------------------------------------------------------------------

/** The written answer as the week stores it, by its id, or null for one not stored yet. */
export function storedAnswerOf(stored: readonly WeekBlock[], id: string): WrittenAnswerBlock | null {
  const block = blockById(stored, id);
  return block?.type === "writtenAnswer" ? block : null;
}

/** How people answer it: in one box, or in labelled boxes. */
export type AnswerShape = "one" | "boxes";

export function shapeOf(block: Pick<WrittenAnswerBlock, "boxes">): AnswerShape {
  return block.boxes.length > 0 ? "boxes" : "one";
}

/** What is kept aside for a written answer: its labelled boxes and its one box's range, so either comes back as it was. */
export type AnswerKept = { boxes: AnswerBox[]; words: WordRange | null };

export const KEPT_NOTHING: AnswerKept = { boxes: [], words: null };

/** What is kept aside, brought up to date with how it is answered now. */
export function rememberShape(kept: AnswerKept, block: WrittenAnswerBlock): AnswerKept {
  return shapeOf(block) === "boxes" ? { ...kept, boxes: block.boxes } : { ...kept, words: block.words };
}

/** A new labelled box: a new id, nothing written. */
export function newAnswerBox(mint: () => string = () => newWeekItemId(ID_PREFIX.answerBox)): AnswerBox {
  return { id: mint(), label: "", hint: "" };
}

/**
 * A written answer answered another way. Into labelled boxes: the boxes kept
 * aside (typed or stored), or one new box; it then has no word range, as an
 * answer in boxes keeps none. Into one box: no boxes, and the range kept
 * aside, or none. A shape it already has changes nothing.
 */
export function withAnswerShape(block: WrittenAnswerBlock, shape: AnswerShape, kept: AnswerKept, mint?: () => string): WrittenAnswerBlock {
  if (shapeOf(block) === shape) return block;
  if (shape === "boxes") return { ...block, boxes: kept.boxes.length > 0 ? kept.boxes.map((box) => ({ ...box })) : [newAnswerBox(mint)], words: null };
  return { ...block, boxes: [], words: kept.words };
}

/** A written answer with its range: null for none (both ends empty), one end, or both. */
export function withAnswerWords(block: WrittenAnswerBlock, fewest: number | null, most: number | null): WrittenAnswerBlock {
  return { ...block, words: fewest === null && most === null ? null : { min: fewest, max: most } };
}

/** A written answer with one more labelled box at the end; unchanged at the model's most. */
export function withBoxAdded(block: WrittenAnswerBlock, max: number, mint?: () => string): WrittenAnswerBlock {
  if (block.boxes.length >= max) return block;
  return { ...block, boxes: [...block.boxes, newAnswerBox(mint)] };
}

/** One labelled box's label or line under it changed, where it stands. */
export function withBoxChanged(block: WrittenAnswerBlock, id: string, change: Partial<Pick<AnswerBox, "label" | "hint">>): WrittenAnswerBlock {
  return { ...block, boxes: block.boxes.map((box) => (box.id === id ? { ...box, ...change } : box)) };
}

/** One labelled box moved up (-1) or down (1); unchanged at either end. */
export function withBoxMoved(block: WrittenAnswerBlock, id: string, by: -1 | 1): WrittenAnswerBlock {
  const at = block.boxes.findIndex((box) => box.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= block.boxes.length) return block;
  const boxes = [...block.boxes];
  [boxes[at], boxes[to]] = [boxes[to], boxes[at]];
  return { ...block, boxes };
}

/**
 * One labelled box taken out. The last box is never taken out here: an
 * answer with none is answered in one box, which is the other choice, not a
 * removal.
 */
export function withBoxRemoved(block: WrittenAnswerBlock, id: string): WrittenAnswerBlock {
  if (block.boxes.length <= 1) return block;
  return { ...block, boxes: block.boxes.filter((box) => box.id !== id) };
}

/** Whether any labelled box has no label yet: a box needs one to be stored. */
export function boxWithoutLabel(block: WrittenAnswerBlock): boolean {
  return block.boxes.some((box) => box.label.trim() === "");
}

/** Whether a box of the answer as stored is no longer one of its boxes as typed: what was written there stops being shown. */
export function storedBoxTakenOut(stored: WrittenAnswerBlock | null, block: WrittenAnswerBlock): boolean {
  if (!stored) return false;
  const now = new Set(block.boxes.map((box) => box.id));
  return stored.boxes.some((box) => !now.has(box.id));
}

/**
 * When a written answer is due, as its form shows it: set on its section
 * (the section has a Due of its own, which the answer takes) or its own.
 */
export function answerDueOf(blocks: readonly WeekBlock[], block: WrittenAnswerBlock): { setBy: "section" | "answer"; due: When } {
  const section = answerDueSetBySection(blocks, block.id);
  return section !== null ? { setBy: "section", due: section } : { setBy: "answer", due: block.due };
}
