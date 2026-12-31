import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { writeTakenBack, type SessionLine } from "@/lib/courses/cantMakeIt/seat";
import { readMirrorPlan } from "@/lib/courses/attendanceMirror";
import { groupHistoryRow } from "@/lib/courses/groupChange/facts";
import { resolveSessions } from "@/lib/courses/sessions";
import { sendVisitEmail, visitGroupUrl, visitPersonUrl, type VisitEmailOutcome } from "@/lib/email/visitEmail";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { attendanceDocId, normalizeCourseAttendance } from "@/lib/firestore/courseAttendance";
import { onlineWordGone } from "@/lib/courses/joiningOnline/gone";
import { courseEnrolmentId, groupForWeek, ownGroupForWeek, type CourseEnrolmentDoc, type OneWeekVisit } from "@/lib/firestore/courseEnrolments";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import type { SessionUser } from "@/lib/firebase/session";
import { withdrawVisitRequestsIn } from "@/lib/courses/excused/decide";
import { visitLimitsIn } from "./limits";
import {
  MEMBER_NO_VISIT,
  arrangedEmailFor,
  dbReader,
  joiningOnlineAtHost,
  planCallOff,
  planVisit,
  readVisitFacts,
  txReader,
  type CallOffPlan,
  type HostOnline,
  type VisitFacts,
  type VisitRecipient,
  type VisitRefusal,
} from "./plan";
import {
  arrangedWords,
  calledOffDetail,
  calledOffWords,
  changedWords,
  hostEmailWords,
  nowFullWords,
  tooLateToCancelWords,
  visitingDetail,
  visitsDetail,
  type VisitEmailFacts,
  type VisitEmailWords,
} from "./words";

/**
 * ARRANGING, AND CALLING OFF, A ONE-WEEK VISIT: the saves behind the visit
 * route (staff) and the cancel route (the person), after each route's gate.
 *
 * Each is ONE TRANSACTION that reads the facts again (`readVisitFacts`, with
 * the transaction's reads) and asks the plan again, so what it writes is what
 * it just checked: a session can start, fill or be called off between the
 * page and the press. Staff's press sends back the count of emails its button
 * showed and whether the page showed the session is full; either differing
 * answers 409 with the facts as they now are, before anything is written.
 *
 * ARRANGED, in the same transaction: the visit on the place; the person's
 * attendance rollup rebuilt from the place as written when a register of that
 * week (theirs or the host's) is already finished, as a correction rebuilds
 * it; and one history row on EACH group (`member-visits`), with the reason
 * given, if any, which only the programme's lead and admins read
 * (`LEAD_ONLY_REASON_KINDS`). CALLED OFF: the visit taken off the place; the
 * person's own words on the host's register for that session taken off
 * while it is not finished (they said they are joining online, or can't make
 * it); the rollup rebuilt the same way; a history row on each group
 * (`member-visit-off`).
 *
 * STAFF'S PRESSES ARE HELD TO A LIMIT on how often they email, read and
 * claimed inside the same transaction after every other check
 * (`visitLimitsIn`): past it the press is refused (429) and nothing is
 * written, claimed or sent, and a press refused for anything else, or
 * changed under it (409), claims nothing either. The person's own cancel is
 * never counted.
 *
 * THE EMAILS GO AFTER THE COMMIT, to exactly the people the transaction
 * counted: a failed send never fails the visit, and the answer says what
 * went. The reason is in none of them.
 */

/** What became of each email, by recipient. */
export type VisitSent = { uid: string; as: VisitRecipient["as"]; outcome: VisitEmailOutcome };

export type VisitSaveAnswer = {
  ok: true;
  weekNumber: number;
  hostGroupId: string;
  message: string;
  emails: { sent: number; suppressed: number; failed: number; each: VisitSent[] };
};

/** 409 with the facts as they now are. */
export type VisitChanged = { ok: false; status: 409; error: string; emails: number | null; overLimit: boolean | null };

/** 429: a limit on how often a press emails (`./limits.ts`). */
type VisitLimited = { ok: false; status: 429; error: string };

class Stop extends Error {
  constructor(readonly answer: VisitRefusal | VisitChanged | VisitLimited) {
    super("stop");
  }
}

