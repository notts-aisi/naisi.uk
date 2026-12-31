import { minuteLabel, minutesFromTimeLocal, type AvailabilityGrid, type SessionSlot } from "@/lib/admissions/availability";
import type { PaintedWeek } from "@/lib/applications/handover/paintedWeek";
import { WEEK_FROM_MONDAY, hasSessionTime, lengthOptions } from "@/lib/applications/handover/times";
import { nextGroupName } from "@/lib/courses/groupTimes/rules";
import { own } from "@/lib/applications/keys";
import type { ProgrammeKind } from "@/lib/applications/model";
import { MAIN_CAMPUSES, campusOf, type CampusAnswer, type GroupCampus, type MainCampus } from "@/lib/courses/campus";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { isWeekendDay, placingFit, type PlacingFit } from "@/lib/courses/campusPlacing";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import {
  CAMPUS_CHOICES,
  choiceCounts,
  countedLength,
  hoursOf,
  noGroupPossible,
  placeable,
  startCounts,
  worthKnowing,
  type CampusChoice,
  type Count,
  type FreeGroup,
  type FreePerson,
  type GroupOutline,
  type WorthTone,
} from "../whenFree/counts";
import { ALL_CAMPUSES, DAY_SHORT, NOT_PLACED, NO_WEEK_ON_FILE, hourWords, weeklySlotWords } from "../whenFree/words";
import { needsARoom, type SendFacts, type SendPersonRef, type SendPlace } from "./sendFacts";
import { groupCountOf, groupSizeOf } from "./size";
import {
  ALL_OF_IT,
  CAN_ALSO_GET_HERE,
  HELD_BACK,
  HELD_BACK_GET_NO_EMAIL,
  HERE_AT_WEEKENDS,
  HERE_ON_WEEKDAYS,
  MAIN_CAMPUS_IS_HERE,
  NOBODY_IN_IT_YET,
  NONE_OF_IT,
  NOT_CONFIRMED,
  NO_FACILITATOR_YET,
  NO_ROOM_YET,
  WARNING_MARK,
  alsoOnWeekdaysWords,
  atCampusWords,
  bestAllParts,
  bestHereParts,
  campusBar,
  campusName,
  canAlsoGetHereWords,
  canMakeGroupsWords,
  cantGetHereWords,
  cantGetThereWords,
  cantGetToGroupPill,
  clashPill,
  clashesWords,
  confirmedOnWords,
  countOfWords,
  emptyPill,
  offeredOnlyPill,
  footSentence,
  groupAtWords,
  groupNamesWords,
  groupsLineWords,
  noFacilitatorPill,
  noRoomPill,
  notAtWeekendsWords,
  notPlacedLine,
  notPlacedPill,
  offersWaitingWords,
  overPill,
  partOfWords,
  partWords,
  placedLine,
  placesLeftWords,
  sentencesWords,
  sizeBar,
  twoGroupsBar,
  weekendBar,
  weekendGroupWords,
  weeklyDayWords,
  weeklyTimeWords,
  type BarWords,
} from "./words";

/**
 * AN INTAKE'S PLACING BOARD, worked out from what its loader read
 * (`./load.ts`): the line over it, the week of the people not placed for
 * every campus and for all of them, Not placed with a card for each, a column
 * or a short card for each group, the foot, and for each person what
 * picking them lights and what each bar would ask before they are placed.
 *
 * ## One rule for "can be placed"
 *
 * Every answer about a person and a group is the placing rule
 * (`placingFit`, `src/lib/courses/campusPlacing.ts`) read through `placeable`
 * (`../whenFree/counts.ts`): free for the whole of the group's time, and
 * nothing they said says they cannot get to its campus that kind of day. A
 * group with no campus set, an online group, and somebody with no main
 * campus on file are all placeable; only "cannot get to" warns. Where the
 * board needs a campus answer apart from time (a person's line in a column,
 * a bar), it asks the same rule of a week that is free at every time.
 *
 * ## Who is in it
 *
 * The people holding a place for placing (the placing reader's: coming or
 * placed), the facilitators of the run's groups that still meet, the offers
 * not yet answered (named, never placed), and who is held back. A hold
 * counts only while the person is in no group that still meets, by any
 * door: placed or moved into one, or named one's facilitator (`heldNow`).
 *
 * ## What leaves it
 *
 * Counts, names and words. No week, no marked range and no predicate: the
 * view is built field by field, and `tests/intake-placing-board.test.mjs`
 * fails on a key it does not list.
 *
 * Pure, with no server import.
 */

// ---------------------------------------------------------------------------
// What the loader hands in
// ---------------------------------------------------------------------------

export type BoardGroupIn = {
  id: string;
  name: string;
  session: SessionSlot;
  campus: GroupCampus | null;
  facilitatorUids: readonly string[];
  /** Where in its campus it meets, or "" for no room yet. */
  room: string;
  /** Its own number of places, or null while not set. */
  capacity: number | null;
};

export type BoardPersonIn = {
  uid: string;
  name: string;
  status: "coming" | "placed";
  /** Their group, with whether they have been told it (absent reads as not told). */
  group: { id: string; name: string; told?: boolean } | null;
  week: PaintedWeek;
  campuses: CampusAnswer;
  confirmedAt: string | null;
  /** Seated before they answered their offer (the placing reader's `offerUnanswered`): placed, and told nothing until they say yes. */
  offerUnanswered?: boolean;
  /** How they came to hold their place (the placing reader's `place`); absent reads as nothing on file that says. */
  place?: SendPlace;
};

export type BoardFacilitatorIn = {
  uid: string;
  name: string;
  groupIds: readonly string[];
  week: PaintedWeek;
  campuses: CampusAnswer;
  /** Added by hand and not given their main campus and week since: shown in "Facilitator", never offered. */
  availabilityNeeded?: true;
};

