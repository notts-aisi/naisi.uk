import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { readOwnFeedback } from "@/lib/courses/feedback/readers";
import { ownRequestsIn } from "@/lib/courses/excused/ask";
import { firstNameOfUser, fullNameOfUser, readNamingProgramme, standingUserOf } from "@/lib/courses/programmeLead";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { EXCUSED_IN_ADVANCE, attendanceDocId } from "@/lib/firestore/courseAttendance";
import { boxIsWritten, isOwnBoxResponse } from "@/lib/firestore/courseExercises";
import { isWordCountedAnswer } from "@/lib/courses/writtenAnswers/model";
import {
  courseEnrolmentId,
  groupForWeek,
  normalizeCourseEnrolment,
  placementIsNamedTo,
  placementIsTold,
  type CourseEnrolmentDoc,
} from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun, weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import { sessionKeyParts } from "../excused/model";
import { belonging, sessionsByWeekGroup, sessionsWithGroup } from "../groupsByWeek";
import { moveLimitRefusal } from "./limits";
import type { MoveLineView, MovePreviewView } from "./view";
import { moveWeekOf, weeksThatCome, type MoveWeek } from "./week";
import {
  LINE_LABEL,
  MOVE_REFUSAL,
  alreadyInWords,
  archivedWords,
  attendanceLineWords,
  copiesLineWords,
  facilitatesWords,
  fullWords,
  groupChoiceWords,
  groupLineWords,
  lateLineWords,
  leftBehindWords,
  moveButtonWords,
  newFacilitatorsEmailWords,
  newHasMetWords,
  newHasNoneWords,
  notToldWords,
  oldFacilitatorsEmailWords,
  oldHasNoneLeftWords,
  oldHasNoneSetWords,
  oldNoLongerMeetsWords,
  oldOffWords,
  oldStillToComeWords,
  personEmailWords,
  registersLineWords,
  skipsOldSessionWords,
  toPersonHeading,
  toldLineWords,
  weekStatedWords,
  weeksStayWords,
  workLineWords,
  writtenAheadWords,
  type GroupLineFacts,
  type LeftBehind,
  type MoveEmailFacts,
  type MoveEmailWords,
  visitsAheadWords,
} from "./words";

/**
 * MOVING SOMEBODY TO ANOTHER GROUP FOR GOOD, MID-TERM: what a move WOULD do,
 * worked out once for the page (`.../programmes/[programmeId]/people/[uid]/move`),
 * the route's preview and the route's save, so the three can never say
 * different things.
 *
 * WHO MAY is the caller's: the page and the route ask `loadProgrammeRun`
 * first (an admin or the programme's lead). Nothing here asks again.
 *
 * WHAT IS READ: the run, its groups (one equality), the person's place, the
 * accounts of the person and of every group's facilitators (one read), the
 * programme that names the run (an incubator has one group), and for the
 * group chosen: the person's feedback on the run (who gave it), their
 * requests to be excused, the old group's registers from the week of the
 * move on, and both groups' copies of each week before it. NOTHING HERE
 * WRITES OR EMAILS.
 *
 * WHO IS TOLD is decided by ONE function (`moveRecipients`), asked by the
 * preview with the accounts read here and by the save inside its
 * transaction with the accounts read there: the person, when they have an
 * address; and each facilitator of the two groups who still stands behind the
 * role and has an address, never the person moved and never whoever pressed.
 * Somebody who facilitates both groups is told once, as one of the new
 * group's. The button counts exactly those.
 *
 * ON A RUN AN INTAKE OF A PER-COURSE TERM NAMES (`intakeNamingRun`, read
 * with the facts as `intake`) a group's places are no wall, as on its
 * placing board: a group at or over its size is offered like any other and
 * never refused, and the board's own sentence for it is asked before the
 * press goes (`./size.ts`). There a group is counted once, as the board
 * counts it (`BoardGroupSize`, handed in by the caller that read the board):
 * the choice's "{n} people" and the group line's "which then has {n}" say
 * the board's count, never the run's own seats beside it. On every other run
 * a full group is refused, and every count is the run's, exactly as before.
 */

/** A refusal: the status a route answers with and its one sentence. */
export type MoveRefusal = { ok: false; status: number; error: string };

/** Everything read about the person and the run, before a group is chosen. */
export type MoveFacts = {
  run: CourseRunDoc;
  /** Every group of the run, archived ones included. */
  groups: CourseGroupDoc[];
  place: CourseEnrolmentDoc;
  from: CourseGroupDoc;
  person: { uid: string; name: string; firstName: string; email: string };
  /** The accounts read: the person's and every group's facilitators'. */
  accounts: Map<string, Record<string, unknown>>;
  /**
   * The intake of a per-course term that names the run (`intakeNamingRun`),
   * or null. On its run a group's places are no wall: the placing board's
   * size warning is asked instead (`./size.ts`).
   */
  intake: { termId: string; intakeId: string } | null;
};

