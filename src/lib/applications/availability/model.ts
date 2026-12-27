import {
  AVAILABILITY_DAYS,
  DEFAULT_AVAILABILITY_GRID,
  decodeMask,
  emptyMask,
  encodeMask,
  normalizeAvailabilityMask,
  slotCountFor,
  type AvailabilityGrid,
  type AvailabilityMask,
} from "@/lib/admissions/availability";
import { own } from "@/lib/applications/keys";
import { campusAnswerOf, withCampusAnswer, type CampusList, type MainCampus } from "@/lib/courses/campus";
import { addDaysToKey, daysBetween, isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";

/**
 * A PERSON'S USUAL WEEK, AND WHAT CHANGES WEEK BY WEEK (`availability/{uid}`).
 *
 * Pure: no server import, so a client component can take the helpers and the
 * staff reader in `../handover/paintedWeek.ts` can read a record.
 *
 * ## The shape
 *
 *  - `grid`: the geometry every mask below was painted on. Always
 *    `DEFAULT_AVAILABILITY_GRID` (seven days, 09:00 to 21:00, quarter hours).
 *  - `usualWeek`: the week as painted on the application, an
 *    `AvailabilityMask` in the existing encoding.
 *  - `weeks`: keyed by the MONDAY of a week as a London civil date. An entry
 *    holds ONLY its differences from the usual week (`added`: marked free
 *    that week and not in the usual week; `removed`: in the usual week and
 *    not free that week), each as a mask's `days`, and `confirmedAt`, when the
 *    person said "This week is right" (null otherwise).
 *  - `mainCampus`: the person's main campus, one of the three real campuses
 *    (`MAIN_CAMPUSES` in `src/lib/courses/campus.ts`, never Online), or null
 *    while they have not said. A record saved before the question existed has
 *    none and reads as not said. Written only by the person, with their week:
 *    every save on When you're free carries it, and the application's time
 *    step saves it apart from the week, with the two lists below. It is read
 *    apart from the grid, so a week that cannot be read never hides a campus
 *    that can.
 *  - `weekdayCampuses`: the campuses they can ALSO get to on weekdays (never
 *    the main one), and `weekendCampuses`: the campuses they can get to at
 *    weekends (any of the three). Each is null while NOT SAID, or a list,
 *    which may be empty ("nowhere else"). A record saved before the questions
 *    existed, or by anything that does not ask them, has none and reads not
 *    said. Saved with the main campus, as ticked when the person saves or
 *    sends; a save that does not carry a list leaves it as it was. A new main
 *    campus leaves the weekday list; the weekend list stays as said. Read,
 *    like the main campus, apart from the grid, each value through
 *    `campusListOf` (`src/lib/courses/campus.ts`): anything that is not one
 *    of the three is dropped.
 *
 *  - `usualConfirmedAt` and `usualConfirmedReading`: "Yes, this is right" for
 *    the USUAL week, said on the confirm step a place leads to: when (an
 *    instant), and the usual week as it read at that moment (its seven days,
 *    joined). Both absent until then, and a record saved before the step
 *    existed has neither, so it reads as not confirmed. Written only by the
 *    person, with the week and the campuses, in one write (`withUsualRight`).
 *    Read only through `usualMarkOf` and `usualConfirmedSince`, never as two
 *    fields by hand.
 *
 * Changing the usual week leaves every stored week's differences as they
 * are: a difference is a difference from whatever the usual week then is.
 *
 * ## Fails closed
 *
 * A stored value that cannot be read gives an EMPTY week, never a full one:
 * a record that is not an object, or whose grid is not the default, reads as
 * no record's worth of time; a usual week that cannot be read is empty; a
 * stored week that cannot be read is an empty week (everything removed),
 * not the usual week, because the usual week may be the fuller of the two.
 *
 * ## A mark that is no longer true does not count
 *
 * "This week is right" stamps `confirmedAt` AND `confirmedReading`: the week
 * as it read at that moment (its seven days, joined). A mark counts only
 * while the week still reads that way. So when the usual week changes, every
 * week whose reading changes with it loses its mark, and a week that reads
 * exactly the same keeps it, with no write to those weeks at all. Both
 * writers of the usual week get this for free: `saveUsualWeek` is a
 * merge-write with no read by design, and it is the reader that compares.
 * A week's days are twelve hex characters a day (48 quarter hours), 84 in
 * all. The usual week's own mark works the same way: it counts only while
 * the usual week still reads as it did at the press, so any later change to
 * the usual week, by any writer, lapses it with no write to the mark.
 *
 * ## Limits
 *
 * At most `MAX_WEEK_ENTRIES` week entries; a write prunes the weeks that
 * ended more than `PRUNE_AFTER_DAYS` days ago, and then the oldest entries
 * beyond the cap. A person can change a week up to `WEEKS_AHEAD` weeks ahead.
 */

export const AVAILABILITY_GRID: AvailabilityGrid = DEFAULT_AVAILABILITY_GRID;
export const MAX_WEEK_ENTRIES = 26;
/** A week that ended this many days ago or more is dropped by the next write. */
export const PRUNE_AFTER_DAYS = 28;
/** How many weeks after the current one a person can change. */
export const WEEKS_AHEAD = 12;

export type WeekChange = {
  /** Days free this week that the usual week does not have: seven hex strings. */
  added: string[];
  /** Days in the usual week that are not free this week: seven hex strings. */
  removed: string[];
  /** When they said "This week is right" (an instant, ISO), or null. */
  confirmedAt: string | null;
  /** The week as it read when it was marked right: its seven days joined. The mark counts only while this is still how the week reads. */
  confirmedReading: string | null;
};

export type AvailabilityRecord = {
  grid: AvailabilityGrid;
  usualWeek: AvailabilityMask;
  /** Keyed by a Monday, `YYYY-MM-DD`. */
  weeks: Record<string, WeekChange>;
  /** One of the three real campuses, or null while the person has not said. */
  mainCampus: MainCampus | null;
  /** Where else they can get to on weekdays (never the main campus), or null while not said. */
  weekdayCampuses: CampusList;
  /** Where they can get to at weekends, or null while not said. */
  weekendCampuses: CampusList;
  /** When they said "Yes, this is right" of the usual week (an instant, ISO), or null. Read through `usualMarkOf`. */
  usualConfirmedAt: string | null;
  /** The usual week as it read at that press: its seven days joined. The mark counts only while it still reads so. */
  usualConfirmedReading: string | null;
  updatedAt: string | null;
};

/** What a record says of one week. */
export type WeekReading = {
  /** The week as it stands: the usual week with this week's differences applied. */
  mask: AvailabilityMask;
  /** Whether this week has any difference from the usual week. */
  changed: boolean;
  /** When it was marked right, or null: also null when it was marked and has since changed (`markLost`). */
  confirmedAt: string | null;
  /** It was marked right, and no longer reads as it did then (the usual week changed under it). */
  markLost: boolean;
};

export type Columns = boolean[][];

export function emptyRecord(): AvailabilityRecord {
  return {
    grid: { ...AVAILABILITY_GRID },
    usualWeek: emptyMask(AVAILABILITY_GRID),
    weeks: {},
    mainCampus: null,
    weekdayCampuses: null,
    weekendCampuses: null,
    usualConfirmedAt: null,
    usualConfirmedReading: null,
    updatedAt: null,
  };
}

// ---------------------------------------------------------------------------
// Weeks
// ---------------------------------------------------------------------------

/** Whether a key is a real civil date that falls on a Monday. */
export function isMonday(key: unknown): key is string {
  if (typeof key !== "string" || !isValidDateKey(key)) return false;
  return new Date(`${key}T12:00:00Z`).getUTCDay() === 1;
}

/** The Monday of the London week an instant falls in. */
export function mondayOfInstant(now: Date): string {
  const today = londonDateKey(now);
  const day = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDaysToKey(today, -((day + 6) % 7));
}

/**
 * Whether a week may be read or changed now: a Monday, not in a week that has
 * ended, and not more than `WEEKS_AHEAD` weeks after the current one.
 */
export function isChangeableWeek(key: unknown, now: Date): key is string {
  if (!isMonday(key)) return false;
  const gap = daysBetween(mondayOfInstant(now), key);
  return gap >= 0 && gap <= WEEKS_AHEAD * 7;
}

/** The Mondays a person can pick, the current week first. */
export function changeableWeeks(now: Date): string[] {
  const first = mondayOfInstant(now);
  const out: string[] = [];
  for (let i = 0; i <= WEEKS_AHEAD; i += 1) out.push(addDaysToKey(first, i * 7));
  return out;
}

// ---------------------------------------------------------------------------
// Masks as columns
// ---------------------------------------------------------------------------

function columnsOf(days: unknown): Columns {
  return decodeMask(days, AVAILABILITY_GRID);
}

function daysOf(columns: Columns): string[] {
  return encodeMask(columns, AVAILABILITY_GRID);
}

function maskOf(columns: Columns): AvailabilityMask {
  return { ...AVAILABILITY_GRID, days: daysOf(columns) };
}

function fullColumns(): Columns {
  const count = slotCountFor(AVAILABILITY_GRID);
  return Array.from({ length: AVAILABILITY_DAYS }, () => new Array<boolean>(count).fill(true));
}

/** Seven hex strings read as a week of this grid, or null when they are not exactly that. */
export function readDays(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length !== AVAILABILITY_DAYS) return null;
  if (!raw.every((day) => typeof day === "string")) return null;
  const normal = daysOf(columnsOf(raw));
  return normal.every((day, i) => day === (raw[i] as string)) ? normal : null;
}

