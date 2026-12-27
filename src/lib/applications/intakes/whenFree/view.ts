import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { WEEK_FROM_MONDAY } from "@/lib/applications/handover/times";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { lengthBeforeNoun } from "@/lib/courses/sessionLength";
import type { SessionUser } from "@/lib/firebase/session";
import { askDayOf, readAskAudience } from "./ask";
import { freeAskTested } from "./askTestRecord";
import {
  CAMPUS_CHOICES,
  choiceCounts,
  countedLength,
  fewTimes,
  hoursOf,
  mainCampusCounts,
  personCounts,
  startTimesInWeek,
  type CampusChoice,
  type Count,
  type FreePerson,
  type GroupOutline,
  type WorthTone,
} from "./counts";
import { readPlacingWeeks } from "./read";
import {
  ALL_CAMPUSES,
  DAY_SHORT,
  FILTER_WORDS,
  MAIN_CAMPUS_NOT_SAID,
  NO_WEEK_ON_FILE,
  NOT_PLACED,
  bestTimeParts,
  canMakeWords,
  confirmedLine,
  confirmedOnWords,
  freeTitle,
  hourWords,
  leftOutLines,
  outlinesLine,
  weeklySlotWords,
} from "./words";

/**
 * "WHEN PEOPLE ARE FREE" FOR ONE INTAKE, as the page draws it: worked out on
 * the server from the placing reader (`./read.ts`, whose gate is the page's:
 * an admin or the intake's lead) and handed to the browser as counts and
 * words, every field written out here. No week, no marked range and no
 * predicate leaves this file, and no address: "Ask N people" is handed its
 * count and the names the dialog lists, and the route works out who again.
 * `tests/intake-when-free.test.mjs` fails on a field it does not list.
 */

export type WhenFreeChoice = {
  choice: CampusChoice;
  /** "All", "Jubilee". */
  label: string;
  /** All: everybody coming; a campus: how many have it as their main campus. */
  count: number;
  /** `cells[day][hour]`, days as `days`, hours as `hours`. */
  cells: Count[][];
  /** The groups outlined, with their counts. */
  groups: GroupOutline[];
  /** "The outlines are the five groups.", or "". */
  outlines: string;
  /** The best time line in parts, or null when no time without a group has anybody. */
  best: { before: string; slot: string; after: string } | null;
};

export type WhenFreeRow = {
  uid: string;
  name: string;
  /** "Jubilee", or "Not said". */
  mainCampus: string;
  /** Where else they can get to, in words. */
  campusLine: string;
  campusNotSaid: boolean;
  /** "Yes, Thu 17 Jun", or null for "Not yet". */
  confirmed: string | null;
  /** "6 of 77", or "No availability given" with no week to read. */
  canMake: string;
  canMakeCount: number | null;
  /** Their group's name, or "Not placed". */
  group: string;
  placed: boolean;
  /** Worth knowing, or "". */
  worth: string;
  worthTone: WorthTone | null;
  few: boolean;
};

export type WhenFreeFilter = "everybody" | "not-yet" | "confirmed" | "few";

export type WhenFreeAsk =
  /** Nobody is "Not yet": nothing is drawn where the button would be. */
  | { state: "none" }
  /** People are "Not yet" and none of them can be asked now: one line for each reason (`leftOutLines`). */
  | { state: "nobody"; reasons: string[] }
  /** No day groups go out set, or it has passed: the sentence that says which. */
  | { state: "refused"; refusal: string }
  /** The email has not been tested as it is worded now. */
  | { state: "test-first"; count: number }
  /** `reasons`: one line for each reason the other `notEmailed` people "Not yet" are left out. */
  | { state: "ready"; count: number; names: string[]; notEmailed: number; reasons: string[] };

export type WhenFreeView = {
  roundId: string;
  programmeId: string;
  /** "When the 24 people coming are free". */
  title: string;
  people: number;
  /** The hours across the grid: their start in minutes, and "9am". */
  hours: { start: number; label: string }[];
  /** The days down the grid, Monday first. */
  days: { weekday: number; label: string }[];
  choices: WhenFreeChoice[];
  confirmedLine: string;
  rows: WhenFreeRow[];
  filters: { key: WhenFreeFilter; label: string; count: number }[];
  /** "90-minute": the length "Can make" counts, before a noun. */
  length: string;
  ask: WhenFreeAsk;
};

export type WhenFreeOutcome = { status: "ok"; view: WhenFreeView } | { status: "none" } | { status: "not-yours" };