/**
 * One group as the intake's placing board counts it, on a run an intake
 * names (`./size.ts`, from one read of the board): its count (`groupCountOf`,
 * the people who hold a place in it, each once), its size, and the board's
 * own sentence for it when it is at or over that size.
 */
export type BoardGroupSize = { count: number; size: number; sentence: string | null };

/** One choice under "Move to": a group of the run that still meets, other than theirs. */
export type MoveChoice = { groupId: string; name: string; words: string; full: boolean };

/** Somebody the move emails. */
export type MoveRecipient = {
  uid: string;
  firstName: string;
  email: string;
  /** Whose email they are sent: the person's, or the new or the old group's facilitators'. */
  as: "person" | "new" | "old";
};

/** One line of "What will happen". */
export type MoveLine = MoveLineView;

/** What a move to one group would do, as the page draws it and the save sends it. */
export type MovePlan = {
  toGroupId: string;
  toName: string;
  weekNumber: number;
  /** "Week 3 · Group F meets Thu 19 Nov". */
  weekStated: string;
  /** "Weeks 1 and 2 stay with Group C, where Leo met.", or "". */
  weeksStay: string;
  /** "Leo won’t go to Group C’s session on Wed 11 Nov. ...". */
  skipsOld: string;
  lines: MoveLine[];
  /** "Told": "3 emails" and the rest of its line. */
  told: { count: string; rest: string };
  /** The email to the person, as it will be sent. Null when they have no address. */
  personEmail: { heading: string; words: MoveEmailWords } | null;
  button: string;
  recipients: MoveRecipient[];
  emails: number;
  /** The facts every email is written from. */
  emailFacts: MoveEmailFacts;
  /** The old group's facilitators who gave this person feedback (by uid). */
  feedbackFrom: string[];
};

/** What the page and the preview answer about one group. */
export type MoveOutcome = { ok: true; plan: MovePlan } | MoveRefusal;

/** Where the plan reads its accounts from: one read outside a transaction, or the transaction's. */
type ReadAll = (refs: DocumentReference[]) => Promise<DocumentSnapshot[]>;

/** The accounts of these people, by uid: one read. */
async function accountsOf(readAll: ReadAll, db: Firestore, uids: Iterable<string>): Promise<Map<string, Record<string, unknown>>> {
  const wanted = [...new Set([...uids].filter((uid) => uid && !uid.includes("/")))];
  const out = new Map<string, Record<string, unknown>>();
  if (wanted.length === 0) return out;
  for (const snap of await readAll(wanted.map((uid) => db.collection("users").doc(uid)))) {
    if (snap.exists) out.set(snap.id, (snap.data() ?? {}) as Record<string, unknown>);
  }
  return out;
}

function emailOf(data: Record<string, unknown> | undefined): string {
  return typeof data?.email === "string" ? data.email.trim() : "";
}

/** A group's line facts: its slot and its facilitators by first name, never `reader`'s own. */
function lineFacts(group: CourseGroupDoc, accounts: Map<string, Record<string, unknown>>, reader: string): GroupLineFacts {
  return {
    name: group.name.trim(),
    session: group.session,
    facilitatorFirstNames: group.facilitatorUids
      .filter((uid) => uid !== reader)
      .map((uid) => {
        const data = accounts.get(uid);
        return data ? firstNameOfUser(data) : "";
      })
      .filter(Boolean),
  };
}

/** A group's facilitators who still stand behind the role, by uid. */
function standingFacilitators(group: Pick<CourseGroupDoc, "facilitatorUids">, accounts: Map<string, Record<string, unknown>>): string[] {
  return group.facilitatorUids.filter((uid) => {
    const data = accounts.get(uid);
    return data !== undefined && isNamedWithStanding(standingUserOf(uid, data), "courseGroups.facilitatorUids", group.facilitatorUids);
  });
}

/**
 * WHO A MOVE EMAILS, the one answer the preview and the send both ask: the
 * person, with an address; then each facilitator of the new group, then of
 * the old, who stands behind the role and has an address, never the person
 * moved and never whoever pressed, and once each (somebody who facilitates
 * both groups is told as one of the new group's). A group's facilitators are
 * told only of somebody named to them (`placementIsNamedTo`), asked of the
 * seat as it is BEFORE the move (`place`): a staff move writes no acceptance,
 * so somebody still asked to accept their group was named in neither group,
 * and somebody who accepted any group, the one they leave or one before it,
 * is named in both, however many times they have been moved.
 */
