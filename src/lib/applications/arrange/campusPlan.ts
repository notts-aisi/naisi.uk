import type { AvailabilityGrid, SessionSlot } from "@/lib/admissions/availability";
import { MAIN_CAMPUSES, campusOf, type CampusAnswer, type GroupCampus, type MainCampus } from "@/lib/courses/campus";
import { placingFit } from "@/lib/courses/campusPlacing";
import type { PaintedWeek } from "../handover/paintedWeek";
import { WEEK_FROM_MONDAY, hasSessionTime, startRows } from "../handover/times";
import { meetAtOnce, timeShareOf, type TimeShare } from "../intakes/placing/model";
import { FEWEST_TO_START, noGroupPossible, type FreeGroup, type FreePerson } from "../intakes/whenFree/counts";
import { canMake, planGroups, slotFor, type ArrangePerson } from "./plan";

/**
 * SUGGEST GROUPS, CAMPUS BY CAMPUS, for an intake's placing board: who of the
 * people holding a place and in no group could go where, worked out from when
 * each of them is free and where they can get to. Beside `./plan.ts`, whose
 * matching it calls one campus at a time; nothing in `./plan.ts` changes, so
 * the older arranging reads exactly as before.
 *
 * The rules, in order:
 *
 *  1. NOBODY ALREADY PLACED MOVES, and nobody held back is placed: the people
 *     a suggestion seats are those in no group that still meets, not held
 *     back (the board's own rule), with a week to read.
 *  2. EACH CAMPUS'S GROUPS ARE FILLED FROM THE PEOPLE WHOSE MAIN CAMPUS IT IS,
 *     first: free for all of a group's time and able to get there that kind
 *     of day (`placingFit`, the board's one rule), matched by `planGroups`
 *     (most constrained first, a seat found by moving those already seated,
 *     then evened out), each group up to its size.
 *  3. A GROUP FROM NOBODY (one of the run's groups nobody is in, or a new one
 *     at the campus) only when three or more (`FEWEST_TO_START`) can come to
 *     all of it: the run's empty group most can come to first, then a new
 *     group at the start time most of the campus's own people can make, by
 *     the same count as the board's grid (`placingFit` slot by slot). A new
 *     group is only ever proposed: it is made on "Use these groups".
 *  4. PEOPLE WHO CAN ALSO GET TO A CAMPUS are brought there only to bring a
 *     group up to three (a group with one or two in it, or one from nobody
 *     with at least one of the campus's own people) or, once every campus's
 *     own people are seated, to place somebody who would otherwise have no
 *     group. Somebody with no main campus on file is placeable anywhere
 *     (nothing they said says they cannot get there), and is placed the same
 *     way. Each such seat says how they came (`SeatHow`).
 *  5. AN ONLINE GROUP TAKES ANYBODY FREE THEN, after the campuses' own groups.
 *  6. A GROUP'S SIZE IS AIMED AT, NEVER A WALL: unanswered offers that name a
 *     group are places of it (`offers`), so a group fills to its size less
 *     them; somebody who fits all of a group only where every such group is
 *     at its size goes to the one least over, which the dialog warns of.
 *  7. SOMEBODY WHO FITS ONLY PART OF A GROUP goes there only when nothing
 *     else fits, the most of it first, and the seat says how much.
 *  8. Nobody is put in a group that meets at the same time as their group on
 *     another course this term, nor at a campus they said they cannot get to.
 *     Everybody left is listed with why: no week to read, "No group possible
 *     at their campus" (`noGroupPossible`, the board's own), or nothing fits.
 *
 * Groups with no campus set or no weekly time are left as they are. Pure,
 * with no server import.
 */

export type PlanGroupIn = {
  id: string;
  name: string;
  session: SessionSlot;
  campus: GroupCampus | null;
  /** The board's count of the people holding a place in it (`groupCountOf`). */
  count: number;
  /** The board's size for it (`groupSizeOf`). */
  size: number;
  /** Offers naming it and not answered yet (`openOffersByGroup`): each one of its places taken. */
  offers: number;
  /** The people holding a place in it, by uid. */
  memberUids: readonly string[];
};

