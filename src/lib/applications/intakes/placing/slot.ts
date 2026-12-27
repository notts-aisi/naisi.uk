import type { SessionSlot } from "@/lib/admissions/availability";
import type { PaintedWeek } from "@/lib/applications/handover/paintedWeek";
import { hasSessionTime } from "@/lib/applications/handover/times";
import { campusOf, type CampusAnswer, type GroupCampus } from "@/lib/courses/campus";
import { isWeekendDay } from "@/lib/courses/campusPlacing";
import { whoCouldCome, type FreePerson } from "../whenFree/counts";
import { campusFitOf, timeLine, timeShareOf, type Tone } from "./model";
import { MAIN_CAMPUS_IS_HERE, WARNING_MARK, groupAtWords, weeklyDayWords } from "./words";
import { cantGetHereLine, facilitatorLine, fromCampusWords, slotCountParts, weekdaysOnlyLine, type FacilitatorTime } from "./startWords";

/**
 * WHO COULD COME TO A NEW GROUP, AS THE DIALOG "START A GROUP AT {CAMPUS}"
 * SAYS IT: for one day, start, length and campus, worked out from the placing
 * reader's people and facilitators (`../whenFree/read.ts`) and handed to the
 * browser as counts, names and words.
 *
 *  - THE COUNT, from `whoCouldCome` (`../whenFree/counts.ts`), the very
 *    function the board's grid counts each hour with, so a slot's count here
 *    is the grid's for the same slot: at a campus, those whose main campus it
 *    is and those who can also get there that kind of day; online, or with
 *    no campus chosen yet, everybody not placed who is free for all of it.
 *  - THE PEOPLE it would put in: those counted, each with where they are from
 *    ("Main campus is here", "From {campus}"). Somebody with no main campus
 *    on file is counted in neither at a campus, as on the grid, and is not
 *    listed (no words say where they are from).
 *  - WHO IS FREE AND CAN'T GET THERE, one line each.
 *  - THE PERSON THE DIALOG WAS OPENED FOR, from their panel: listed and put in
 *    whatever the slot, with how much of it is in their time (the board's
 *    column line) or, free and unable to get there, the board's warning line.
 *  - EACH FACILITATOR's line: how much of the slot is in their time, their
 *    main campus, and the groups they already run.
 *
 * Pure, with no server import.
 */

/** One of the run's groups that still meets, as the line about a facilitator names it. */
export type SlotGroup = { id: string; name: string; session: SessionSlot };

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
};

export type SlotPerson = { uid: string; name: string; line: { text: string; tone: Tone } | null };

export type SlotView = {
  /** The count, the part set in bold apart. */
  count: { strong: string; rest: string };
  /** Who "Put these {n} people in it now" puts in, in the order listed. */
  people: SlotPerson[];
  /** "{name} is free then too, but can’t get here.", one each. */
  cannot: string[];
  /** The line under each facilitator, by uid. */
  facilitators: { uid: string; line: string }[];
};

const byName = (a: { name: string; uid: string }, b: { name: string; uid: string }) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid);

const firstWordOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** How much of the slot is in somebody's time, as the facilitator's line says it. */
function timeOf(week: PaintedWeek, session: SessionSlot): FacilitatorTime {
  const share = timeShareOf(week, session);
  return share.kind === "part" ? { kind: "part", minutes: share.minutes } : { kind: share.kind };
}

/** The line under the person the dialog was opened for, when the slot does not count them. */
function pinnedLine(person: FreePerson, session: SessionSlot, campus: GroupCampus | null): SlotPerson["line"] {
  const meets = campusOf(campus);
  const main = person.campuses.mainCampus;
  if (meets && meets !== "online" && main && campusFitOf(person.campuses, { session, campus: meets }) === "cannot-get-to") {
    return { text: `${WARNING_MARK} ${groupAtWords(main, meets)}`, tone: "warn" };
  }
  return timeLine(timeShareOf(person.week, session), session.durationMinutes);
}

export function slotView(input: SlotInput): SlotView {
  const { session, notPlaced } = input;
  const campus = campusOf(input.campus);
  const who = whoCouldCome(notPlaced, session, campus);
  const atCampus = campus !== null && campus !== "online";

  const here: SlotPerson[] = [...who.here].sort(byName).map((person) => ({
    uid: person.uid,
    name: person.name,
    line: atCampus ? { text: MAIN_CAMPUS_IS_HERE, tone: "quiet" } : null,
  }));
  const also: SlotPerson[] = [...who.also].sort(byName).map((person) => ({
    uid: person.uid,
    name: person.name,
    line: person.campuses.mainCampus ? { text: fromCampusWords(person.campuses.mainCampus), tone: "quiet" } : null,
  }));
  const people = [...here, ...also];

  // The person the dialog was opened for is put in whatever the slot, first when the slot does not count them.
  const pinned = input.withUid ? notPlaced.find((person) => person.uid === input.withUid) : undefined;
  if (pinned && !people.some((person) => person.uid === pinned.uid)) {
    people.unshift({ uid: pinned.uid, name: pinned.name, line: pinnedLine(pinned, session, campus) });
  }

  const cannot = [...who.cannot]
    .filter((each) => each.person.uid !== pinned?.uid)
    .sort((a, b) => byName(a.person, b.person))
    .map((each) => (each.weekdaysOnly ? weekdaysOnlyLine(each.person.name) : cantGetHereLine(each.person.name)));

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
    count: slotCountParts({ campus, weekend: isWeekendDay(session.weekday), here: who.here.length, also: who.also.length, notPlaced: notPlaced.length }),
    people,
    cannot,
    facilitators,
  };
}
