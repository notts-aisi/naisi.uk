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
 *    (`src/lib/applications/intakes/byHand/add.ts`);
 *  - the person's own yes to a place that named a group
 *    (`src/lib/applications/intakes/apply/replyStore.ts`), which hands the
 *    told stamp and their answer as `also`, written in the same create.
 *
 * The seat is a learner's, active, in the group, pointing at their row on the
 * run's list, on THEIR GROUP'S clock (`joinedWeekFor`: a group can run on its
 * own calendar; see `firstWeek` below for a run an intake names). `tx.create`, never a set: the seat's id is the person on the
 * run, so a second writer racing for the same person loses with
 * ALREADY_EXISTS instead of overwriting. The caller moves the group's count
 * (`memberCount`) by one in the same transaction, as every placement does.
 *
 * The seat is born untold by the first two callers. A place given by hand and emailed
 * once the groups have gone out is stamped told by the add, and only after
 * that email went (`byHand/add.ts`, `stampToldByHand`).
 *
 * ITS FIRST WEEK (`firstWeek`) is the caller's to hand in on a run an intake
 * names: the first week whose session in the group had not started when the
 * seat is made (`joinedWeekOnIntake` in `./joinedWeekOnIntake.ts`, or
 * `firstWeekFor` where the run may be either). Left out, it is the week the
 * group's calendar is in (`joinedWeekFor`), as on every other run.
 */
export function writeFirstPlacement(
  tx: Transaction,
  seatRef: DocumentReference,
  run: Pick<CourseRunDoc, "id" | "courseId"> & Parameters<typeof joinedWeekFor>[0],
  uid: string,
  group: Pick<CourseGroupDoc, "id"> & NonNullable<Parameters<typeof joinedWeekFor>[1]>,
  /** Fields the seat is born with beside these: the told stamp and the answer of a yes that seats somebody. */
  also: Record<string, unknown> = {},
  /** The seat's first week: on a run an intake names, the caller's answer from `joinedWeekOnIntake`. */
  firstWeek: number = joinedWeekFor(run, group),
): void {
  tx.create(seatRef, {
    runId: run.id,
    courseId: run.courseId,
    uid,
    groupId: group.id,
    status: "active",
    role: "learner",
    applicationId: courseApplicationId(run.id, uid),
    // THEIR group's clock, not the run's: see `joinedWeekFor`, and on a run an intake names `joinedWeekOnIntake`.
    joinedWeekNumber: firstWeek,
    ...also,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}