/**
 * A place's visits once `visit` is arranged, IN WEEK ORDER: the stored ones,
 * less the one in its week when it replaces one, and the new one in its
 * week's place. The place the save builds from it is read before it is
 * written (the two registers of the week, the figures rebuilt inside the
 * save), and every reader of a place's visits reads them in week order, as
 * the normaliser leaves a stored place; so each week is counted once, by
 * every reader alike.
 */
export function visitsWithArranged(stored: readonly OneWeekVisit[], visit: OneWeekVisit, replaces: boolean): OneWeekVisit[] {
  return [...stored.filter((each) => !(replaces && each.weekNumber === visit.weekNumber)), visit].sort((a, b) => a.weekNumber - b.weekNumber);
}

/** The stored form of a place's visits. */
export function storedVisits(visits: readonly OneWeekVisit[]): Array<Record<string, unknown>> {
  return [...visits]
    .sort((a, b) => a.weekNumber - b.weekNumber)
    .map((visit) => ({ weekNumber: visit.weekNumber, groupId: visit.groupId, arrangedByUid: visit.arrangedByUid, arrangedAt: visit.arrangedAt }));
}

/**
 * Whether a register of that week, of either group, is finished: then the
 * person's figures change with the visit, and are rebuilt.
 */
export function weekIsFinished(facts: VisitFacts, groups: readonly CourseGroupDoc[], weekNumber: number): boolean {
  for (const group of groups) {
    for (const session of resolveSessions(facts.run, group).filter((each) => each.weekNumber === weekNumber)) {
      const id = attendanceDocId(facts.run.id, group.id, session.weekNumber, session.occurrence);
      const data = facts.registers.get(id);
      if (data && normalizeCourseAttendance(id, data).pushedAt !== null) return true;
    }
  }
  return false;
}

/**
 * The person's rollup, rebuilt from the place as it will be written: read
 * inside `tx`, before any write. Also asked by a finished register's own
 * It didn't happen (`../registerCorrection/column.ts`) for each visit that
 * ends with it.
 */
export async function rollupAfter(tx: Transaction, db: Firestore, run: CourseRunDoc, home: CourseGroupDoc, after: CourseEnrolmentDoc, now: Date) {
  const plan = await readMirrorPlan(tx, db, {
    runId: run.id,
    run,
    groupId: home.id,
    sessions: resolveSessions(run, home),
    members: [{ uid: after.uid, joinedWeekNumber: after.joinedWeekNumber }],
    placesAfter: new Map([[after.uid, after]]),
    now,
  });
  return plan.writes;
}

export async function sendAll(
  recipients: readonly VisitRecipient[],
  input: { actorUid: string; runId: string; hostGroupId: string; homeGroupId: string; wordsFor: (recipient: VisitRecipient) => VisitEmailWords; greet: (recipient: VisitRecipient) => boolean },
): Promise<VisitSaveAnswer["emails"]> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const each: VisitSent[] = [];
  for (const recipient of recipients) {
    const outcome = await sendVisitEmail({
      to: recipient.email,
      name: input.greet(recipient) ? recipient.firstName : "",
      actorUid: input.actorUid,
      runId: input.runId,
      link:
        recipient.as === "person"
          ? visitPersonUrl(appUrl, input.runId)
          : visitGroupUrl(appUrl, input.runId, recipient.as === "host" ? input.hostGroupId : input.homeGroupId),
      words: input.wordsFor(recipient),
    });
    each.push({ uid: recipient.uid, as: recipient.as, outcome });
  }
  const tally = (outcome: VisitEmailOutcome) => each.filter((sent) => sent.outcome === outcome).length;
  return { sent: tally("sent"), suppressed: tally("suppressed"), failed: tally("failed"), each };
}

// ---------------------------------------------------------------------------
// Arranging one
// ---------------------------------------------------------------------------

