import { dueSessionOf, ownGroupOf } from "@/lib/courses/dueAt/rule";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { ownSessionThatWeek } from "@/lib/courses/visit/deadline";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { sessionModeForWeek, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { weekdayOfKey } from "./pageWords";
import { ALREADY_OVER, FULL_THIS_WEEK, placesWords } from "./words";

/**
 * A PARTICIPANT'S FOUR CHOICES ON AN INTAKE'S COURSE, AS A SESSION CARD
 * DRAWS THEM: the shape the server hands the card (`FourChoicesView`, worked
 * out by `./load.ts`), and the pure parts of it: which week the card is
 * about, and the tag beside each of the week's other sessions.
 *
 * Who is due where is asked of the one rule (`src/lib/courses/dueAt/`): the
 * session a place is due at in a week (`dueSessionOf`: a one-week visit's
 * host, or their own group's) and the group they belong to (`ownGroupOf`).
 * Nothing here reads a place's visits itself. Pure: no reads, no clock but
 * the `now` handed in.
 */

/**
 * When a session is, as the pages after the card draw it (its day, and its
 * start and end times): its London day, and its start and end as instants
 * (ISO strings), each null when the session has no date or time to work one
 * out from (`sessionInstants`). Worked out on the server, never on the page.
 */
export type SessionWhen = {
  /** "2027-02-23", London; "" with no date. */
  dateKey: string;
  startsAt: string | null;
  endsAt: string | null;
};

/** One of the week's other sessions, as the card lists it under "Go to another session this week". */
export type SwapSessionView = SessionWhen & {
  groupId: string;
  groupName: string;
  /** "Tue 23 Feb", London. */
  day: string;
  /** "6pm", or "" with no time set. */
  time: string;
  /** The room, or "" with none set and for a week held online (`sessionModeForWeek`: no room to go to). */
  room: string;
  /**
   * The session is held online for everybody that week (the week set online,
   * or the group meeting online: `heldOnline`, as joining online asks it), so
   * going to it counts as coming online, not in person. Worked out on the
   * server from the group's own week; nothing else of the session is sent for it.
   */
  heldOnline: boolean;
  /**
   * The group's facilitators who still stand behind the role, named as the
   * names rule names them to the reader (`nameForViewer`: the name they go
   * by, to a participant); empty: "Facilitator to be confirmed".
   */
  facilitators: string[];
  /**
   * Somebody GIVEN that session to cover who still holds it, named the same
   * way; null with none, and null for an admin or the course's lead who took
   * the register themselves (nobody is told of that kind).
   */
  covering: string | null;
  /** Places left this week, or null for no limit. Below 0 is full. */
  placesLeft: number | null;
  full: boolean;
  /** The session has started. */
  over: boolean;
  /** Beside it: "Full this week", "3 places", "Already over", or "" for no limit. */
  tag: string;
  /** Whether "Go to this one" is offered: the server would write it now. */
  offered: boolean;
  /** Who a press tells, and that nobody approves it: "Ines and Bram are told. Nobody has to approve it." Empty when not offered. */
  told: string;
};

export type FourChoicesView = {
  weekNumber: number;
  /**
   * Their own group's session that week: where "Miss this week" and their
   * own "Joining online" write. With the group's name, the session's day,
   * start time, room and instants, its facilitators and who is covering it,
   * each as for one of the week's other sessions.
   */
  own: SessionWhen & {
    groupId: string;
    groupName: string;
    sessionKey: string;
    day: string;
    started: boolean;
    time: string;
    room: string;
    facilitators: string[];
    covering: string | null;
  };
  /**
   * After an absence: "You missed Tuesday’s session.", only when the register
   * says so: they were due at their own group's session that week (never
   * after a swap to a later one), that session has ENDED (never while it
   * runs), it was HELD (never one its facilitators marked as not held), its
   * register is FINISHED (never between the session's end and that press),
   * and their own line does not say they came.
   */
  afterAbsence: { words: string } | null;
  /**
   * A one-week visit of theirs that week: the host, until when it can be
   * cancelled (an instant), null once it can't, and who that visit's emails
   * told (`told`: both groups' facilitators with standing and an address,
   * named as the names rule names them to the reader; never the person).
   * `theirOwn`: the person pressed it themselves (the visit's `arrangedByUid`
   * is their own uid); false for a visit the course's lead or an admin
   * arranged, which keeps the card such a visit always had.
   */
  visiting: { groupId: string; until: string | null; told: string[]; theirOwn: boolean } | null;
  swap: { offered: boolean; sessions: SwapSessionView[] };
  /**
   * Joining online the session they are due at that week. `at`: that session
   * (their own group's, or the host's in a week they go to another group's),
   * by group and register key, where the page's "Join online" writes; null
   * when the card's "Joining online" answer is not about it.
   */
  online: { offered: boolean; said: boolean; refusal: string | null; at: { groupId: string; sessionKey: string } | null };
  /** `facilitators`: who saying it tells (the group's facilitators with standing and an address, never the person), named as above; empty while not offered. */
  miss: { offered: boolean; told: boolean; words: string; facilitators: string[] };
  move: { offered: boolean; words: string };
};

/** The tag beside one of the week's other sessions. */
/** When a session is, as instants: worked out on the server, never on a page. */
export function whenOf(session: ResolvedSession): SessionWhen {
  const { startsAt, endsAt } = sessionInstants(session);
  return { dateKey: session.dateKey, startsAt: startsAt ? startsAt.toISOString() : null, endsAt: endsAt ? endsAt.toISOString() : null };
}

/** A session's room as a participant is told it: none for a week held online, where there is no room to go to (the session card's own rule). */
export function roomOf(group: CourseGroupDoc, session: ResolvedSession): string {
  return sessionModeForWeek(group, session.weekId) === "virtual" ? "" : (session.session.location ?? "").trim();
}

/** Whether a session has started by `now`: one with no start worked out never has. */
export function hasStarted(session: ResolvedSession, now: Date): boolean {
  const { startsAt } = sessionInstants(session);
  return startsAt !== null && startsAt.getTime() <= now.getTime();
}

export function sessionTag(input: { placesLeft: number | null; over: boolean }): string {
  if (input.over) return ALREADY_OVER;
  if (input.placesLeft === null) return "";
  return input.placesLeft <= 0 ? FULL_THIS_WEEK : placesWords(input.placesLeft);
}

/** "Tuesday", from a London civil date ("2027-02-23"); "" for none. */
export function weekdayOf(dateKey: string): string {
  return weekdayOfKey(dateKey);
}

function started(session: ResolvedSession, now: Date): boolean {
  const { startsAt } = sessionInstants(session);
  return startsAt !== null && startsAt.getTime() <= now.getTime();
}

/** A live group's first session of a week, dated and not called off; null with none. */
export function weekSessionOf(run: CourseRunDoc, group: CourseGroupDoc | null, weekNumber: number): ResolvedSession | null {
  return ownSessionThatWeek(run, group, weekNumber);
}

/**
 * THE SESSION A PLACE IS DUE AT IN A WEEK, with its group: in a week they go
 * to another group's session, the host's; otherwise the session of the group
 * they belong to that week (`dueSessionOf`, the one rule). That group's
 * first session of the week, dated and not called off (`weekSessionOf`), on
 * a group of the run that still meets. Null with none.
 *
 * The one pairing of a week with a session for both paths: the card asks it
 * for the week it is about, and "Joining online" asks it for a week asked by
 * number (`joiningOnlineFor` with a week), so the two answers are always
 * about the same session.
 */
export function dueSessionInWeek(
  run: CourseRunDoc,
  place: Pick<CourseEnrolmentDoc, "groupId" | "groupsByWeek" | "visits">,
  groups: readonly CourseGroupDoc[],
  weekNumber: number,
): { group: CourseGroupDoc; session: ResolvedSession } | null {
  const due = dueSessionOf(place, weekNumber);
  const group = due ? (groups.find((each) => each.id === due.groupId && each.runId === run.id && !each.archived) ?? null) : null;
  const session = weekSessionOf(run, group, weekNumber);
  return group && session ? { group, session } : null;
}

/**
 * THE WEEKS THE CARD COULD BE ABOUT: `next`, the soonest week (from the week
 * they joined) whose session they are due at has not started; `absence`, the
 * latest week their own group's session has started while they were due at
 * it and another live group's session that week is still to come (whether
 * they came is the caller's to ask, from the register).
 */
export function candidateWeeks(
  run: CourseRunDoc,
  groups: readonly CourseGroupDoc[],
  place: Pick<CourseEnrolmentDoc, "groupId" | "groupsByWeek" | "visits" | "joinedWeekNumber">,
  now: Date,
): { next: number | null; absence: number | null } {
  const live = groups.filter((group) => !group.archived && group.runId === run.id);
  const byId = (id: string | null) => live.find((group) => group.id === id) ?? null;
  const weeks = [...new Set(live.flatMap((group) => resolveSessions(run, group).map((session) => session.weekNumber)))]
    .filter((week) => week >= place.joinedWeekNumber)
    .sort((a, b) => a - b);
  let next: number | null = null;
  let absence: number | null = null;
  for (const week of weeks) {
    const due = dueSessionOf(place, week);
    if (!due) continue;
    const dueSession = weekSessionOf(run, byId(due.groupId), week);
    if (next === null && dueSession && !started(dueSession, now)) next = week;
    const ownId = ownGroupOf(place, week);
    const own = weekSessionOf(run, byId(ownId), week);
    if (due.how !== "own" || !own || !started(own, now)) continue;
    const later = live.some((group) => group.id !== ownId && (() => {
      const other = weekSessionOf(run, group, week);
      return other !== null && !started(other, now);
    })());
    if (later) absence = week;
  }
  return { next, absence };
}

/**
 * The week the card is about: the week of an absence, when there is one
 * before the next week and they did not come (`came`), else the next week.
 * Null with neither.
 */
export function cardWeekOf(weeks: { next: number | null; absence: number | null }, came: (weekNumber: number) => boolean): number | null {
  if (weeks.absence !== null && (weeks.next === null || weeks.absence < weeks.next) && !came(weeks.absence)) return weeks.absence;
  return weeks.next;
}

/**
 * Whether the page "Can’t make it" opens has nothing for its week: the week is
 * over (their own group's session has started, and so has every other session
 * of the week the answer lists, the host's among them in a week they go to
 * another group's), nothing is offered (another session, joining online,
 * missing it) and nothing is said (that they will miss it, or are joining
 * online). Such a week, opened by its address, goes to the course's home, as
 * the older "Miss this week" page sent anybody with nothing to miss.
 */
export function nothingForTheWeek(view: FourChoicesView): boolean {
  const over = view.own.started && view.swap.sessions.every((each) => each.over);
  const offered = view.swap.offered || (view.online.offered && !view.online.said) || view.miss.offered;
  const said = view.miss.told || view.online.said;
  return over && !offered && !said;
}
