import { minuteLabel, minutesFromTimeLocal, type AvailabilityGrid, type SessionSlot } from "@/lib/admissions/availability";
import type { PaintedWeek } from "@/lib/applications/handover/paintedWeek";
import { WEEK_FROM_MONDAY, defaultLength, hasSessionTime, lengthFromGroups, startRows } from "@/lib/applications/handover/times";
import type { ProgrammeKind } from "@/lib/applications/model";
import { MAIN_CAMPUSES, campusOf, type CampusAnswer, type GroupCampus, type MainCampus } from "@/lib/courses/campus";
import { isWeekendDay, placingFit, type PlacingFit } from "@/lib/courses/campusPlacing";
import {
  FEW_TIMES,
  NOWHERE_AT_WEEKENDS,
  NOWHERE_ELSE,
  NO_GROUP_FITS,
  NO_GROUP_POSSIBLE,
  NO_WEEK_ON_FILE,
  ONLY_BEFORE_NOON,
  OTHER_CAMPUSES_NOT_SAID,
  alsoWords,
  bothLines,
  canMakeHoursOf,
  cantMakeFirstHour,
  cantMakeLastHour,
  noDays,
  noneOfGroup,
  notMainAtWeekends,
  onlyDayAfter,
  onlyDays,
} from "./words";

/**
 * WHAT "WHEN PEOPLE ARE FREE" COUNTS, worked out from the placing reader's
 * answer (`./read.ts`) and the run's groups that still meet.
 *
 * Every count asks the one reading of a week (`PaintedWeek.covers`, through
 * `canMake` and `placingFit`), so the grid, a group's count, a person's "Can
 * make" and the warnings cannot disagree with each other or with the board
 * that places people. What comes out is numbers and words: nothing here hands
 * on a week, a marked range or a predicate.
 *
 * ## The counts, for "All" or one campus
 *
 *  - EACH HOUR of the grid, Monday to Sunday: how many are free for the whole
 *    hour. With a campus chosen, split in two: those for whom it is their
 *    main campus and who can get there that kind of day (`main`), and those
 *    who said they can also get there that kind of day (`also`, the "+n");
 *    the campus rules are `placingFit`'s.
 *  - EACH GROUP with a weekly time: how many can make all of it; with a
 *    campus chosen, only the groups that meet there, and who can be placed in
 *    each, split the same way.
 *  - THE BEST TIME WITHOUT A GROUP: of the start times of a session of the
 *    counted length (`startRows`, seven days), those no group overlaps (with a
 *    campus chosen, no group at that campus), the one most people can make
 *    all of. With a campus chosen, "people" are those whose main campus it is
 *    and who can get there that day, ALONE: the "+n" who can also get there
 *    neither choose the time nor are counted in it (they are the placing
 *    board's own line), and a slot none of the main campus's people can make
 *    is never the best time. With "All", whether there is one campus every
 *    one of them can get to that day, asked only of those who have said a
 *    main campus (nothing says the others cannot). Somebody who marked under
 *    four hours in the week is counted but does not choose the time, as on
 *    the times picture: the time is chosen by everybody else's count first.
 *
 * ## About each person
 *
 *  - "CAN MAKE N OF M": the start times in the week (whole hours, seven days)
 *    at which a session of the counted length fits their time, time alone.
 *    Null for somebody with no week to read: never said is not "free at no
 *    time".
 *  - WHERE ELSE THEY CAN GET TO, in words.
 *  - "WORTH KNOWING", the first that holds (the rules in `worthKnowing`).
 *  - "NO GROUP POSSIBLE AT THEIR CAMPUS" (`noGroupPossible`).
 *
 * Pure, with no server import.
 */

export type CampusChoice = "all" | MainCampus;
export const CAMPUS_CHOICES: readonly CampusChoice[] = ["all", ...MAIN_CAMPUSES];

/** Two people are too few to start a group: three is the fewest. */
export const FEWEST_TO_START = 3;

/** Somebody holding a place, as the counts read them. */
export type FreePerson = {
  uid: string;
  name: string;
  status: "coming" | "placed";
  group: { id: string; name: string } | null;
  week: PaintedWeek;
  campuses: CampusAnswer;
  confirmedAt: string | null;
};

