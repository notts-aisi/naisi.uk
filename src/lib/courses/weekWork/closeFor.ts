import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { workCloseOf, type WorkClose } from "./closes";

/**
 * A RUN'S CLOSE FOR WORK, READ: whether an intake of a per-course term names
 * the run (every term, one equality on one field for each kind), then the
 * rule of its kind (`workCloseOf`): on such a course the week never closes
 * for work; on a combined form, `workClosesAt`, exactly as before. Asked by
 * every write a person makes in their own week and by every payload whose
 * page says until when it can change.
 */
export async function workCloseFor(db: Firestore, run: CourseRunDoc, groups: readonly CourseGroupDoc[]): Promise<WorkClose> {
  // A read of the terms that fails keeps the close a combined form has: nothing is promised open that may not be.
  return workCloseOf(run, groups, await runNamedByIntake(db, run.id).catch(() => false));
}
