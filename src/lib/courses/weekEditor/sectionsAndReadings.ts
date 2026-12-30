import {
  ID_PREFIX,
  newWeekItemId,
  type PartBlock,
  type ReflectionBlock,
  type SourceBlock,
  type SourceKind,
  type WeekBlock,
  type When,
} from "../weekBlocks/model";
import { safeSourceUrl } from "../weekBlocks/prose";
import { sectionWhen } from "../weekBlocks/thisWeekRows";
import type { BlockCounts } from "../weekEdit/counts";
import type { ReadingChoice } from "../weekEdit/model";
import { blockById } from "./outline";

/**
 * WHAT THE EDITOR'S FORMS FOR A SECTION, THIS WEEK, A READING AND A
 * REFLECTION DO TO A BLOCK: each change worked out here, once, and handed to
 * the page's store by the form that asked for it. Nothing here is sent: the
 * store holds what comes back until Save.
 *
 * Pure: no reads, no clock (a new question's id is drawn as every id is).
 */

// ---------------------------------------------------------------------------
// A section's Due
// ---------------------------------------------------------------------------

/**
 * A section with its Due set: THE ONE WAY a section's Due is set, from its own
 * panel and from This week's alike. Each written answer in it takes the same
 * Due, as the Save writes it anyway: an answer sent with its section's Due
 * changes nothing of its own.
 */
export function withSectionDue(part: PartBlock, when: When): PartBlock {
  return {
    ...part,
    due: when,
    blocks: part.blocks.map((child) => (child.type === "writtenAnswer" && child.due !== when ? { ...child, due: when } : child)),
  };
}

/** Whether a section holds a written answer: then that answer takes the section's Due. */
export function holdsWrittenAnswer(part: PartBlock): boolean {
  return part.blocks.some((child) => child.type === "writtenAnswer");
}

/**
 * A section's Due as the forms show it: the one chosen, or none; when the
 * page works it out to be due now (`sectionWhen`, the one reader); and
 * whether, with none chosen, that comes from a written answer in it.
 */
export function sectionDueOf(part: PartBlock): { chosen: When | null; now: When; followsAnswer: boolean } {
  return { chosen: part.due ?? null, now: sectionWhen(part), followsAnswer: !part.due && holdsWrittenAnswer(part) };
}

/**
 * How many people have sent a written answer in the section: the most for any
 * one answer in it, 0 when nobody has. Once anybody has, its Due cannot
 * change (the Save refuses it, `dueLockedChanges`), and the forms never offer
 * it.
 */
export function sentInSection(part: PartBlock, countsOf: (blockId: string) => BlockCounts): number {
  let most = 0;
  for (const child of part.blocks) if (child.type === "writtenAnswer") most = Math.max(most, countsOf(child.id).sent);
  return most;
}

// ---------------------------------------------------------------------------
// Minutes
// ---------------------------------------------------------------------------

/** Minutes as a field shows them: the number, or nothing. */
export function minutesShown(minutes: number | undefined): string {
  return minutes === undefined ? "" : String(minutes);
}

/**
 * Minutes as typed: a whole number from 0 to `max`, or null for nothing typed;
 * `refused` for anything else (a word, a point, more than `max`), which the
 * field does not take: it keeps what it had and says why, so nothing typed is
 * ever read as another number.
 */
export function minutesTyped(text: string, max: number): { minutes: number | null } | "refused" {
  const typed = text.trim();
  if (typed === "") return { minutes: null };
  if (!/^\d+$/.test(typed)) return "refused";
  const minutes = Number(typed);
  return minutes > max ? "refused" : { minutes };
}

/** A block with its minutes set, or with no `minutes` key at all for none (never null as a value). */
export function withMinutes<B extends WeekBlock & { minutes?: number }>(block: B, minutes: number | null): B {
  if (minutes !== null) return { ...block, minutes };
  const next: { minutes?: number } = { ...block };
  delete next.minutes;
  return next as B;
}

// ---------------------------------------------------------------------------
// A reading
// ---------------------------------------------------------------------------

/** A reading of a new kind: only a notebook keeps what it needs to run, so any other kind keeps none. */
export function withSourceKind(block: SourceBlock, kind: SourceKind): SourceBlock {
  return { ...block, kind, compute: kind === "notebook" ? block.compute : "" };
}

