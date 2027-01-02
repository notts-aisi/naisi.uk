import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { withdrawVisitRequestsIn } from "@/lib/courses/excused/decide";
import { groupHistoryRow } from "@/lib/courses/groupChange/facts";
import { visitLimitsIn } from "@/lib/courses/visit/limits";
import {
  arrangedEmailFor,
  cancelDeadline,
  dbReader,
  planVisit,
  readVisitFacts,
  txReader,
  type VisitFacts,
  type VisitPlan,
  type VisitRecipient,
  type VisitRefusal,
} from "@/lib/courses/visit/plan";
import { rollupAfter, sendAll, storedVisits, visitsWithArranged, weekIsFinished } from "@/lib/courses/visit/save";
import { calledOffDetail, visitingDetail, visitsDetail } from "@/lib/courses/visit/words";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { courseEnrolmentId, groupForWeek, ownGroupForWeek, placementIsNamedTo, type CourseEnrolmentDoc, type OneWeekVisit } from "@/lib/firestore/courseEnrolments";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { weekDocId } from "@/lib/firestore/courses";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { KIND_UNKNOWN, readCourse } from "./intake";
import { ACCEPT_GROUP_FIRST, COURSE_NOT_CHECKED, SWAP_REFUSAL } from "./words";

/**
 * GOING TO ANOTHER GROUP'S SESSION FOR ONE WEEK, THE PERSON'S OWN PRESS, on
 * an intake's course: the save behind `POST /api/courses/runs/[runId]/swap`,
 * after its gate. Nobody approves it. It writes the one-week visit the place
 * already keeps (`courseEnrolments.visits`), with `arrangedByUid` the
 * person's own uid, exactly as a visit staff arrange is written; going back
 * is the person's own cancel, as for any visit.
 *
 * WHO: the caller's own place on the run, read by the session's uid alone
 * (`readVisitFacts` as `person`): an active learner's place in a group, told
 * its group, NAMED in it (`placementIsNamedTo` with no staff: accepted, or
 * never asked), on a run an intake of a per-course term names. A facilitator
 * holding a place in the group they facilitate is one of them. Anything else
 * that is not theirs, or not on an intake's course, is the one 404
 * (`SWAP_REFUSAL.nothing`), never a word about the run; somebody asked to
 * accept their group who has not is told to answer first (403).
 *
 * WHAT IS CHECKED is `planVisit`'s person mode, asked once outside the save
 * and again INSIDE its transaction from the place, the registers of the week
 * and the run's active places as the transaction reads them: a session of
 * that week that has not started, not their own group's, at most one visit a
 * week, not full (`placesLeft`, with a capacity set), and, after their own
 * session that week has started, only while their own line does not say they
 * came (`cameToOwnSession`). The press is held to the visit's limit on how
 * often it emails, the person being the presser (one window: ten a day on the
 * run), claimed with the writes.
 *
 * WRITTEN, in the one transaction: the visit on the place; their figures
 * rebuilt when a register of that week is finished; one history row on each
 * group, with no reason (none is asked for). The person's own words on the
 * registers are left as they are: a line saying they can't make their own
 * session stays there, and counts nowhere once they are due at the host.
 *
 * EMAILED, after the commit: the host group's facilitators and the home
 * group's, by `visitRecipients` (standing, with an address, never whoever
 * pressed), in the visit's own emails. Never the person: they pressed it.
 */

export type SwapInput = { runId: string; uid: string; weekNumber: number; groupId: string; actor: SessionUser; now: Date };

/**
 * The answer: the visit written, until when it can be cancelled
 * (`cancelDeadline`), as an instant, null once it can't (after an absence) or
 * with no dated session to go by; who its emails were for (`told`: both
 * groups' facilitators, named as the names rule names them to the person);
 * and whether every one of them was emailed (`emailed`: each send went; false
 * when one failed or was held back by the list of addresses not to email, and
 * when there was nobody to email). Nothing of how the sends went is stored:
 * this answer is the only place it is said.
 */
export type SwapAnswer = { ok: true; visit: { weekNumber: number; groupId: string; until: string | null; told: string[] }; emailed: boolean };

type SwapRefused = VisitRefusal | { ok: false; status: 429 | 500; error: string };

/** The course's kind could not be known: refused with the one sentence, before anything is read of the place. */
const COURSE_UNCHECKED: SwapRefused = { ok: false, status: 500, error: COURSE_NOT_CHECKED };

/** The one 404: nothing of theirs here to swap. */
export const NO_SWAP: VisitRefusal = { ok: false, status: 404, error: SWAP_REFUSAL.nothing };

class Stop extends Error {
  constructor(readonly answer: SwapRefused) {
    super("stop");
  }
}

/** Whether the facts read are a place that has the choice at all, and if so the plan, or the refusal. */
function check(read: Awaited<ReturnType<typeof readVisitFacts>>, input: SwapInput): { ok: true; facts: VisitFacts; plan: VisitPlan } | VisitRefusal {
  // Their own place on the run is decided first; every other refusal of the reader is the one 404.
  if (!read.ok) return NO_SWAP;
  const { facts } = read;
  if (!facts.onIntake) return NO_SWAP;
  if (!placementIsNamedTo(facts.place, { staff: false })) return { ok: false, status: 403, error: ACCEPT_GROUP_FIRST };
  const planned = planVisit(facts, input.weekNumber, input.groupId, input.uid, input.now, null, { isAdmin: false, person: true });
  if (!planned.ok) return planned;
  return { ok: true, facts, plan: planned.plan };
}

