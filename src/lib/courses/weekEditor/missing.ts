import { blockMinutes, takesTime, type WeekBlock } from "../weekBlocks/model";
import { wholeMinutesOf } from "../weekBlocks/sections";
import { MISSING_SHORT } from "../weeksTab/outlineWords";
import { NOT_READY } from "../weekReady";
import { blockById, railOf } from "./outline";
import { READY_WORDS, type TimedKind } from "./words/ready";

/**
 * WHAT A WEEK STILL LACKS BEFORE IT CAN BE MARKED READY: the one list, which
 * the panel at rest ("Before it can be ready") and the top bar's "Mark as
 * ready" both read, and nothing else works out.
 *
 * Built on the rail's rows (`railOf`), in the rail's order:
 *  - a written answer with no question (the rail's "No question yet");
 *  - ONLY A BLOCK THAT TAKES TIME NEEDS MINUTES: a section with blocks that
 *    take time, none of which carries minutes ("Section N has no minutes"),
 *    and a section where one such block has none though others have some
 *    ("Section N has a reading with no minutes"): a section's time is
 *    written down only when every such block carries its own
 *    (`wholeMinutesOf`). A section with nothing that takes time (words only,
 *    or nothing in it yet) needs no minutes and is not listed, though the
 *    rail still marks it "No minutes yet".
 *
 * Each thing names the block "Go to it" chooses: the written answer, or the
 * first block of the section that takes time and has no minutes. Each also
 * carries its short words ("minutes in section {n}"), built here beside the
 * long ones, for the Weeks tab's outline ("{n} things missing: …").
 *
 * Pure: no reads, no clock.
 */

export type MissingThing = { blockId: string; words: string; short: string };

/** Everything the week as typed still lacks, in the rail's order; none for a week that lacks nothing. */
export function missingOf(blocks: readonly WeekBlock[]): MissingThing[] {
  const out: MissingThing[] = [];
  let section: number | null = null;
  for (const row of railOf(blocks)) {
    if (row.kind === "section") {
      section = row.number;
      const part = blockById(blocks, row.blockId);
      if (!part || part.type !== "part" || wholeMinutesOf(part) !== null) continue;
      const timed = part.blocks.filter((child) => takesTime(child));
      const without = timed.find((child) => blockMinutes(child) === null);
      // Nothing in it takes time: nothing in it needs minutes.
      if (!without) continue;
      const none = timed.every((child) => blockMinutes(child) === null);
      out.push(
        none
          ? { blockId: without.id, words: READY_WORDS.sectionNoMinutes(row.number), short: MISSING_SHORT.sectionNoMinutes(row.number) }
          : {
              blockId: without.id,
              words: READY_WORDS.sectionBlockNoMinutes(row.number, without.type as TimedKind),
              short: MISSING_SHORT.sectionBlockNoMinutes(row.number, without.type as TimedKind),
            },
      );
      continue;
    }
    if (row.kind !== "block") continue;
    if (!row.inSection) section = null;
    if (row.missing === null) continue;
    out.push(
      section !== null
        ? { blockId: row.blockId, words: READY_WORDS.sectionNoQuestion(section), short: MISSING_SHORT.sectionNoQuestion(section) }
        : { blockId: row.blockId, words: READY_WORDS.noQuestion, short: MISSING_SHORT.noQuestion },
    );
  }
  return out;
}

/** What the top bar's Ready press says and whether it can be pressed, and the one line saying why not. */
export type ReadyPress = { label: string; on: boolean; why: string | null; ready: boolean };

/**
 * "Mark as ready" or "Not ready". Marking is off while the week has nothing
 * in it, while anything is missing, and while anything typed is not saved
 * (it marks the week as stored); each with one line saying why. Taking Ready
 * back is never held up by any of them. Both are off while the page reads
 * only (somebody else holds the week, or a Save is on its way) and while a
 * press is on its way.
 */
export function readyPressOf(input: {
  ready: boolean;
  empty: boolean;
  missing: readonly MissingThing[];
  unsaved: boolean;
  readOnly: boolean;
  busy: boolean;
}): ReadyPress {
  const { ready, empty, missing, unsaved, readOnly, busy } = input;
  if (ready) return { label: NOT_READY, on: !readOnly && !busy, why: null, ready };
  const why = empty ? READY_WORDS.addSomething : missing.length > 0 ? READY_WORDS.missingLine(missing.length) : unsaved ? READY_WORDS.saveFirst : null;
  return { label: READY_WORDS.markAsReady, on: why === null && !readOnly && !busy, why, ready };
}

/**
 * How many people, at least, have work in the week as stored: the largest
 * count any one block has (ticked, answered or sent), from the page's counts,
 * which never name anybody. Different blocks may count different people, so
 * this is a floor, never a total.
 */
export function peopleWithWorkOf(counts: Readonly<Record<string, { ticks: number; answers: number; sent: number }>>): number {
  let most = 0;
  for (const each of Object.values(counts)) most = Math.max(most, each.ticks, each.answers, each.sent);
  return most;
}
