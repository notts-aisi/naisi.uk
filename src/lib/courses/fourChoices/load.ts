import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { readSessionLinesNow, takesPartIn } from "@/lib/courses/cantMakeIt/seat";
import { dueSessionOf, ownGroupOf } from "@/lib/courses/dueAt/rule";
import { facilitatorsToTell } from "@/lib/courses/excused/decide";
import type { JoiningOnlineView } from "@/lib/courses/joiningOnline/model";
import { leadFirstNamesOf, readRunLeads, standingUserOf } from "@/lib/courses/programmeLead";
import { sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { clockWords, dayWords } from "@/lib/courses/sessionChange/words";
import { placeTakesMove } from "@/lib/courses/staffMove/plan";
import { holdsGivenCover } from "@/lib/courses/registerCover/model";
import { cameToOwnSession, cancelDeadline, dbReader, planVisit, readVisitFacts, swapSizedGroup, visitRecipients, type VisitFacts } from "@/lib/courses/visit/plan";
import { placesLeftInWeek } from "@/lib/courses/visit/places";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { attendanceDocId, cameBy, normalizeCourseAttendance } from "@/lib/firestore/courseAttendance";
import { visitInWeek, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, sessionModeForWeek, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { hasTheChoices, joiningOnlineOffered, readIntakeOfRun, readSessionsMode, type RunIntake } from "./intake";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { candidateWeeks, cardWeekOf, dueSessionInWeek, sessionTag, weekSessionOf, weekdayOf, type FourChoicesView, type SessionWhen, type SwapSessionView } from "./model";
import { MEETS_IN_PERSON, missedSessionWords, toldNobodyApprovesWords, youAskDecidesWords } from "./words";

/**
 * WHAT A PARTICIPANT'S SESSION CARD OFFERS ON AN INTAKE'S COURSE, worked out
 * on the server for the card (`nextSessionAnswersFor`, so Home's card and the
 * course's page say the same) and for the participant's own pages: which of
 * the four choices are there, and the facts beside each (`FourChoicesView`).
 *
 * WHO: somebody taking part in the group on their own live learner seat, told
 * their group (`takesPartIn`, the "Can't make it" rule), whose place is NAMED
 * in it (`placementIsNamedTo` with no staff: accepted, or never asked), on a
 * run an intake of a per-course term names. A facilitator holding a place in
 * the group they facilitate is one of them, and has no move for good (a staff
 * move takes no such place). Null for anybody else, for a run a combined form
 * names, and once no session of theirs is left to say anything about.
 *
 * Every offer is the server's own answer to the press: a session is offered
 * to go to only where the swap's plan would write it now (`planVisit`'s
 * person mode). Reads only; nothing is written or sent.
 *
 * `online` is the card's own "Joining online" answer (`joiningOnlineFor`),
 * which `nextSessionAnswersFor` asks once and hands in, so the two never
 * differ: online is offered here only where that answer is about the session
 * they are due at that week, and the course does not meet in person.
 */

type Input = {
  user: SessionUser;
  run: CourseRunDoc;
  enrolment: CourseEnrolmentDoc | null;
  groups: readonly CourseGroupDoc[];
  now: Date;
  online: JoiningOnlineView | null;
  /**
   * The week asked about ("Your sessions" asks for any week of theirs), with
   * `online` the "Joining online" answer for that week's session; absent for
   * the card's own week (the soonest, or the week of an absence).
   */
  weekNumber?: number;
  /** The course's kind as the caller already read it (`readIntakeOfRun`), so the terms are read once; read here when absent. */
  intake?: Promise<RunIntake | null>;
};

/** A person's name as the reader is shown it (`nameForViewer`: the name they go by, to a participant). */
type Namer = (uid: string) => string;

/** When a session is, as instants: worked out here, never on a page. */
function whenOf(session: ResolvedSession): SessionWhen {
  const { startsAt, endsAt } = sessionInstants(session);
  return { dateKey: session.dateKey, startsAt: startsAt ? startsAt.toISOString() : null, endsAt: endsAt ? endsAt.toISOString() : null };
}

/**
 * Who is covering a session, as a participant is told it: somebody GIVEN
 * that session on its register who still holds it at `now`; null with none.
 * An admin or the course's lead who took the register themselves ("I'm
 * covering it", or the first line they saved) is never named: nobody was
 * told of a cover of that kind.
 */
function coverUidOf(registers: ReadonlyMap<string, Record<string, unknown>>, run: CourseRunDoc, group: CourseGroupDoc, session: ResolvedSession, now: Date): string | null {
  const id = attendanceDocId(run.id, group.id, session.weekNumber, session.occurrence);
  const data = registers.get(id);
  const cover = data ? normalizeCourseAttendance(id, data).cover : null;
  return cover && holdsGivenCover(cover, cover.byUid, now) ? cover.byUid : null;
}

/** A session's room as a participant is told it: none for a week held online, where there is no room to go to (the session card's own rule). */
function roomOf(group: CourseGroupDoc, session: ResolvedSession): string {
  return sessionModeForWeek(group, session.weekId) === "virtual" ? "" : (session.session.location ?? "").trim();
}

function hasStarted(session: ResolvedSession, now: Date): boolean {
  const { startsAt } = sessionInstants(session);
  return startsAt !== null && startsAt.getTime() <= now.getTime();
}

/** Whether a session is over by `now`: one with no end worked out never is. */
function hasEnded(session: ResolvedSession, now: Date): boolean {
  const { endsAt } = sessionInstants(session);
  return endsAt !== null && endsAt.getTime() <= now.getTime();
}

/**
 * WHETHER THE REGISTER SAYS THEY MISSED ONE SESSION: it was held (never one
 * its facilitators marked as not held), its register is FINISHED, and their
 * line on it does not say they came (present, late or left early). A session
 * with no register, or one whose register is still a draft, says nothing, so
 * nothing is said between the session's end and the register being finished.
 */
function registerSaysMissed(registers: ReadonlyMap<string, Record<string, unknown>>, run: CourseRunDoc, group: CourseGroupDoc, session: ResolvedSession, uid: string): boolean {
  const id = attendanceDocId(run.id, group.id, session.weekNumber, session.occurrence);
  const data = registers.get(id);
  if (!data) return false;
  const register = normalizeCourseAttendance(id, data);
  return register.held && register.pushedAt !== null && !cameBy(register.records[uid]);
}

/** The registers of `group`'s sessions in these weeks, by document id: for whether they came, when the visit facts were not read. */
async function ownRegisters(db: Firestore, run: CourseRunDoc, groups: readonly CourseGroupDoc[], place: CourseEnrolmentDoc, weeks: readonly number[]) {
  const ids = weeks.flatMap((week) => {
    const home = groups.find((group) => group.id === ownGroupOf(place, week)) ?? null;
    const session = weekSessionOf(run, home, week);
    return home && session ? [attendanceDocId(run.id, home.id, week, session.occurrence)] : [];
  });
  const out = new Map<string, Record<string, unknown>>();
  if (ids.length === 0) return out;
  for (const snap of await db.getAll(...ids.map((id) => db.collection("courseAttendance").doc(id)))) {
    if (snap.exists) out.set(snap.id, (snap.data() ?? {}) as Record<string, unknown>);
  }
  return out;
}

/** A group's facilitators who still stand behind the role, named as the reader is shown them, never `uid`'s own. */
function facilitatorNames(group: CourseGroupDoc, accounts: ReadonlyMap<string, Record<string, unknown>>, uid: string, nameOf: Namer): string[] {
  return group.facilitatorUids.flatMap((each) => {
    const data = accounts.get(each);
    if (each === uid || !data || !isNamedWithStanding(standingUserOf(each, data), "courseGroups.facilitatorUids", group.facilitatorUids)) return [];
    return [nameOf(each)];
  });
}

/** Who a sentence names as told: each by first name, else as the reader is shown them, so nobody emailed is left out. */
function toldNames(people: ReadonlyArray<{ uid: string; firstName: string }>, nameOf: Namer): string[] {
  return people.map((each) => each.firstName.trim() || nameOf(each.uid));
}

/** The week's other sessions, as the card lists them, from the visit facts as read. */
function swapSessionsOf(facts: VisitFacts, week: number, ownId: string, now: Date, accounts: ReadonlyMap<string, Record<string, unknown>>, nameOf: Namer): SwapSessionView[] {
  const uid = facts.place.uid;
  return facts.groups
    .filter((group) => !group.archived && group.id !== ownId)
    .sort(compareGroupsByMeeting)
    .flatMap((group) => {
      const session = weekSessionOf(facts.run, group, week);
      // A session called off through Change a session is not one of the week's sessions.
      if (!session || session.cancelled) return [];
      const id = attendanceDocId(facts.run.id, group.id, session.weekNumber, session.occurrence);
      const register = facts.registers.get(id);
      // A session its facilitators said did not happen is not one of the week's sessions.
      if (register && !normalizeCourseAttendance(id, register).held) return [];
      // Sized as the swap counts it: on an intake, a group with no number of its own has the intake's.
      const placesLeft = placesLeftInWeek(swapSizedGroup(facts, group), facts.places, week);
      const over = hasStarted(session, now);
      const planned = planVisit(facts, week, group.id, uid, now, null, { isAdmin: false, person: true });
      const covering = coverUidOf(facts.registers, facts.run, group, session, now);
      return [
        {
          startsAt: sessionInstants(session).startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
          view: {
            groupId: group.id,
            groupName: group.name.trim() || "Untitled group",
            ...whenOf(session),
            day: dayWords(session.dateKey),
            time: clockWords(session.session.startTimeLocal),
            room: roomOf(group, session),
            facilitators: facilitatorNames(group, accounts, uid, nameOf),
            covering: covering ? nameOf(covering) : null,
            placesLeft,
            full: placesLeft !== null && placesLeft <= 0,
            over,
            tag: sessionTag({ placesLeft, over }),
            offered: planned.ok,
            told: planned.ok ? toldNobodyApprovesWords(toldNames(planned.plan.recipients, nameOf)) : "",
          } satisfies SwapSessionView,
        },
      ];
    })
    .sort((a, b) => a.startsAt - b.startsAt)
    .map((each) => each.view);
}

export async function fourChoicesFor(db: Firestore, input: Input): Promise<FourChoicesView | null> {
  const { run, user, now } = input;
  const seat = input.enrolment;
  if (!seat?.groupId) return null;
  const groupNow = input.groups.find((group) => group.id === seat.groupId);
  if (!groupNow || !takesPartIn(user, seat, groupNow, run.id)) return null;
  // Somebody asked to accept their group who has not: the group answer comes first.
  if (!hasTheChoices(seat)) return null;
  const intake = await (input.intake ?? readIntakeOfRun(db, run.id));
  if (!intake) return null;

  const weeks = candidateWeeks(run, input.groups, seat, now);
  // A week asked about: one of theirs from the week they joined, or nothing to say.
  const askedWeek = input.weekNumber;
  if (askedWeek !== undefined && (!Number.isInteger(askedWeek) || askedWeek < seat.joinedWeekNumber || !dueSessionOf(seat, askedWeek))) return null;
  const asked = askedWeek !== undefined ? [askedWeek] : [weeks.absence, weeks.next].filter((week): week is number => week !== null);
  if (asked.length === 0) return null;
  const online = input.online;
  const [read, mode, leads] = await Promise.all([
    readVisitFacts(dbReader(db), db, run.id, user.uid, asked, now, "person"),
    readSessionsMode(db, intake),
    // Every lead who stands, the lead first: who decides a move for good.
    readRunLeads(db, run.id, intake.naming).catch(() => []),
  ]);
  const facts = read.ok ? read.facts : null;
  const registers = facts?.registers ?? (await ownRegisters(db, run, input.groups, seat, asked));
  const live = input.groups.filter((group) => !group.archived && group.runId === run.id);
  const came = (week: number) => {
    const home = live.find((group) => group.id === ownGroupOf(seat, week));
    return home ? cameToOwnSession({ run, home, registers, uid: user.uid, weekNumber: week }) : false;
  };
  const week = askedWeek ?? cardWeekOf(weeks, came);
  if (week === null) return null;
  const due = dueSessionOf(seat, week);
  const ownId = ownGroupOf(seat, week);
  const ownGroup = live.find((group) => group.id === ownId) ?? null;
  const ownSession = weekSessionOf(run, ownGroup, week);
  if (!due || !ownGroup || !ownSession) return null;
  const ownStarted = hasStarted(ownSession, now);
  // Their own session that week is over: "You missed ..." is said only after it, never while it runs.
  const ownEnded = hasEnded(ownSession, now);

  const host = due.how === "visiting" ? (live.find((group) => group.id === due.groupId) ?? null) : null;
  const hostSession = host ? weekSessionOf(run, host, week) : null;
  const until = host ? cancelDeadline({ host, hostSession, home: ownGroup, ownSession }).until : null;
  // The session they are due at that week, by the one pairing "Joining online" asks for a week too.
  const dueThere = dueSessionInWeek(run, seat, live, week);

  // Every name the card says, as the reader is shown it: the facilitators of
  // the groups the card lists (read with the visit facts) and whoever covers
  // one of its sessions, read here when the facts did not read them.
  const swapGroups = live.filter((group) => group.id !== ownGroup.id);
  const coverUids = [ownGroup, ...swapGroups].flatMap((group) => {
    const session = weekSessionOf(run, group, week);
    const uid = session ? coverUidOf(registers, run, group, session, now) : null;
    return uid ? [uid] : [];
  });
  const accounts = new Map<string, Record<string, unknown>>(facts?.accounts ?? []);
  const missing = [...new Set([...ownGroup.facilitatorUids, ...coverUids])].filter((uid) => uid && !uid.includes("/") && !accounts.has(uid));
  if (missing.length > 0) {
    for (const snap of await db.getAll(...missing.map((uid) => db.collection("users").doc(uid)))) {
      if (snap.exists) accounts.set(snap.id, (snap.data() ?? {}) as Record<string, unknown>);
    }
  }
  const nameOf: Namer = (uid) => nameForViewer({ role: user.role }, accountNamesOf(accounts.get(uid) ?? {}), "NAISI member");
  const ownCover = coverUidOf(registers, run, ownGroup, ownSession, now);

  // "Miss this week": on their own session, while it is still to come and they are due at it.
  let miss: FourChoicesView["miss"] = { offered: false, told: false, words: "", facilitators: [] };
  if (due.how === "own" && !ownStarted) {
    const [[line], told] = await Promise.all([
      readSessionLinesNow(db, { run, group: ownGroup, uid: user.uid, sessions: [ownSession], now }),
      facilitatorsToTell(db, ownGroup, [user.uid]),
    ]);
    const state = line?.state.kind ?? "closed";
    const offered = state === "open" || state === "told";
    const names = toldNames(told, nameOf);
    miss = { offered, told: state === "told", words: toldNobodyApprovesWords(names), facilitators: offered ? told.map((each) => nameOf(each.uid)) : [] };
  }

  // Who a standing visit's emails told: both groups' facilitators, by the one answer the swap's send asks (`visitRecipients`).
  const visitTold =
    host && facts
      ? visitRecipients({ person: null, personUid: user.uid, place: seat, host, home: ownGroup, accounts: facts.accounts, actorUid: user.uid }).map((each) => nameOf(each.uid))
      : [];

  const onlineHere = Boolean(online && dueThere && online.groupId === dueThere.group.id && online.sessionKey === dueThere.session.sessionKey);
  const moveOffered = placeTakesMove(seat, live) && live.length >= 2 && intake.naming.kind !== "incubator";
  return {
    weekNumber: week,
    own: {
      groupId: ownGroup.id,
      groupName: ownGroup.name.trim() || "Untitled group",
      sessionKey: ownSession.sessionKey,
      ...whenOf(ownSession),
      day: dayWords(ownSession.dateKey),
      started: ownStarted,
      time: clockWords(ownSession.session.startTimeLocal),
      room: roomOf(ownGroup, ownSession),
      facilitators: facilitatorNames(ownGroup, accounts, user.uid, nameOf),
      covering: ownCover ? nameOf(ownCover) : null,
    },
    // Only when the register says so: the one rule says they were due at their
    // own session (not at a host's after a swap made ahead), it has ended, it
    // was held, its register is finished, and their line does not say they came.
    afterAbsence:
      due.how === "own" && ownEnded && !came(week) && registerSaysMissed(registers, run, ownGroup, ownSession, user.uid)
        ? { words: missedSessionWords(weekdayOf(ownSession.dateKey)) }
        : null,
    visiting: host
      ? {
          groupId: host.id,
          until: until && until.getTime() > now.getTime() ? until.toISOString() : null,
          told: visitTold,
          // Their own press, or arranged for them by staff: the card says which.
          theirOwn: visitInWeek(seat, week)?.groupId === host.id && visitInWeek(seat, week)?.arrangedByUid === user.uid,
        }
      : null,
    swap: (() => {
      const sessions = facts ? swapSessionsOf(facts, week, ownGroup.id, now, accounts, nameOf) : [];
      return { offered: sessions.some((each) => each.offered), sessions };
    })(),
    online: {
      offered: joiningOnlineOffered(mode) && onlineHere,
      said: onlineHere && online?.said === true,
      refusal: joiningOnlineOffered(mode) ? null : MEETS_IN_PERSON,
    },
    miss,
    move: { offered: moveOffered, words: moveOffered ? youAskDecidesWords(leadFirstNamesOf(leads)) : "" },
  };
}
