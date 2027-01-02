import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import { firstName } from "@/app/(app)/dashboard/homeWords";
import type { RunHomeProps } from "@/features/courses/RunHomeView";
import { sessionDay, stillToCome } from "@/lib/courses/cantMakeIt/ahead";
import { EMPTY_LINE, cantMakeItState } from "@/lib/courses/cantMakeIt/model";
import { facilitatorGuideReaderForGroup } from "@/lib/courses/facilitatorGuide/access";
import { GUIDE_READ_FAILED, facilitatorGuideProp, guideReadOfIndex, type FacilitatorGuideProp, type GuideRead } from "@/lib/courses/facilitatorGuide/links";
import { readGuideIndex } from "@/lib/courses/facilitatorGuide/store";
import { liveGroupsOf } from "@/lib/courses/finishing/runEnd";
import { joiningOnlineOffered, readIntakeOfRun, readSessionsMode } from "@/lib/courses/fourChoices/intake";
import { hasStarted, roomOf, sessionTag, weekSessionOf, whenOf, type FourChoicesView, type SwapSessionView } from "@/lib/courses/fourChoices/model";
import { MEETS_IN_PERSON, toldNobodyApprovesWords, youAskDecidesWords } from "@/lib/courses/fourChoices/words";
import type { SessionsMode } from "@/lib/applications/intakes/model";
import type { JoiningOnlineView } from "@/lib/courses/joiningOnline/model";
import { sessionHeldOnline } from "@/lib/courses/joiningOnline/heldOnline";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { leaveClosedOf } from "@/lib/courses/leaving";
import type { ChangeGroupView } from "@/lib/courses/moveRequest/own";
import { nothingSaidAnswers } from "@/lib/courses/nextSession/nothingSaid";
import type { AnotherSessionView } from "@/lib/courses/visitRequest/own";
import { sessionWhenLabel } from "@/lib/courses/londonLabels";
import { clockWords, dayWords } from "@/lib/courses/sessionChange/words";
import { resolveSessions, sessionInstants } from "@/lib/courses/sessions";
import type { TimeQuestionView } from "@/lib/courses/timeAnswer/model";
import { compareGroupsByMeeting, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { weekDocId, type CourseRunDoc, type CourseWeekDoc } from "@/lib/firestore/courses";
import { seeAsPayload } from "./payload";
import { seeAsAccess, type SeeAsPlace } from "./reader";
import type { SeeAsRole } from "./roles";
import type { SeeAsRun } from "./run";
import { seeAsPlainWeekOf } from "./week";

/**
 * THE COURSE HOME FOR A READER WHO IS NOBODY ("See it as"): what the course
 * home's server page and its shell hand the home's view (`RunHomeView`),
 * built from the run's own documents and the real page's own pieces, with
 * everything that is about one person left out.
 *
 * Whether the reader opens the home at all is the learning space's own
 * answer (`canLearn`, through `seeAsAccess`): today a participant, a
 * co-facilitator and a facilitator do, and somebody with a place and no
 * group yet does not (null).
 *
 * EACH PROP, decided:
 *  - the overview: `seeAsPayload`, for the chosen group. A participant in a
 *    group is handed marks with nothing filled in yet (`NO_MARKS_YET`), so
 *    each of their sessions reads "Not yet", where the payload's none would
 *    say they are still to be placed;
 *  - the time question, for a participant (and a co-facilitator, drawn as
 *    one) in a group on a course that places people: unanswered, with the
 *    group's sessions still to come as the real card lists them for somebody
 *    who has told us nothing (`stillToCome`, `sessionDay`, on no register);
 *  - "Can't make it", joining online, being excused, another session and
 *    changing group, for a participant (and a co-facilitator) in a group: what
 *    the card is told for somebody who has said and asked nothing
 *    (`nothingSaidAnswers`, on no register and no request), and the offers of
 *    another session and of changing group as the run's own groups allow
 *    them. "See it as" draws the card locked, so each is drawn and none can
 *    be pressed. On an intake's course (the terms, read, say an intake names
 *    the run: `namedForCertain`) the card is the four choices', as such a
 *    person is answered them (`nobodysFourChoices`), never the older requests;
 *    when the terms could not be read and no combined form names the run, the
 *    card has nothing to press;
 *  - pitching, the team, certificates, the survey at the end, Messages and
 *    the next event after the end: none. Each is one person's, or (the next
 *    event) read beside one person's in Home's own reader;
 *  - leaving: drawn as somebody given a place through the course's own door
 *    reads it (an open course, or one an intake or a programme names), until
 *    the course's last session is over (`leaveClosedOf`); the link itself
 *    leads nowhere in "See it as";
 *  - Start here and the Glossary: the run's own, linked within "See it as";
 *  - the facilitators' guide, for a facilitator of the group: asked of the
 *    guide's door for the group, not a person (`facilitatorGuideReaderForGroup`),
 *    its links drawn and leading nowhere.
 *
 * "Exactly" is held by `tests/see-as-payload-agrees.test.mjs`: for a seeded
 * participant and facilitator with nothing done, these props deep-equal what
 * the real page and its shell hand the view, but for a written list of
 * fields that name them or are theirs.
 */

/** What the view is handed in "See it as": its props, and the overview it draws. */
export type SeeAsHomeView = RunHomeProps & { data: OverviewPayload };

export type SeeAsHome = {
  view: SeeAsHomeView;
  /**
   * The week the card before the first session lists its readings from, as
   * the reader's group reads it (its own copy, or the run's), or null for a
   * reader who ticks none.
   */
  firstWeek: { weekNumber: number; week: CourseWeekDoc | null; forked: boolean } | null;
};

/** Marks with none filled in yet: one "Not yet" per session of the group. */
export const NO_MARKS_YET: NonNullable<OverviewPayload["ownAttendance"]> = {
  sessions: [],
  rollup: {
    sessionsHeld: 0,
    attendedInFull: 0,
    late: 0,
    leftEarly: 0,
    absent: 0,
    excused: 0,
    online: 0,
    lastPushedSessionKey: null,
    lastComputedAt: null,
  },
};

/** No way into Messages from the run: every link keeps its old page, as the real page hands everybody it reads none for. */
const NO_MESSAGES: NonNullable<RunHomeProps["messages"]> = { cohort: null, groups: {} };

/**
 * "Can you make this time most weeks?" as somebody told their group reads it
 * before they have answered: the group's day, time and campus, and its
 * sessions they may still say something about, none of them told.
 */
export function unansweredTimeQuestion(run: CourseRunDoc, group: CourseGroupDoc, now: Date): TimeQuestionView {
  const lines = resolveSessions(run, group).map((session) => ({
    session,
    state: cantMakeItState({ startsAt: sessionInstants(session).startsAt, cancelled: session.cancelled, line: EMPTY_LINE, now }),
  }));
  return {
    groupId: group.id,
    groupName: group.name.trim(),
    when: sessionWhenLabel(group.session),
    campus: group.campus,
    answer: null,
    sessions: stillToCome(lines).map(({ session }) => ({
      sessionKey: session.sessionKey,
      weekNumber: session.weekNumber,
      day: sessionDay(session),
      told: false,
    })),
  };
}

/** The facilitators' guide for a facilitator of `group`, as their own home is handed it. */
async function guideForGroup(db: Firestore, group: CourseGroupDoc, courseId: string): Promise<FacilitatorGuideProp | null> {
  let read: GuideRead = GUIDE_READ_FAILED;
  try {
    const reader = await facilitatorGuideReaderForGroup(db, group);
    read = guideReadOfIndex(reader ? await readGuideIndex(db, reader) : null);
  } catch (err) {
    console.error("[see it as] the facilitator guide's read failed", group.runId, err);
  }
  // A facilitator of one of the run's live groups is a reader the guide admits.
  return facilitatorGuideProp(read, courseId, true);
}

export async function seeAsHome(
  db: Firestore,
  seeAs: SeeAsRun,
  role: SeeAsRole,
  group: CourseGroupDoc | null,
  place: SeeAsPlace | null,
  now: Date = new Date(),
): Promise<SeeAsHome | null> {
  // The home opens as the learning space opens it: to somebody taking part, a facilitator, and, on a course of a
  // per-course term, somebody with a place and no group yet through their own door (`placeNoGroup`).
  const access = seeAsAccess(seeAs, role, place);
  if (!access.canLearn && !access.placeNoGroup) return null;
  const payload = await seeAsPayload(db, seeAs, role, group, place, now);
  if (!payload) return null;
  const { run } = seeAs;
  const takesPart = role === "participant" || role === "co-facilitator";
  const placed = takesPart && group !== null;

  // A place given through the course's own door: an open course, or one an intake or a programme names.
  const wayOut = takesPart && (run.enrolMode === "open" || seeAs.programme !== null);
  const canLeave = wayOut && leaveClosedOf(run, liveGroupsOf(run.id, seeAs.groups), "", now) === null;

  // Nobody chose their own time on a course that places people, so they are asked it.
  const timeQuestion = placed && group && run.enrolMode !== "open" ? unansweredTimeQuestion(run, group, now) : null;

  // The session card as somebody placed in the group who has said and asked nothing is told it. When See it as's own
  // read of the terms failed and no combined form names the run, the course's kind is not known: nothing to press, as a
  // participant there is offered nothing, never the older requests on a guess (a combined form's run is answered as
  // always: `perCourse` is false for it).
  const live = liveGroupsOf(run.id, seeAs.groups);
  const kindUnknown = placed && group !== null && !seeAs.namedForCertain && seeAs.perCourse;
  const offers = placed && !kindUnknown;
  const said = offers && group ? nothingSaidAnswers(run, live, group, now) : null;
  const incubator = seeAs.programme?.kind === "incubator";
  const anotherSession = offers && group ? anotherSessionOffered(run, live, group, incubator, now) : null;
  const changeGroup = offers && group ? changeGroupOffered(run, live, incubator) : null;
  // On an intake's course, the four choices in their place: where the course's sessions are held is its settings' (a
  // read of the intake, not of a person); unread, joining online is not offered.
  const onIntake = placed && group !== null && seeAs.namedForCertain;
  const intake = onIntake ? await readIntakeOfRun(db, run.id).catch(() => null) : null;
  const mode = intake ? await readSessionsMode(db, intake).catch(() => null) : null;
  const fourChoices =
    onIntake && group ? nobodysFourChoices(seeAs, live, group, { mode, online: said?.joiningOnline ?? null, move: changeGroup !== null }, now) : null;

  const [facilitatorGuide, firstWeek] = await Promise.all([
    role === "facilitator" && group ? guideForGroup(db, group, run.courseId) : Promise.resolve(null),
    placed && group ? readFirstWeek(db, run.id, group, payload) : Promise.resolve(null),
  ]);

  const view: SeeAsHomeView = {
    runId: run.id,
    isAdmin: false,
    canEmailCohort: false,
    messages: NO_MESSAGES,
    pitching: null,
    team: null,
    canLeave,
    leaveNote: null,
    timeQuestion,
    cantMakeIt: said?.cantMakeIt ?? null,
    joiningOnline: said?.joiningOnline ?? null,
    excused: said?.excused ?? null,
    anotherSession,
    changeGroup,
    ...(onIntake ? { onIntake: true, ...(fourChoices ? { fourChoices } : {}) } : {}),
    viewAs: false,
    uid: "",
    ...(seeAs.guide ? { guide: seeAs.guide } : {}),
    ...(facilitatorGuide ? { facilitatorGuide } : {}),
    data: placed ? { ...payload, ownAttendance: NO_MARKS_YET } : payload,
  };
  return { view, firstWeek };
}

/**
 * THE FOUR CHOICES OF AN INTAKE'S COURSE, AS SOMEBODY IN `group` WHO HAS SAID
 * AND ASKED NOTHING IS ANSWERED THEM (`fourChoicesFor`'s shape), from the run's
 * own documents: the week of the group's next session still to come, the
 * week's other sessions of the run's live groups, joining online where the
 * course allows it and the card's own "Joining online" answer is about that
 * session, missing the week, and moving for good where the run allows a
 * request. Names are the facilitators' as a member's own pages name them
 * (`namesByUid`); who covers a session is never named (no register is read).
 * No place is read either, so no session is drawn as full: each one still to
 * come is drawn with room. Null with no session still to come. "See it as"
 * draws the card locked, so nothing can be pressed.
 */
function nobodysFourChoices(
  seeAs: SeeAsRun,
  live: readonly CourseGroupDoc[],
  group: CourseGroupDoc,
  facts: { mode: SessionsMode | null; online: JoiningOnlineView | null; move: boolean },
  now: Date,
): FourChoicesView | null {
  const { run } = seeAs;
  const next = resolveSessions(run, group).find((session) => session.weekNumber >= 1 && session.dateKey !== "" && !session.cancelled && !hasStarted(session, now));
  const week = next?.weekNumber ?? null;
  const ownSession = week !== null ? weekSessionOf(run, group, week) : null;
  if (week === null || !ownSession) return null;
  const namesOf = (each: CourseGroupDoc) => each.facilitatorUids.map((uid) => seeAs.namesByUid.get(uid) ?? "").filter(Boolean);
  const firstNamesOf = (names: readonly string[]) => names.map((name) => firstName(name) || name);
  const ownNames = namesOf(group);
  const sessions = live
    .filter((each) => each.id !== group.id)
    .sort(compareGroupsByMeeting)
    .flatMap((each) => {
      const session = weekSessionOf(run, each, week);
      if (!session || session.cancelled) return [];
      const over = hasStarted(session, now);
      const names = namesOf(each);
      const view: SwapSessionView = {
        groupId: each.id,
        groupName: each.name.trim() || "Untitled group",
        ...whenOf(session),
        day: dayWords(session.dateKey),
        time: clockWords(session.session.startTimeLocal),
        room: roomOf(each, session),
        heldOnline: sessionHeldOnline(each, session),
        facilitators: names,
        covering: null,
        placesLeft: null,
        full: false,
        over,
        tag: sessionTag({ placesLeft: null, over }),
        offered: !over,
        told: over ? "" : toldNobodyApprovesWords(firstNamesOf([...names, ...ownNames])),
      };
      return [view];
    })
    .sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? ""));
  const online = facts.online && facts.online.groupId === group.id && facts.online.sessionKey === ownSession.sessionKey;
  const offersOnline = facts.mode !== null && joiningOnlineOffered(facts.mode);
  return {
    weekNumber: week,
    own: {
      groupId: group.id,
      groupName: group.name.trim() || "Untitled group",
      sessionKey: ownSession.sessionKey,
      ...whenOf(ownSession),
      day: dayWords(ownSession.dateKey),
      started: false,
      time: clockWords(ownSession.session.startTimeLocal),
      room: roomOf(group, ownSession),
      facilitators: ownNames,
      covering: null,
    },
    afterAbsence: null,
    visiting: null,
    swap: { offered: sessions.some((each) => each.offered), sessions },
    online: {
      offered: offersOnline && Boolean(online),
      said: false,
      refusal: facts.mode !== null && !offersOnline ? MEETS_IN_PERSON : null,
      at: online ? { groupId: group.id, sessionKey: ownSession.sessionKey } : null,
    },
    miss: { offered: true, told: false, words: toldNobodyApprovesWords(firstNamesOf(ownNames)), facilitators: ownNames },
    // Every lead who stands decides a move for good, so the line names each of them, as the participant's own card does.
    move: { offered: facts.move, words: facts.move ? youAskDecidesWords(seeAs.leadFirstNames) : "" },
  };
}

