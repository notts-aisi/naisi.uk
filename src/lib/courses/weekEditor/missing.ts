import { blockMinutes, takesTime, type WeekBlock } from "../weekBlocks/model";
import { wholeMinutesOf } from "../weekBlocks/sections";
import { NOT_READY } from "../weekReady";
import { blockById, kindOf, railOf } from "./outline";
import { READY_WORDS } from "./words/ready";

/**
 * WHAT A WEEK STILL LACKS BEFORE IT CAN BE MARKED READY: the one list, which
 * the panel at rest ("Before it can be ready"), the top bar's "Mark as ready"
 * and "See it as"'s "Still missing" all read, and nothing else works out.
 *
 * Built on the rail's rows (`railOf`), in the rail's order, so what the panel
 * lists is what the rail marks:
 *  - a written answer with no question (the rail's "No question yet");
 *  - a section with no minutes (the rail's "No minutes yet"), and a section
 *    with a block that takes time and has no minutes, though others in it
 *    have some (the rail then shows the sum so far): a section's time is
 *    written down only when every such block carries its own
 *    (`wholeMinutesOf`), so it is missing until then.
 *
 * Each thing names the block "Go to it" chooses: the written answer, the
 * first block of the section with no minutes, or the section itself when it
 * has no block that takes time.
 *
 * Pure: no reads, no clock.
 */

export type MissingThing = { blockId: string; words: string };

/** Everything the week as typed still lacks, in the rail's order; none for a week that lacks nothing. */
export function missingOf(blocks: readonly WeekBlock[]): MissingThing[] {
  const out: MissingThing[] = [];
  let section: number | null = null;
  for (const row of railOf(blocks)) {
    if (row.kind === "section") {
      section = row.number;
      const part = blockById(blocks, row.blockId);
      if (!part || part.type !== "part" || wholeMinutesOf(part) !== null) continue;
      const without = part.blocks.find((child) => takesTime(child) && blockMinutes(child) === null) ?? null;
      const words = row.minutes === null || !without ? READY_WORDS.sectionNoMinutes(row.number) : READY_WORDS.sectionBlockNoMinutes(row.number, kindOf(without.type));
      out.push({ blockId: without?.id ?? part.id, words });
      continue;
    }
    if (row.kind !== "block") continue;
    if (!row.inSection) section = null;
    if (row.missing === null) continue;
    out.push({ blockId: row.blockId, words: section !== null ? READY_WORDS.sectionNoQuestion(section) : READY_WORDS.noQuestion });
  }
  return out;
}

/** What the top bar's Ready press says and whether it can be pressed, and the one line saying why not. */
export type ReadyPress = { label: string; on: boolean; why: string | null; ready: boolean };

/**
 * "Mark as ready" or "Not ready". Marking is off while anything is missing,
 * and while anything typed is not saved (it marks the week as stored); each
 * with one line saying why. Taking Ready back is never held up by either.
 * Both are off while the page reads only (somebody else holds the week, or a
 * Save is on its way) and while a press is on its way.
 */
export function readyPressOf(input: { ready: boolean; missing: readonly MissingThing[]; unsaved: boolean; readOnly: boolean; busy: boolean }): ReadyPress {
  const { ready, missing, unsaved, readOnly, busy } = input;
  if (ready) return { label: NOT_READY, on: !readOnly && !busy, why: null, ready };
  const why = missing.length > 0 ? READY_WORDS.addWhatIsMissing : unsaved ? READY_WORDS.saveFirst : null;
  return { label: READY_WORDS.markAsReady, on: why === null && !readOnly && !busy, why, ready };
}
