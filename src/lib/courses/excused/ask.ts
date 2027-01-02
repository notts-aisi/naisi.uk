import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { facilitatesGroup, takesPartInWeek } from "@/lib/courses/cantMakeIt/seat";
import { heldOnline } from "@/lib/courses/joiningOnline/model";
import { COURSE_NOT_KNOWN, KIND_UNKNOWN, intakeOf, readCourse, type CourseRead } from "@/lib/courses/fourChoices/intake";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { workClosesAt } from "@/lib/courses/weekWork/closes";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { attendanceDocId, normalizeCourseAttendance } from "@/lib/firestore/courseAttendance";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold, visitInWeek } from "@/lib/firestore/courseEnrolments";
import {
  EXCUSED_KIND,
  normalizeExcusedRequest,
  type ExcusedAsked,
  type ExcusedRequestDoc,
} from "@/lib/firestore/courseExcusedRequests";
import {
  campusForWeek,
  normalizeCourseGroup,
  sessionModeForWeek,
  type CourseGroupDoc,
} from "@/lib/firestore/courseGroups";
import { COURSE_REQUESTS_COLLECTION } from "@/lib/firestore/courseRequests";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import {
  askState,
  confirmationsNeeded,
  missingConfirmation,
  onlineOfferedFor,
  requestStandingOf,
  type ConfirmWeek,
  weeksAbout,
  NO_LINE,
  type AskPress,
  type ExcuseLine,
} from "./model";
import { ADMIN_EMAILS_A_DAY, adminsToldTodayIn, emailAdminsAboutRequest } from "./alert";
import { standingRequestsIn } from "./standing";
import { ownVisitRequestsIn, visitRequestStandingRead } from "../visitRequest/standing";
import { ASK_REFUSAL } from "../visitRequest/words";
import { COURSE_NOT_CHECKED, NO_MORE_REQUESTS } from "../fourChoices/words";
import { EXCUSED_REFUSAL, askClosedWords, type NewRequestWeek } from "./words";

/**
 * ASKING TO BE EXCUSED FROM ONE WEEK OR SEVERAL: the ask route's work.
 *
 * WHO. Somebody holding a told place in the group for the week of each
 * session asked about, by their own uid (`takesPartInWeek`, the rule "Can't
 * make it" asks): the group they are in now, or, for somebody moved mid-term,
 * the group they were in for a week before the move; about sessions of that
 * group they are due at (from the week they joined). Not somebody who
 * facilitates the group, who keeps what they have today: the instant "Can't
 * make it" on their own place, which records them as excused on the spot.
 * Nobody asks for anybody else: there is no way to spell another person.
 *
 * WHICH SESSIONS, AND WHEN: `askState` for each, until the programme closes
 * (`workClosesAt`, the one moment every week of the run shuts). Every
 * session named must be open, or the whole ask is refused with the first
 * session's reason, so a request never holds a week nobody could ask about.
 *
 * WHAT IT WRITES: one `courseRequests` document of kind `excused`, in a
 * transaction that reads the group, the run, the place, each session's
 * register and the person's own requests (one equality on `subjectUid`)
 * first, so two asks at once cannot both land on the same week. NOTHING ON
 * ANY REGISTER: a waiting request never holds a register up. Nobody is
 * emailed. A week whose own request to go to another session still waits is
 * refused ("You already have a request waiting. Withdraw it to send
 * another."): one request at a time.
 *
 * THE COURSE'S KIND, read before the transaction (`readCourse`, handed in by
 * the route, which read it once; read here when no caller has): the
 * programme that names the run, whose ids the request keeps, as a combined
 * form's course has always kept them, with the per-course terms unread too.
 * When the kind cannot be known (or the route's read was of another run, or
 * could not be made) the press is refused with one sentence
 * (`COURSE_NOT_CHECKED`) before the transaction: nothing is written and
 * nobody is emailed, so no reason is ever stored on a course that may not
 * offer the request.
 */

export type AskOutcome =
  | {
      ok: true;
      request: {
        id: string;
        askedAt: string;
        weeks: { sessionKey: string; weekNumber: number; occurrence: number; dateKey: string; asked: ExcusedAsked; state: "waiting" }[];
      };
    }
  | { ok: false; status: 400 | 403 | 404 | 409 | 500; error: string };

const refuse = (status: 400 | 403 | 404 | 409 | 500, error: string): AskOutcome => ({ ok: false, status, error });

/** Most groups a run holds: one equality, read for when the programme closes. */
const MAX_GROUPS = 100;
/** Most requests one person has made: a term holds a handful. */
export const MAX_OWN = 200;