export type PlanPersonIn = {
  uid: string;
  name: string;
  week: PaintedWeek;
  campuses: CampusAnswer;
  /** The group that still meets they are placed in, or null (the board's). */
  groupId: string | null;
  /** Held back on purpose, by the board's own rule: never placed by a suggestion. */
  heldBack: boolean;
  /** The weekly times of their groups on the term's other courses. */
  otherSessions: readonly SessionSlot[];
};

export type PlanInput = {
  groups: readonly PlanGroupIn[];
  people: readonly PlanPersonIn[];
  grid: AvailabilityGrid;
  /** The length a new group lasts: the board's counted length. */
  minutes: number;
  /** The places a new group has: the course's group size. */
  newSize: number;
  /** The name for the next new group, given every name taken. */
  names: (taken: readonly string[]) => string;
};

/** How somebody comes to a group: their main campus, online, a campus they said they can also get to, or with no main campus on file. */
export type SeatHow = "main" | "online" | "also" | "unsaid";

export type Seat = {
  uid: string;
  how: SeatHow;
  /** Minutes of the group's time in theirs, when it is only part; null for all of it. */
  part: number | null;
};

export type SuggestedGroup = {
  /** The run's group's id, or "new-1", "new-2" for one the suggestion would make. */
  key: string;
  id: string | null;
  name: string;
  session: SessionSlot;
  campus: GroupCampus;
  size: number;
  /** Its people before the suggestion (the board's count), and the offers naming it. */
  count: number;
  offers: number;
  memberUids: string[];
  adds: Seat[];
  /** Everybody in it after the suggestion, with how much of its time is theirs. */
  shares: { uid: string; share: TimeShare }[];
  /** People in it already who said they cannot get to its campus that kind of day. */
  cannotGetHere: string[];
  /** Of the people the suggestion places, those who could come to all of it, wherever they went. */
  couldCome: string[];
};

export type LeftOut = { uid: string; reason: "no-week" | "no-group-possible" | "nothing-fits" };

export type CampusPlan = {
  /** The run's groups with a campus and a time, in the order given, then the new ones in the order made. */
  groups: SuggestedGroup[];
  /** The run's groups left as they are: no campus set, or no weekly time. */
  untouched: string[];
  leftOut: LeftOut[];
  /** For each campus, its own people not seated at it once its own groups and those from nobody were filled. */
  tooFew: { campus: MainCampus; uids: string[] }[];
};

/** A week free at every time: the placing rule asked about campuses alone. */
const ANY_TIME: PaintedWeek = { kind: "given", covers: () => true };

const sameSlot = (a: SessionSlot, b: SessionSlot) =>
  a.weekday === b.weekday && a.startTimeLocal === b.startTimeLocal && a.durationMinutes === b.durationMinutes;

const RANK: Record<SeatHow, number> = { main: 0, online: 1, unsaid: 2, also: 3 };

const isMinimal = (week: PaintedWeek) => week.kind === "given" && week.minimal === true;