export type BoardInput = {
  roundId: string;
  programmeId: string;
  runId: string;
  choice: CampusChoice;
  kind: ProgrammeKind;
  grid: AvailabilityGrid;
  peoplePerGroup: number | null;
  groups: readonly BoardGroupIn[];
  people: readonly BoardPersonIn[];
  facilitators: readonly BoardFacilitatorIn[];
  /** Offered a place and not answered yet: named in Not placed's last line, never placed. */
  offered: readonly { uid: string; name: string }[];
  /**
   * The offers that name a group and are not answered yet, by group (`openOffersByGroup`): each one of its places
   * taken in "{n} places left" and its over, never one of its people. Absent reads as none.
   */
  openOffers?: ReadonlyMap<string, number>;
  /** Held back on purpose (`./heldBack.ts`), by uid. */
  heldBack: ReadonlySet<string>;
  /**
   * Somebody's group on another course of the term, by uid: that course's
   * name and the weekly times of the groups they sit in there. Only for
   * saying whether a group here meets at the same time.
   */
  otherPlaces: ReadonlyMap<string, readonly { courseName: string; sessions: readonly SessionSlot[] }[]>;
  /** "Ask if they can get elsewhere" has been tested as it is worded now, for this intake. */
  askElsewhereTested: boolean;
  /** The day the last press asked people to answer about their group by, while it is today or later; null otherwise. */
  groupReplyBy?: string | null;
};

// ---------------------------------------------------------------------------
// What the page is handed
// ---------------------------------------------------------------------------

export type Tone = "quiet" | "caution" | "warn" | "danger";

export type Line = { text: string; tone: Tone };

/** One person drawn in a group's column. */
export type ColumnMember = {
  uid: string;
  name: string;
  facilitator: boolean;
  /** Somebody holding a place, so pressing or dragging their row moves them. */
  movable: boolean;
  /** "All of it", "{x} of {y}", "None of it", "No availability given", or null for a group with no time. */
  time: Line | null;
  /** "{campus}", "{campus}, can also get here", "⚠ {campus}, group at {campus}", "⚠ {campus}, not at weekends", or null. */
  campus: Line | null;
};

export type BoardGroupView = {
  id: string;
  name: string;
  /** "{Day}s", or "". */
  day: string;
  /** "{from} to {to}", or "". */
  time: string;
  /** The room, or null for "No room yet". */
  room: string | null;
  /** The campus's name, "Online", or "" with no campus set. */
  campus: string;
  /** The people who hold a place in it, each once (`groupCountOf`): a facilitator with no place here is listed and not counted. */
  count: number;
  /** Its places (`groupSizeOf`). */
  size: number;
  /** "{n} of {N}". */
  countLine: string;
  /** "{n} places left", or "{n} over". */
  left: string;
  over: boolean;
  members: ColumnMember[];
  /** The note at the head of its people: "No facilitator yet" and the lines under it. Null with nothing to say. */
  note: { heading: string | null; lines: string[] } | null;
  /** A short card's problems: "No room yet", "1 clash: …", "⚠ … can’t get there". */
  problems: Line[];
  /** How many of its people can make none of its time: the Week view's "{n} clash". */
  clashes: number;
  /** The bar a placement into it asks, once it already has its size in it. */
  sizeBar: BarWords;
};

/** What a card says of one person, for one choice of campus. */
export type CardView = {
  /** "Can make {n} of {m} groups", "Held back", or null while no group has a weekly time. */
  status: Line | null;
  /** The groups they can be placed in, those at another campus ("{group}, at {campus}") and "part of {group}", or null. */
  groups: string | null;
  /** "{campus}. Also {campus} on weekdays", "{campus}. Here on weekdays", or null. */
  campus: string | null;
};

export type NotPlacedSection = { heading: string | null; uids: string[] };

export type ChoiceView = {
  choice: CampusChoice;
  /** "All", or the campus's name. */
  label: string;
  /** The switch's count: everybody not placed, or those whose main campus it is. */
  count: number;
  cells: Count[][];
  outlines: GroupOutline[];
  /** "of {n}" after an outline's count with every campus; null with a campus chosen. */
  of: number | null;
  split: boolean;
  /** The best time line, the slot set apart, with the slot itself for "Start a group on {day}", or null. */
  best: { slot: string; rest: string; weekday: number; from: number; minutes: number } | null;
  /**
   * For each day and whole hour, how many could come to a group that starts
   * then and lasts the counted length (`startCounts`, the grid's own count):
   * the Week view's "{n} of {m} can make it", `[day][hour]` as `cells`.
   */
  slots: Count[][];
  /** How many cards Not placed lists for this choice. */
  notPlacedCount: number;
  notPlacedLine: string;
  /** With a campus chosen, how many people not placed have no main campus on file (listed under All alone); 0 with All. */
  noMainCampus: number;
  sections: NotPlacedSection[];
  /** "{names} can’t get here. They’re under {campus}.", one for each other campus. */
  elsewhere: string[];
  cards: Record<string, CardView>;
  /** The groups drawn as columns, in the board's order. */
  columns: string[];
  /** The groups drawn as short cards under "At another campus". */
  quiet: string[];
};

/** What placing one person into one group would be. */
export type FitView = {
  /** How much of the group's time is in theirs: "All of it", "{x} of {y}", "None of it", "No availability given". */
  time: Line;
  /** Picking them lights this group: some of its time is theirs, and nothing says they cannot get there. */
  lit: boolean;
  /** They can be placed in it by the one rule. */
  placeable: boolean;
  /** The bar a placement asks when they said they cannot get to its campus that kind of day, or null. */
  campusBar: BarWords | null;
  /** A placement here would meet at the same time as their group on another course this term. */
  twoGroups: boolean;
};

export type PersonView = {
  uid: string;
  name: string;
  /** For "Leave {first name} unplaced". */
  firstName: string;
  /** "Not placed", "Held back", or their group's name. */
  where: string;
  groupId: string | null;
  /** In a group they have been told about: a move asks the question every board asks before a move made mid-term. */
  told: boolean;
  heldBack: boolean;
  /** "Confirmed on {day}." or "Not confirmed since their place was offered." */
  confirmed: string;
  worth: Line | null;
  /** Each group of the run that still meets, by id. */
  fits: Record<string, FitView>;
  /** The group "Place in" names: the best they can be placed in, or null when none fits. */
  best: string | null;
  /** The bar for two groups at once, when any group here would be one. */
  twoGroupsBar: BarWords | null;
  /** "No group possible at their campus" holds, so "Ask if they can get elsewhere" is offered. */
  noGroupPossible: boolean;
};

export type FootView = { pills: Line[]; sentence: string | null };