/** Whether one session of the group is held online for everybody, from its own week (as joining online asks). */
function sessionHeldOnline(group: CourseGroupDoc, session: ResolvedSession): boolean {
  const mode = session.occurrence === 1 ? sessionModeForWeek(group, session.weekId) : null;
  const campus = session.occurrence === 1 ? campusForWeek(group, session.weekId) : group.campus;
  return heldOnline({ mode, campus, room: session.session.location });
}

/** One person's line of one register, as `askState` asks it. */
export function excuseLineOf(data: Record<string, unknown> | undefined, id: string, uid: string): ExcuseLine & { toldAt: Date | null } {
  if (!data) return { ...NO_LINE, toldAt: null };
  const register = normalizeCourseAttendance(id, data);
  return {
    finished: register.pushedAt !== null,
    notHeld: !register.held,
    mark: register.records[uid] ?? null,
    toldAt: register.excusedInAdvance[uid] ?? null,
  };
}

/**
 * This person's excused requests on this run, withdrawn ones too, for their
 * own page: two equalities (`subjectUid`, `runId`), served by merging the
 * automatic single-field indexes, so no declared index. Asking reads only the
 * ones that still bear on a week (`standingRequestsIn`), so a list of
 * withdrawn requests past this limit can hide nothing that matters.
 */
export async function ownRequestsIn(tx: Transaction | null, db: Firestore, uid: string, runId: string): Promise<ExcusedRequestDoc[]> {
  const query = db.collection(COURSE_REQUESTS_COLLECTION).where("subjectUid", "==", uid).where("runId", "==", runId).limit(MAX_OWN);
  const snap = tx ? await tx.get(query) : await query.get();
  return snap.docs
    .map((doc) => normalizeExcusedRequest(doc.id, doc.data() ?? {}))
    .filter((each): each is ExcusedRequestDoc => each !== null && each.runId === runId && each.subjectUid === uid);
}

/** When the run closes, from its live groups: one equality on `runId`. Null with no session to date. */
export async function runClosesAt(db: Firestore, run: CourseRunDoc): Promise<Date | null> {
  const snap = await db.collection("courseGroups").where("runId", "==", run.id).limit(MAX_GROUPS).get();
  const live = snap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => !group.archived);
  return workClosesAt(run, live);
}