export async function swapSession(db: Firestore, input: SwapInput): Promise<SwapAnswer | SwapRefused> {
  // The course's kind, read ONCE and BEFORE the save (`readCourse`, which never throws), and handed to both reads of
  // the facts, so no term is read inside the transaction. When it cannot be known the press is refused with the one
  // sentence every press about a person's own sessions answers then: nothing is written and nobody is emailed.
  const course = await readCourse(db, input.runId);
  if (course.kind === KIND_UNKNOWN) return COURSE_UNCHECKED;
  // Every refusal first, read outside the save, so a refused press reads no counter.
  const first = check(await readVisitFacts(dbReader(db), db, input.runId, input.uid, [input.weekNumber], input.now, "person", course), input);
  if (!first.ok) return first;
  let counted: VisitRecipient[] = [];
  let done: VisitPlan | null = null;
  try {
    await db.runTransaction(async (tx) => {
      const checked = check(await readVisitFacts(txReader(tx), db, input.runId, input.uid, [input.weekNumber], input.now, "person", course), input);
      if (!checked.ok) throw new Stop(checked);
      const { facts, plan } = checked;
      // The limit on how often a press emails, the person being the presser: read here and claimed with the writes.
      const limits = await visitLimitsIn(tx, db, input.runId, input.uid, input.uid);
      // Refused in words true whoever made the changes (the count is shared with staff's for the person): the limit's own sentence is written for staff about "this person".
      if (limits.refusal) throw new Stop({ ok: false, status: 429, error: SWAP_REFUSAL.limit });
      // A visit to a session not happening that this one replaces: a request still waiting about its session goes with it, quietly.
      const replaced = plan.replaces;
      const withdrawRequests = replaced
        ? await withdrawVisitRequestsIn(tx, db, { runId: input.runId, uid: input.uid, hostGroupId: replaced.hostGroupId, weekNumber: input.weekNumber, byUid: input.uid, now: input.now })
        : () => {};
      const visit: OneWeekVisit = { weekNumber: input.weekNumber, groupId: plan.hostGroupId, arrangedByUid: input.uid, arrangedAt: input.now };
      const visits = visitsWithArranged(facts.place.visits ?? [], visit, Boolean(replaced));
      const after: CourseEnrolmentDoc = { ...facts.place, visits };
      // The week's session's group as written (the host), and the group they belong to that week (their own).
      const host = facts.groups.find((group) => group.id === groupForWeek(after, input.weekNumber)) as CourseGroupDoc;
      const home = facts.groups.find((group) => group.id === ownGroupForWeek(after, input.weekNumber)) as CourseGroupDoc;
      const rollup = weekIsFinished(facts, [host, home], input.weekNumber) ? await rollupAfter(tx, db, facts.run, home, after, input.now) : [];

      // Writes, after every read.
      limits.write();
      withdrawRequests();
      tx.update(db.collection("courseEnrolments").doc(courseEnrolmentId(input.runId, input.uid)), {
        visits: storedVisits(visits),
        updatedAt: FieldValue.serverTimestamp(),
      });
      const actor = { uid: input.uid, displayName: input.actor.displayName ?? "" };
      const shared = { run: facts.run, actor, weekId: weekDocId(input.weekNumber), reason: null, emailed: plan.emails, subjectUid: input.uid };
      tx.create(
        db.collection(COURSE_AUDIT_COLLECTION).doc(),
        groupHistoryRow({ ...shared, kind: "member-visits", group: home, detail: visitsDetail(facts.person.name, host.name, input.weekNumber, ""), after: { groupId: host.id, group: host.name.trim() } }),
      );
      tx.create(
        db.collection(COURSE_AUDIT_COLLECTION).doc(),
        groupHistoryRow({ ...shared, kind: "member-visits", group: host, detail: visitingDetail(facts.person.name, host.name, input.weekNumber, ""), before: { groupId: home.id, group: home.name.trim() } }),
      );
      if (replaced) {
        const oldHost = facts.groups.find((group) => group.id === replaced.hostGroupId);
        const detail = calledOffDetail(facts.person.name, replaced.hostName, input.weekNumber);
        for (const group of [home, oldHost].filter((each): each is CourseGroupDoc => Boolean(each))) {
          tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), groupHistoryRow({ ...shared, kind: "member-visit-off", group, detail }));
        }
      }
      for (const write of rollup) tx.set(write.ref, { attendance: write.rollup }, { merge: true });
      counted = plan.recipients;
      done = plan;
    });
  } catch (err) {
    if (err instanceof Stop) return err.answer;
    throw err;
  }
  const plan = done as unknown as VisitPlan;
  const sent = await sendAll(counted, {
    actorUid: input.uid,
    runId: input.runId,
    hostGroupId: plan.hostGroupId,
    homeGroupId: plan.homeGroupId,
    wordsFor: (recipient) => arrangedEmailFor(plan, recipient),
    greet: () => true,
  });
  const home = first.facts.groups.find((group) => group.id === plan.homeGroupId) ?? null;
  const host = first.facts.groups.find((group) => group.id === plan.hostGroupId) ?? null;
  const until = host ? cancelDeadline({ host, hostSession: plan.hostSession, home, ownSession: plan.ownSession }).until : null;
  // Null once it can no longer be cancelled: after an absence their own session has started already.
  const open = until !== null && until.getTime() > input.now.getTime();
  // Who was told: the people this press emailed, as the person is shown their names.
  const told = counted.map((each) => nameForViewer({ role: input.actor.role }, accountNamesOf(first.facts.accounts.get(each.uid) ?? {}), "NAISI member"));
  // Whether everybody named there was emailed: one outcome a recipient, kept nowhere.
  const emailed = sent.each.length > 0 && sent.each.every((each) => each.outcome === "sent");
  return { ok: true, visit: { weekNumber: input.weekNumber, groupId: plan.hostGroupId, until: open ? until.toISOString() : null, told }, emailed };
}