/** A group of the run that still meets. */
export type FreeGroup = { id: string; name: string; session: SessionSlot; campus: GroupCampus | null };

/** One hour or one group: how many, and with a campus chosen how many more can also get there. */
export type Count = { main: number; also: number };

/** A group as the grid outlines it: its day, from and to in minutes, and its count. */
export type GroupOutline = Count & { id: string; name: string; weekday: number; start: number; end: number };

export type BestTime = Count & { weekday: number; start: number; minutes: number; notOneCampus: boolean };

export type ChoiceCounts = {
  choice: CampusChoice;
  /** `cells[day][hour]`, the days Monday first (`WEEK_FROM_MONDAY`), the hours `hoursOf(grid)`. */
  cells: Count[][];
  groups: GroupOutline[];
  best: BestTime | null;
};

export type WorthTone = "warn" | "caution" | "quiet";
export type Worth = { text: string; tone: WorthTone };

export type PersonCounts = {
  uid: string;
  /** How many start times their week fits, or null with no week to read. */
  canMake: number | null;
  /** Where else they can get to, in words, and whether that is "not said yet". */
  campusLine: { text: string; notSaid: boolean };
  worth: Worth | null;
  noGroupPossible: boolean;
};

const slot = (weekday: number, start: number, minutes: number): SessionSlot => ({ weekday, startTimeLocal: minuteLabel(start), durationMinutes: minutes });

const placingOf = (person: FreePerson) => ({
  week: person.week,
  mainCampus: person.campuses.mainCampus,
  weekdayCampuses: person.campuses.weekdayCampuses,
  weekendCampuses: person.campuses.weekendCampuses,
});

/** Free for the whole of a slot, by the one reading. */
const covers = (person: FreePerson, session: SessionSlot) => person.week.kind === "given" && person.week.covers(session);

/** Free at the slot and able to get to `campus` on its day: the placing rule itself. */
const fitAt = (person: FreePerson, session: SessionSlot, campus: GroupCampus | null): PlacingFit => placingFit(placingOf(person), { session, campus });

/** Can be placed in a group: free at its time, and nothing says they cannot get to it. */
export const placeable = (fit: PlacingFit) => fit !== "not-free" && fit !== "cannot-get-to";

/** The whole hours of the grid, by their start in minutes past midnight. */
export function hoursOf(grid: AvailabilityGrid): number[] {
  return startRows(grid, 60);
}

/** The length counted: the groups' own, else what a course of its kind usually meets for. */
export function countedLength(groups: readonly FreeGroup[], kind: ProgrammeKind | null): number {
  return defaultLength(lengthFromGroups(groups.map((group) => ({ id: group.id, name: group.name, session: group.session }))), kind);
}

const timed = (groups: readonly FreeGroup[]) => groups.filter((group) => hasSessionTime(group.session));
const startOf = (group: FreeGroup) => minutesFromTimeLocal(group.session.startTimeLocal) ?? 0;
const meetsAt = (group: FreeGroup, choice: CampusChoice) => choice === "all" || campusOf(group.campus) === choice;
const dayOrder = (weekday: number) => WEEK_FROM_MONDAY.indexOf(weekday);

/**
 * WHO COULD COME TO A GROUP AT ONE SLOT AND CAMPUS: of `people`, those who can
 * make all of it and can get there, sorted by how, and those free for all of
 * it who said they cannot get there. Every answer is the placing rule
 * (`placingFit`) read through `placeable`, so this is the grid's count and the
 * board's, person by person:
 *
 *  - `here`: counted in full. At a campus, those whose main campus it is and
 *    who can get there that kind of day; online, or with no campus chosen,
 *    everybody free for all of it (nobody needs a campus);
 *  - `also`: at a campus, those who said they can ALSO get there that kind of
 *    day (the grid's "+n");
 *  - `unsaid`: at a campus, those free for all of it with no main campus on
 *    file. They can be placed (nothing says they cannot get there), but they
 *    are counted in neither, as the grid has always counted them;
 *  - `cannot`: free for all of it, and what they said rules the campus out
 *    that day. `weekdaysOnly` when the slot is at a weekend and they could get
 *    there on a weekday.
 *
 * A weekday slot judges the weekday list, a weekend slot the weekend list once
 * it is said, and a list not said counts the main campus only (all
 * `placingFit`'s). The grid's count for a slot is `here` and `also` counted
 * (`countAt`), so the two cannot disagree.
 */
