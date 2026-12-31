import { minutesFromTimeLocal, type AvailabilityGrid, type SessionSlot } from "@/lib/admissions/availability";
import type { CampusPlan, SuggestedGroup } from "@/lib/applications/arrange/campusPlan";
import type { PaintedWeek } from "@/lib/applications/handover/paintedWeek";
import { hasSessionTime } from "@/lib/applications/handover/times";
import { own } from "@/lib/applications/keys";
import { MAIN_CAMPUSES, type CampusAnswer, type GroupCampus } from "@/lib/courses/campus";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { isWeekendDay } from "@/lib/courses/campusPlacing";
import { FEWEST_TO_START, weekSummary } from "../whenFree/counts";
import { NO_GROUP_FITS, bothLines, weeklySlotWords } from "../whenFree/words";
import { barsOfPlacing, timeShareOf, whyNoGroupOf, type PlacingBoardView } from "./model";
import { needsARoom } from "./sendFacts";
import {
  COLUMNS,
  EVERYBODY_PLACED,
  NOBODY_LEFT_TO_PLACE,
  addsWords,
  alreadyInWords,
  boardWouldPlaceWords,
  chooseCampusWords,
  findRoomWords,
  fitsWords,
  fromCampusWords,
  newGroupWords,
  noCampusFitsWords,
  noGroupFitsWords,
  noGroupPossibleParts,
  onlyCouldMakeWords,
  placeOnlyWords,
  placeWords,
  placedLede,
  startsWithWords,
  tooFewWords,
  wentElsewhereWords,
  wentOnlineWords,
  wentWords,
  whoIsWords,
  NOTHING,
} from "./suggestWords";
import { MAIN_CAMPUS_IS_HERE, placesLeftWords } from "./words";

/**
 * WHAT THE "SUGGESTED GROUPS" DIALOG SHOWS, worked out from the campus plan
 * (`src/lib/applications/arrange/campusPlan.ts`): a table for each campus
 * with a group (its groups, then the new ones), a box for each campus whose
 * own people were too few for a new group, and what else it could not do.
 *
 * Counts, names and words, and the run's group ids where a press needs one:
 * no week, no campus list, no address. The fingerprint of the plan
 * (`print`), which "Use these groups" sends back so a plan that has changed
 * since it was shown is never used, is added on the server. Pure.
 */

export type SuggestRow = {
  key: string;
  name: string;
  /** "Tuesdays, 3pm to 5pm", or for a new group "New group, Fridays, 1pm to 3pm". */
  when: string;
  /** "{n} of {N}": its people after the suggestion, against its size. */
  people: string;
  /** The board's own "{n} over" once its people and the offers naming it pass its size; null otherwise. */
  over: string | null;
  fits: string;
  /** Nobody in it after the suggestion. */
  empty: boolean;
  changes: { text: string; sub: string | null }[];
};

export type SuggestTable = { campus: string; rows: SuggestRow[] };

export type SuggestLine = {
  /** Set in bold before `text`, or null. */
  strong: string | null;
  text: string;
  /** "Ask if they can get elsewhere" for this person (no group possible at their campus). */
  ask: { uid: string; name: string } | null;
};

export type SuggestBox = { heading: string; lines: SuggestLine[] };

export type SuggestCouldnt = SuggestLine & {
  /** "Add a room" for this group of the run. */
  room: { groupId: string; groupName: string } | null;
  /** "Choose a campus" for this group of the run. */
  campus: { groupId: string; groupName: string } | null;
};

export type SuggestView = {
  /** The plan's fingerprint: "Use these groups" sends it back. */
  print: string;
  /**
   * Nobody is left to place, and the sentence that says so: "Everybody is placed. There is nothing to suggest." when
   * everybody is, and "Nobody is left to place. There is nothing to suggest." when somebody held back is not (or
   * nobody holds a place). Null while anybody is left to place.
   */
  nothing: string | null;
  placed: { strong: string; rest: string };
  columns: typeof COLUMNS;
  tables: SuggestTable[];
  boxes: SuggestBox[];
  couldnt: SuggestCouldnt[];
  /** How many people it places: "Use these groups" is shut at none. */
  places: number;
  /** "Ask if they can get elsewhere" has been tested as it is worded now. */
  askTested: boolean;
};

