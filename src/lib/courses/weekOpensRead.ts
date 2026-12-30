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
 * Fails closed: when the terms cannot be read, only a week marked ready is
 * open (a combined form's published, not-ready week then waits for them).
 * Always false on a combined form and on a run nobody names: there every
 * page and route keeps exactly the rule it had. Reads every term (one
 * equality on one field for each kind) and, for an intake's run, the run's
 * one week by its address. A week with no document is shut, unless
 * `missingIsShut` is false (a number past the run's plan, which answers as it
 * always has when nothing is stored there).
 */
export async function weekShutToParticipant(
  db: Firestore,
  runId: string,
  weekNumber: number,
  options: { missingIsShut?: boolean } = {},
): Promise<boolean> {
  // A read of the terms that fails is answered as a course of a per-course term: only a week marked ready opens.
  const named = await intakeNamingRun(db, runId).catch(() => "unread" as const);
  if (named === null) return false;
  const snap = await db.collection("courseRuns").doc(runId).collection("weeks").doc(weekDocId(weekNumber)).get();
  if (!snap.exists && options.missingIsShut === false) return false;
  const week = snap.exists ? normalizeCourseWeek(snap.id, snap.data() ?? {}) : null;
  return !weekOpensTo(week, "participant", true);
}