/** What "Start a group" starts from, the same wherever it is opened. */
export type StartFacts = {
  /** The name it suggests: the next "Group" letter, or "" when the run's groups are named another way. */
  nextName: string;
  /** The places a new group starts with: the intake's people in a group, else 15 (`groupSizeOf` of a group with none of its own). */
  places: number;
  /** The lengths a new group may last, shortest first (`lengthOptions`, which the route holds it to). */
  lengths: number[];
  /** The length it starts with: the one the board counts. */
  minutes: number;
  /** The starts "From" offers: every half hour the grid covers, as "HH:MM" with its words. */
  starts: { value: string; label: string }[];
  /**
   * Who "Facilitator" lists: the people who facilitate one of the run's
   * groups that still meet, and the run's facilitators with no group yet, by
   * name. One marked `availabilityNeeded` is shown and not offered: the start
   * would refuse them.
   */
  facilitators: { uid: string; name: string; availabilityNeeded?: true }[];
};

export type PlacingBoardView = {
  roundId: string;
  programmeId: string;
  runId: string;
  /** The campus the address chose. */
  choice: CampusChoice;
  /** "{n} of {m} placed". */
  placedLine: string;
  /** The run has no group that still meets. */
  noGroups: boolean;
  hours: { start: number; label: string }[];
  days: { weekday: number; label: string }[];
  choices: ChoiceView[];
  /** Every group that still meets, in the board's order. */
  groupOrder: string[];
  groups: Record<string, BoardGroupView>;
  people: Record<string, PersonView>;
  /** "2 offers are waiting for a reply: …", or null. */
  offers: string | null;
  /** "Held back people get no email.", while anybody is. */
  heldBackLine: string | null;
  foot: FootView;
  /** What sending groups meets, every campus counted (`./sendFacts.ts`): what stops it, and what only warns. */
  send: SendFacts;
  /** "Ask if they can get elsewhere" has been tested as it is worded now. */
  askElsewhereTested: boolean;
  /** What "Start a group" starts from. */
  start: StartFacts;
};

// ---------------------------------------------------------------------------
// One person and one group
// ---------------------------------------------------------------------------

/** A week free at every time: the placing rule asked about campuses alone. */
const ANY_TIME: PaintedWeek = { kind: "given", covers: () => true };

const placingOf = (week: PaintedWeek, campuses: CampusAnswer) => ({
  week,
  mainCampus: campuses.mainCampus,
  weekdayCampuses: campuses.weekdayCampuses,
  weekendCampuses: campuses.weekendCampuses,
});

/** The placing rule, as it is. */
export function fitOf(person: { week: PaintedWeek; campuses: CampusAnswer }, group: { session: SessionSlot; campus: GroupCampus | null }): PlacingFit {
  return placingFit(placingOf(person.week, person.campuses), group);
}

/** The placing rule asked about campuses alone: whether they can get to the group's campus that kind of day. */
export function campusFitOf(campuses: CampusAnswer, group: { session: SessionSlot; campus: GroupCampus | null }): PlacingFit {
  return placingFit(placingOf(ANY_TIME, campuses), group);
}

const startOf = (session: SessionSlot) => minutesFromTimeLocal(session.startTimeLocal) ?? 0;

/** Free for the whole of a slot, by the one reading. */
const covers = (week: PaintedWeek, session: SessionSlot) => week.kind === "given" && week.covers(session);

/**
 * How much of a group's session is in their time: all of it, none of it,
 * some (minutes, counted a quarter of an hour at a time by the one reading),
 * or unknown with no week to read.
 */
export type TimeShare = { kind: "all" } | { kind: "none" } | { kind: "part"; minutes: number } | { kind: "unknown" };

export function timeShareOf(week: PaintedWeek, session: SessionSlot): TimeShare {
  if (week.kind !== "given") return { kind: "unknown" };
  if (covers(week, session)) return { kind: "all" };
  const start = startOf(session);
  const end = start + session.durationMinutes;
  let minutes = 0;
  for (let at = start; at < end; at += 15) {
    const length = Math.min(15, end - at);
    if (covers(week, { weekday: session.weekday, startTimeLocal: minuteLabel(at), durationMinutes: length })) minutes += length;
  }
  return minutes === 0 ? { kind: "none" } : { kind: "part", minutes };
}

export function timeLine(share: TimeShare, sessionMinutes: number): Line {
  switch (share.kind) {
    case "all":
      return { text: ALL_OF_IT, tone: "quiet" };
    case "none":
      return { text: NONE_OF_IT, tone: "danger" };
    case "part":
      return { text: partWords(share.minutes, sessionMinutes), tone: "caution" };
    case "unknown":
      return { text: NO_WEEK_ON_FILE, tone: "quiet" };
  }
}

/** When a placement asks the campus bar (they said they cannot get to the group's campus that kind of day): their main campus and the group's, else null. */
function campusBarFacts(campuses: CampusAnswer, group: { session: SessionSlot; campus: GroupCampus | null }): { main: MainCampus; meets: MainCampus } | null {
  if (campusFitOf(campuses, group) !== "cannot-get-to") return null;
  const meets = campusOf(group.campus);
  const main = campuses.mainCampus;
  if (meets === null || meets === "online" || main === null) return null;
  return { main, meets };
}

/** The campus bar's words: at a weekend, the weekend bar; on a weekday, their main campus against the group's. */
export function campusBarWords(name: string, main: MainCampus, group: { name: string; weekday: number; campus: MainCampus }): BarWords {
  return isWeekendDay(group.weekday) ? weekendBar(name, group.campus, group.name, group.weekday) : campusBar(name, main, group.name, group.campus);
}

/** The bar a placement asks when they said they cannot get to the group's campus that kind of day, or null. */
export function campusBarOf(name: string, campuses: CampusAnswer, group: { name: string; session: SessionSlot; campus: GroupCampus | null }): BarWords | null {
  const facts = campusBarFacts(campuses, group);
  return facts ? campusBarWords(name, facts.main, { name: group.name, weekday: group.session.weekday, campus: facts.meets }) : null;
}

/** Two weekly times that meet on the same day at once. */
export function meetAtOnce(a: SessionSlot, b: SessionSlot): boolean {
  if (!hasSessionTime(a) || !hasSessionTime(b) || a.weekday !== b.weekday) return false;
  const startA = startOf(a);
  const startB = startOf(b);
  return startA < startB + b.durationMinutes && startB < startA + a.durationMinutes;
}