/**
 * "Go to another session this week", as the card offers it to somebody in
 * `group` with no request of their own: the group's first week still to come
 * with a dated session, on a run with two groups or more that still meet and
 * no incubator (`offeredWeekOf`'s own steps, with nothing asked). Null where
 * the card is handed none.
 */
function anotherSessionOffered(run: CourseRunDoc, live: readonly CourseGroupDoc[], group: CourseGroupDoc, incubator: boolean, now: Date): AnotherSessionView | null {
  if (incubator || live.length < 2) return null;
  const next = resolveSessions(run, group).find((session) => {
    const startsAt = sessionInstants(session).startsAt;
    return session.weekNumber >= 1 && session.dateKey !== "" && !session.cancelled && !(startsAt !== null && startsAt.getTime() <= now.getTime());
  });
  return {
    runId: run.id,
    offer: next ? { weekNumber: next.weekNumber, homeGroupId: group.id, sessionKey: next.sessionKey } : null,
    waiting: null,
    declined: null,
    withdrawn: null,
    rows: [],
  };
}

/**
 * "Change group for good", as the card offers it to somebody in a group with
 * no request of their own: on a run that is not over, archived or an
 * incubator's, with two groups or more that still meet (the move's own first
 * refusals). The staff move's week rule, which reads the group's registers
 * for sessions that did not happen, is not asked: "See it as" reads no
 * register.
 */
function changeGroupOffered(run: CourseRunDoc, live: readonly CourseGroupDoc[], incubator: boolean): ChangeGroupView | null {
  if (incubator || live.length < 2 || run.archived || run.status === "completed" || run.status === "cancelled") return null;
  return { runId: run.id, offer: true, waiting: null, declined: null, approved: null, rows: [] };
}

/** The week the group's first session is in, as the group reads it: the one the card before that session lists. */
async function readFirstWeek(db: Firestore, runId: string, group: CourseGroupDoc, payload: OverviewPayload): Promise<SeeAsHome["firstWeek"]> {
  const weekNumber = payload.group?.calendar.nextSession?.weekNumber ?? 1;
  const resolved = await resolveWeekDoc(db, runId, group.id, weekDocId(weekNumber));
  return { weekNumber, week: resolved.week ? seeAsPlainWeekOf(resolved.week) : null, forked: resolved.source === "group" };
}