export async function loadWhenFreeView(
  db: Firestore,
  actor: SessionUser | null,
  termId: string,
  intakeId: string,
  now: Date = new Date(),
): Promise<WhenFreeOutcome> {
  const read = await readPlacingWeeks(db, actor, termId, intakeId, now);
  if (read.status !== "ok") return read;
  const { reading } = read;

  const people: FreePerson[] = reading.people.map((person) => ({
    uid: person.uid,
    name: person.name,
    status: person.status,
    group: person.group ? { id: person.group.id, name: person.group.name } : null,
    week: person.week,
    campuses: person.campuses,
    confirmedAt: person.confirmedAt,
  }));
  const groups = reading.groups.map((group) => ({ id: group.id, name: group.name, session: group.session, campus: group.campus }));
  const minutes = countedLength(groups, reading.kind);
  const of = startTimesInWeek(reading.grid, minutes);

  const mains = mainCampusCounts(people);
  const choices: WhenFreeChoice[] = CAMPUS_CHOICES.map((choice) => {
    const counted = choiceCounts(people, groups, reading.grid, minutes, choice);
    const count = choice === "all" ? people.length : mains[choice];
    const best = counted.best;
    return {
      choice,
      label: choice === "all" ? ALL_CAMPUSES : CAMPUS_LABEL[choice],
      count,
      cells: counted.cells,
      groups: counted.groups,
      outlines: outlinesLine(counted.groups.length),
      best: best ? bestTimeParts(weeklySlotWords(best.weekday, best.start, best.minutes), best.main, count, best.notOneCampus) : null,
    };
  });

  const counts = new Map(personCounts(people, groups, reading.grid, minutes).map((each) => [each.uid, each] as const));
  const rows: WhenFreeRow[] = people
    .map((person) => {
      const counted = counts.get(person.uid);
      const canMake = counted?.canMake ?? null;
      return {
        uid: person.uid,
        name: person.name,
        mainCampus: person.campuses.mainCampus ? CAMPUS_LABEL[person.campuses.mainCampus] : MAIN_CAMPUS_NOT_SAID,
        campusLine: counted?.campusLine.text ?? "",
        campusNotSaid: counted?.campusLine.notSaid ?? true,
        confirmed: person.confirmedAt ? confirmedOnWords(londonDayLabel(new Date(person.confirmedAt))) : null,
        canMake: canMake === null ? NO_WEEK_ON_FILE : canMakeWords(canMake, of),
        canMakeCount: canMake,
        group: person.group?.name ?? NOT_PLACED,
        placed: person.group !== null,
        worth: counted?.worth?.text ?? "",
        worthTone: counted?.worth?.tone ?? null,
        few: fewTimes(canMake),
      };
    })
    // Not yet first, then fewest times (nobody's week to read first of all), then by name.
    .sort(
      (a, b) =>
        Number(a.confirmed !== null) - Number(b.confirmed !== null) ||
        (a.canMakeCount ?? -1) - (b.canMakeCount ?? -1) ||
        a.name.localeCompare(b.name, "en") ||
        a.uid.localeCompare(b.uid),
    );

  const confirmed = rows.filter((row) => row.confirmed !== null).length;
  const filters: WhenFreeView["filters"] = [
    { key: "everybody", label: FILTER_WORDS.everybody, count: rows.length },
    { key: "not-yet", label: FILTER_WORDS["not-yet"], count: rows.length - confirmed },
    { key: "confirmed", label: FILTER_WORDS.confirmed, count: confirmed },
    { key: "few", label: FILTER_WORDS.few, count: rows.filter((row) => row.few).length },
  ];

  let ask: WhenFreeAsk = { state: "none" };
  if (reading.run && rows.length - confirmed > 0) {
    const day = askDayOf(reading.run.groupsGoOutOn, now);
    if (!day.ok) ask = { state: "refused", refusal: day.refusal };
    else {
      const [audience, tested] = await Promise.all([readAskAudience(db, reading, now, day.day), freeAskTested(db, reading.termId, reading.intakeId)]);
      const count = audience.sendable.length;
      const reasons = leftOutLines(audience.leftOut);
      if (count === 0) ask = { state: "nobody", reasons };
      else {
        ask = tested
          ? { state: "ready", count, names: audience.sendable.map((person) => person.name), notEmailed: audience.notEmailed, reasons }
          : { state: "test-first", count };
      }
    }
  }

  const hours = hoursOf(reading.grid);
  return {
    status: "ok",
    view: {
      roundId: reading.termId,
      programmeId: reading.intakeId,
      title: freeTitle(people.length),
      people: people.length,
      hours: hours.map((start) => ({ start, label: hourWords(start) })),
      days: WEEK_FROM_MONDAY.map((weekday) => ({ weekday, label: DAY_SHORT[weekday] })),
      choices,
      confirmedLine: confirmedLine(confirmed, rows.length),
      rows,
      filters,
      length: lengthBeforeNoun(minutes),
      ask,
    },
  };
}