/**
 * A person's line in a group's column about its campus: their main campus;
 * "{campus}, can also get here" where that is why they fit; and, warned,
 * where they said they cannot get there: on a weekday "⚠ {their campus},
 * group at {its campus}", and at a weekend "⚠ {its campus}, not at weekends",
 * the group's own campus, which is the one they left out of their weekends
 * (their own campus, when the group meets there, is no problem on a weekday).
 */
export function memberCampusLine(campuses: CampusAnswer, group: { session: SessionSlot; campus: GroupCampus | null }): Line | null {
  const main = campuses.mainCampus;
  if (main === null) return null;
  const fit = campusFitOf(campuses, group);
  const meets = campusOf(group.campus);
  if (fit === "can-also-get-to") return { text: canAlsoGetHereWords(main), tone: "quiet" };
  if (fit === "cannot-get-to" && meets !== null && meets !== "online") {
    const said = isWeekendDay(group.session.weekday) ? notAtWeekendsWords(meets) : groupAtWords(main, meets);
    return { text: `${WARNING_MARK} ${said}`, tone: "warn" };
  }
  return { text: campusName(main), tone: "quiet" };
}

const firstWordOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";

// ---------------------------------------------------------------------------
// A card's lines
// ---------------------------------------------------------------------------

/** Whether a person whose main campus is elsewhere said they can also get to `campus`, on weekdays and at weekends. */
function alsoReaches(campuses: CampusAnswer, campus: MainCampus): { weekdays: boolean; weekends: boolean } {
  return {
    weekdays: campuses.weekdayCampuses !== null && campuses.weekdayCampuses.includes(campus),
    weekends: campuses.weekendCampuses !== null && campuses.weekendCampuses.includes(campus),
  };
}

/**
 * A card's campus line, for one choice:
 *  - their main campus, ", not at weekends" when they said their weekends
 *    leave it out, then "Also … on weekdays" for the campuses they can also
 *    reach on weekdays;
 *  - listed under "Can also get here": their main campus, then "Here on
 *    weekdays" and "Here at weekends" for the days they said they can get
 *    to the chosen campus.
 * Null for somebody with no main campus on file.
 */
export function cardCampusLine(campuses: CampusAnswer, choice: CampusChoice): string | null {
  const main = campuses.mainCampus;
  if (main === null) return null;
  if (choice !== "all" && choice !== main) {
    const reach = alsoReaches(campuses, choice);
    const parts = [campusName(main)];
    if (reach.weekdays) parts.push(HERE_ON_WEEKDAYS);
    if (reach.weekends) parts.push(HERE_AT_WEEKENDS);
    return sentencesWords(parts);
  }
  const weekendsOut = campuses.weekendCampuses !== null && !campuses.weekendCampuses.includes(main);
  const parts = [weekendsOut ? notAtWeekendsWords(main) : campusName(main)];
  const others = (campuses.weekdayCampuses ?? []).filter((campus) => campus !== main);
  if (others.length > 0) parts.push(alsoOnWeekdaysWords(others));
  return sentencesWords(parts);
}

/** Whether a group meets at the chosen campus: every group with All. */
const meetsAt = (group: BoardGroupIn, choice: CampusChoice) => choice === "all" || campusOf(group.campus) === choice;

/**
 * A card's line about the groups it fits, for one choice: the groups they
 * can be placed in at the chosen campus (or online, or with no campus set),
 * then those at another campus ("{group}, at {campus}"), then each group some
 * of which is in their time ("part of {group}").
 */
function cardGroupsLine(fits: Record<string, FitView>, groups: readonly BoardGroupIn[], choice: CampusChoice): string | null {
  const here: string[] = [];
  const elsewhere = new Map<MainCampus, string[]>();
  const part: string[] = [];
  for (const group of groups) {
    const fit = own(fits, group.id);
    if (!fit) continue;
    if (fit.placeable) {
      const meets = campusOf(group.campus);
      if (meetsAt(group, choice) || meets === null || meets === "online") here.push(group.name);
      else elsewhere.set(meets, [...(elsewhere.get(meets) ?? []), group.name]);
    } else if (fit.lit) part.push(group.name);
  }
  const parts: string[] = [];
  if (here.length > 0) parts.push(groupNamesWords(here));
  for (const campus of MAIN_CAMPUSES) {
    const names = elsewhere.get(campus);
    if (names) parts.push(atCampusWords(groupNamesWords(names), campus));
  }
  for (const name of part) parts.push(partOfWords(name));
  return parts.length > 0 ? groupsLineWords(parts) : null;
}

// ---------------------------------------------------------------------------
// The board
// ---------------------------------------------------------------------------

const byName = (a: { name: string; uid: string }, b: { name: string; uid: string }) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid);

/**
 * WHY NO GROUP FITS SOMEBODY, by the board's one rule over its groups with a time (`timed`): no times on file
 * (nothing can be said of fitting); else by time alone first, the groups whose whole session falls when they are free,
 * wherever they meet: none of them (`noGroupFits`), or some, and every one of those at a campus they said they cannot
 * get to (`noneTheyCanGetTo`). Send groups says it of the people held back; Suggest groups of the people it leaves.
 */
export function whyNoGroupOf(
  person: { week: PaintedWeek; campuses: CampusAnswer },
  timed: readonly { session: SessionSlot; campus: GroupCampus | null }[],
): { noTimes: boolean; noGroupFits: boolean; noneTheyCanGetTo: boolean } {
  const timesGiven = person.week.kind === "given";
  const freeFor = timesGiven ? timed.filter((group) => fitOf(person, group) !== "not-free") : [];
  return {
    noTimes: !timesGiven,
    noGroupFits: timesGiven && timed.length > 0 && freeFor.length === 0,
    noneTheyCanGetTo: freeFor.length > 0 && freeFor.every((group) => fitOf(person, group) === "cannot-get-to"),
  };
}