export type ArrangeInput = {
  runId: string;
  uid: string;
  weekNumber: number;
  hostGroupId: string;
  /** The count of emails the button showed. */
  emailCount: number;
  /** Whether the page showed the session is full this week (its warning). */
  overLimit: boolean;
  reason: string;
  actor: SessionUser;
  now: Date;
  /**
   * The person's own request this press approves (`../visitRequest/decide.ts`).
   * Its decision is written by `inTransaction` IN THIS TRANSACTION, after
   * every other read and with every other write, so a visit is never written
   * without its decision nor a decision without its visit, and a withdraw or a
   * second press racing it cannot both land. The request itself is no reason
   * to refuse (`planVisit`'s `approving`), and the person's email is the
   * approved one (`personWords`). Absent for a visit staff arrange.
   *
   * `online`: they ticked "I’d join online". The same transaction then puts
   * their word on the host's register for that session, by the one writer of
   * it, stamped as emailed, and the host's facilitators' email says it
   * (`joiningOnlineAtHost`): the email their own press would send does not
   * also go.
   */
  approves?: {
    requestId: string;
    inTransaction: (tx: Transaction) => Promise<{ ok: true; write: () => void } | VisitRefusal>;
    personWords: (facts: VisitEmailFacts) => VisitEmailWords;
    online: boolean;
  };
};

type Checked = { ok: true; plan: Extract<ReturnType<typeof planVisit>, { ok: true }>["plan"]; online: Extract<HostOnline, { ok: true }> | null };

/** Whether a press to arrange stands on these facts: the plan (and, approving a request ticked "I’d join online", what that writes), or the press's refusal. Asked before the limit is claimed and again inside the save. */
function checkArrange(facts: VisitFacts, input: ArrangeInput): Checked | VisitRefusal | VisitChanged {
  const planned = planVisit(facts, input.weekNumber, input.hostGroupId, input.actor.uid, input.now, input.approves?.requestId ?? null, {
    isAdmin: input.actor.role === "admin",
  });
  if (!planned.ok) return planned;
  const online = input.approves?.online ? joiningOnlineAtHost(facts, planned.plan, input.uid, input.now) : null;
  if (online && !online.ok) return online;
  if (planned.plan.emails !== input.emailCount) {
    return { ok: false, status: 409, error: changedWords(planned.plan.emails), emails: planned.plan.emails, overLimit: planned.plan.overLimit !== null };
  }
  if (planned.plan.overLimit !== null && !input.overLimit) {
    return { ok: false, status: 409, error: nowFullWords(planned.plan.hostName), emails: planned.plan.emails, overLimit: true };
  }
  return { ok: true, plan: planned.plan, online };
}

