import "server-only";
import { FieldValue, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { joinedWeekFor } from "@/lib/courses/groupResolve";
import { courseApplicationId } from "@/lib/firestore/courseApplications";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";

/**
 * A LEARNER'S FIRST PLACEMENT ON A RUN: the birth of their seat
 * (`courseEnrolments/{runId}__{uid}`), written one way by its two callers,
 * inside each one's own transaction:
 *
 *  - the allocate route (`src/app/api/courses/runs/[runId]/allocate/route.ts`),
 *    placing somebody the run's list holds into a group for the first time;
 *  - giving somebody a place on an intake by hand with a group chosen
 *    (`src/lib/applications/intakes/byHand/add.ts`).
 *
 * The seat is a learner's, active, in the group, pointing at their row on the
 * run's list, on THEIR GROUP'S clock (`joinedWeekFor`: a group can run on its
 * own calendar). `tx.create`, never a set: the seat's id is the person on the
 * run, so a second writer racing for the same person loses with
 * ALREADY_EXISTS instead of overwriting. The caller moves the group's count
 * (`memberCount`) by one in the same transaction, as every placement does.
 *
 * `told` is for the add alone: a seat placed once the groups have gone out and
 * emailed its group at once is stamped as Publish stamps a seat it told
 * (`allocatedEmailAt`, with the group it was about, `toldGroupId`). The
 * allocate route never passes it.
 */
export function writeFirstPlacement(
  tx: Transaction,
  seatRef: DocumentReference,
  run: Pick<CourseRunDoc, "id" | "courseId"> & Parameters<typeof joinedWeekFor>[0],
  uid: string,
  group: Pick<CourseGroupDoc, "id"> & NonNullable<Parameters<typeof joinedWeekFor>[1]>,
  options: { told?: true } = {},
): void {
  tx.create(seatRef, {
    runId: run.id,
    courseId: run.courseId,
    uid,
    groupId: group.id,
    status: "active",
    role: "learner",
    applicationId: courseApplicationId(run.id, uid),
    // THEIR group's clock, not the run's: see `joinedWeekFor`.
    joinedWeekNumber: joinedWeekFor(run, group),
    // Told as Publish tells a seat: the stamp, with the group it was about beside it.
    ...(options.told ? { allocatedEmailAt: FieldValue.serverTimestamp(), toldGroupId: group.id } : {}),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}