export async function askToBeExcused(
  db: Firestore,
  user: SessionUser,
  groupId: string,
  press: AskPress,
  now: Date,
  /** The course's kind as the route read it for the group's run (`readCourseOfGroup`), null when it could not; absent, read here. */
  course?: ({ runId: string } & CourseRead) | null,
): Promise<AskOutcome> {
  const groupRef = db.collection("courseGroups").doc(groupId);
  // When the programme closes is days from any session, read before the
  // transaction; everything a week is decided on is read inside it.
  const before = await groupRef.get();
  if (!before.exists) return refuse(404, EXCUSED_REFUSAL.notYours);
  const runIdBefore = normalizeCourseGroup(before.id, before.data() ?? {}).runId;
  if (!runIdBefore || runIdBefore.includes("/")) return refuse(404, EXCUSED_REFUSAL.notYours);
  const runBefore = await db.collection("courseRuns").doc(runIdBefore).get();
  if (!runBefore.exists || runBefore.data()?.destroying === true) return refuse(404, EXCUSED_REFUSAL.notYours);
  const read = course === undefined ? await readCourse(db, runIdBefore) : course !== null && course.runId === runIdBefore ? course : COURSE_NOT_KNOWN;
  // The kind not known: refused before the transaction, and nothing is written, counted or emailed.
  if (read.kind === KIND_UNKNOWN) return refuse(500, COURSE_NOT_CHECKED);
  const closesAt = await runClosesAt(db, normalizeCourseRun(runBefore.id, runBefore.data() ?? {}));
  const naming = read.naming;

  const requestRef = db.collection(COURSE_REQUESTS_COLLECTION).doc();
  // The London day the ask is made on, for the cap on the admins' email.
  const todayKey = londonDateKey(now);
  // What the admins' email names, kept from inside the transaction that wrote the request.
  let told: { runId: string; groupName: string; weeks: NewRequestWeek[] } | null = null;
  const outcome = await db.runTransaction(async (tx): Promise<AskOutcome> => {
    told = null;
    const groupSnap = await tx.get(groupRef);
    // A group that is not there is answered as one that is not theirs, so
    // probing ids says nothing about which groups exist.
    if (!groupSnap.exists) return refuse(404, EXCUSED_REFUSAL.notYours);
    const group = normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {});
    if (!group.runId || group.runId !== runIdBefore) return refuse(404, EXCUSED_REFUSAL.notYours);
    const [runSnap, seatSnap] = await Promise.all([
      tx.get(db.collection("courseRuns").doc(group.runId)),
      tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(group.runId, user.uid))),
    ]);
    if (!runSnap.exists || runSnap.data()?.destroying === true || !seatSnap.exists) return refuse(404, EXCUSED_REFUSAL.notYours);
    const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
    const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
    // Their own place, told them by Publish and held to the live bar, in this
    // group for a week of theirs (`takesPartInWeek`): the group they are in
    // now, or, for somebody moved mid-term, the group they were in for a week
    // before the move. Each session asked about is then held to its own week.
    if (!takesPartInWeek(user, seat, group, run.id, null) || !placementIsTold(seat) || !isNamedWithStanding(user, "courseEnrolments.uid", seat.uid)) {
      return refuse(404, EXCUSED_REFUSAL.notYours);
    }
    // ON AN INTAKE'S COURSE NOBODY ASKS, at ANY group's address: the route
    // refuses the group they are in now, and this refuses the rest (the host
    // of a week they swapped into, the group they were in before a move), so
    // no reason is stored by a form the course does not offer. The route's own
    // sentence, before anything is written.
    if (intakeOf(read.kind) !== null) return refuse(409, NO_MORE_REQUESTS);
    // Somebody who facilitates the group keeps today's "Can't make it": the
    // instant route asks the same question (`facilitatesGroup`).
    if (facilitatesGroup(user, group)) return refuse(403, EXCUSED_REFUSAL.facilitates);
    if (closesAt && now.getTime() >= closesAt.getTime()) return refuse(409, EXCUSED_REFUSAL.closed);

    // The sessions, by the group's own calendar as it is in this transaction.
    const all = resolveSessions(run, group);
    const sessions: ResolvedSession[] = [];
    for (const key of press.sessionKeys) {
      const session = all.find((each) => each.sessionKey === key);
      const parts = /^w(\d{2})(?:-(\d))?$/.exec(key);
      const weekNumber = parts ? Number(parts[1]) : 0;
      if (!session || session.weekNumber < seat.joinedWeekNumber || !takesPartInWeek(user, seat, group, run.id, session.weekNumber)) {
        return refuse(400, askClosedWords("not-yours", session?.weekNumber ?? weekNumber, session?.occurrence ?? 1));
      }
      sessions.push(session);
    }
    sessions.sort((a, b) => a.weekNumber - b.weekNumber || a.occurrence - b.occurrence);

    const registerRefs = sessions.map((session) =>
      db.collection("courseAttendance").doc(attendanceDocId(run.id, group.id, session.weekNumber, session.occurrence)),
    );
    // Their requests that still bear on a week, and how many of their asks
    // on this run today have emailed the admins: reads, before any write.
    const [registerSnaps, own, adminsToldToday, visitRequests, runGroups] = await Promise.all([
      Promise.all(registerRefs.map((ref) => tx.get(ref))),
      standingRequestsIn(tx, db, user.uid, run.id),
      adminsToldTodayIn(tx, db, user.uid, run.id, todayKey),
      ownVisitRequestsIn(tx, db, user.uid, run.id),
      tx.get(db.collection("courseGroups").where("runId", "==", run.id).limit(MAX_GROUPS)),
    ]);
    // Their own request to go to another session in one of these weeks, still
    // waiting (the one rule, `visitRequestStandingOf`, the host's register read
    // as every reader reads it): one request at a time, so it is withdrawn first.
    const groupsOfRun = runGroups.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((each) => each.runId === run.id);
    const askedWeeks = new Set(sessions.map((session) => session.weekNumber));
    for (const request of visitRequests.filter((each) => each.status === "waiting" && askedWeeks.has(each.change.weekNumber))) {
      const standing = await visitRequestStandingRead((ref) => tx.get(ref), db, { request, run, groups: groupsOfRun, place: seat, now });
      if (standing.state === "waiting") return refuse(409, ASK_REFUSAL.alreadyWaiting);
    }

    const weeks: Record<string, unknown>[] = [];
    const choices: ConfirmWeek[] = [];
    const answer: Extract<AskOutcome, { ok: true }>["request"]["weeks"] = [];
    for (const [at, session] of sessions.entries()) {
      const snap = registerSnaps[at];
      const line = excuseLineOf(snap.exists ? snap.data() : undefined, snap.id, user.uid);
      const { startsAt } = sessionInstants(session);
      const state = askState({
        startsAt,
        cancelled: session.cancelled,
        line,
        standing: requestStandingOf(weeksAbout(own, user.uid, session.sessionKey, { groupId: group.id, visiting: visitInWeek(seat, session.weekNumber) !== null })),
        now,
      });
      if (!state.open) return refuse(409, askClosedWords(state.why, session.weekNumber, session.occurrence));
      // Joining their own session online was a real choice for this session
      // (`onlineOfferedFor`, the form's own rule): in a room, asked before it.
      const onlineOffered = onlineOfferedFor({ when: state.when, heldOnline: sessionHeldOnline(group, session) });
      choices.push({ upcoming: state.when === "before", onlineOffered });
      const online = onlineOffered && line.mark === null;
      weeks.push({
        sessionKey: session.sessionKey,
        weekId: session.weekId,
        weekNumber: session.weekNumber,
        occurrence: session.occurrence,
        dateKey: session.dateKey,
        asked: state.when,
        offered: { online },
        status: "waiting",
        decidedByUid: null,
        decidedAt: null,
        reply: "",
        withdrawnAt: null,
        register: null,
      });
      answer.push({
        sessionKey: session.sessionKey,
        weekNumber: session.weekNumber,
        occurrence: session.occurrence,
        dateKey: session.dateKey,
        asked: state.when,
        state: "waiting",
      });
    }

    // What they confirmed before asking, each one the form showed them: the
    // route works out which apply from the same rule the form does. They are
    // about the weeks still to come; a session already past needs none.
    const needed = confirmationsNeeded(choices);
    const missing = missingConfirmation(needed, press.confirmed);
    if (missing) return refuse(400, missing);

    // The first few asks by one person on one run in one London day email the
    // admins (`ADMIN_EMAILS_A_DAY`); later ones that day email nobody and
    // still wait on the Requests page. Decided here, in the transaction that
    // writes the request, and kept on it, so asking and withdrawing in a loop
    // never sends more.
    const tellsAdmins = adminsToldToday < ADMIN_EMAILS_A_DAY;
    const first = sessions[0];
    tx.create(requestRef, {
      kind: EXCUSED_KIND,
      runId: run.id,
      groupId: group.id,
      roundId: naming?.roundId ?? null,
      programmeId: naming?.programmeId ?? null,
      sessionKey: first.sessionKey,
      weekId: first.weekId,
      subjectUid: user.uid,
      askedByUid: user.uid,
      askedAt: now,
      change: { weeks, replies: [] },
      reason: press.reason,
      // That they confirmed they can't take part another way, and when; the
      // second is null where joining their own session online was no choice.
      // A request about a past session alone confirms nothing, and keeps none.
      ...(needed.inPerson
        ? { confirmed: { at: now, inPerson: true, ownOnline: needed.ownOnline ? true : null, otherOnline: true } }
        : {}),
      ...(tellsAdmins ? { adminsToldOn: todayKey } : {}),
      // Asked about the session of a group they visit that week: paired by
      // group as well as key from now on (`weeksAbout`).
      ...(sessions.some((session) => visitInWeek(seat, session.weekNumber)?.groupId === group.id) ? { aboutVisit: true } : {}),
      // Kept until the programme closes: the job that deletes it reads this.
      reasonHeld: true,
      status: "waiting",
      handlingUid: null,
      handlingAt: null,
      decidedByUid: null,
      decidedAt: null,
      withdrawnAt: null,
      reply: "",
      history: [{ what: "asked", byUid: user.uid, at: now, sessionKey: null }],
      updatedAt: now,
    });
    told = tellsAdmins
      ? {
          runId: run.id,
          groupName: group.name,
          weeks: sessions.map((session) => ({
            weekNumber: session.weekNumber,
            occurrence: session.occurrence,
            dateKey: session.dateKey,
            startTimeLocal: session.session.startTimeLocal,
            startsAt: sessionInstants(session).startsAt,
          })),
        }
      : null;
    return { ok: true, request: { id: requestRef.id, askedAt: now.toISOString(), weeks: answer } };
  });
  // The admins who decide these are told, once the request is written and
  // outside its transaction: a failed send never fails the ask.
  const written = told as { runId: string; groupName: string; weeks: NewRequestWeek[] } | null;
  if (outcome.ok && written) {
    await emailAdminsAboutRequest(db, {
      requestId: outcome.request.id,
      runId: written.runId,
      askerUid: user.uid,
      groupName: written.groupName,
      weeks: written.weeks,
      askedAt: now,
      now,
    });
  }
  return outcome;
}