/** The best group to place somebody in: free for all of it at their main campus first, then online or with no campus said, then one they can also get to; the board's order breaks a tie. */
function bestOf(fits: Record<string, FitView>, groups: readonly BoardGroupIn[], campuses: CampusAnswer): string | null {
  const rank = (group: BoardGroupIn): number => {
    const fit = campusFitOf(campuses, group);
    return fit === "main-campus" ? 0 : fit === "can-also-get-to" ? 2 : 1;
  };
  const placeableHere = groups.filter((group) => own(fits, group.id)?.placeable);
  if (placeableHere.length === 0) return null;
  return [...placeableHere].sort((a, b) => rank(a) - rank(b))[0].id;
}

export function placingBoardOf(input: BoardInput): PlacingBoardView {
  const { grid, choice } = input;
  const groups = input.groups;
  const timed = groups.filter((group) => hasSessionTime(group.session));
  const freeGroups: FreeGroup[] = groups.map((group) => ({ id: group.id, name: group.name, session: group.session, campus: group.campus }));
  const minutes = countedLength(freeGroups, input.kind);
  const liveIds = new Set(groups.map((group) => group.id));

  // Somebody in a group that still meets is placed; a hold on them is no hold.
  const people = input.people.map((person) => ({
    ...person,
    group: person.group && liveIds.has(person.group.id) ? person.group : null,
  }));
  const placedIn = (person: (typeof people)[number]) => (person.status === "placed" ? person.group?.id ?? null : null);
  const notPlaced = people.filter((person) => placedIn(person) === null);
  // Named a facilitator of a group that still meets: in that group, whatever their seat says.
  const facilitating = new Set(groups.flatMap((group) => group.facilitatorUids));
  const held = (uid: string) => heldNow(input.heldBack, uid, !notPlaced.some((person) => person.uid === uid) || facilitating.has(uid));
  const freePeople: FreePerson[] = people.map((person) => ({
    uid: person.uid,
    name: person.name,
    status: placedIn(person) === null ? "coming" : "placed",
    group: placedIn(person) === null ? null : person.group,
    week: person.week,
    campuses: person.campuses,
    confirmedAt: person.confirmedAt,
  }));
  const freeNotPlaced = freePeople.filter((person) => person.status === "coming");

  // Each person against each group.
  const personViews: Record<string, PersonView> = {};
  for (const person of people) {
    const others = input.otherPlaces.get(person.uid) ?? [];
    const fits: Record<string, FitView> = {};
    let twoGroupsCourse: string | null = null;
    for (const group of groups) {
      const share = hasSessionTime(group.session) ? timeShareOf(person.week, group.session) : ({ kind: "unknown" } as TimeShare);
      const fit = hasSessionTime(group.session) ? fitOf(person, group) : "not-free";
      const canGet = campusFitOf(person.campuses, group) !== "cannot-get-to";
      const clashWith = others.find((other) => other.sessions.some((session) => meetAtOnce(session, group.session)));
      if (clashWith && twoGroupsCourse === null) twoGroupsCourse = clashWith.courseName;
      fits[group.id] = {
        time: hasSessionTime(group.session) ? timeLine(share, group.session.durationMinutes) : { text: NO_WEEK_ON_FILE, tone: "quiet" },
        lit: canGet && (share.kind === "all" || share.kind === "part"),
        placeable: placeable(fit),
        campusBar: campusBarOf(person.name, person.campuses, group),
        twoGroups: clashWith !== undefined,
      };
    }
    const group = placedIn(person);
    const heldBack = held(person.uid);
    const free = freePeople.find((each) => each.uid === person.uid) as FreePerson;
    const worth = worthKnowing(free, freePeople, freeGroups, grid, minutes);
    personViews[person.uid] = {
      uid: person.uid,
      name: person.name,
      firstName: firstWordOf(person.name),
      where: group ? (person.group?.name ?? NOT_PLACED) : heldBack ? HELD_BACK : NOT_PLACED,
      groupId: group,
      told: group !== null && person.group?.told === true,
      heldBack,
      confirmed: person.confirmedAt ? confirmedOnWords(londonDayLabel(new Date(person.confirmedAt))) : NOT_CONFIRMED,
      worth: worth ? { text: worth.text, tone: toneOf(worth.tone) } : null,
      fits,
      best: bestOf(fits, timed, person.campuses),
      twoGroupsBar: twoGroupsCourse ? twoGroupsBar(person.name, twoGroupsCourse) : null,
      noGroupPossible: noGroupPossible(free, freePeople, freeGroups, grid, minutes),
    };
  }

  // Each group's column, the same for every choice.
  const groupViews: Record<string, BoardGroupView> = {};
  const facilitatorOf = new Map(input.facilitators.map((each) => [each.uid, each] as const));
  for (const group of groups) {
    const members: ColumnMember[] = [];
    const drawn = new Set<string>();
    const timedGroup = hasSessionTime(group.session);
    const facilitating = group.facilitatorUids
      .map((uid) => facilitatorOf.get(uid))
      .filter((each): each is BoardFacilitatorIn => each !== undefined)
      .sort(byName);
    for (const facilitator of facilitating) {
      drawn.add(facilitator.uid);
      const holder = people.find((person) => person.uid === facilitator.uid && placedIn(person) === group.id);
      const who = holder ?? facilitator;
      members.push({
        uid: facilitator.uid,
        name: facilitator.name,
        facilitator: true,
        movable: false,
        time: timedGroup ? timeLine(timeShareOf(who.week, group.session), group.session.durationMinutes) : null,
        campus: memberCampusLine(who.campuses, group),
      });
    }
    const seated = people.filter((person) => placedIn(person) === group.id && !drawn.has(person.uid)).sort(byName);
    for (const person of seated) {
      members.push({
        uid: person.uid,
        name: person.name,
        facilitator: false,
        movable: true,
        time: timedGroup ? timeLine(timeShareOf(person.week, group.session), group.session.durationMinutes) : null,
        campus: memberCampusLine(person.campuses, group),
      });
    }
    // Everybody placed in it, a facilitator who holds a place here among them: the count is theirs
    // alone (`groupCountOf`), so a facilitator with no place here is drawn above and not counted.
    const participants = people.filter((person) => placedIn(person) === group.id);
    const size = groupSizeOf(group, input.peoplePerGroup);
    const count = groupCountOf({ holders: participants.map((person) => person.uid) });
    // Its places taken: its people and every open offer that names it (each one place, never one of its people).
    const taken = count + Math.max(0, input.openOffers?.get(group.id) ?? 0);
    const meets = campusOf(group.campus);
    const noteLines: string[] = [];
    if (participants.length === 0) noteLines.push(NOBODY_IN_IT_YET);
    if (timedGroup && isWeekendDay(group.session.weekday) && meets !== null && meets !== "online") noteLines.push(weekendGroupWords(meets));
    const heading = facilitating.length === 0 && group.facilitatorUids.length === 0 ? NO_FACILITATOR_YET : null;
    const clashes = timedGroup ? participants.filter((person) => timeShareOf(person.week, group.session).kind === "none").sort(byName) : [];
    const cannot = participants.filter((person) => campusFitOf(person.campuses, group) === "cannot-get-to").sort(byName);
    const problems: Line[] = [];
    if (!group.room.trim()) problems.push({ text: NO_ROOM_YET, tone: "warn" });
    if (clashes.length > 0) problems.push({ text: clashesWords(clashes.map((person) => person.name)), tone: "danger" });
    for (const person of cannot) problems.push({ text: `${WARNING_MARK} ${cantGetThereWords(person.name)}`, tone: "warn" });
    groupViews[group.id] = {
      id: group.id,
      name: group.name,
      day: timedGroup ? weeklyDayWords(group.session.weekday) : "",
      time: timedGroup ? weeklyTimeWords(group.session.startTimeLocal, group.session.durationMinutes) : "",
      room: group.room.trim() || null,
      campus: meets ? CAMPUS_LABEL[meets] : "",
      count,
      size,
      countLine: countOfWords(count, size),
      left: placesLeftWords(taken, size),
      over: taken > size,
      members,
      note: heading || noteLines.length > 0 ? { heading, lines: noteLines } : null,
      problems,
      clashes: clashes.length,
      sizeBar: sizeBar(group.name, count, size),
    };
  }

  // Each choice of campus.
  const fewestFirst = (a: string, b: string) => {
    const pa = own(personViews, a);
    const pb = own(personViews, b);
    if (!pa || !pb) return a.localeCompare(b);
    const count = (person: PersonView) => timed.filter((group) => own(person.fits, group.id)?.placeable).length;
    return Number(pa.heldBack) - Number(pb.heldBack) || count(pa) - count(pb) || pa.name.localeCompare(pb.name, "en") || a.localeCompare(b);
  };
  const choices: ChoiceView[] = CAMPUS_CHOICES.map((each) => {
    const counted = choiceCounts(freeNotPlaced, freeGroups, grid, minutes, each);
    const campus = each === "all" ? null : each;
    const main = campus ? notPlaced.filter((person) => person.campuses.mainCampus === campus) : notPlaced;
    const also = campus
      ? notPlaced.filter((person) => {
          const own = person.campuses.mainCampus;
          if (own === null || own === campus) return false;
          const reach = alsoReaches(person.campuses, campus);
          return reach.weekdays || reach.weekends;
        })
      : [];
    const listed = new Set([...main, ...also].map((person) => person.uid));
    const sections: NotPlacedSection[] = campus
      ? [
          { heading: MAIN_CAMPUS_IS_HERE, uids: main.map((person) => person.uid).sort(fewestFirst) },
          { heading: CAN_ALSO_GET_HERE, uids: also.map((person) => person.uid).sort(fewestFirst) },
        ].filter((section) => section.uids.length > 0)
      : [{ heading: null, uids: main.map((person) => person.uid).sort(fewestFirst) }].filter((section) => section.uids.length > 0);
    const elsewhere: string[] = [];
    if (campus) {
      for (const other of MAIN_CAMPUSES) {
        if (other === campus) continue;
        const names = notPlaced
          .filter((person) => !listed.has(person.uid) && person.campuses.mainCampus === other)
          .sort(byName)
          .map((person) => person.name);
        if (names.length > 0) elsewhere.push(cantGetHereWords(names, other));
      }
    }
    const cards: Record<string, CardView> = {};
    for (const uid of listed) {
      const person = own(personViews, uid);
      if (!person) continue;
      const canMake = timed.filter((group) => own(person.fits, group.id)?.placeable).length;
      const source = people.find((each) => each.uid === uid);
      cards[uid] = {
        status: person.heldBack
          ? { text: HELD_BACK, tone: "quiet" }
          : timed.length === 0
            ? null
            : { text: canMakeGroupsWords(canMake, timed.length), tone: canMake === 0 ? "danger" : "quiet" },
        groups: person.heldBack ? null : cardGroupsLine(person.fits, timed, each),
        campus: source ? cardCampusLine(source.campuses, each) : null,
      };
    }
    const best = counted.best;
    const slot = best ? weeklySlotWords(best.weekday, best.start, best.minutes) : "";
    return {
      choice: each,
      label: each === "all" ? ALL_CAMPUSES : CAMPUS_LABEL[each],
      count: each === "all" ? notPlaced.length : notPlaced.filter((person) => person.campuses.mainCampus === each).length,
      cells: counted.cells,
      outlines: counted.groups,
      of: each === "all" ? notPlaced.length : null,
      split: each !== "all",
      best: best
        ? { ...(campus ? bestHereParts(slot, best.main, best.also) : bestAllParts(slot, best.main, notPlaced.length)), weekday: best.weekday, from: best.start, minutes: best.minutes }
        : null,
      slots: startCounts(freeNotPlaced, grid, minutes, each),
      notPlacedCount: listed.size,
      notPlacedLine: notPlacedLine(campus),
      // Nobody with no main campus on file is on a campus's list: they are under All, and a line says so.
      noMainCampus: campus ? notPlaced.filter((person) => person.campuses.mainCampus === null).length : 0,
      sections,
      elsewhere,
      cards,
      columns: groups.filter((group) => meetsAt(group, each)).map((group) => group.id),
      quiet: groups.filter((group) => !meetsAt(group, each)).map((group) => group.id),
    };
  });

  // The foot, every campus.
  const placedPeople = people.filter((person) => placedIn(person) !== null);
  const stillToPlace = notPlaced.filter((person) => !held(person.uid)).length;
  const clashCount = placedPeople.filter((person) => {
    const group = groups.find((each) => each.id === placedIn(person));
    return group !== undefined && hasSessionTime(group.session) && timeShareOf(person.week, group.session).kind === "none";
  }).length;
  const cannotCount = placedPeople.filter((person) => {
    const group = groups.find((each) => each.id === placedIn(person));
    return group !== undefined && campusFitOf(person.campuses, group) === "cannot-get-to";
  }).length;
  // A group that meets online needs no room: the foot asks a room of the others alone, as the press does (`./sendFacts.ts`).
  const roomless = groups.filter((group) => needsARoom(group));
  // THE ONE PLACE A GROUP IS EMPTY: its count (`groupCountOf`, the people who hold a place in it) is 0, so a
  // facilitator who holds no place does not fill it, and no place offered that names it waits for an answer (those
  // people join it with their yes). The foot, Send groups and the press all read this.
  const offeredTo = (group: { id: string }) => Math.max(0, input.openOffers?.get(group.id) ?? 0);
  const emptyGroups = groups.filter((group) => own(groupViews, group.id)?.count === 0 && offeredTo(group) === 0);
  const offeredOnly = groups.filter((group) => own(groupViews, group.id)?.count === 0 && offeredTo(group) > 0);
  const noRoom = roomless.map((group) => group.name);
  const empty = emptyGroups.map((group) => group.name);
  const noFacilitator = groups.filter((group) => group.facilitatorUids.length === 0).length;
  const over = groups.filter((group) => own(groupViews, group.id)?.over === true);
  const pills: Line[] = [];
  if (stillToPlace > 0) pills.push({ text: notPlacedPill(stillToPlace), tone: "warn" });
  if (clashCount > 0) pills.push({ text: clashPill(clashCount), tone: "danger" });
  for (const name of noRoom) pills.push({ text: noRoomPill(name), tone: "warn" });
  for (const name of empty) pills.push({ text: emptyPill(name), tone: "warn" });
  for (const group of offeredOnly) pills.push({ text: offeredOnlyPill(group.name, offeredTo(group)), tone: "warn" });
  if (cannotCount > 0) pills.push({ text: cantGetToGroupPill(cannotCount), tone: "warn" });
  if (noFacilitator > 0) pills.push({ text: noFacilitatorPill(noFacilitator), tone: "warn" });
  for (const group of over) pills.push({ text: overPill(group.name, own(groupViews, group.id)?.size ?? 0), tone: "warn" });

  // What sending groups meets: the foot's own three stops, and what only warns, by the same rules.
  const ref = (person: { uid: string; name: string }): SendPersonRef => ({ uid: person.uid, name: person.name });
  const groupOfPlaced = (person: (typeof people)[number]) => groups.find((each) => each.id === placedIn(person)) ?? null;
  const partFit = new Map<number, SendPersonRef[]>();
  for (const person of [...placedPeople].sort(byName)) {
    const group = groupOfPlaced(person);
    if (!group || !hasSessionTime(group.session)) continue;
    const share = timeShareOf(person.week, group.session);
    if (share.kind === "part") partFit.set(share.minutes, [...(partFit.get(share.minutes) ?? []), ref(person)]);
  }
  // Placed before they answered their offer: nobody tells them their group until they say yes, so the press neither
  // counts nor emails them (`PlanIntake.unanswered`).
  const unanswered = [...placedPeople].sort(byName).filter((person) => person.offerUnanswered === true);
  // Before the press's own count is read, the button names the people it would tell their group: those placed and not
  // told it yet (less anybody waiting to answer their offer), and those still to place.
  const placedUntold = placedPeople.filter((person) => person.group?.told !== true && person.offerUnanswered !== true);
  const send: SendFacts = {
    holding: placedUntold.length + stillToPlace,
    placed: placedPeople.length,
    unanswered: unanswered.map(ref),
    notPlaced: notPlaced.filter((person) => !held(person.uid)).sort(byName).map(ref),
    heldBack: notPlaced
      .filter((person) => held(person.uid))
      .sort(byName)
      .map((person) => ({ ...ref(person), ...whyNoGroupOf(person, timed) })),
    groups: groups.length,
    online: groups.some((group) => group.campus === "online"),
    empty: emptyGroups.map((group) => ({ id: group.id, name: group.name })),
    noRoom: roomless.map((group) => ({ id: group.id, name: group.name })),
    noFacilitator: groups.filter((group) => group.facilitatorUids.length === 0).map((group) => ({ id: group.id, name: group.name })),
    partFit: [...partFit.entries()].sort(([a], [b]) => b - a).map(([minutes, list]) => ({ minutes, people: list })),
    clashes: [...placedPeople]
      .sort(byName)
      .flatMap((person) => {
        const group = groupOfPlaced(person);
        return group && hasSessionTime(group.session) && timeShareOf(person.week, group.session).kind === "none" ? [{ ...ref(person), group: group.name }] : [];
      }),
    cannotGetThere: [...placedPeople]
      .sort(byName)
      .filter((person) => {
        const group = groupOfPlaced(person);
        return group !== null && campusFitOf(person.campuses, group) === "cannot-get-to";
      })
      .map(ref),
    // How each person placed came to hold their place: what the press hands the choice of their email.
    places: [...placedPeople].sort(byName).map((person) => ({ uid: person.uid, ...(person.place ?? { via: "none" as const, namedGroup: false, saidYes: false }) })),
    groupReplyBy: input.groupReplyBy ?? null,
  };

  const hours = hoursOf(grid);
  return {
    roundId: input.roundId,
    programmeId: input.programmeId,
    runId: input.runId,
    choice,
    placedLine: placedLine(placedPeople.length, people.length),
    noGroups: groups.length === 0,
    hours: hours.map((start) => ({ start, label: hourWords(start) })),
    days: WEEK_FROM_MONDAY.map((weekday) => ({ weekday, label: DAY_SHORT[weekday] })),
    choices,
    groupOrder: groups.map((group) => group.id),
    groups: groupViews,
    people: personViews,
    offers: input.offered.length > 0 ? offersWaitingWords([...input.offered].sort(byName).map((person) => person.name)) : null,
    heldBackLine: notPlaced.some((person) => held(person.uid)) ? HELD_BACK_GET_NO_EMAIL : null,
    foot: { pills, sentence: pills.length > 0 ? footSentence({ notPlaced: stillToPlace, noRoom, empty }) : null },
    send,
    askElsewhereTested: input.askElsewhereTested,
    start: startFactsOf(input, minutes),
  };
}

