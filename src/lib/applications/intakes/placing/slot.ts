import type { SessionSlot } from "@/lib/admissions/availability";
import type { PaintedWeek } from "@/lib/applications/handover/paintedWeek";
import { hasSessionTime } from "@/lib/applications/handover/times";
import { campusOf, type CampusAnswer, type GroupCampus } from "@/lib/courses/campus";
import { isWeekendDay } from "@/lib/courses/campusPlacing";
import { whoCouldCome, type FreePerson } from "../whenFree/counts";
import { campusFitOf, heldNow, memberCampusLine, newGroupWarningsOf, timeLine, timeShareOf, type NewGroupWarning, type Tone } from "./model";
import { HELD_BACK, MAIN_CAMPUS_IS_HERE, weeklyDayWords } from "./words";
import { cantGetHereLine, facilitatorLine, fromCampusWords, slotCountParts, weekdaysOnlyLine, type FacilitatorTime } from "./startWords";

/**
 * WHO COULD COME TO A NEW GROUP, AS THE DIALOG "START A GROUP AT {CAMPUS}"
 * SAYS IT: for one day, start, length and campus, worked out from the placing
 * reader's people and facilitators (`../whenFree/read.ts`) and handed to the
 * browser as counts, names and words.
 *
 *  - THE COUNT, from `whoCouldCome` (`../whenFree/counts.ts`), the very
 *    function the board's grid counts each hour with: at a campus, those
 *    whose main campus it is and those who can also get there that kind of
 *    day; online, or with no campus chosen yet, everybody not placed who is
 *    free for all of it. NOBODY HELD BACK is counted or put in (a hold counts
 *    by the board's one rule, `heldNow`), so the count is the grid's for the
 *    same slot less the people held back, who are named under it.
 *  - THE PEOPLE it would put in: those counted, each with where they are from
 *    ("Main campus is here", "From {campus}"), and each with the warnings a
 *    placement in it would ask (`newGroupWarningsOf`: a campus they said they
 *    cannot get to, two groups of theirs at once), as facts the dialog words.
 *    Somebody with no main campus on file is counted in neither at a campus,
 *    as on the grid, and is not listed (no words say where they are from).
 *  - THE PEOPLE HELD BACK who could come, each named "Held back": never put
 *    in from here.
 *  - WHO IS FREE AND CAN'T GET THERE, one line each.
 *  - THE PERSON THE DIALOG WAS OPENED FOR, from their panel: listed and put in
 *    whatever the slot (unless held back), with how much of it is in their
 *    time (the board's column line) or, free and unable to get there, the
 *    board's own campus line for a column (`memberCampusLine`).
 *  - EACH FACILITATOR's line: how much of the slot is in their time, their
 *    main campus, and the groups they already run.
 *
 * Pure, with no server import.
 */

/** One of the run's groups that still meets, as the line about a facilitator names it, with who facilitates it. */
export type SlotGroup = { id: string; name: string; session: SessionSlot; facilitatorUids: readonly string[] };

/** Somebody who facilitates one of the run's groups that still meet. */
export type SlotFacilitator = { uid: string; name: string; groupIds: readonly string[]; week: PaintedWeek; campuses: CampusAnswer };

export type SlotInput = {
  /** The people holding a place who are in no group that still meets. */
  notPlaced: readonly FreePerson[];
  groups: readonly SlotGroup[];
  facilitators: readonly SlotFacilitator[];
  session: SessionSlot;
  campus: GroupCampus | null;
  /** The person the dialog was opened for, from their panel, or null. */
  withUid: string | null;
  /** Held back on purpose, as stored (`./heldBack.ts`), by uid: whether a hold counts is `heldNow`'s. */
  heldBack: ReadonlySet<string>;
  /** Their groups on the term's other courses, by uid (`readOtherPlaces`), for the two-groups warning. */
  otherPlaces: ReadonlyMap<string, readonly { courseName: string; sessions: readonly SessionSlot[] }[]>;
};

export type SlotPerson = { uid: string; name: string; line: { text: string; tone: Tone } | null };

/** Somebody it would put in: with the warnings a placement in the new group asks, as facts. */
export type SlotPlaced = SlotPerson & { warnings: NewGroupWarning[] };

export type SlotView = {
  /** The count, the part set in bold apart. */
  count: { strong: string; rest: string };
  /** Who "Put these {n} people in it now" puts in, in the order listed. */
  people: SlotPlaced[];
  /** Held back, and could come: named "Held back", never put in from here. */
  held: SlotPerson[];
  /** "{name} is free then too, but can’t get here.", one each. */
  cannot: string[];
  /** The line under each facilitator, by uid. */
  facilitators: { uid: string; line: string }[];
};

const byName = (a: { name: string; uid: string }, b: { name: string; uid: string }) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid);

/**
 * Whether a hold counts for somebody in no group, by the board's one rule
 * (`heldNow`): in no group by a seat, so only being named the facilitator of
 * a group that still meets puts them in one. The dialog's list and the start
 * route both ask this.
 */
