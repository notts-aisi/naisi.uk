import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore, Query, QuerySnapshot } from "firebase-admin/firestore";
import { attendanceDocId, cameBy, normalizeCourseAttendance } from "@/lib/firestore/courseAttendance";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import {
  courseEnrolmentId,
  enrolmentHasLeft,
  normalizeCourseEnrolment,
  placementIsTold,
  type CourseEnrolmentDoc,
} from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { hasGroupsByWeek } from "./groupsByWeek";
import { joinedWeekOnIntake } from "./joinedWeekOnIntake";
import { resolveSessions } from "./sessions";

/**
 * A SEAT'S FIRST WEEK WHEN SEND GROUPS FIRST TELLS IT ITS GROUP, on a run an
 * intake names: the first week whose session in that group had not started
 * at the telling (`joinedWeekOnIntake`), when that is later than the week the
 * seat already starts at. A seat placed on the board in week 2 and told at
 * the next press, after week 3's session met, starts at week 4: it is never
 * counted absent for a session it did not know it was due at. The answer is
 * the field to write beside the told stamp, in the stamp's own write, or
 * nothing.
 *
 * Asked only for a seat's first telling (Publish's "Your group" email), whose
 * seat nobody had told before, by the Publish route alone, and only on a run
 * an intake names; every other run's stamp is written exactly as before.
 * "You've moved" asks nothing: a told seat moved by the board's own move was
 * raised by the move (`weekWhenMovedIn`, below).
 *
 * NOTHING IS RAISED, and the seat keeps the week it has:
 *  - when the week it has is the same or later;
 *  - when a finished register already counts them as having come to a
 *    session or been excused from one (`attendance` on the seat): somebody
 *    put back after leaving, or marked by an admin before they were told,
 *    keeps the weeks those registers hold;
 *  - when a register of that group for a week before the raised one marks
 *    them as having come or been excused, FINISHED OR NOT (`keepsItsWeek`).
 *    Only an admin's register lists somebody nobody has told, so only an
 *    admin can have marked them; raising over that mark would leave it on a
 *    week before they joined, read by nobody and corrected by nobody. An
 *    absence marked for them does not stop it: they were not told they were
 *    due at that session, and that absence is the miscount this removes;
 *  - when an admin has set "In the group since week N" for them on this run
 *    (`src/lib/courses/joinedWeek.ts`, read from the group's history rows
 *    about them): the admin's week stands;
 *  - when the seat is not an active learner's place in that group.
 *
 * WHAT IT READS, AND WHEN: the seat and the group by id, and, only when a
 * raise would be written, the registers of that group for the weeks before
 * the raised one (by id, one per session) and one query of the run's history
 * rows about the person, by equalities alone. All of it is read just before
 * the stamp's write and OUTSIDE it: the write is a plain update of the seat,
 * so a register finished, a mark saved, an admin's week set or a move made in
 * the moments between the read and the write is not seen, and the week is
 * written as the read found things. It writes nothing itself and emails
 * nobody.
 */
export async function weekWhenTold(
  db: Firestore,
  run: CourseRunDoc,
  uid: string,
  groupId: string,
  at: Date,
): Promise<{ joinedWeekNumber: number } | null> {
  const [seatSnap, groupSnap] = await db.getAll(
    db.collection("courseEnrolments").doc(courseEnrolmentId(run.id, uid)),
    db.collection("courseGroups").doc(groupId),
  );
  if (!seatSnap.exists || !groupSnap.exists) return null;
  const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
  const group = normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {});
  if (seat.runId !== run.id || seat.uid !== uid || seat.role !== "learner" || seat.status !== "active" || seat.groupId !== groupId) return null;
  if (group.runId !== run.id) return null;
  const week = joinedWeekOnIntake(run, group, at);
  if (week <= seat.joinedWeekNumber || cameOrExcused(seat)) return null;
  const reads: Reads = { readAll: (refs) => db.getAll(...refs), readQuery: (query) => query.get() };
  return (await keepsItsWeek(reads, db, run, group, uid, week)) ? null : { joinedWeekNumber: week };
}

