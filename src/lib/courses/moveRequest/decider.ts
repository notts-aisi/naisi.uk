import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { meetsLeadBar, programmeLedBy } from "@/lib/courses/programmeLead";
import { isAddressableId } from "@/lib/courses/registerAccess";
import type { SessionUser } from "@/lib/firebase/session";

/**
 * WHO DECIDES A MEMBER'S REQUEST TO CHANGE GROUP FOR GOOD: the one answer,
 * asked by every gate that guards these requests (their rows on the Requests
 * page and the counts beside them, a request's own page, and approving,
 * declining, replying to and taking one).
 *
 *  - An admin, on any run.
 *  - On a run an intake of a per-course term names (`intakeNamingRun`), the
 *    lead of THAT intake while they stand as one (`programmeLedBy`, the one
 *    answer to who leads a run). Nobody else's lead, on any run.
 *
 * Everybody else decides none: a run's track lead, a reviewer, a facilitator,
 * a member, the lead of a programme on a combined form (whose requests stay
 * admins' alone), and the lead of another course. Whoever asked a request
 * never decides it; that is the gates' to say, as before.
 *
 * Reads nothing for somebody below the lead's bar (`couldDecideMoveRequests`).
 * Hands on a yes or a no, nothing of the term.
 */

/** Whether this person could decide any request to change group, on the session alone: an admin, or somebody who meets the lead's bar. */
export function couldDecideMoveRequests(actor: SessionUser): boolean {
  return actor.role === "admin" || meetsLeadBar(actor);
}

/** Whether this person decides the requests to change group for good on this run. */
export async function decidesMoveRequestsOn(db: Firestore, actor: SessionUser, runId: string): Promise<boolean> {
  if (actor.role === "admin") return true;
  if (!couldDecideMoveRequests(actor) || !runId || !isAddressableId(runId)) return false;
  const intake = await intakeNamingRun(db, runId);
  if (!intake) return false;
  const led = await programmeLedBy(db, actor, runId);
  return led !== null && led.roundId === intake.termId && led.programmeId === intake.intakeId;
}