export function planByCampus(input: PlanInput): CampusPlan {
  const people = [...input.people].sort((a, b) => a.uid.localeCompare(b.uid));
  const groups: SuggestedGroup[] = [];
  const untouched: string[] = [];
  for (const group of input.groups) {
    const campus = campusOf(group.campus);
    if (campus === null || !hasSessionTime(group.session)) {
      untouched.push(group.id);
      continue;
    }
    groups.push({
      key: group.id,
      id: group.id,
      name: group.name,
      session: group.session,
      campus,
      size: group.size,
      count: Math.max(0, group.count),
      offers: Math.max(0, group.offers),
      memberUids: [...group.memberUids],
      adds: [],
      shares: [],
      cannotGetHere: [],
      couldCome: [],
    });
  }

  // Rule 1: who a suggestion may seat.
  const toPlace = people.filter((person) => person.groupId === null && !person.heldBack && person.week.kind === "given");
  const seated = new Map<string, string>();
  const free = () => toPlace.filter((person) => !seated.has(person.uid));
  const taken = (group: SuggestedGroup) => group.count + group.offers + group.adds.length;
  const roomOf = (group: SuggestedGroup) => Math.max(0, group.size - taken(group));
  const order = (group: SuggestedGroup) => groups.indexOf(group);

  const placingOf = (person: PlanPersonIn, week: PaintedWeek) => ({
    week,
    mainCampus: person.campuses.mainCampus,
    weekdayCampuses: person.campuses.weekdayCampuses,
    weekendCampuses: person.campuses.weekendCampuses,
  });
  /** How they could come to a group at this time and campus (all of it, with `week` their own), or null. */
  const howAt = (person: PlanPersonIn, session: SessionSlot, campus: GroupCampus, week: PaintedWeek = person.week): SeatHow | null => {
    if (person.otherSessions.some((other) => meetAtOnce(other, session))) return null;
    const fit = placingFit(placingOf(person, week), { session, campus });
    if (fit === "main-campus") return "main";
    if (fit === "online") return "online";
    if (fit === "can-also-get-to") return "also";
    if (fit === "nothing-to-say") return "unsaid";
    return null;
  };
  const seat = (person: PlanPersonIn, group: SuggestedGroup, how: SeatHow, part: number | null = null) => {
    group.adds.push({ uid: person.uid, how, part });
    seated.set(person.uid, group.key);
  };

  // Fewest start times in the week first, so the most constrained are seated before the rest.
  const starts = startRows(input.grid, input.minutes);
  const optionsOf = new Map(
    toPlace.map((person) => [
      person.uid,
      WEEK_FROM_MONDAY.reduce((sum, weekday) => sum + starts.filter((start) => canMake(person, slotFor({ weekday, start }, input.minutes))).length, 0),
    ]),
  );
  const fewestFirst = (a: PlanPersonIn, b: PlanPersonIn) => (optionsOf.get(a.uid) ?? 0) - (optionsOf.get(b.uid) ?? 0) || a.uid.localeCompare(b.uid);
  const whoCanCome = (session: SessionSlot, campus: GroupCampus, kinds: readonly SeatHow[]) =>
    free()
      .filter((person) => {
        const how = howAt(person, session, campus);
        return how !== null && kinds.includes(how);
      })
      .sort(fewestFirst);

  /**
   * Seat whoever can come to one of `into` (all at one campus, so a time names
   * one campus) as `kinds` allow, by `planGroups`' own matching, each group up
   * to its room and never past it. `planGroups` asks only whether somebody can
   * make a group's time, so each week is handed in as "free then, and able to
   * come to the group at it". Its last rule (somebody who marked little time
   * seated near their time, not in it) is not taken: a suggestion seats
   * nobody in a time they did not mark.
   */
  const match = (into: readonly SuggestedGroup[], kinds: readonly SeatHow[]) => {
    const open = into.filter((group) => roomOf(group) > 0);
    if (open.length === 0) return;
    const howIn = (person: PlanPersonIn, group: SuggestedGroup) => {
      const how = howAt(person, group.session, group.campus);
      return how !== null && kinds.includes(how) ? how : null;
    };
    const candidates = free().filter((person) => open.some((group) => howIn(person, group) !== null));
    if (candidates.length === 0) return;
    const asPeople: ArrangePerson[] = candidates.map((person) => ({
      uid: person.uid,
      name: person.name,
      facilitates: false,
      groupId: null,
      told: false,
      week: {
        kind: "given",
        minimal: isMinimal(person.week),
        covers: (session: SessionSlot) => open.some((group) => sameSlot(group.session, session) && howIn(person, group) !== null),
      },
    }));
    const plan = planGroups({
      people: asPeople,
      groups: open.map((group) => ({ id: group.key, name: group.name, session: group.session, capacity: roomOf(group) })),
      best: [],
      minutes: input.minutes,
      size: 1,
      names: () => "",
    });
    const near = new Set(plan.nearUids);
    for (const planned of plan.groups) {
      const group = open.find((each) => each.key === planned.id);
      if (!group) continue;
      for (const uid of planned.memberUids) {
        const person = candidates.find((each) => each.uid === uid);
        const how = person ? howIn(person, group) : null;
        if (person && how && !near.has(uid)) seat(person, group, how);
      }
    }
  };

  /**
   * The first people of a group from nobody, or null when too few: its own
   * kind first (the campus's own people, or anybody free for an online one),
   * three or more; with `withAlso`, at least one of its own and people who
   * can also get there (or have no main campus on file) up to three, never
   * past it.
   */
  const firstPeople = (session: SessionSlot, campus: GroupCampus, room: number, withAlso: boolean) => {
    const own = whoCanCome(session, campus, campus === "online" ? ["online"] : ["main"]).slice(0, room);
    if (own.length >= FEWEST_TO_START) return own;
    if (!withAlso || own.length === 0) return null;
    const also = whoCanCome(session, campus, ["also", "unsaid"]).slice(0, Math.max(0, Math.min(room, FEWEST_TO_START) - own.length));
    return own.length + also.length >= FEWEST_TO_START ? [...own, ...also] : null;
  };

  let made = 0;
  const addNew = (campus: GroupCampus, session: SessionSlot): SuggestedGroup => {
    made += 1;
    const names = [...input.groups.map((group) => group.name), ...groups.filter((group) => group.id === null).map((group) => group.name)];
    const group: SuggestedGroup = {
      key: `new-${made}`,
      id: null,
      name: input.names(names),
      session,
      campus,
      size: input.newSize,
      count: 0,
      offers: 0,
      memberUids: [],
      adds: [],
      shares: [],
      cannotGetHere: [],
      couldCome: [],
    };
    groups.push(group);
    return group;
  };

  /** Rule 3: at one campus, the run's empty groups, then (`newOnes`) new ones, while three or more can come. */
  const fromNobody = (campus: GroupCampus, withAlso: boolean, newOnes: boolean) => {
    for (let guard = 0; guard < 200; guard += 1) {
      let best: { group: SuggestedGroup | null; session: SessionSlot; people: PlanPersonIn[] } | null = null;
      for (const group of groups.filter((each) => each.campus === campus && taken(each) === 0)) {
        const first = firstPeople(group.session, campus, roomOf(group), withAlso);
        if (first && (best === null || first.length > best.people.length)) best = { group, session: group.session, people: first };
      }
      if (best === null && newOnes && campus !== "online") {
        let chosen: { session: SessionSlot; people: PlanPersonIn[]; by: number; own: number } | null = null;
        for (const weekday of WEEK_FROM_MONDAY) {
          for (const start of starts) {
            const session = slotFor({ weekday, start }, input.minutes);
            const first = firstPeople(session, campus, Math.max(0, input.newSize), withAlso);
            if (!first) continue;
            const own = whoCanCome(session, campus, ["main"]);
            // The board's best time: chosen by those who marked a real week, then by everybody; the earlier slot on a tie.
            const by = own.filter((person) => !isMinimal(person.week)).length;
            if (chosen === null || by > chosen.by || (by === chosen.by && own.length > chosen.own)) chosen = { session, people: first, by, own: own.length };
          }
        }
        if (chosen) best = { group: null, session: chosen.session, people: chosen.people };
      }
      if (best === null) return;
      const group = best.group ?? addNew(campus, best.session);
      for (const person of best.people) {
        const how = howAt(person, group.session, campus);
        if (how) seat(person, group, how);
      }
    }
  };

  /** Rule 4: a group of the campus with one or two in it, brought up to three by people who can also get there. */
  const upToThree = (campus: MainCampus) => {
    for (const group of groups.filter((each) => each.campus === campus)) {
      const now = taken(group);
      if (now === 0 || now >= FEWEST_TO_START) continue;
      const also = whoCanCome(group.session, campus, ["also", "unsaid"]).slice(0, Math.min(roomOf(group), FEWEST_TO_START - now));
      for (const person of also) {
        const how = howAt(person, group.session, campus);
        if (how) seat(person, group, how);
      }
    }
  };

  const atCampus = (campus: GroupCampus) => groups.filter((group) => group.campus === campus && taken(group) > 0);

  // Rule 2: each campus's groups with somebody in them, from its own people.
  for (const campus of MAIN_CAMPUSES) match(atCampus(campus), ["main"]);
  // Rule 3: groups from nobody, three or more of the campus's own people.
  for (const campus of MAIN_CAMPUSES) fromNobody(campus, false, true);
  // Rule 4: up to three, with people who can also get there.
  for (const campus of MAIN_CAMPUSES) {
    upToThree(campus);
    fromNobody(campus, true, true);
  }
  // Who of each campus's own people its groups did not seat, for "too few for a new group".
  const groupOf = (key: string | undefined) => groups.find((group) => group.key === key) ?? null;
  const tooFew = MAIN_CAMPUSES.map((campus) => ({
    campus,
    uids: toPlace.filter((person) => person.campuses.mainCampus === campus && groupOf(seated.get(person.uid))?.campus !== campus).map((person) => person.uid),
  })).filter((each) => each.uids.length > 0);
  // Rule 5: online groups, anybody free then.
  match(atCampus("online"), ["online"]);
  fromNobody("online", false, false);
  // Rule 4: nobody else would have them, at a campus they can also get to.
  for (const campus of MAIN_CAMPUSES) match(atCampus(campus), ["also", "unsaid"]);

  const withPeople = () => groups.filter((group) => taken(group) > 0);
  // Rule 6: all of a group, past its size: the group least over.
  for (const person of free()) {
    const fits = withPeople()
      .map((group) => ({ group, how: howAt(person, group.session, group.campus) }))
      .filter((each): each is { group: SuggestedGroup; how: SeatHow } => each.how !== null)
      .sort((a, b) => RANK[a.how] - RANK[b.how] || taken(a.group) - a.group.size - (taken(b.group) - b.group.size) || order(a.group) - order(b.group));
    if (fits[0]) seat(person, fits[0].group, fits[0].how);
  }
  // Rule 7: part of a group, only when nothing else fits: the most of it, a group with room first.
  for (const person of free()) {
    const parts = withPeople()
      .flatMap((group) => {
        const how = howAt(person, group.session, group.campus, ANY_TIME);
        const share = timeShareOf(person.week, group.session);
        return how !== null && share.kind === "part" ? [{ group, how, minutes: share.minutes }] : [];
      })
      .sort(
        (a, b) =>
          b.minutes - a.minutes ||
          Number(roomOf(a.group) === 0) - Number(roomOf(b.group) === 0) ||
          RANK[a.how] - RANK[b.how] ||
          order(a.group) - order(b.group),
      );
    if (parts[0]) seat(person, parts[0].group, parts[0].how, parts[0].minutes);
  }

  // Rule 8: everybody left, with why.
  const everyone: FreePerson[] = people.map((person) => ({
    uid: person.uid,
    name: person.name,
    status: person.groupId === null ? "coming" : "placed",
    group: person.groupId === null ? null : { id: person.groupId, name: "" },
    week: person.week,
    campuses: person.campuses,
    confirmedAt: null,
  }));
  const freeGroups: FreeGroup[] = input.groups.map((group) => ({ id: group.id, name: group.name, session: group.session, campus: group.campus }));
  const leftOut: LeftOut[] = people
    .filter((person) => person.groupId === null && !person.heldBack && !seated.has(person.uid))
    .map((person) => {
      if (person.week.kind !== "given") return { uid: person.uid, reason: "no-week" as const };
      const asFree = everyone.find((each) => each.uid === person.uid) as FreePerson;
      return { uid: person.uid, reason: noGroupPossible(asFree, everyone, freeGroups, input.grid, input.minutes) ? ("no-group-possible" as const) : ("nothing-fits" as const) };
    });

  // What each group says: everybody in it after, those already in it who can't get there, who could have come.
  const byUid = new Map(people.map((person) => [person.uid, person] as const));
  for (const group of groups) {
    const inIt = [...group.memberUids, ...group.adds.map((seat) => seat.uid)];
    group.shares = inIt.flatMap((uid) => {
      const person = byUid.get(uid);
      return person ? [{ uid, share: timeShareOf(person.week, group.session) }] : [];
    });
    group.cannotGetHere = group.memberUids.filter((uid) => {
      const person = byUid.get(uid);
      return person !== undefined && placingFit(placingOf(person, ANY_TIME), { session: group.session, campus: group.campus }) === "cannot-get-to";
    });
    group.couldCome = toPlace.filter((person) => howAt(person, group.session, group.campus) !== null).map((person) => person.uid);
  }

  return { groups, untouched, leftOut, tooFew };
}