/** The reading as the week stores it, by its id, or null for a reading not stored yet. */
export function storedSourceOf(stored: readonly WeekBlock[], id: string): SourceBlock | null {
  const block = blockById(stored, id);
  return block?.type === "source" ? block : null;
}

/**
 * The address the reading panel's "Open it" link opens, from the link as
 * typed, or null for no link. An address typed into a field is drawn as a
 * link only under a scheme the code writes itself: the typed link must first
 * be a source's address (`safeSourceUrl`: a whole `https:` address with a
 * host and no user or password), is then parsed once more, and the link is
 * built from the constant "https://" and the parsed host, path, query and
 * fragment. Nothing typed can choose what kind of address the link is, and
 * it opens the same place as the address typed.
 */
export function openItHref(typed: string): string | null {
  const safe = safeSourceUrl(typed.trim());
  if (safe === null) return null;
  let url: URL;
  try {
    url = new URL(safe);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.host) return null;
  return "https://" + url.host + url.pathname + url.search + url.hash;
}

/** Whether a link as typed is another address from the one stored, read as the Save reads it. */
export function linkDiffers(storedUrl: string, typed: string): boolean {
  return storedUrl !== (safeSourceUrl(typed.trim()) ?? "");
}

/**
 * What a link typed into a reading's form does:
 *  - `keep`: the store takes the link as typed, with what the Save is told
 *    about the reading (`changesChoice`: `reading` replaces any choice; null
 *    takes it back). A reading not stored yet, or a link typed back to the
 *    stored one, needs no choice; one already answered keeps its answer; one
 *    nobody had ticked when the page opened is sent with NO choice, and the
 *    Save decides: the same reading when nobody has ticked, rated or written
 *    a note on it by then, and the question when anybody has.
 *  - `ask`: people had ticked it when the page opened and nobody has said
 *    which it is: the new link is held by the form, and not kept, until one
 *    is chosen.
 */
export type LinkStep = { kind: "keep"; url: string; reading: ReadingChoice | null; changesChoice: boolean } | { kind: "ask"; pending: string };

export function readingLinkStep(storedUrl: string | null, typed: string, ticks: number, choice: ReadingChoice | null): LinkStep {
  if (storedUrl === null) return { kind: "keep", url: typed, reading: null, changesChoice: false };
  if (!linkDiffers(storedUrl, typed)) return { kind: "keep", url: typed, reading: null, changesChoice: true };
  if (choice !== null) return { kind: "keep", url: typed, reading: choice, changesChoice: true };
  if (ticks === 0) return { kind: "keep", url: typed, reading: null, changesChoice: false };
  return { kind: "ask", pending: typed };
}

// ---------------------------------------------------------------------------
// A reflection
// ---------------------------------------------------------------------------

/**
 * A reflection with one question or two. Two to one takes the second out
 * (the Save asks first when anybody wrote there); one to two brings back the
 * second question as stored, its words and its id, when the reflection as
 * stored had one (`stored`), and otherwise adds an empty question with a new
 * id. The first is untouched either way.
 */
export function withQuestionCount(
  block: ReflectionBlock,
  count: 1 | 2,
  stored: ReflectionBlock | null = null,
  mint: () => string = () => newWeekItemId(ID_PREFIX.prompt),
): ReflectionBlock {
  if (count === 1) return block.prompts.length <= 1 ? block : { ...block, prompts: block.prompts.slice(0, 1) };
  if (block.prompts.length >= 2) return block;
  const kept = stored?.prompts[1];
  const back = kept && !block.prompts.some((prompt) => prompt.id === kept.id) ? { ...kept } : { id: mint(), text: "" };
  return { ...block, prompts: [...block.prompts, back] };
}

/** The reflection as the week stores it, by its id, or null for one not stored yet. */
export function storedReflectionOf(stored: readonly WeekBlock[], id: string): ReflectionBlock | null {
  const block = blockById(stored, id);
  return block?.type === "reflection" ? block : null;
}

/** A reflection with one question's words changed, where it stands. */
export function withQuestionText(block: ReflectionBlock, promptId: string, text: string): ReflectionBlock {
  return { ...block, prompts: block.prompts.map((prompt) => (prompt.id === promptId ? { ...prompt, text } : prompt)) };
}

/** Whether a line of words is near its limit: said before it is reached, never as an error after. */
export function nearLimit(text: string, max: number): boolean {
  return text.length >= Math.floor(max * 0.9);
}