/** Everybody the plan was worked out over, as the dialog names them. */
export type SuggestPersonFacts = {
  uid: string;
  name: string;
  campuses: CampusAnswer;
  week: PaintedWeek;
  /** Placed in a group that still meets before the suggestion (the board's). */
  placed: boolean;
  heldBack: boolean;
};

const byName = (names: ReadonlyMap<string, string>) => (a: string, b: string) =>
  (names.get(a) ?? "").localeCompare(names.get(b) ?? "", "en") || a.localeCompare(b);

/** "Tuesdays, 3pm to 5pm", from a group's weekly time. */
function whenOf(group: SuggestedGroup): string {
  return weeklySlotWords(group.session.weekday, minutesFromTimeLocal(group.session.startTimeLocal) ?? 0, group.session.durationMinutes);
}

export function suggestViewOf(input: {
  plan: CampusPlan;
  people: readonly SuggestPersonFacts[];
  /**
   * The run's groups that still meet, with their room and campus, for "Find a room" and "Choose a campus", and their
   * weekly time, for whether somebody left is free at any time a group meets.
   */
  groups: readonly { id: string; name: string; room: string; campus: GroupCampus | null; session: SessionSlot }[];
  /**
   * The board the plan was worked out over (`placingBoardOf`'s view), for what its panel says of somebody the
   * suggestion leaves: the group "Place in" names and what that placement asks, and its Worth knowing line.
   */
  board: Pick<PlacingBoardView, "people" | "groups">;
  grid: AvailabilityGrid;
  askTested: boolean;
}): Omit<SuggestView, "print"> {
  const { plan } = input;
  const names = new Map(input.people.map((person) => [person.uid, person.name] as const));
  const facts = new Map(input.people.map((person) => [person.uid, person] as const));
  const nameOf = (uid: string) => names.get(uid) ?? "";
  const sortNames = byName(names);
  const where = new Map<string, SuggestedGroup>();
  for (const group of plan.groups) for (const seat of group.adds) where.set(seat.uid, group);
  const adds = plan.groups.reduce((sum, group) => sum + group.adds.length, 0);
  const placedBefore = input.people.filter((person) => person.placed).length;
  const notPlaced = input.people.filter((person) => !person.placed && !person.heldBack).length;
  const everybodyPlaced = input.people.length > 0 && placedBefore === input.people.length;
  const timedGroups = input.groups.filter((group) => hasSessionTime(group.session));
  // Every weekly time a group meets once the suggestion is used: the run's groups with a time, and the new groups it makes.
  const meetTimes = [...timedGroups.map((group) => group.session), ...plan.groups.filter((group) => group.id === null && group.adds.length > 0).map((group) => group.session)];

  function rowOf(group: SuggestedGroup): SuggestRow {
    const weekend = isWeekendDay(group.session.weekday);
    const after = group.count + group.adds.length;
    const takenAfter = after + group.offers;
    const all = group.shares.filter((each) => each.share.kind === "all").length;
    const parts = group.shares
      .filter((each) => each.share.kind === "part" || each.share.kind === "none")
      .map((each) => ({ name: nameOf(each.uid), minutes: each.share.kind === "part" ? each.share.minutes : 0 }))
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
    const changes: SuggestRow["changes"] = [];
    // Its own people together; each campus they came from, and each kind of day, under its own line.
    const own = group.adds.filter((seat) => seat.how === "main").map((seat) => seat.uid).sort(sortNames);
    const quiet = group.adds.filter((seat) => seat.how === "online" || seat.how === "unsaid").map((seat) => seat.uid).sort(sortNames);
    if (group.id === null) {
      const first = [...own, ...quiet];
      if (first.length > 0) changes.push({ text: startsWithWords(first.map(nameOf)), sub: null });
    } else {
      if (own.length > 0) changes.push({ text: addsWords(own.map(nameOf)), sub: group.campus === "online" ? null : MAIN_CAMPUS_IS_HERE });
      if (quiet.length > 0) changes.push({ text: addsWords(quiet.map(nameOf)), sub: null });
    }
    for (const from of MAIN_CAMPUSES) {
      const came = group.adds
        .filter((seat) => seat.how === "also" && facts.get(seat.uid)?.campuses.mainCampus === from)
        .map((seat) => seat.uid)
        .sort(sortNames);
      if (came.length > 0) changes.push({ text: addsWords(came.map(nameOf)), sub: fromCampusWords(from, weekend) });
    }
    const cannot = [...group.cannotGetHere].sort(sortNames).map(nameOf);
    if (changes.length === 0) {
      if (cannot.length > 0) changes.push({ text: alreadyInWords(cannot, true), sub: null });
      else if (after === 0 && group.couldCome.length > 0) changes.push({ text: onlyCouldMakeWords([...group.couldCome].sort(sortNames).map(nameOf)), sub: null });
      else changes.push({ text: NOTHING, sub: null });
    } else if (cannot.length > 0) {
      changes.push({ text: alreadyInWords(cannot, false), sub: null });
    }
    return {
      key: group.key,
      name: group.name,
      when: group.id === null ? newGroupWords(whenOf(group)) : whenOf(group),
      people: `${after} of ${group.size}`,
      over: takenAfter > group.size ? placesLeftWords(takenAfter, group.size) : null,
      fits: fitsWords(all, parts),
      empty: after === 0,
      changes,
    };
  }

  // One table for each campus with a group, the three campuses first, then Online.
  const tables: SuggestTable[] = [];
  for (const campus of [...MAIN_CAMPUSES, "online" as const]) {
    const groups = plan.groups.filter((group) => group.campus === campus);
    if (groups.length === 0) continue;
    tables.push({ campus: CAMPUS_LABEL[campus], rows: groups.map((group) => rowOf(group)) });
  }

  function wentLine(uid: string): SuggestLine | null {
    const name = nameOf(uid);
    const group = where.get(uid);
    if (group) {
      const seat = group.adds.find((each) => each.uid === uid);
      if (seat?.how === "also" && group.campus !== "online") {
        return { strong: null, text: wentElsewhereWords(name, group.campus, isWeekendDay(group.session.weekday), group.name), ask: null };
      }
      if (group.campus === "online") return { strong: null, text: wentOnlineWords(name, group.name), ask: null };
      return { strong: null, text: wentWords(name, group.name), ask: null };
    }
    const left = plan.leftOut.find((each) => each.uid === uid);
    if (left?.reason !== "no-group-possible") return null;
    const parts = noGroupPossibleParts(name);
    return { strong: parts.strong, text: parts.rest, ask: { uid, name } };
  }

  /**
   * WHAT THE BOARD SAYS OF SOMEBODY THE SUGGESTION LEAVES (but no group possible at their campus, which says the
   * board's own words and offers its ask), its own functions called, in this order:
   *  1. no week to read: "yet to say when they're free";
   *  2. the board's "Place in" names a group for them (a group with no campus set, an empty one too few could start,
   *     one that meets when their group on another course does): that group, and what placing them in it asks;
   *  3. every group they are free for is at a campus they said they cannot get to (`whyNoGroupOf`, Send groups' own);
   *  4. what Worth knowing says of their week, or that they are free at no time a group meets, when that is so of
   *     every group once the suggestion is used (the new groups it makes included);
   *  5. "No group fits" only where the board's Worth knowing says it; with nothing the board says, their name alone.
   */
  function leftWords(uid: string, name: string, noWeek: boolean): string {
    const person = facts.get(uid);
    const onBoard = own(input.board.people, uid);
    if (!noWeek && onBoard) {
      const best = onBoard.best ? own(input.board.groups, onBoard.best) : undefined;
      if (best) return boardWouldPlaceWords(name, best.name, barsOfPlacing(input.board, uid, best.id));
      if (person && whyNoGroupOf(person, timedGroups).noneTheyCanGetTo) return noCampusFitsWords(name);
    }
    const summary =
      person && person.week.kind === "given"
        ? weekSummary(
            { uid: person.uid, name, status: "coming", group: null, week: person.week, campuses: person.campuses, confirmedAt: null },
            input.grid,
          )
        : null;
    // Free at no time a group meets only when not a minute of any group's time is in their week, the new ones included.
    const week = person?.week;
    const freeWhenOneMeets = week !== undefined && meetTimes.some((session) => timeShareOf(week, session).kind !== "none");
    const why = whoIsWords({
      noWeek,
      summary,
      mainCampus: person?.campuses.mainCampus != null,
      freeAtNoGroupTime: meetTimes.length > 0 && !freeWhenOneMeets,
    });
    if (why !== null) return placeWords(name, why);
    const worth = onBoard?.worth?.text ?? "";
    return worth === NO_GROUP_FITS || worth.endsWith(bothLines("", NO_GROUP_FITS)) ? noGroupFitsWords(name) : placeOnlyWords(name);
  }

  // A box for each campus whose own people were too few for a new group: where each of them went. Somebody seated at
  // their own campus after all (in its group past its size, or for part of its time) is not one of them; a box with
  // nothing to say of anybody is not drawn (they are under "What else it couldn't do").
  const boxed = new Set<string>();
  const boxes: SuggestBox[] = [];
  for (const { campus, uids } of plan.tooFew) {
    if (uids.length >= FEWEST_TO_START) continue;
    const away = uids.filter((uid) => where.get(uid)?.campus !== campus);
    const lines: SuggestLine[] = [];
    for (const uid of [...away].sort(sortNames)) {
      const line = wentLine(uid);
      if (!line) continue;
      boxed.add(uid);
      lines.push(line);
    }
    if (lines.length === 0) continue;
    boxes.push({ heading: tooFewWords(campus, away.length), lines });
  }

  // What else it couldn't do: each person left (but those a box says), then each group with no room, then each with no campus.
  const couldnt: SuggestCouldnt[] = [];
  for (const left of [...plan.leftOut].sort((a, b) => sortNames(a.uid, b.uid))) {
    if (boxed.has(left.uid)) continue;
    const name = nameOf(left.uid);
    if (left.reason === "no-group-possible") {
      const parts = noGroupPossibleParts(name);
      couldnt.push({ strong: parts.strong, text: parts.rest, ask: { uid: left.uid, name }, room: null, campus: null });
      continue;
    }
    couldnt.push({ strong: null, text: leftWords(left.uid, name, left.reason === "no-week"), ask: null, room: null, campus: null });
  }
  for (const group of plan.groups) {
    const live = group.id === null ? null : input.groups.find((each) => each.id === group.id);
    const room = group.id === null ? "" : (live?.room ?? "");
    if (!needsARoom({ room, campus: group.campus })) continue;
    if (group.id === null && group.adds.length === 0) continue;
    couldnt.push({
      strong: null,
      text: findRoomWords(group.name),
      ask: null,
      room: group.id === null ? null : { groupId: group.id, groupName: group.name },
      campus: null,
    });
  }
  for (const id of plan.untouched) {
    const live = input.groups.find((each) => each.id === id);
    if (!live || live.campus !== null) continue;
    couldnt.push({ strong: null, text: chooseCampusWords(live.name), ask: null, room: null, campus: { groupId: live.id, groupName: live.name } });
  }

  return {
    nothing: notPlaced > 0 ? null : everybodyPlaced ? EVERYBODY_PLACED : NOBODY_LEFT_TO_PLACE,
    placed: placedLede(placedBefore + adds, input.people.length),
    columns: COLUMNS,
    tables,
    boxes,
    couldnt,
    places: adds,
    askTested: input.askTested,
  };
}