/**
 * What "Start a group" starts from: the next name and the lengths from the
 * run's groups that still meet (as "Add a group" works them out), the
 * intake's group size, the counted length, every half hour the grid covers,
 * and the people who facilitate one of the run's groups.
 */
function startFactsOf(input: BoardInput, minutes: number): StartFacts {
  const lengths = lengthOptions(input.groups.map((group) => ({ id: group.id, name: group.name, session: group.session })));
  const shortest = lengths[0] ?? 60;
  const starts: StartFacts["starts"] = [];
  for (let at = Math.ceil(input.grid.startMinute / 30) * 30; at + shortest <= input.grid.endMinute; at += 30) {
    starts.push({ value: minuteLabel(at), label: hourWords(at) });
  }
  return {
    nextName: nextGroupName(input.groups.map((group) => group.name)),
    places: groupSizeOf({ capacity: null }, input.peoplePerGroup),
    lengths,
    minutes,
    starts,
    facilitators: [...input.facilitators]
      .sort(byName)
      .map((each) => ({ uid: each.uid, name: each.name, ...(each.availabilityNeeded ? { availabilityNeeded: true as const } : {}) })),
  };
}

/**
 * THE ONE RULE FOR WHETHER A HOLD COUNTS: it is stored, and the person is in
 * no group that still meets (`inLiveGroup`: placed or moved into one, or
 * named one's facilitator). A hold on somebody in such a group is no hold,
 * whichever door put them there, so a hold that one of those doors left
 * stored never reads as one while they are there. Send groups asks the same.
 */