export function moveRecipients(input: {
  person: { uid: string; email: string; firstName: string };
  place: Pick<CourseEnrolmentDoc, "groupReplyBy" | "groupAcceptedAt" | "groupAcceptedGroupId">;
  from: Pick<CourseGroupDoc, "id" | "facilitatorUids">;
  to: Pick<CourseGroupDoc, "facilitatorUids">;
  accounts: Map<string, Record<string, unknown>>;
  actorUid: string;
}): MoveRecipient[] {
  const out: MoveRecipient[] = [];
  if (input.person.email) out.push({ uid: input.person.uid, firstName: input.person.firstName, email: input.person.email, as: "person" });
  const seen = new Set([input.person.uid, input.actorUid]);
  const named = placementIsNamedTo(input.place, { staff: false });
  for (const [as, group] of [
    ["new", input.to],
    ["old", input.from],
  ] as const) {
    if (!named) continue;
    for (const uid of standingFacilitators(group, input.accounts)) {
      if (seen.has(uid)) continue;
      const data = input.accounts.get(uid);
      const email = emailOf(data);
      if (!email) continue;
      seen.add(uid);
      out.push({ uid, firstName: data ? firstNameOfUser(data) : "", email, as });
    }
  }
  return out;
}

/**
 * WHETHER A RUN TAKES A MOVE AT ALL, from the run alone: never one being
 * destroyed, one that is over (completed or cancelled), or one that is
 * archived. The route asks it before anything else is read and again inside
 * the save's transaction, and the ways in (the People tab's menu, a group's
 * page) ask it before they offer a move. Null when it does.
 */
export function runMoveRefusal(run: Pick<CourseRunDoc, "status" | "archived">, destroying: boolean): string | null {
  if (destroying) return MOVE_REFUSAL.runGone;
  if (run.status === "completed" || run.status === "cancelled") return MOVE_REFUSAL.runOver;
  if (run.archived) return MOVE_REFUSAL.runArchived;
  return null;
}

/**
 * Whether a place could be moved, by what is known of it alone: an active
 * learner's place in a group, told by Publish, of somebody who facilitates no
 * group of the run that still meets (they sit only in the group they run).
 * The ways in offer a move only for such a place; the route refuses the rest
 * in one sentence each.
 */
export function placeTakesMove(
  place: Pick<CourseEnrolmentDoc, "uid" | "role" | "status" | "groupId" | "selfEnrolled" | "allocatedEmailAt">,
  liveGroups: readonly Pick<CourseGroupDoc, "facilitatorUids">[],
): boolean {
  return (
    place.role === "learner" &&
    place.status === "active" &&
    Boolean(place.groupId) &&
    placementIsTold(place) &&
    !liveGroups.some((group) => group.facilitatorUids.includes(place.uid))
  );
}

/** Reads the person's place on the run and decides whether anything can be moved at all. */
export async function readMoveFacts(db: Firestore, runId: string, uid: string): Promise<{ ok: true; facts: MoveFacts } | MoveRefusal> {
  const [runSnap, groupSnap, placeSnap] = await Promise.all([
    db.collection("courseRuns").doc(runId).get(),
    db.collection("courseGroups").where("runId", "==", runId).get(),
    db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get(),
  ]);
  if (!runSnap.exists) return { ok: false, status: 409, error: MOVE_REFUSAL.runGone };
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const runRefusal = runMoveRefusal(run, (runSnap.data() ?? {}).destroying === true);
  if (runRefusal) return { ok: false, status: 409, error: runRefusal };
  const groups = groupSnap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => group.runId === run.id);
  const live = groups.filter((group) => !group.archived);
  const naming = await readNamingProgramme(db, run.id);
  // An incubator, and any run with one group, has nothing to move to.
  if (naming?.kind === "incubator" || live.length < 2) return { ok: false, status: 409, error: MOVE_REFUSAL.oneGroup };

  const place = placeSnap.exists ? normalizeCourseEnrolment(placeSnap.id, placeSnap.data() ?? {}) : null;
  if (!place || place.runId !== run.id || place.uid !== uid || place.role !== "learner" || place.status !== "active" || !place.groupId) {
    return { ok: false, status: 404, error: MOVE_REFUSAL.noPlace };
  }
  const from = groups.find((group) => group.id === place.groupId) ?? null;
  if (!from) return { ok: false, status: 404, error: MOVE_REFUSAL.noPlace };

  const accounts = await accountsOf((refs) => db.getAll(...refs), db, [uid, ...groups.flatMap((group) => group.facilitatorUids)]);
  const data = accounts.get(uid);
  const person = {
    uid,
    name: data ? fullNameOfUser(data) : "NAISI member",
    firstName: (data ? firstNameOfUser(data) : "") || (data ? fullNameOfUser(data) : ""),
    email: emailOf(data),
  };
  if (!placementIsTold(place)) return { ok: false, status: 409, error: notToldWords(person.firstName) };
  // Somebody who facilitates a group of the run sits only in the group they run.
  const facilitated = live.find((group) => group.facilitatorUids.includes(uid)) ?? null;
  if (facilitated) return { ok: false, status: 409, error: facilitatesWords(person.firstName, facilitated.name) };
  // The group they are in now no longer meets: there is no week of it to move them from.
  if (from.archived) return { ok: false, status: 409, error: oldNoLongerMeetsWords(person.firstName, from.name) };
  const intake = await intakeNamingRun(db, run.id);
  return { ok: true, facts: { run, groups, place, from, person, accounts, intake } };
}