export type SlotWho = {
  here: FreePerson[];
  also: FreePerson[];
  unsaid: FreePerson[];
  cannot: { person: FreePerson; weekdaysOnly: boolean }[];
};

/** A week free at every time: the placing rule asked about campuses alone. */
const ANY_TIME: PaintedWeek = { kind: "given", covers: () => true };

export function whoCouldCome(people: readonly FreePerson[], session: SessionSlot, campus: GroupCampus | null): SlotWho {
  const meets = campusOf(campus);
  const who: SlotWho = { here: [], also: [], unsaid: [], cannot: [] };
  for (const person of people) {
    const fit = fitAt(person, session, meets);
    if (fit === "cannot-get-to") {
      const onWeekday = placingFit({ ...placingOf(person), week: ANY_TIME }, { session: { ...session, weekday: 1 }, campus: meets });
      who.cannot.push({ person, weekdaysOnly: isWeekendDay(session.weekday) && placeable(onWeekday) });
      continue;
    }
    if (!placeable(fit)) continue;
    if (meets === null || meets === "online" || fit === "main-campus") who.here.push(person);
    else if (fit === "can-also-get-to") who.also.push(person);
    else who.unsaid.push(person);
  }
  return who;
}

/** How many of `people` count at a slot, for `choice`: who could come, counted. */
function countAt(people: readonly FreePerson[], session: SessionSlot, choice: CampusChoice): Count {
  const who = whoCouldCome(people, session, choice === "all" ? null : choice);
  return { main: who.here.length, also: choice === "all" ? 0 : who.also.length };
}

/**
 * For each day and whole hour of the grid, how many could come to a group
 * that starts then and lasts `minutes`, for `choice`: who could come, counted
 * (`countAt`), as the grid's own cells are. `[day][hour]`, the days Monday
 * first, the hours `hoursOf(grid)`.
 */
export function startCounts(people: readonly FreePerson[], grid: AvailabilityGrid, minutes: number, choice: CampusChoice): Count[][] {
  const hours = hoursOf(grid);
  return WEEK_FROM_MONDAY.map((weekday) => hours.map((hour) => countAt(people, slot(weekday, hour, minutes), choice)));
}

/**
 * Whether every one of `people` who has said a main campus can get to one
 * campus on the slot's day. Somebody with no main campus on file is left out:
 * nothing they said says they cannot get there.
 */
function oneCampusFor(people: readonly FreePerson[], session: SessionSlot): boolean {
  const said = people.filter((person) => person.campuses.mainCampus !== null);
  return MAIN_CAMPUSES.some((campus) =>
    said.every((person) => {
      const fit = fitAt(person, session, campus);
      return fit === "main-campus" || fit === "can-also-get-to";
    }),
  );
}

function bestTime(people: readonly FreePerson[], groups: readonly FreeGroup[], grid: AvailabilityGrid, minutes: number, choice: CampusChoice): BestTime | null {
  const blocking = timed(groups).filter((group) => meetsAt(group, choice));
  const choosing = people.filter((person) => !(person.week.kind === "given" && person.week.minimal === true));
  let best: (BestTime & { chosenBy: number }) | null = null;
  for (const weekday of WEEK_FROM_MONDAY) {
    for (const start of startRows(grid, minutes)) {
      const end = start + minutes;
      const taken = blocking.some((group) => group.session.weekday === weekday && startOf(group) < end && start < startOf(group) + group.session.durationMinutes);
      if (taken) continue;
      const session = slot(weekday, start, minutes);
      // Chosen and counted by `main` alone: with "All" that is everybody free, with a campus its own people. The "+n" never choose.
      const count = countAt(people, session, choice);
      if (count.main === 0) continue;
      const chosenBy = countAt(choosing, session, choice).main;
      // Days are walked Monday first and times earliest first, so on a tie the earlier slot stays.
      if (best === null || chosenBy > best.chosenBy || (chosenBy === best.chosenBy && count.main > best.main)) {
        best = { ...count, weekday, start, minutes, notOneCampus: false, chosenBy };
      }
    }
  }
  if (best === null) return null;
  const { chosenBy: _chosenBy, ...found } = best;
  if (choice === "all") {
    const session = slot(found.weekday, found.start, minutes);
    found.notOneCampus = !oneCampusFor(people.filter((person) => covers(person, session)), session);
  }
  return found;
}