export async function arrangeVisit(db: Firestore, input: ArrangeInput): Promise<VisitSaveAnswer | VisitRefusal | VisitChanged | VisitLimited> {
  // Every refusal first, read outside the save, so a refused press reads no
  // counter; then the save, which asks again and claims the limit with its writes.
  const first = await readVisitFacts(dbReader(db), db, input.runId, input.uid, [input.weekNumber], input.now);
  if (!first.ok) return first;
  const precheck = checkArrange(first.facts, input);
  if (!precheck.ok) return precheck;
  let counted: VisitRecipient[] = [];
  let plan: Extract<ReturnType<typeof planVisit>, { ok: true }>["plan"] | null = null;
  let firstName = "";
  let onlineLines: string[] = [];
  try {
    await db.runTransaction(async (tx) => {
      onlineLines = [];
      const read = await readVisitFacts(txReader(tx), db, input.runId, input.uid, [input.weekNumber], input.now);
      if (!read.ok) throw new Stop(read);
      const { facts } = read;
      const planned = checkArrange(facts, input);
      if (!planned.ok) throw new Stop(planned);
      // The limit on how often staff's presses email, read here and claimed with the writes.
      const limits = await visitLimitsIn(tx, db, input.runId, input.uid, input.actor.uid);
      if (limits.refusal) throw new Stop({ ok: false, status: 429, error: limits.refusal });
      // A visit replaced: a request still waiting about its session goes with it, quietly.
      const replaced = planned.plan.replaces;
      const withdrawRequests = replaced
        ? await withdrawVisitRequestsIn(tx, db, { runId: input.runId, uid: input.uid, hostGroupId: replaced.hostGroupId, weekNumber: input.weekNumber, byUid: input.actor.uid, now: input.now })
        : () => {};
      // The request this press approves: read again and its decision made ready, after every other read.
      const decision = input.approves ? await input.approves.inTransaction(tx) : null;
      if (decision && !decision.ok) throw new Stop(decision);
      const visit: OneWeekVisit = { weekNumber: input.weekNumber, groupId: planned.plan.hostGroupId, arrangedByUid: input.actor.uid, arrangedAt: input.now };
      // A visit to a session not happening that this one replaces goes in the
      // same write. In week order before anything counts from the place.
      const visits = visitsWithArranged(facts.place.visits ?? [], visit, Boolean(planned.plan.replaces));
      const after: CourseEnrolmentDoc = { ...facts.place, visits };
      // The week's session's group as written (the host), and the group they
      // belong to that week (their own): the two registers of that week.
      const host = facts.groups.find((group) => group.id === groupForWeek(after, input.weekNumber)) as CourseGroupDoc;
      const home = facts.groups.find((group) => group.id === ownGroupForWeek(after, input.weekNumber)) as CourseGroupDoc;
      const rollup = weekIsFinished(facts, [host, home], input.weekNumber) ? await rollupAfter(tx, db, facts.run, home, after, input.now) : [];

      // Writes, after every read.
      limits.write();
      withdrawRequests();
      if (decision?.ok) decision.write();
      // "I’d join online": their word on the host's register for the session, by its one writer, stamped as emailed.
      const online = planned.online;
      if (online?.said?.write) online.said.write(tx, db.collection("courseAttendance").doc(online.registerId), input.runId);
      // Said already and never stamped: the stamp alone, as this visit's email says it.
      else if (online?.said?.stampOnly) online.said.stampOnly(tx, db.collection("courseAttendance").doc(online.registerId));
      tx.update(db.collection("courseEnrolments").doc(courseEnrolmentId(input.runId, input.uid)), {
        visits: storedVisits(visits),
        updatedAt: FieldValue.serverTimestamp(),
      });
      const actor = { uid: input.actor.uid, displayName: input.actor.displayName ?? "" };
      const reason = input.reason.replace(/\s+/g, " ").trim();
      const shared = { run: facts.run, actor, weekId: weekDocId(input.weekNumber), reason: reason || null, emailed: planned.plan.emails, subjectUid: input.uid };
      tx.create(
        db.collection(COURSE_AUDIT_COLLECTION).doc(),
        groupHistoryRow({ ...shared, kind: "member-visits", group: home, detail: visitsDetail(facts.person.name, host.name, input.weekNumber, reason), after: { groupId: host.id, group: host.name.trim() } }),
      );
      tx.create(
        db.collection(COURSE_AUDIT_COLLECTION).doc(),
        groupHistoryRow({ ...shared, kind: "member-visits", group: host, detail: visitingDetail(facts.person.name, host.name, input.weekNumber, reason), before: { groupId: home.id, group: home.name.trim() } }),
      );
      if (planned.plan.replaces) {
        // The visit replaced: a History row on its host and on their own group, as a visit called off.
        const oldHost = facts.groups.find((group) => group.id === planned.plan.replaces?.hostGroupId);
        const detail = calledOffDetail(facts.person.name, planned.plan.replaces.hostName, input.weekNumber);
        for (const group of [home, oldHost].filter((each): each is CourseGroupDoc => Boolean(each))) {
          tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), groupHistoryRow({ ...shared, reason: null, kind: "member-visit-off", group, detail }));
        }
      }
      for (const write of rollup) tx.set(write.ref, { attendance: write.rollup }, { merge: true });
      counted = planned.plan.recipients;
      plan = planned.plan;
      firstName = facts.person.firstName;
      onlineLines = online?.lines ?? [];
    });
  } catch (err) {
    if (err instanceof Stop) return err.answer;
    throw err;
  }
  const done = plan as unknown as Extract<ReturnType<typeof planVisit>, { ok: true }>["plan"];
  const lines = onlineLines;
  const emails = await sendAll(counted, {
    actorUid: input.actor.uid,
    runId: input.runId,
    hostGroupId: done.hostGroupId,
    homeGroupId: done.homeGroupId,
    wordsFor: (recipient) =>
      recipient.as === "person" && input.approves
        ? input.approves.personWords(done.emailFacts)
        : recipient.as === "host" && lines.length > 0
          ? hostEmailWords(done.emailFacts, lines)
          : arrangedEmailFor(done, recipient),
    greet: () => true,
  });
  return {
    ok: true,
    weekNumber: input.weekNumber,
    hostGroupId: done.hostGroupId,
    message: arrangedWords({ firstName, hostName: done.hostName, weekNumber: input.weekNumber, sent: emails.sent, failed: emails.failed }),
    emails,
  };
}