/**
 * The choices under "Move to": every group of the run that still meets but
 * theirs, Monday first. A full group is listed so and cannot be chosen,
 * except on a run an intake names, where every group can be chosen, its
 * people are counted as the placing board counts them, and one at or over
 * its size ends with the board's own sentence for it (`sizes`, from
 * `./size.ts`; a group the board was not read for keeps the run's count).
 */
export function moveChoices(facts: MoveFacts, sizes: ReadonlyMap<string, BoardGroupSize> = new Map()): MoveChoice[] {
  return facts.groups
    .filter((group) => !group.archived && group.id !== facts.from.id)
    .sort(compareGroupsByMeeting)
    .map((group) => {
      const full = facts.intake === null && group.capacity !== null && group.memberCount >= group.capacity;
      const sentence = facts.intake === null ? null : (sizes.get(group.id)?.sentence ?? null);
      return {
        groupId: group.id,
        name: group.name.trim() || "Untitled group",
        words: groupChoiceWords(lineFacts(group, facts.accounts, facts.person.uid), peopleNow(facts, group, sizes), full, sentence),
        full,
      };
    });
}

/**
 * How many people `group` has, as the page beside it counts them: on a run
 * an intake names, the placing board's count when the board was read for it;
 * otherwise, and on every other run, the run's own count of seats.
 */
function peopleNow(facts: Pick<MoveFacts, "intake">, group: Pick<CourseGroupDoc, "id" | "memberCount">, sizes: ReadonlyMap<string, BoardGroupSize> | null): number {
  const board = facts.intake === null ? null : (sizes?.get(group.id) ?? null);
  return board ? board.count : group.memberCount;
}

/**
 * The person's own sessions (each week's from the group their place belonged
 * to that week, never a visit's host) that have started and are not called
 * off, with the group each is marked on: the sessions whose register can say
 * the session was not held.
 */
function startedOwnSessions(
  run: CourseRunDoc,
  place: Pick<CourseEnrolmentDoc, "groupId" | "groupsByWeek" | "visits">,
  groups: readonly CourseGroupDoc[],
  now: Date,
): Array<{ groupId: string; session: ResolvedSession }> {
  const sessionsOf = (groupId: string) => {
    const group = groups.find((each) => each.id === groupId);
    return group && !group.archived ? resolveSessions(run, group) : null;
  };
  return sessionsWithGroup(belonging(place), sessionsOf).filter(({ session }) => {
    if (session.cancelled) return false;
    const startsAt = sessionInstants(session).startsAt;
    return startsAt !== null && startsAt.getTime() <= now.getTime();
  });
}

/** One of the person's own sessions, by its week and occurrence (one group a week). */
const ownSessionKey = (session: Pick<ResolvedSession, "weekNumber" | "occurrence">) => `${session.weekNumber}:${session.occurrence}`;

/**
 * WHICH OF THE PERSON'S OWN SESSIONS WERE MARKED AS NOT HELD, read from their
 * registers (`held === false`, It didn't happen): the week rule reads such a
 * week as one nobody met. Only sessions that have started are read. `readAll`
 * is a plain read for the page and the preview, or the save's transaction.
 */
export async function readNotHeld(
  readAll: ReadAll,
  db: Firestore,
  run: CourseRunDoc,
  place: Pick<CourseEnrolmentDoc, "groupId" | "groupsByWeek" | "visits">,
  groups: readonly CourseGroupDoc[],
  now: Date,
): Promise<(session: ResolvedSession) => boolean> {
  const own = startedOwnSessions(run, place, groups, now);
  if (own.length === 0) return () => false;
  const snaps = await readAll(own.map(({ groupId, session }) => db.collection("courseAttendance").doc(attendanceDocId(run.id, groupId, session.weekNumber, session.occurrence))));
  const notHeld = new Set(own.filter((_, index) => snaps[index]?.exists && snaps[index].data()?.held === false).map(({ session }) => ownSessionKey(session)));
  return (session) => notHeld.has(ownSessionKey(session));
}

/**
 * The week the move would be from, by the rule (`./week.ts`), now: the
 * person's own sessions (each week's from the group they were in that week,
 * so for somebody moved before, never a week of the group they are in now
 * that they spent elsewhere) against the new group's, and which of their own
 * were marked as not held (`readNotHeld`). The ONE answer the move page, its
 * save and a move on the allocation board all ask.
 */