export function heldNow(heldBack: ReadonlySet<string>, uid: string, inLiveGroup: boolean): boolean {
  return heldBack.has(uid) && !inLiveGroup;
}

function toneOf(tone: WorthTone): Tone {
  return tone === "warn" ? "warn" : tone === "caution" ? "caution" : "quiet";
}

/**
 * THE THREE WARNINGS, each a kind the allocate route is told back: placed
 * where they said they cannot get to (`campus`), into a group at or over its
 * size (`size`), at the same time as their group on another course this term
 * (`two-groups`). None ever refuses.
 */
export const PLACING_WARNING_KINDS = ["campus", "size", "two-groups"] as const;

export type PlacingWarningKind = (typeof PLACING_WARNING_KINDS)[number];

/** One warning a placement asks before anything is written: its kind, and the bar's words. */
export type PlacingWarning = { kind: PlacingWarningKind; words: BarWords };

/**
 * The warnings a placement of `uid` into `groupId` asks before anything is
 * written, in the order the board shows them: they said they cannot get to
 * its campus that kind of day; it already has its size in it; it meets at the
 * same time as their group on another course this term. None asks for a
 * campus they can also get to: that is the column's quiet note. The board
 * asks it of the view it drew; the allocate route asks it again of a view
 * read at the press (`./warningsAgain.ts`).
 */