/** The grid, the groups and the best time, for one choice of campus. */
export function choiceCounts(people: readonly FreePerson[], groups: readonly FreeGroup[], grid: AvailabilityGrid, minutes: number, choice: CampusChoice): ChoiceCounts {
  const hours = hoursOf(grid);
  const cells = WEEK_FROM_MONDAY.map((weekday) => hours.map((hour) => countAt(people, slot(weekday, hour, 60), choice)));
  const outlines: GroupOutline[] = timed(groups)
    .filter((group) => meetsAt(group, choice))
    .map((group) => {
      const start = startOf(group);
      const counted =
        choice === "all"
          ? { main: people.filter((person) => covers(person, group.session)).length, also: 0 }
          : countAt(people, group.session, choice);
      return { id: group.id, name: group.name, weekday: group.session.weekday, start, end: start + group.session.durationMinutes, ...counted };
    })
    .sort((a, b) => dayOrder(a.weekday) - dayOrder(b.weekday) || a.start - b.start || a.name.localeCompare(b.name, "en", { numeric: true }));
  return { choice, cells, groups: outlines, best: bestTime(people, groups, grid, minutes, choice) };
}

/** How many of the people have each campus as their main one. */
export function mainCampusCounts(people: readonly FreePerson[]): Record<MainCampus, number> {
  const out = Object.fromEntries(MAIN_CAMPUSES.map((campus) => [campus, 0])) as Record<MainCampus, number>;
  for (const person of people) {
    const main = person.campuses.mainCampus;
    if (main) out[main] += 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
// About each person
// ---------------------------------------------------------------------------

/** The start times in the week at which a session of `minutes` fits their time, or null with no week to read. */
export function canMakeCount(person: FreePerson, grid: AvailabilityGrid, minutes: number): number | null {
  if (person.week.kind !== "given") return null;
  let count = 0;
  for (const weekday of WEEK_FROM_MONDAY) {
    for (const start of startRows(grid, minutes)) if (covers(person, slot(weekday, start, minutes))) count += 1;
  }
  return count;
}

/** How many start times "Can make" counts out of: every start time, seven days. */
export function startTimesInWeek(grid: AvailabilityGrid, minutes: number): number {
  return startRows(grid, minutes).length * WEEK_FROM_MONDAY.length;
}

/**
 * WHERE ELSE THEY CAN GET TO, in words, under their main campus:
 *  - "Other campuses: not said yet" while either list is not said;
 *  - "Nowhere else" when they said nowhere else on weekdays and only their
 *    main campus at weekends;
 *  - otherwise "also: {campuses} ({weekdays|weekends|weekdays and
 *    weekends})" for each campus other than the main one, grouped by the days
 *    they said, and after it "Nowhere at weekends" (nothing ticked for
 *    weekends) or "Not {main} at weekends" (weekends ticked without the main
 *    campus), each part a sentence of its own.
 */
export function campusLine(campuses: CampusAnswer): { text: string; notSaid: boolean } {
  const main = campuses.mainCampus;
  const weekday = campuses.weekdayCampuses;
  const weekend = campuses.weekendCampuses;
  if (weekday === null || weekend === null) return { text: OTHER_CAMPUSES_NOT_SAID, notSaid: true };
  const others = MAIN_CAMPUSES.filter((campus) => campus !== main);
  const byDays = {
    "weekdays and weekends": others.filter((campus) => weekday.includes(campus) && weekend.includes(campus)),
    weekdays: others.filter((campus) => weekday.includes(campus) && !weekend.includes(campus)),
    weekends: others.filter((campus) => !weekday.includes(campus) && weekend.includes(campus)),
  };
  const parts = (["weekdays and weekends", "weekdays", "weekends"] as const)
    .filter((days) => byDays[days].length > 0)
    .map((days) => ({ campuses: byDays[days], days }));
  const lines: string[] = [];
  if (parts.length > 0) lines.push(alsoWords(parts));
  if (weekend.length === 0) lines.push(NOWHERE_AT_WEEKENDS);
  else if (main !== null && !weekend.includes(main)) lines.push(notMainAtWeekends(main));
  if (lines.length === 0) return { text: NOWHERE_ELSE, notSaid: false };
  return { text: lines.join(". "), notSaid: false };
}

/**
 * NO GROUP POSSIBLE AT THEIR CAMPUS: they are not placed; they can be placed
 * in none of the groups that meet; both lists are said and name no campus
 * but their main one; and at no start time of a session's length at which
 * they can get to their main campus are three or more people who are not
 * placed (them included) free for all of it and able to get there that day.
 * Somebody with no main campus, or no week to read, is never so.
 */
export function noGroupPossible(person: FreePerson, everyone: readonly FreePerson[], groups: readonly FreeGroup[], grid: AvailabilityGrid, minutes: number): boolean {
  const main = person.campuses.mainCampus;
  if (person.status !== "coming" || main === null || person.week.kind !== "given") return false;
  const { weekdayCampuses, weekendCampuses } = person.campuses;
  if (weekdayCampuses === null || weekendCampuses === null) return false;
  if (weekdayCampuses.some((campus) => campus !== main) || weekendCampuses.some((campus) => campus !== main)) return false;
  if (timed(groups).some((group) => placeable(fitAt(person, group.session, group.campus)))) return false;
  const notPlaced = everyone.filter((other) => other.status === "coming");
  for (const weekday of WEEK_FROM_MONDAY) {
    for (const start of startRows(grid, minutes)) {
      const session = slot(weekday, start, minutes);
      if (fitAt(person, session, main) !== "main-campus") continue;
      const reach = notPlaced.filter((other) => {
        const fit = fitAt(other, session, main);
        return fit === "main-campus" || fit === "can-also-get-to";
      }).length;
      if (reach >= FEWEST_TO_START) return false;
    }
  }
  return true;
}

/**
 * What their own group's time says of them, or null when they can make all of
 * it, or when nothing this rule says would be true. An hour of the group
 * counts as made when every quarter of it is free (`covers` of that hour, the
 * last hour possibly short). With some minutes free and not one hour made,
 * neither "None of" nor "Can make 0 of" is true, so the rule says nothing and
 * Worth knowing goes on to its next rule.
 */
function groupLine(person: FreePerson, group: FreeGroup): Worth | null {
  if (covers(person, group.session)) return null;
  const start = startOf(group);
  const end = start + group.session.durationMinutes;
  let free = 0;
  for (let at = start; at < end; at += 15) if (covers(person, slot(group.session.weekday, at, Math.min(15, end - at)))) free += 1;
  if (free === 0) return { text: noneOfGroup(group.name), tone: "warn" };
  const blocks: boolean[] = [];
  for (let at = start; at < end; at += 60) blocks.push(covers(person, slot(group.session.weekday, at, Math.min(60, end - at))));
  const made = blocks.filter(Boolean).length;
  if (made === 0) return null;
  const last = blocks.length - 1;
  if (blocks.length >= 2 && !blocks[0] && blocks.slice(1).every(Boolean)) return { text: cantMakeFirstHour(group.name), tone: "caution" };
  if (blocks.length >= 2 && !blocks[last] && blocks.slice(0, last).every(Boolean)) return { text: cantMakeLastHour(group.name), tone: "caution" };
  return { text: canMakeHoursOf(made, blocks.length, group.name), tone: "caution" };
}

/**
 * A SUMMARY OF THEIR WEEK, from the quarter hours they are free (the grid's
 * own steps), or null when none of these holds. A day counts as one they are
 * free on when ANY quarter of it is free, so somebody free for part of an
 * hour on a day is never told they are not free that day:
 *  1. free on one or two days only: "Only {Day}s" or "Only {Day}s and
 *     {Day}s"; on one day whose first free quarter is after the grid opens,
 *     "Only {Day}s after {time}" (that quarter's own time);
 *  2. every free quarter ends by noon: "Only before noon";
 *  3. free on every weekday but one or two: "No {Day}s" or "No {Day}s or
 *     {Day}s" (a weekend day is never named, as most people say nothing of
 *     weekends).
 */
export function weekSummary(person: FreePerson, grid: AvailabilityGrid): string | null {
  if (person.week.kind !== "given") return null;
  const step = grid.slotMinutes > 0 ? grid.slotMinutes : 15;
  const quarters: number[] = [];
  for (let at = grid.startMinute; at + step <= grid.endMinute; at += step) quarters.push(at);
  const free = WEEK_FROM_MONDAY.map((weekday) => ({ weekday, quarters: quarters.filter((at) => covers(person, slot(weekday, at, step))) }));
  const days = free.filter((day) => day.quarters.length > 0);
  if (days.length === 0) return null;
  if (days.length === 1) {
    const first = days[0].quarters[0];
    return first > grid.startMinute ? onlyDayAfter(days[0].weekday, first) : onlyDays([days[0].weekday]);
  }
  if (days.length === 2) return onlyDays(days.map((day) => day.weekday));
  if (days.every((day) => day.quarters.every((at) => at + step <= 12 * 60))) return ONLY_BEFORE_NOON;
  const missing = [1, 2, 3, 4, 5].filter((weekday) => !days.some((day) => day.weekday === weekday));
  if (missing.length >= 1 && missing.length <= 2) return noDays(missing);
  return null;
}

/**
 * WORTH KNOWING, the first that holds:
 *  1. placed in a group with a time they cannot make all of: "None of
 *     {group} falls in their time" (not a minute of it free), "Can’t make
 *     {group}’s first hour", "Can’t make {group}’s last hour", or "Can make
 *     {n} of {m} hours of {group}" (n at least one); with minutes free and
 *     no whole hour made, nothing from this rule (`groupLine`);
 *  2. "No group possible at their campus";
 *  3. groups with a time exist and they can be placed in none: "No group
 *     fits", led by the summary of their week when there is one ("{summary}.
 *     No group fits");
 *  4. the summary of their week.
 * Somebody with no week to read is told so, in the words the allocation
 * board says it ("No availability given"), and nothing else: never said is
 * not "free at no time".
 */
export function worthKnowing(person: FreePerson, everyone: readonly FreePerson[], groups: readonly FreeGroup[], grid: AvailabilityGrid, minutes: number): Worth | null {
  if (person.week.kind !== "given") return { text: NO_WEEK_ON_FILE, tone: "quiet" };
  const own = person.status === "placed" && person.group ? groups.find((group) => group.id === person.group?.id) : undefined;
  if (own && hasSessionTime(own.session)) {
    const line = groupLine(person, own);
    if (line) return line;
  }
  if (noGroupPossible(person, everyone, groups, grid, minutes)) return { text: NO_GROUP_POSSIBLE, tone: "warn" };
  const summary = weekSummary(person, grid);
  const withTime = timed(groups);
  if (withTime.length > 0 && !withTime.some((group) => placeable(fitAt(person, group.session, group.campus)))) {
    return { text: summary ? bothLines(summary, NO_GROUP_FITS) : NO_GROUP_FITS, tone: "warn" };
  }
  return summary ? { text: summary, tone: "quiet" } : null;
}

/** Everything about each person the table says, in the order given. */
export function personCounts(people: readonly FreePerson[], groups: readonly FreeGroup[], grid: AvailabilityGrid, minutes: number): PersonCounts[] {
  return people.map((person) => ({
    uid: person.uid,
    canMake: canMakeCount(person, grid, minutes),
    campusLine: campusLine(person.campuses),
    worth: worthKnowing(person, people, groups, grid, minutes),
    noGroupPossible: noGroupPossible(person, people, groups, grid, minutes),
  }));
}

/** "5 times or fewer": somebody whose week fits a session at that many start times or fewer. */
export const fewTimes = (canMake: number | null) => canMake !== null && canMake <= FEW_TIMES;
