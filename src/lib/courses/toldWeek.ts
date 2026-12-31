import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { courseEnrolmentId, normalizeCourseEnrolment, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { joinedWeekOnIntake } from "./joinedWeekOnIntake";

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
 *
 * NOTHING IS RAISED, and the seat keeps the week it has:
 *  - when the week it has is the same or later;
 *  - when a finished register already counts them as having come to a
 *    session or been excused from one (`attendance` on the seat): somebody
 *    put back after leaving, or marked by an admin before they were told,
 *    keeps the weeks those registers hold;
 *  - when an admin has set "In the group since week N" for them on this run
 *    (`src/lib/courses/joinedWeek.ts`, read from the group's history rows
 *    about them): the admin's week stands;
 *  - when the seat is not an active learner's place in that group.
 *
 * WHAT IT COSTS: the seat and the group by id, and, only when a raise would
 * be written, one query of the run's history rows about the person, by
 * equalities alone. It writes nothing and emails nobody.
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
  const set = await db
    .collection(COURSE_AUDIT_COLLECTION)
    .where("runId", "==", run.id)
    .where("subjectUid", "==", uid)
    .where("kind", "==", "member-joined-week")
    .limit(1)
    .get();
  return set.docs.length === 0 ? { joinedWeekNumber: week } : null;
}

/** Whether a finished register already counts them as having come to a session, or been excused from one. */
function cameOrExcused(seat: Pick<CourseEnrolmentDoc, "attendance">): boolean {
  const { attendedInFull, late, leftEarly, excused } = seat.attendance;
  return attendedInFull + late + leftEarly + excused > 0;
}