/** How the reads are made: plainly, or in a transaction's read phase. */
export type Reads = {
  readAll: (refs: DocumentReference[]) => Promise<DocumentSnapshot[]>;
  readQuery: (query: Query) => Promise<QuerySnapshot>;
};

/**
 * A TOLD SEAT'S FIRST WEEK WHEN THE BOARD'S OWN MOVE PLACES IT IN A GROUP, on
 * a run an intake names: the first week whose session in THAT group had not
 * started at the press (`joinedWeekOnIntake`), when that is later than the
 * week the seat already starts at; null for the seat to keep its week.
 *
 * The move is the board's plain one (`POST /api/courses/runs/[runId]/allocate`):
 * a told place whose own group has not met (a move of one that has met, or
 * that has a record of groups by week, is made from a week by the writer of
 * that record, and never reaches this), or a told place in no group placed in
 * one. Without it, somebody told their group before the term and moved on
 * Tuesday of week 1 into the group that met on Monday would be due at that
 * Monday's session, and counted absent for it once its register is finished.
 *
 * NULL, and the seat keeps its week, for a seat that is not a told learner's
 * place still on the run (an untold one is raised at its first telling,
 * `weekWhenTold`; somebody put back after leaving is untold again), one that
 * has a record of groups by week, one already in that group, a week that is
 * not later, on any run no intake names (`onIntake`, asked only when the week
 * would be later), and whatever `weekWhenTold` keeps a week for: a finished
 * register that counts them as having come or been excused, a register of
 * that group before the raised week that marks them so, and an admin's "In
 * the group since week N". Never backwards, never past the group's last
 * taught week (`joinedWeekOnIntake`'s bound).
 *
 * The caller hands in its reads (`Reads`): the allocate route, its
 * transaction's, before any write.
 */
export async function weekWhenMovedIn(
  reads: Reads,
  db: Firestore,
  run: CourseRunDoc,
  seat: CourseEnrolmentDoc,
  group: CourseGroupDoc,
  at: Date,
  onIntake: () => Promise<boolean>,
): Promise<number | null> {
  if (seat.runId !== run.id || seat.role !== "learner" || enrolmentHasLeft(seat.status) || !placementIsTold(seat)) return null;
  if (hasGroupsByWeek(seat) || seat.groupId === group.id || group.runId !== run.id) return null;
  const week = joinedWeekOnIntake(run, group, at);
  if (week <= seat.joinedWeekNumber || cameOrExcused(seat)) return null;
  if (!(await onIntake())) return null;
  return (await keepsItsWeek(reads, db, run, group, seat.uid, week)) ? null : week;
}

/**
 * Whether the seat keeps its week although a later one would be written: an
 * admin has set "In the group since week N" for them on this run, or a
 * register of the group for a week before `week`, finished or not and held,
 * marks them as having come or been excused. A session called off through
 * Change a session met nobody, so its register is not read.
 */
async function keepsItsWeek(reads: Reads, db: Firestore, run: CourseRunDoc, group: CourseGroupDoc, uid: string, week: number): Promise<boolean> {
  const before = resolveSessions(run, group).filter((session) => !session.cancelled && session.weekNumber < week);
  const [registers, adminSet] = await Promise.all([
    before.length > 0
      ? reads.readAll(before.map((session) => db.collection("courseAttendance").doc(attendanceDocId(run.id, group.id, session.weekNumber, session.occurrence))))
      : Promise.resolve([]),
    reads.readQuery(
      db
        .collection(COURSE_AUDIT_COLLECTION)
        .where("runId", "==", run.id)
        .where("subjectUid", "==", uid)
        .where("kind", "==", "member-joined-week")
        .limit(1),
    ),
  ]);
  if (adminSet.docs.length > 0) return true;
  return registers.some((snap) => {
    if (!snap.exists) return false;
    const register = normalizeCourseAttendance(snap.id, snap.data() ?? {});
    const mark = register.records[uid];
    return register.held && (cameBy(mark) || mark === "excused");
  });
}

/** Whether a finished register already counts them as having come to a session, or been excused from one. */
function cameOrExcused(seat: Pick<CourseEnrolmentDoc, "attendance">): boolean {
  const { attendedInFull, late, leftEarly, excused } = seat.attendance;
  return attendedInFull + late + leftEarly + excused > 0;
}
