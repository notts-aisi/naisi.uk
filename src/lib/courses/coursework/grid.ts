import { isHandedInKind, readingOf, readingStateOf, weekCountsOf, type AskFacts, type PieceKind, type ReadingFacts, type WeekCounts, type WeekWord } from "./pieceState";
import { groupSentWords, groupToReadWords } from "./gridWords";

/**
 * AN INTAKE'S COURSEWORK GRID, AS RULES: which week is on the reading list,
 * what a group's row says for a week, what each filter keeps, who "Start
 * reading" opens at, and the addresses of the filters. Pure, with no reads
 * and no clock of its own; every word of a piece's state comes from
 * `./pieceState.ts` (`weekCellOf`, `weekCountsOf`), never from here. Read by
 * `./gridLoad.ts`, for the Coursework tab of an intake and its Home.
 */

/** What the grid shows, one at a time. */
export const GRID_SHOWS = ["everybody", "to-read", "late", "changed", "asked-again"] as const;
export type GridShow = (typeof GRID_SHOWS)[number];

/** The section of people in no group yet, in the address and as a section's key. */
export const NO_GROUP = "none";

/** The group shown ("all", a live group's id, or `NO_GROUP`) and what is shown of it. */
export type GridFilter = { group: string; show: GridShow };

/** The filter the address asks for: `?show=to-read`, `?group=<id>`; anything else is everybody, every group. */
export function readGridFilter(query: { group?: unknown; show?: unknown }, groupIds: readonly string[]): GridFilter {
  const group = typeof query.group === "string" && (query.group === NO_GROUP || groupIds.includes(query.group)) ? query.group : "all";
  const show = typeof query.show === "string" && query.show !== "everybody" && (GRID_SHOWS as readonly string[]).includes(query.show) ? (query.show as GridShow) : "everybody";
  return { group, show };
}

/** The tab's address with a filter and, when one was chosen, a week (`?week=3`, the phone's one week). */
export function gridHref(base: string, filter: GridFilter, week: number | null): string {
  const params = new URLSearchParams();
  if (filter.show !== "everybody") params.set("show", filter.show);
  if (filter.group !== "all") params.set("group", filter.group);
  if (week !== null) params.set("week", String(week));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/** Whether a show keeps a person, from their week's word on the reading list (null: nothing there to read, or not theirs to read). */
export function showKeeps(show: GridShow, word: WeekWord | null): boolean {
  if (show === "everybody") return true;
  if (word === null) return false;
  if (show === "to-read") return readingOf(word) === "to-read";
  return word === show;
}

/**
 * THE READING LIST'S WEEK: the newest week whose last session, across every
 * live group's own calendar, has ended by now; null before any has.
 * `lastSessionEndsAt` is that end, or null for a week no group has a dated
 * session in.
 */
export function readingListWeekOf(weeks: readonly number[], lastSessionEndsAt: (weekNumber: number) => Date | null, now: Date): number | null {
  let found: number | null = null;
  for (const weekNumber of weeks) {
    const ends = lastSessionEndsAt(weekNumber);
    if (ends && ends.getTime() <= now.getTime() && (found === null || weekNumber > found)) found = weekNumber;
  }
  return found;
}

/** The next week to join the list: the first after it (or the first of all) that has begun for any group; null for none. */
export function stillBeingWrittenOf(weeks: readonly number[], readingWeek: number | null, begun: (weekNumber: number) => boolean): number | null {
  const after = [...weeks].sort((a, b) => a - b).filter((weekNumber) => weekNumber > (readingWeek ?? 0));
  return after.find(begun) ?? null;
}

/** People handed something in: the words of a week with a piece in (`readingOf` says read or to read). */
export function sentCount(words: readonly (WeekWord | null)[]): number {
  return weekCountsOf(words).of;
}

/**
 * A GROUP'S ROW FOR ONE WEEK, counting its participants without the
 * facilitator: "{n} to read" for a week on the reading list or before it with
 * something to read; "{n} of {m} sent, all read" once everything in is read;
 * "{n} of {m} sent" otherwise (a week still being written always says this).
 * Null for a week nobody in the group has begun and nothing is in.
 */
export function groupCellWords(words: readonly (WeekWord | null)[], input: { onTheList: boolean; begun: boolean }): string | null {
  const asked = words.filter((word) => word !== null).length;
  const counts: WeekCounts = weekCountsOf(words);
  if (asked === 0 || (!input.begun && counts.of === 0)) return null;
  if (input.onTheList && counts.toRead > 0) return groupToReadWords(counts.toRead);
  return groupSentWords(counts.of, asked, input.onTheList && counts.of > 0 && counts.toRead === 0);
}

/** One person to read on the reading list's week, for "Start reading". */
export type ToReadPerson = { uid: string; name: string; newVersion: boolean; since: Date | null };

/**
 * EVERYBODY TO READ, IN ORDER: a new version first, then whoever has waited
 * longest, then by name. The one order the grid's "Start reading" and the
 * reading view's list of who is left both take, so the two never disagree.
 */
export function toReadOrder<T extends ToReadPerson>(people: readonly T[]): T[] {
  return [...people].sort(
    (a, b) =>
      Number(b.newVersion) - Number(a.newVersion) ||
      (a.since?.getTime() ?? Number.POSITIVE_INFINITY) - (b.since?.getTime() ?? Number.POSITIVE_INFINITY) ||
      a.name.localeCompare(b.name, "en-GB", { sensitivity: "base" }) ||
      a.uid.localeCompare(b.uid),
  );
}

/** WHO "START READING" OPENS AT: the first of `toReadOrder`; null with nobody to read. */
export function firstToRead(people: readonly ToReadPerson[]): string | null {
  return toReadOrder(people)[0]?.uid ?? null;
}

/** One piece of a week, as `pieceFactsOf` builds it, as far as waiting goes. */
export type WaitingPiece = { kind: PieceKind; version: string | null; piece: ReadingFacts; ask: AskFacts };

/**
 * HOW LONG A PERSON'S WEEK HAS WAITED: the oldest version of the pieces
 * handed in that are still to read; null with none.
 */
export function waitingSince(pieces: readonly WaitingPiece[]): Date | null {
  const waiting = pieces
    .filter((piece) => piece.version !== null && isHandedInKind(piece.kind) && readingOf(readingStateOf(piece.piece, piece.ask)) === "to-read")
    .map((piece) => Date.parse(piece.version as string));
  return waiting.length > 0 ? new Date(Math.min(...waiting)) : null;
}