// ---------------------------------------------------------------------------
// Calling one off
// ---------------------------------------------------------------------------

export type CallOffInput = {
  runId: string;
  uid: string;
  weekNumber: number;
  /** Staff pressed (the person is emailed too); otherwise the person themselves. */
  byStaff: boolean;
  /** Staff's press: the count of emails the button showed. Null for the person's own. */
  emailCount: number | null;
  actor: SessionUser;
  now: Date;
};

/** Whether a press to call off stands on these facts: the plan, or the press's refusal. Asked before the limit is claimed and again inside the save. */
function checkCallOff(facts: VisitFacts, input: CallOffInput): { ok: true; plan: CallOffPlan } | VisitRefusal | VisitChanged {
  const outcome = planCallOff(facts, input.weekNumber, input.byStaff, input.actor.uid, input.now);
  // The person's own: anything but their own standing visit is the one 404,
  // a visit to a session that is no longer happening included (it reads as none).
  if (!outcome.ok) return input.byStaff ? outcome : MEMBER_NO_VISIT;
  const plan = outcome.plan;
  if (!input.byStaff && !plan.happening) return MEMBER_NO_VISIT;
  if (plan.until && input.now.getTime() >= plan.until.getTime()) {
    // Staff are told which start closed it and what to do instead; the person, the approved line.
    if (input.byStaff && plan.stays) return { ok: false, status: 409, error: plan.stays, kind: "too-late" };
    return { ok: false, status: 409, error: tooLateToCancelWords(plan.firstName), kind: "too-late" };
  }
  if (input.emailCount !== null && plan.emails !== input.emailCount) {
    return { ok: false, status: 409, error: changedWords(plan.emails), emails: plan.emails, overLimit: null };
  }
  return outcome;
}

/** What calling a visit off inside a transaction leaves to write: the plan, and the writes, made after every read. */
export type CalledOffIn = { ok: true; plan: CallOffPlan; firstName: string; write: () => void };

/**
 * CALLING THE VISIT OFF INSIDE A TRANSACTION THE CALLER RUNS: every read
 * (the facts again, the limit when the press emails, a request waiting about
 * the session, the rollup when a register of that week is finished), then
 * `write`, which the caller makes once its own reads are done too. `check`
 * says whether the press stands on the facts read here (`checkCallOff` for a
 * press of the visit's own pages). `emails`: whether the press emails, so
 * the limit on staff's emailing presses is claimed and the history counts
 * the emails; false for a press that emails nobody.
 */