export function warningsOfPlacing(view: Pick<PlacingBoardView, "people" | "groups">, uid: string, groupId: string): PlacingWarning[] {
  const person = own(view.people, uid);
  const group = own(view.groups, groupId);
  if (!person || !group || person.groupId === groupId) return [];
  const fit = own(person.fits, groupId);
  const warnings: PlacingWarning[] = [];
  if (fit?.campusBar) warnings.push({ kind: "campus", words: fit.campusBar });
  if (group.count >= group.size) warnings.push({ kind: "size", words: group.sizeBar });
  if (fit?.twoGroups && person.twoGroupsBar) warnings.push({ kind: "two-groups", words: person.twoGroupsBar });
  return warnings;
}

/** The bars of `warningsOfPlacing`, words alone. */
export function barsOfPlacing(view: Pick<PlacingBoardView, "people" | "groups">, uid: string, groupId: string): BarWords[] {
  return warningsOfPlacing(view, uid, groupId).map((warning) => warning.words);
}

/**
 * A warning placing somebody in a group NOT MADE YET asks ("Start a group"),
 * as facts: they said they cannot get to its campus that kind of day (with
 * their main campus, which the bar names), or it meets at the same time as
 * their group on another course this term (with that course's name). Worded
 * by `newGroupWarningWords` once the group's name is known, so the dialog and
 * the route that asks again say the same bar.
 */
export type NewGroupWarning = { kind: "campus"; main: MainCampus } | { kind: "two-groups"; courseName: string };

/**
 * The warnings placing `person` in a group not made yet asks, decided by the
 * board's own rules (`campusBarOf`'s, and `meetAtOnce` against their places
 * on the term's other courses, as each column's `twoGroups`). The size
 * warning is not one of them: a new group starts with nobody in it, and its
 * places are never a wall.
 */
export function newGroupWarningsOf(
  person: { campuses: CampusAnswer },
  otherPlaces: readonly { courseName: string; sessions: readonly SessionSlot[] }[],
  group: { session: SessionSlot; campus: GroupCampus | null },
): NewGroupWarning[] {
  const warnings: NewGroupWarning[] = [];
  const campus = campusBarFacts(person.campuses, group);
  if (campus) warnings.push({ kind: "campus", main: campus.main });
  const clash = otherPlaces.find((other) => other.sessions.some((session) => meetAtOnce(session, group.session)));
  if (clash) warnings.push({ kind: "two-groups", courseName: clash.courseName });
  return warnings;
}

/** One new group's warning, worded as the board's bar is, for somebody named `name`. */
export function newGroupWarningWords(name: string, warning: NewGroupWarning, group: { name: string; weekday: number; campus: GroupCampus | null }): PlacingWarning | null {
  if (warning.kind === "two-groups") return { kind: "two-groups", words: twoGroupsBar(name, warning.courseName) };
  const meets = campusOf(group.campus);
  if (meets === null || meets === "online") return null;
  return { kind: "campus", words: campusBarWords(name, warning.main, { name: group.name, weekday: group.weekday, campus: meets }) };
}

/** The campus choice an address asks for: one of the three, else every campus. */
export function choiceOf(value: unknown): CampusChoice {
  return typeof value === "string" && (CAMPUS_CHOICES as readonly string[]).includes(value) ? (value as CampusChoice) : "all";
}
