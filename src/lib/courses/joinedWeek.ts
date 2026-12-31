import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { groupHistoryRow } from "@/lib/courses/groupChange/facts";
import { joinedWeekFor } from "@/lib/courses/groupResolve";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { courseEnrolmentId, normalizeCourseEnrolment, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun, weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import { JOINED_WEEK_LIMITS, JOINED_WEEK_WORDS, joinedWeekDetail, joinedWeekSaved, notReachedWords } from "./joinedWeekWords";

export { JOINED_WEEK_WORDS };

/**
 * "IN THE GROUP SINCE WEEK N": the week somebody has been in their group
 * since, set by an admin from their page under the programme.
 *
 * A seat's `joinedWeekNumber` is the register's ROSTER FLOOR: a register of
 * an earlier week does not count them and refuses a correction for them
 * ("hadn't joined the group in week N"), and their own figures start there.
 * The board gives somebody placed once a group has begun the week its clock
 * is in (`joinedWeekFor`). Somebody who has really been there from earlier
 * (a second place given mid-term, who caught up with the facilitator) is set
 * to that week here, and the registers of the weeks before then list them
 * with no mark, for a correction to fill.
 *
 * What it writes, in one transaction: the seat's `joinedWeekNumber`, and ONE
 * ROW OF THE GROUP'S HISTORY (`member-joined-week`), about the person, with
 * the week before and after and the reason, which only the programme's lead
 * and admins read. Nobody is emailed. Setting the week it already says writes
 * nothing.
 *
 * Refused: a seat that is not somebody's active learner seat in a group of
 * this run; a group archived, or not of this run; a run being destroyed; a
 * week the group's clock has not reached (`joinedWeekFor` is the week it is
 * in now), unless it is the week the seat already says, which is saved as it
 * is (a seat on an intake's course can start ahead of the clock,
 * `./joinedWeekOnIntake.ts`). The route refuses a view-as session first, and
 * anybody but an admin.
 */

export type JoinedWeekInput = { weekNumber: number; reason: string };

/** `{ weekNumber, reason }`, checked before anything is read. */
export function parseJoinedWeek(body: unknown): { ok: true; value: JoinedWeekInput } | { ok: false; error: string } {
  const raw = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const weekNumber = raw.weekNumber;
  if (typeof weekNumber !== "number" || !Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 60) {
    return { ok: false, error: JOINED_WEEK_WORDS.chooseWeek };
  }
  const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
  if (!reason) return { ok: false, error: JOINED_WEEK_WORDS.sayWhy };
  if (reason.length > JOINED_WEEK_LIMITS.reason) return { ok: false, error: JOINED_WEEK_WORDS.tooLong };
  return { ok: true, value: { weekNumber, reason } };
}

/** The seat's group, and the week its clock is in, when the seat is somebody's active place in a group of the run. */
export function joinedWeekFacts(
  run: CourseRunDoc,
  seat: CourseEnrolmentDoc | null,
  group: CourseGroupDoc | null,
  uid: string,
  now: Date,
): { group: CourseGroupDoc; joined: number; reached: number } | null {
  if (!seat || seat.uid !== uid || seat.runId !== run.id || seat.role !== "learner" || seat.status !== "active") return null;
  if (!seat.groupId || !group || group.id !== seat.groupId || group.runId !== run.id || group.archived) return null;
  return { group, joined: seat.joinedWeekNumber, reached: joinedWeekFor(run, group, now) };
}

export type JoinedWeekResult =
  | { ok: true; weekNumber: number; changed: boolean; message: string }
  | { ok: false; status: 404 | 409; error: string };

export async function setJoinedWeek(
  db: Firestore,
  input: { runId: string; uid: string; weekNumber: number; reason: string; actor: SessionUser; now: Date },
): Promise<JoinedWeekResult> {
  const { runId, uid, weekNumber, reason, actor, now } = input;
  const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid));
  return db.runTransaction(async (tx): Promise<JoinedWeekResult> => {
    const [runSnap, seatSnap, accountSnap] = await Promise.all([
      tx.get(db.collection("courseRuns").doc(runId)),
      tx.get(seatRef),
      // Their name for the History row's sentence, as a group's History names the person a row is about.
      tx.get(db.collection("users").doc(uid)),
    ]);
    if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true) return { ok: false, status: 404, error: JOINED_WEEK_WORDS.runGone };
    const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
    const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    const groupSnap = seat?.groupId ? await tx.get(db.collection("courseGroups").doc(seat.groupId)) : null;
    const group = groupSnap?.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
    const facts = joinedWeekFacts(run, seat, group, uid, now);
    if (!facts) return { ok: false, status: 409, error: JOINED_WEEK_WORDS.noSeat };
    // The week it already says is saved as it is, even ahead of the group's clock: on an intake's course a seat placed
    // after its week's session starts at the next week, and the admin's page offers that week.
    if (weekNumber === facts.joined) return { ok: true, weekNumber, changed: false, message: joinedWeekSaved(weekNumber) };
    if (weekNumber > facts.reached) return { ok: false, status: 409, error: notReachedWords(facts.group.name, facts.reached) };

    tx.update(seatRef, { joinedWeekNumber: weekNumber, updatedAt: FieldValue.serverTimestamp() });
    tx.create(
      db.collection(COURSE_AUDIT_COLLECTION).doc(),
      groupHistoryRow({
        kind: "member-joined-week",
        run,
        group: facts.group,
        actor: { uid: actor.uid, displayName: actor.displayName ?? "" },
        detail: joinedWeekDetail(String((accountSnap.data() ?? {}).displayName ?? ""), weekNumber, facts.joined),
        weekId: weekDocId(weekNumber),
        before: { joinedWeekNumber: facts.joined },
        after: { joinedWeekNumber: weekNumber },
        reason,
        emailed: 0,
        subjectUid: uid,
      }),
    );
    return { ok: true, weekNumber, changed: true, message: joinedWeekSaved(weekNumber) };
  });
}