export function moveWeekFor(
  run: CourseRunDoc,
  place: Pick<CourseEnrolmentDoc, "groupId" | "groupsByWeek" | "visits">,
  groups: readonly CourseGroupDoc[],
  to: CourseGroupDoc,
  now: Date,
  notHeld: (session: ResolvedSession) => boolean = () => false,
): MoveWeek {
  const sessionsOf = (groupId: string) => {
    const group = groups.find((each) => each.id === groupId);
    return group && !group.archived ? resolveSessions(run, group) : null;
  };
  // The groups the place BELONGS to: never a one-week visit's host.
  return moveWeekOf({ oldSessions: sessionsByWeekGroup(belonging(place), sessionsOf), newSessions: resolveSessions(run, to), now, notHeld });
}

/** The week rule's refusal in its sentence. */
function weekRefusal(week: Extract<MoveWeek, { ok: false }>, facts: MoveFacts, to: CourseGroupDoc): string {
  return weekRefusalWords(week, facts.person.firstName, facts.from.name, to.name);
}

/** The week rule's refusal in its sentence, from the names alone: the move page's and the board's. */
export function weekRefusalWords(week: Extract<MoveWeek, { ok: false }>, firstName: string, fromName: string, toName: string): string {
  const refusal = week.refusal;
  if (refusal.kind === "old-has-none-set") return oldHasNoneSetWords(firstName, fromName);
  if (refusal.kind === "old-still-to-come") {
    return oldStillToComeWords({
      firstName,
      fromName,
      weekNumber: refusal.session.weekNumber,
      dateKey: refusal.session.dateKey,
      startTimeLocal: refusal.session.session.startTimeLocal,
    });
  }
  if (refusal.kind === "old-has-none-left") return oldHasNoneLeftWords(firstName, fromName);
  if (refusal.kind === "new-has-none") return newHasNoneWords(toName, refusal.weekNumber);
  return newHasMetWords({
    firstName,
    toName,
    fromName,
    weekNumber: refusal.weekNumber,
    dateKey: refusal.oldSession.dateKey,
    startTimeLocal: refusal.oldSession.session.startTimeLocal,
    ifCalledOff: refusal.ifCalledOff,
  });
}

/**
 * The group a move to `toGroupId` would go to, or why there is none. The
 * route's 404 for a group that is not the run's; 409 for one that no longer
 * meets, is theirs already, or is full (HARD, as the allocation board is:
 * reaching the limit is allowed, passing it is not). Never full on a run an
 * intake names, whose placing board warns at a group's size and never
 * blocks: the warning is asked before the press instead (`./size.ts`).
 */
export function targetOf(facts: MoveFacts, toGroupId: string): { ok: true; to: CourseGroupDoc } | MoveRefusal {
  const to = facts.groups.find((group) => group.id === toGroupId) ?? null;
  if (!to) return { ok: false, status: 404, error: MOVE_REFUSAL.noGroup };
  if (to.archived) return { ok: false, status: 409, error: archivedWords(to.name) };
  if (to.id === facts.from.id) return { ok: false, status: 409, error: alreadyInWords(facts.person.firstName, to.name) };
  if (facts.intake === null && to.capacity !== null && to.memberCount >= to.capacity) return { ok: false, status: 409, error: fullWords(to.name, to.memberCount, to.capacity) };
  return { ok: true, to };
}

/** The weeks before N, by the groups they were spent in (one for somebody never moved before). */
function stayNamesOf(facts: MoveFacts, weeks: readonly number[]): string[] {
  return stayNamesFor(facts.place, facts.groups, facts.from.id, weeks);
}

/** The same, from the place and the run's groups: the move page's and the board's. */
export function stayNamesFor(
  place: Pick<CourseEnrolmentDoc, "groupId" | "groupsByWeek" | "visits">,
  groups: readonly CourseGroupDoc[],
  fromId: string,
  weeks: readonly number[],
): string[] {
  const ids = [...new Set(weeks.map((week) => groupForWeek(place, week) ?? fromId))];
  return ids.map((id) => groups.find((group) => group.id === id)?.name.trim() || "the group");
}

/** The fields of a week that say when and by whom it was made, not what it says. */
const COPY_META = new Set(["updatedAt", "createdAt", "updatedByUid", "forkedAt", "forkedByUid", "forkedFromRunWeekAt", "groupId", "runId", "publishedAt"]);

/** What one copy of a week says, as text to compare, or null for none. */
function copyContent(snap: DocumentSnapshot | undefined): string | null {
  if (!snap?.exists) return null;
  const data = (snap.data() ?? {}) as Record<string, unknown>;
  const kept = Object.keys(data)
    .filter((key) => !COPY_META.has(key))
    .sort()
    .map((key) => [key, data[key]]);
  return JSON.stringify(kept);
}

/**
 * The weeks asked about whose copy differs between the two groups: each
 * group's own copy of the week where it has one, else the run's, compared by
 * what it says (never by when or by whom it was made). Asked for the weeks
 * before N (the Copies line) and for the weeks from N on that the person has
 * already written in (one line each).
 */