/** The differences between a usual week and a week as painted. */
export function differencesOf(usual: Columns, painted: Columns): { added: Columns; removed: Columns } {
  const added = usual.map((column, d) => column.map((on, s) => !on && painted[d]?.[s] === true));
  const removed = usual.map((column, d) => column.map((on, s) => on && painted[d]?.[s] !== true));
  return { added, removed };
}

/** The usual week with differences applied. */
export function applyDifferences(usual: Columns, change: Pick<WeekChange, "added" | "removed">): Columns {
  const added = columnsOf(change.added);
  const removed = columnsOf(change.removed);
  return usual.map((column, d) => column.map((on, s) => (on && !removed[d][s]) || added[d][s]));
}

function hasAny(days: string[]): boolean {
  return days.some((day) => /[1-9a-f]/i.test(day));
}

export function isUnchanged(change: Pick<WeekChange, "added" | "removed">): boolean {
  return !hasAny(change.added) && !hasAny(change.removed);
}

// ---------------------------------------------------------------------------
// Reading what is stored
// ---------------------------------------------------------------------------

function instantOf(v: unknown): string | null {
  const date =
    v instanceof Date
      ? v
      : typeof v === "string"
        ? new Date(v)
        : v && typeof v === "object" && typeof (v as { toDate?: unknown }).toDate === "function"
          ? (v as { toDate: () => Date }).toDate()
          : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

function sameGrid(raw: unknown): boolean {
  const g = (raw ?? {}) as Partial<AvailabilityGrid>;
  return (
    g.version === AVAILABILITY_GRID.version &&
    g.startMinute === AVAILABILITY_GRID.startMinute &&
    g.endMinute === AVAILABILITY_GRID.endMinute &&
    g.slotMinutes === AVAILABILITY_GRID.slotMinutes
  );
}

/** A week entry that cannot be read: an empty week, which is every usual-week slot removed and none added. */
function unreadableWeek(): WeekChange {
  return { added: daysOf(columnsOf([])), removed: daysOf(fullColumns()), confirmedAt: null, confirmedReading: null };
}

const READING = /^[0-9a-f]{84}$/;

/** Whether two weeks' days claim the same slot, one as added and one as removed. */
function overlaps(a: string[], b: string[]): boolean {
  const x = columnsOf(a);
  const y = columnsOf(b);
  return x.some((column, d) => column.some((on, s) => on && y[d][s]));
}

function normaliseWeek(raw: unknown): WeekChange {
  if (!raw || typeof raw !== "object") return unreadableWeek();
  const data = raw as Record<string, unknown>;
  const added = readDays(data.added);
  const removed = readDays(data.removed);
  // A slot that is both added and removed says two things at once: unreadable.
  if (!added || !removed || overlaps(added, removed)) return unreadableWeek();
  const reading = typeof data.confirmedReading === "string" && READING.test(data.confirmedReading) ? data.confirmedReading : null;
  const confirmedAt = reading ? instantOf(data.confirmedAt) : null;
  return { added, removed, confirmedAt, confirmedReading: confirmedAt ? reading : null };
}

/**
 * A stored `availability/{uid}` document as a record. Anything that cannot be
 * read gives an empty week (see the top of this file), and the record is
 * never wider than the limits.
 */
export function normaliseAvailability(raw: unknown): AvailabilityRecord {
  if (!raw || typeof raw !== "object") return emptyRecord();
  const data = raw as Record<string, unknown>;
  // The campuses are facts of their own: read whatever the week reads as.
  const campuses = campusAnswerOf(data);
  // Masks on a geometry nobody here wrote cannot be decoded as this one.
  if (!sameGrid(data.grid)) return { ...emptyRecord(), ...campuses };
  const usual = data.usualWeek && typeof data.usualWeek === "object" ? normalizeAvailabilityMask(data.usualWeek, AVAILABILITY_GRID) : emptyMask(AVAILABILITY_GRID);
  const usualWeek = sameGrid(usual) ? usual : emptyMask(AVAILABILITY_GRID);
  const weeks: Record<string, WeekChange> = {};
  const stored = data.weeks && typeof data.weeks === "object" && !Array.isArray(data.weeks) ? (data.weeks as Record<string, unknown>) : {};
  for (const key of Object.keys(stored).filter(isMonday).sort().slice(-MAX_WEEK_ENTRIES)) {
    weeks[key] = normaliseWeek(own(stored, key));
  }
  // The usual week's mark: a reading of the right shape with a readable instant, or no mark at all.
  const usualReading =
    typeof data.usualConfirmedReading === "string" && READING.test(data.usualConfirmedReading) ? data.usualConfirmedReading : null;
  const usualConfirmedAt = usualReading ? instantOf(data.usualConfirmedAt) : null;
  return {
    grid: { ...AVAILABILITY_GRID },
    usualWeek,
    weeks,
    ...campuses,
    usualConfirmedAt,
    usualConfirmedReading: usualConfirmedAt ? usualReading : null,
    updatedAt: instantOf(data.updatedAt),
  };
}

// ---------------------------------------------------------------------------
// The usual week's own mark
// ---------------------------------------------------------------------------

/**
 * What a record says of its usual week's "Yes, this is right": `confirmedAt`,
 * when it was said, while the usual week still reads exactly as it did then
 * (null otherwise), and `lost`, said once and no longer true because the
 * usual week has changed since. The one reader of the two stored fields.
 */
export type UsualMark = { confirmedAt: string | null; lost: boolean };

export function usualMarkOf(record: AvailabilityRecord): UsualMark {
  if (record.usualConfirmedAt === null || record.usualConfirmedReading === null) return { confirmedAt: null, lost: false };
  const stands = record.usualConfirmedReading === record.usualWeek.days.join("");
  return { confirmedAt: stands ? record.usualConfirmedAt : null, lost: !stands };
}

/**
 * Whether a week has any time marked at all: some quarter hour of some day
 * free. Seven days of the grid as stored (hex), read as they are.
 */
export function weekHasTime(days: readonly string[]): boolean {
  return days.some((day) => /[1-9a-f]/i.test(day));
}

/**
 * What a person is told while their week has no time marked and "Yes, this is
 * right" waits: beside the held button on their confirm page, and as the
 * route's refusal of a request made by hand. Pure words, so the page and the
 * route say the same.
 */
export const ADD_AN_HOUR_TO_CONFIRM = "Add at least one hour you’re free, then confirm.";

/**
 * WHETHER THE PERSON HAS CONFIRMED THEIR WEEK FOR A PLACE, and when: the
 * instant of the usual week's mark when the mark holds (`usualMarkOf`), was
 * made AFTER the place was given (`givenAt`, the send of the offer or the
 * invitation; null for a place no send is on record for, when any mark that
 * holds counts), both campus lists are said, and the usual week has some time
 * marked (`weekHasTime`: an empty week says nothing to place a person by, so a
 * mark on one is never a confirmation, whoever reads it). Null otherwise. One
 * confirmation can serve two places in a term; one made before a place was
 * given never counts for it. Every reader of "confirmed" asks this, the
 * person's own page and the staff reader alike.
 */
export function usualConfirmedSince(record: AvailabilityRecord, givenAt: Date | string | null): string | null {
  const { confirmedAt } = usualMarkOf(record);
  if (confirmedAt === null || record.weekdayCampuses === null || record.weekendCampuses === null) return null;
  if (!weekHasTime(record.usualWeek.days)) return null;
  if (givenAt === null) return confirmedAt;
  const given = typeof givenAt === "string" ? new Date(givenAt) : givenAt;
  if (Number.isNaN(given.getTime())) return null;
  return new Date(confirmedAt).getTime() > given.getTime() ? confirmedAt : null;
}

// ---------------------------------------------------------------------------
// Reading a week
// ---------------------------------------------------------------------------

/** The week as it stands for a Monday: the usual week with that week's differences applied. */
export function readWeek(record: AvailabilityRecord, monday: string): WeekReading {
  const usual = columnsOf(record.usualWeek.days);
  const entry = isMonday(monday) ? own(record.weeks, monday) : undefined;
  if (!entry) return { mask: maskOf(usual), changed: false, confirmedAt: null, markLost: false };
  const mask = maskOf(applyDifferences(usual, entry));
  const stands = entry.confirmedAt !== null && entry.confirmedReading === mask.days.join("");
  return {
    mask,
    changed: !isUnchanged(entry),
    confirmedAt: stands ? entry.confirmedAt : null,
    markLost: entry.confirmedAt !== null && !stands,
  };
}

// ---------------------------------------------------------------------------
// Changing a record. Each returns a new record and never edits the one it is given.
// ---------------------------------------------------------------------------

/**
 * Drops weeks that ended more than `PRUNE_AFTER_DAYS` days ago, then the
 * oldest entries beyond the cap. A save never fails for want of room: the
 * routes only allow the current week and the twelve after it, so the cap is
 * met only by a record written some other way, and the oldest entry goes.
 */
export function prune(record: AvailabilityRecord, now: Date, keep?: string): AvailabilityRecord {
  const today = londonDateKey(now);
  const room = MAX_WEEK_ENTRIES - (keep !== undefined && own(record.weeks, keep) ? 1 : 0);
  const kept = Object.keys(record.weeks)
    .filter((key) => key !== keep)
    // Kept until it is MORE than `PRUNE_AFTER_DAYS` days past its end.
    .filter((key) => daysBetween(addDaysToKey(key, 7), today) <= PRUNE_AFTER_DAYS)
    .sort()
    .slice(-room);
  const weeks: Record<string, WeekChange> = {};
  for (const key of kept) weeks[key] = own(record.weeks, key) as WeekChange;
  // The week being written is never the one that goes.
  if (keep !== undefined && own(record.weeks, keep)) weeks[keep] = own(record.weeks, keep) as WeekChange;
  return { ...record, weeks };
}

/** Writes the usual week. Every stored week's differences stay as they are. */
export function withUsualWeek(record: AvailabilityRecord, days: string[], now: Date): AvailabilityRecord {
  return prune({ ...record, usualWeek: { ...AVAILABILITY_GRID, days: [...days] }, updatedAt: now.toISOString() }, now);
}

/**
 * Writes one week as painted: only its differences from the usual week are
 * kept. A week painted back to the usual week keeps none. A change to the
 * week's differences clears its "right" mark; painting what was already
 * stored leaves it.
 */
export function withWeek(record: AvailabilityRecord, monday: string, days: string[], now: Date): AvailabilityRecord {
  const usual = columnsOf(record.usualWeek.days);
  const diff = differencesOf(usual, columnsOf(days));
  const next = { added: daysOf(diff.added), removed: daysOf(diff.removed) };
  const before = own(record.weeks, monday);
  const reading = days.join("");
  // The mark stays only when the week is painted exactly as it read when it was marked.
  const stands = before?.confirmedAt != null && before.confirmedReading === reading;
  const weeks = { ...record.weeks };
  if (isUnchanged(next) && !stands) delete weeks[monday];
  else weeks[monday] = { ...next, confirmedAt: stands ? before!.confirmedAt : null, confirmedReading: stands ? reading : null };
  return prune({ ...record, weeks, updatedAt: now.toISOString() }, now, monday);
}

/** Stamps "This week is right" on a week, as it stands. */
export function withWeekRight(record: AvailabilityRecord, monday: string, now: Date): AvailabilityRecord {
  const reading = readWeek(record, monday).mask.days;
  const before = own(record.weeks, monday) ?? { added: daysOf(columnsOf([])), removed: daysOf(columnsOf([])) };
  const entry: WeekChange = {
    added: before.added,
    removed: before.removed,
    confirmedAt: now.toISOString(),
    confirmedReading: reading.join(""),
  };
  return prune({ ...record, weeks: { ...record.weeks, [monday]: entry }, updatedAt: now.toISOString() }, now, monday);
}

/**
 * Stamps "Yes, this is right" on the usual week, as it stands in `record`:
 * the instant, and the week's seven days joined. Every week stays as it is.
 */
export function withUsualRight(record: AvailabilityRecord, now: Date): AvailabilityRecord {
  return {
    ...record,
    usualConfirmedAt: now.toISOString(),
    usualConfirmedReading: record.usualWeek.days.join(""),
    updatedAt: now.toISOString(),
  };
}

/**
 * What a save carries about campuses: the main campus, and each list as the
 * person ticked it when they saved, or null when the save does not carry it.
 */
export type CampusSave = { mainCampus: MainCampus; weekdayCampuses: CampusList; weekendCampuses: CampusList };

/**
 * Writes the campuses, as the person gave them (`withCampusAnswer`): the main
 * campus, each list the save carries, a list it does not carry as it was, and
 * the main campus out of the weekday list. Every week stays as it is.
 */
export function withCampuses(record: AvailabilityRecord, save: CampusSave, now: Date): AvailabilityRecord {
  return { ...record, ...withCampusAnswer(record, save), updatedAt: now.toISOString() };
}

/**
 * What a stored record is written as: plain fields, no undefined. The usual
 * week's mark is written only while there is one, so a record that never had
 * one is stored exactly as it was before the mark existed.
 */
export function storedForm(record: AvailabilityRecord): Record<string, unknown> {
  const mark =
    record.usualConfirmedAt !== null && record.usualConfirmedReading !== null
      ? { usualConfirmedAt: record.usualConfirmedAt, usualConfirmedReading: record.usualConfirmedReading }
      : {};
  return {
    grid: { ...record.grid },
    usualWeek: { ...record.usualWeek, days: [...record.usualWeek.days] },
    weeks: Object.fromEntries(
      Object.entries(record.weeks).map(([key, week]) => [
        key,
        { added: [...week.added], removed: [...week.removed], confirmedAt: week.confirmedAt, confirmedReading: week.confirmedReading },
      ]),
    ),
    mainCampus: record.mainCampus,
    weekdayCampuses: record.weekdayCampuses === null ? null : [...record.weekdayCampuses],
    weekendCampuses: record.weekendCampuses === null ? null : [...record.weekendCampuses],
    ...mark,
    updatedAt: record.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// What a route sends and a page draws
// ---------------------------------------------------------------------------

/** One changeable week as a person sees it. */
export type WeekView = { week: string; days: string[]; changed: boolean; confirmedAt: string | null };

/** The person's own record as the page and the routes carry it: fields, never the stored document. */
export type AvailabilityView = {
  usual: string[];
  weeks: WeekView[];
  /** How many of those weeks were marked right and have since changed under the mark. */
  lostMarks: number;
  /** Whether the person has a record at all (the usual week comes from an application, or from here). */
  hasRecord: boolean;
  /** Their main campus, or null while they have not said. */
  mainCampus: MainCampus | null;
  /** Where else they can get to on weekdays, or null while not said. */
  weekdayCampuses: CampusList;
  /** Where they can get to at weekends, or null while not said. */
  weekendCampuses: CampusList;
};

export function viewOf(record: AvailabilityRecord, now: Date, hasRecord = true): AvailabilityView {
  let lostMarks = 0;
  const weeks = changeableWeeks(now).map((week) => {
    const reading = readWeek(record, week);
    if (reading.markLost) lostMarks += 1;
    return { week, days: reading.mask.days, changed: reading.changed, confirmedAt: reading.confirmedAt };
  });
  return {
    usual: [...record.usualWeek.days],
    weeks,
    lostMarks,
    hasRecord,
    mainCampus: record.mainCampus,
    weekdayCampuses: record.weekdayCampuses === null ? null : [...record.weekdayCampuses],
    weekendCampuses: record.weekendCampuses === null ? null : [...record.weekendCampuses],
  };
}