export async function callOffIn(
  tx: Transaction,
  db: Firestore,
  input: CallOffInput,
  check: (facts: VisitFacts) => { ok: true; plan: CallOffPlan } | VisitRefusal | VisitChanged,
  emails: boolean,
): Promise<CalledOffIn | VisitRefusal | VisitChanged | VisitLimited> {
  const as = input.byStaff ? "staff" : "member";
  const read = await readVisitFacts(txReader(tx), db, input.runId, input.uid, [input.weekNumber], input.now, as);
  if (!read.ok) return read;
  const { facts } = read;
  const checked = check(facts);
  if (!checked.ok) return checked;
  const plan = checked.plan;
  // Staff's emailing press only: the person's own cancel is never counted.
  const limits = input.byStaff && emails ? await visitLimitsIn(tx, db, input.runId, input.uid, input.actor.uid) : null;
  if (limits?.refusal) return { ok: false, status: 429, error: limits.refusal };
  // A request still waiting about the visit's session goes with it, quietly.
  const withdrawRequests = await withdrawVisitRequestsIn(tx, db, { runId: input.runId, uid: input.uid, hostGroupId: plan.host.id, weekNumber: input.weekNumber, byUid: input.actor.uid, now: input.now });
  const visits = (facts.place.visits ?? []).filter((visit) => visit.weekNumber !== input.weekNumber);
  const after: CourseEnrolmentDoc = { ...facts.place, ...(visits.length ? { visits } : {}) };
  if (!visits.length) delete after.visits;
  const rollup = weekIsFinished(facts, [plan.host, plan.home], input.weekNumber) ? await rollupAfter(tx, db, facts.run, plan.home, after, input.now) : [];

  const write = () => {
    limits?.write();
    withdrawRequests();
    tx.update(db.collection("courseEnrolments").doc(courseEnrolmentId(input.runId, input.uid)), {
      visits: visits.length ? storedVisits(visits) : FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    // Their own words on the host's register for that session, while it is
    // not finished: that they are joining online, and that they can't make
    // it (taken back by the one writer of such a line, which never touches
    // a line an approval wrote).
    if (plan.hostSession) {
      const id = attendanceDocId(input.runId, plan.host.id, plan.hostSession.weekNumber, plan.hostSession.occurrence);
      const data = facts.registers.get(id);
      if (data) {
        const register = normalizeCourseAttendance(id, data);
        const ref = db.collection("courseAttendance").doc(id);
        if (register.pushedAt === null) {
          // Their word that they are joining online, and its stamps, by the one rule (`onlineWordGone`).
          const gone = onlineWordGone(data, input.uid);
          if (gone) tx.set(ref, gone, { merge: true });
          if (Object.hasOwn(register.excusedInAdvance, input.uid)) {
            writeTakenBack(tx, { session: plan.hostSession, ref, data, state: { kind: "told" } } as unknown as SessionLine, input.uid);
          }
        }
      }
    }
    const actor = { uid: input.actor.uid, displayName: input.actor.displayName ?? "" };
    const shared = { run: facts.run, actor, weekId: weekDocId(input.weekNumber), emailed: emails ? plan.emails : 0, subjectUid: input.uid };
    const detail = calledOffDetail(facts.person.name, plan.host.name, input.weekNumber);
    tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), groupHistoryRow({ ...shared, kind: "member-visit-off", group: plan.home, detail }));
    tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), groupHistoryRow({ ...shared, kind: "member-visit-off", group: plan.host, detail }));
    for (const each of rollup) tx.set(each.ref, { attendance: each.rollup }, { merge: true });
  };
  return { ok: true, plan, firstName: facts.person.firstName, write };
}

export async function callOffVisit(db: Firestore, input: CallOffInput): Promise<VisitSaveAnswer | VisitRefusal | VisitChanged | VisitLimited> {
  // As arranging: every refusal first, read outside the save; then the save,
  // which asks again and, for staff alone, claims the limit with its writes.
  const as = input.byStaff ? "staff" : "member";
  const first = await readVisitFacts(dbReader(db), db, input.runId, input.uid, [input.weekNumber], input.now, as);
  if (!first.ok) return first;
  const precheck = checkCallOff(first.facts, input);
  if (!precheck.ok) return precheck;
  let counted: VisitRecipient[] = [];
  let planned: CallOffPlan | null = null;
  let firstName = "";
  try {
    await db.runTransaction(async (tx) => {
      const done = await callOffIn(tx, db, input, (facts) => checkCallOff(facts, input), true);
      if (!done.ok) throw new Stop(done);
      const plan = done.plan;
      // Writes, after every read.
      done.write();
      counted = plan.recipients;
      planned = plan;
      firstName = done.firstName;
    });
  } catch (err) {
    if (err instanceof Stop) return err.answer;
    throw err;
  }
  const done = planned as unknown as Extract<ReturnType<typeof planCallOff>, { ok: true }>["plan"];
  const emails = await sendAll(counted, {
    actorUid: input.actor.uid,
    runId: input.runId,
    hostGroupId: done.host.id,
    homeGroupId: done.home.id,
    wordsFor: done.emailFor,
    // The approved called-off email to the facilitators has no greeting.
    greet: (recipient) => recipient.as === "person",
  });
  return {
    ok: true,
    weekNumber: input.weekNumber,
    hostGroupId: done.host.id,
    message: calledOffWords({ firstName, hostName: done.host.name, weekNumber: input.weekNumber, sent: emails.sent, failed: emails.failed }),
    emails,
  };
}
