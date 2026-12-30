import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { normalizeCourseWeek, weekDocId } from "@/lib/firestore/courses";
import { weekOpensTo } from "./weekOpens";

/**
 * IS THIS WEEK SHUT TO SOMEBODY TAKING PART, on a course of a per-course
 * term? The one function (`weekOpensTo`) asked of the RUN's own week, for
 * the pages and routes that admit somebody told their group before they read
 * or write their own work: the week's page, their own rows, and every write.
 * Ready is the lead's word on the run's week, so a group's own copy of the
 * week opens and shuts with it.
 *
 * Always false on a combined form and on a run nobody names: there every
 * page and route keeps exactly the rule it had. Reads every term (one
 * equality on one field for each kind) and, for an intake's run, the run's
 * one week by its address.
 */
export async function weekShutToParticipant(db: Firestore, runId: string, weekNumber: number): Promise<boolean> {
  if ((await intakeNamingRun(db, runId)) === null) return false;
  const snap = await db.collection("courseRuns").doc(runId).collection("weeks").doc(weekDocId(weekNumber)).get();
  const week = snap.exists ? normalizeCourseWeek(snap.id, snap.data() ?? {}) : null;
  return !weekOpensTo(week, "participant", true);
}