async function copiesDiffer(db: Firestore, runId: string, from: CourseGroupDoc, to: CourseGroupDoc, weeks: readonly number[]): Promise<number[]> {
  if (weeks.length === 0) return [];
  const refs = weeks.flatMap((week) => [
    db.collection("courseGroups").doc(from.id).collection("weeks").doc(weekDocId(week)),
    db.collection("courseGroups").doc(to.id).collection("weeks").doc(weekDocId(week)),
    db.collection("courseRuns").doc(runId).collection("weeks").doc(weekDocId(week)),
  ]);
  const snaps = await db.getAll(...refs);
  return weeks.filter((_, index) => {
    const [fromCopy, toCopy, runCopy] = [snaps[index * 3], snaps[index * 3 + 1], snaps[index * 3 + 2]];
    const of = (copy: DocumentSnapshot) => (copy?.exists ? copyContent(copy) : copyContent(runCopy));
    return of(fromCopy) !== of(toCopy);
  });
}

/** One person's own rows of a run's answers read for the weeks they have written in: a run's weeks, with room to spare. */
const MAX_OWN_ROWS = 600;

/**
 * Whether one of a person's own rows of a run's answers holds something they
 * wrote: a box that is written (`boxIsWritten`), a written answer by its
 * count of words, a summer exercise's answer by whether it holds anything.
 * Only yes or no: no word is kept or handed on.
 */
function holdsWriting(data: Record<string, unknown>): boolean {
  if (isOwnBoxResponse(data)) return boxIsWritten(data);
  if (isWordCountedAnswer(data)) return typeof data.words === "number" && data.words > 0;
  const text = typeof data.text === "string" ? data.text.trim() : "";
  const link = typeof data.linkUrl === "string" ? data.linkUrl.trim() : "";
  return text !== "" || link !== "";
}

/**
 * The weeks from N on in which the person has already written something:
 * every such week is still the old group's until the move, so it was written
 * on the old group's copy. Their own rows, two equalities on (uid, runId), as
 * the overview reads them.
 */
async function weeksWrittenFrom(db: Firestore, runId: string, uid: string, weekNumber: number): Promise<number[]> {
  const snap = await db
    .collection("courseExerciseResponses")
    .where("uid", "==", uid)
    .where("runId", "==", runId)
    .limit(MAX_OWN_ROWS)
    .get();
  const weeks = new Set<number>();
  for (const doc of snap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    const week = typeof data.weekNumber === "number" ? data.weekNumber : NaN;
    if (Number.isInteger(week) && week >= weekNumber && holdsWriting(data)) weeks.add(week);
  }
  return [...weeks].sort((a, b) => a - b);
}

/**
 * What the move leaves behind on the old group, from week N on: a line on
 * one of its registers that says they are excused (asked, or approved), a
 * "most weeks" tick about one of its sessions, and a request to be excused
 * still waiting about one. The move page's line and the board's question
 * both read it here (`leftBehindWords`).
 *
 * A "most weeks" tick is part of the person's time answer, so it is read
 * only for a reader of time answers (`timeAnswers`, which the caller asks of
 * `readsTimeAnswers`): for anybody else that session is read as any other,
 * by its register's line.
 */
export async function leftBehindOf(
  db: Firestore,
  facts: Pick<MoveFacts, "run" | "from" | "place">,
  weekNumber: number,
  reader: { timeAnswers: boolean },
): Promise<LeftBehind[]> {
  const { run, from, place } = facts;
  const later = resolveSessions(run, from).filter((session) => session.weekNumber >= weekNumber);
  const ticked = new Set(
    reader.timeAnswers && place.timeAnswer?.kind === "mostWeeks" && place.timeAnswer.forGroupId === from.id ? place.timeAnswer.sessionKeys : [],
  );
  const out: LeftBehind[] = [];
  const registers = later.length ? await db.getAll(...later.map((s) => db.collection("courseAttendance").doc(attendanceDocId(run.id, from.id, s.weekNumber, s.occurrence)))) : [];
  later.forEach((session, index) => {
    if (ticked.has(session.sessionKey)) {
      out.push({ kind: "most-weeks", weekNumber: session.weekNumber });
      return;
    }
    const lines = (registers[index]?.data()?.[EXCUSED_IN_ADVANCE] ?? {}) as Record<string, unknown>;
    if (registers[index]?.exists && lines && typeof lines === "object" && place.uid in lines) {
      out.push({ kind: "excused", weekNumber: session.weekNumber });
    }
  });
  const requests = await ownRequestsIn(null, db, place.uid, run.id);
  for (const request of requests) {
    if (request.groupId !== from.id) continue;
    for (const week of request.weeks) {
      const parts = sessionKeyParts(week.sessionKey);
      if (week.status === "waiting" && parts && parts.weekNumber >= weekNumber) out.push({ kind: "waiting", weekNumber: parts.weekNumber });
    }
  }
  return out;
}

/**
 * WHAT A MOVE TO ONE GROUP WOULD DO, now: the week by the rule, the lines the
 * page draws, the emails and who they go to. Refused, one sentence each,
 * when the group cannot be chosen or the week rule offers no week.
 */