export function heldAmongNotPlaced(heldBack: ReadonlySet<string>, groups: readonly { facilitatorUids: readonly string[] }[]): (uid: string) => boolean {
  const facilitating = new Set(groups.flatMap((group) => group.facilitatorUids));
  return (uid) => heldNow(heldBack, uid, facilitating.has(uid));
}

const firstWordOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** How much of the slot is in somebody's time, as the facilitator's line says it. */
function timeOf(week: PaintedWeek, session: SessionSlot): FacilitatorTime {
  const share = timeShareOf(week, session);
  return share.kind === "part" ? { kind: "part", minutes: share.minutes } : { kind: share.kind };
}

/**
 * The line under the person the dialog was opened for, when the slot does not
 * count them: free and unable to get there, the board's own campus line for a
 * column (on a weekday "⚠ {their campus}, group at {its campus}", at a
 * weekend "⚠ {its campus}, not at weekends"); else how much of it is theirs.
 */
function pinnedLine(person: FreePerson, session: SessionSlot, campus: GroupCampus | null): SlotPerson["line"] {
  const meets = campusOf(campus);
  if (meets && meets !== "online" && campusFitOf(person.campuses, { session, campus: meets }) === "cannot-get-to") {
    const line = memberCampusLine(person.campuses, { session, campus: meets });
    if (line) return line;
  }
  return timeLine(timeShareOf(person.week, session), session.durationMinutes);
}

export function slotView(input: SlotInput): SlotView {
  const { session } = input;
  const campus = campusOf(input.campus);
  const atCampus = campus !== null && campus !== "online";
  const isHeld = heldAmongNotPlaced(input.heldBack, input.groups);
  const notPlaced = input.notPlaced.filter((person) => !isHeld(person.uid));
  const heldPeople = input.notPlaced.filter((person) => isHeld(person.uid));
  const who = whoCouldCome(notPlaced, session, campus);
  const warningsOf = (person: FreePerson) => newGroupWarningsOf(person, input.otherPlaces.get(person.uid) ?? [], { session, campus });

  const here: SlotPlaced[] = [...who.here].sort(byName).map((person) => ({
    uid: person.uid,
    name: person.name,
    line: atCampus ? { text: MAIN_CAMPUS_IS_HERE, tone: "quiet" } : null,
    warnings: warningsOf(person),
  }));
  const also: SlotPlaced[] = [...who.also].sort(byName).map((person) => ({
    uid: person.uid,
    name: person.name,
    line: person.campuses.mainCampus ? { text: fromCampusWords(person.campuses.mainCampus), tone: "quiet" } : null,
    warnings: warningsOf(person),
  }));
  const people = [...here, ...also];

  // The person the dialog was opened for is put in whatever the slot, first when the slot does not count them; never when held back.
  const pinned = input.withUid ? input.notPlaced.find((person) => person.uid === input.withUid) : undefined;
  const pinnedHeld = pinned !== undefined && isHeld(pinned.uid);
  if (pinned && !pinnedHeld && !people.some((person) => person.uid === pinned.uid)) {
    people.unshift({ uid: pinned.uid, name: pinned.name, line: pinnedLine(pinned, session, campus), warnings: warningsOf(pinned) });
  }

  // Held back and could come (and the person the dialog was opened for, when held back): named, never put in.
  const heldWho = whoCouldCome(heldPeople, session, campus);
  const heldListed = [...heldWho.here, ...heldWho.also];
  if (pinned && pinnedHeld && !heldListed.some((person) => person.uid === pinned.uid)) heldListed.push(pinned);
  const held: SlotPerson[] = heldListed.sort(byName).map((person) => ({ uid: person.uid, name: person.name, line: { text: HELD_BACK, tone: "quiet" } }));

  const cannot = [...who.cannot]
    .filter((each) => each.person.uid !== pinned?.uid)
    .sort((a, b) => byName(a.person, b.person))
    .map((each) => (each.weekdaysOnly ? weekdaysOnlyLine(each.person.name) : cantGetHereLine(each.person.name)));

  // "Nobody else can get here at weekends." only when it is so: everybody not placed outside those counted said they cannot get there then.
  const counted = new Set([...who.here, ...who.also].map((person) => person.uid));
  const nobodyElse =
    atCampus &&
    input.notPlaced.every((person) => counted.has(person.uid) || campusFitOf(person.campuses, { session, campus }) === "cannot-get-to");

  const groupsById = new Map(input.groups.map((group) => [group.id, group] as const));
  const facilitators = [...input.facilitators].sort(byName).map((facilitator) => ({
    uid: facilitator.uid,
    line: facilitatorLine({
      firstName: firstWordOf(facilitator.name),
      time: timeOf(facilitator.week, session),
      mainCampus: facilitator.campuses.mainCampus,
      runs: facilitator.groupIds
        .map((id) => groupsById.get(id))
        .filter((group): group is SlotGroup => group !== undefined)
        .map((group) => ({ name: group.name, day: hasSessionTime(group.session) ? weeklyDayWords(group.session.weekday) : "" })),
    }),
  }));

  return {
    count: slotCountParts({ campus, weekend: isWeekendDay(session.weekday), here: who.here.length, also: who.also.length, notPlaced: notPlaced.length, nobodyElse }),
    people,
    held,
    cannot,
    facilitators,
  };
}