export async function planMove(
  db: Firestore,
  facts: MoveFacts,
  toGroupId: string,
  actorUid: string,
  now: Date,
  /** On a run an intake names, each group as the placing board counts it (`./size.ts`), for the group line's count. */
  sizes: ReadonlyMap<string, BoardGroupSize> | null = null,
): Promise<MoveOutcome> {
  const target = targetOf(facts, toGroupId);
  if (!target.ok) return target;
  const { to } = target;
  const notHeld = await readNotHeld((refs) => db.getAll(...refs), db, facts.run, facts.place, facts.groups, now);
  const week = moveWeekFor(facts.run, facts.place, facts.groups, to, now, notHeld);
  if (!week.ok) return { ok: false, status: 409, error: weekRefusal(week, facts, to) };
  // The limits on how often a move emails, read as the press will claim them.
  const capped = await moveLimitRefusal(db, facts.run.id, facts.person, actorUid);
  if (capped) return capped;

  const { person, from, place, accounts } = facts;
  const weekNumber = week.weekNumber;
  const weeks = weeksThatCome(place.joinedWeekNumber, weekNumber);
  const stayNames = stayNamesOf(facts, weeks);
  const recipients = moveRecipients({ person, place, from, to, accounts, actorUid });
  const [feedback, differ, leftBehind, writtenAhead] = await Promise.all([
    readOwnFeedback(db, facts.run.id, person.uid),
    copiesDiffer(db, facts.run.id, from, to, weeks),
    // The move page and its route admit the programme's lead and admins alone, who read time answers (`readsTimeAnswers`).
    leftBehindOf(db, facts, weekNumber, { timeAnswers: true }),
    // Weeks from N on already written in on the old group's copy, whose copy differs in the new group.
    weeksWrittenFrom(db, facts.run.id, person.uid, weekNumber).then((written) => copiesDiffer(db, facts.run.id, from, to, written)),
  ]);
  const feedbackFrom = [...new Set(feedback.map((piece) => piece.byUid))].filter((uid) => from.facilitatorUids.includes(uid));
  const visitsAhead = (place.visits ?? [])
    .filter((visit) => visit.weekNumber >= weekNumber)
    .map((visit) => ({
      weekNumber: visit.weekNumber,
      hostName: facts.groups.find((group) => group.id === visit.groupId)?.name ?? "",
      goes: visit.groupId === to.id,
    }));
  const firstOf = (uid: string) => {
    const data = accounts.get(uid);
    return data ? firstNameOfUser(data) : "";
  };

  const toLine = lineFacts(to, accounts, person.uid);
  const emailFacts: MoveEmailFacts = {
    personName: person.name,
    personFirstName: person.firstName,
    weekNumber,
    weeksThatCome: weeks,
    to: toLine,
    fromName: from.name.trim(),
    firstSessionDateKey: week.newSession.dateKey,
  };

  const lines: MoveLine[] = [
    {
      label: LINE_LABEL.group,
      // On a run an intake names a group's places are no limit: its size is the warning's to say (`./size.ts`),
      // and its count is the board's, the one the warning beside it says.
      text: groupLineWords({ firstName: person.firstName, weekNumber, toName: to.name, then: peopleNow(facts, to, sizes) + 1, capacity: facts.intake === null ? to.capacity : null }),
    },
    {
      label: LINE_LABEL.work,
      text: workLineWords({
        firstName: person.firstName,
        weeks,
        newFacilitators: to.facilitatorUids.map(firstOf).filter(Boolean),
        oldFacilitators: from.facilitatorUids.map(firstOf).filter(Boolean),
        feedbackFrom: feedbackFrom.map(firstOf).filter(Boolean),
        toName: to.name,
        fromName: from.name,
      }),
    },
    ...(differ.length > 0
      ? [{ label: LINE_LABEL.copies, text: copiesLineWords({ firstName: person.firstName, weeks: differ, toName: to.name, fromName: from.name }) }]
      : []),
    // One line for each week from N on already written in on the old group's
    // version that the new group's differs from: said before the press.
    ...writtenAhead.map((week) => ({
      label: LINE_LABEL.copies,
      text: writtenAheadWords({ firstName: person.firstName, weekNumber: week, fromName: from.name, toName: to.name }),
    })),
    { label: LINE_LABEL.attendance, text: attendanceLineWords({ firstName: person.firstName, weeks, stayNames, toName: to.name }) },
    { label: LINE_LABEL.late, text: lateLineWords({ toName: to.name, weekday: to.session.weekday, weekNumber }) },
    { label: LINE_LABEL.registers, text: registersLineWords({ firstName: person.firstName, fromName: from.name, toName: to.name, weekNumber }) },
    ...(leftBehind.length > 0 ? [{ label: LINE_LABEL.leftBehind, text: leftBehindWords(person.firstName, from.name, leftBehind) }] : []),
    // A one-week visit ahead, from week N on: the save drops one to the group
    // they move into (no visit at all) and keeps every other.
    ...(visitsAhead.length > 0 ? [{ label: LINE_LABEL.visits, text: visitsAheadWords(person.firstName, to.name, weekNumber, visitsAhead) }] : []),
  ];

  const toPerson = recipients.find((each) => each.as === "person") ?? null;
  return {
    ok: true,
    plan: {
      toGroupId: to.id,
      toName: to.name.trim() || "Untitled group",
      weekNumber,
      weekStated: weekStatedWords(weekNumber, to.name, week.newSession.dateKey),
      weeksStay: weeksStayWords(weeks, stayNames, person.firstName),
      // A week nobody met with the old group says why the move is from it; otherwise the session they skip.
      skipsOld: week.oldOff
        ? oldOffWords({ firstName: person.firstName, fromName: from.name, toName: to.name, dateKey: week.oldSession.dateKey, weekNumber, why: week.oldOff })
        : skipsOldSessionWords({ firstName: person.firstName, fromName: from.name, dateKey: week.oldSession.dateKey, weekNumber }),
      lines,
      told: toldLineWords(recipients.map((each) => each.firstName || "somebody")),
      personEmail: toPerson ? { heading: toPersonHeading(person.firstName), words: personEmailWords(emailFacts) } : null,
      button: moveButtonWords(person.firstName, to.name, recipients.length),
      recipients,
      emails: recipients.length,
      emailFacts,
      feedbackFrom,
    },
  };
}

/** The email each recipient is sent, in the approved words. */
export function emailFor(plan: Pick<MovePlan, "emailFacts" | "feedbackFrom">, recipient: MoveRecipient): MoveEmailWords {
  if (recipient.as === "person") return personEmailWords(plan.emailFacts);
  if (recipient.as === "new") return newFacilitatorsEmailWords(plan.emailFacts);
  return oldFacilitatorsEmailWords(plan.emailFacts, plan.feedbackFrom.includes(recipient.uid));
}

/**
 * THE GROUP JOINED, TOLD ALONE: what a move on the People tab sends the new
 * group's facilitators (`newFacilitatorsEmailWords`, to the same people,
 * `moveRecipients` as "new"), for a move that settles somebody's ask for a
 * different group once a session of theirs has begun, when Send groups no
 * longer names them at its next press. The old group's facilitators are told
 * nothing: they were never named the person (`placementWasNamedIn`, asked of
 * the move that settled the ask). The seat is read as settled for `to`, as
 * the move writes it.
 */
export function joinedGroupEmail(input: {
  facts: MoveFacts;
  to: CourseGroupDoc;
  weekNumber: number;
  firstSessionDateKey: string;
  actorUid: string;
  now: Date;
}): { recipients: MoveRecipient[]; words: MoveEmailWords } {
  const { facts, to, weekNumber } = input;
  const place = { ...facts.place, groupAcceptedAt: input.now, groupAcceptedGroupId: to.id };
  const recipients = moveRecipients({ person: { ...facts.person, email: "" }, place, from: facts.from, to, accounts: facts.accounts, actorUid: input.actorUid }).filter(
    (recipient) => recipient.as === "new",
  );
  const words = newFacilitatorsEmailWords({
    personName: facts.person.name,
    personFirstName: facts.person.firstName,
    weekNumber,
    weeksThatCome: weeksThatCome(facts.place.joinedWeekNumber, weekNumber),
    to: lineFacts(to, facts.accounts, facts.person.uid),
    fromName: facts.from.name.trim(),
    firstSessionDateKey: input.firstSessionDateKey,
  });
  return { recipients, words };
}

/** Inside the save's transaction: the accounts of the person and the two groups' facilitators, read there. */
export async function accountsIn(tx: Transaction, db: Firestore, uids: Iterable<string>): Promise<Map<string, Record<string, unknown>>> {
  return accountsOf((refs) => tx.getAll(...refs), db, uids);
}

/**
 * What the page and the route's preview draw of a plan: never an address.
 * `sizeWarning` is the placing board's sentence for the group chosen, at or
 * over its size on a run an intake names (`./size.ts`); with none, the
 * preview carries no such field, as it never did.
 */
export function previewOf(plan: MovePlan, sizeWarning: string | null = null): MovePreviewView {
  return {
    toGroupId: plan.toGroupId,
    ...(sizeWarning ? { sizeWarning } : {}),
    weekNumber: plan.weekNumber,
    weekStated: plan.weekStated,
    weeksStay: plan.weeksStay,
    skipsOld: plan.skipsOld,
    lines: plan.lines,
    told: plan.told,
    personEmail: plan.personEmail
      ? { heading: plan.personEmail.heading, subject: plan.personEmail.words.subject, lines: plan.personEmail.words.lines }
      : null,
    button: plan.button,
    emails: plan.emails,
  };
}
