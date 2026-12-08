import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { buildFormPlaceRow, courseApplicationId } from "@/lib/firestore/courseApplications";
import { HAND_OVER_AUDIT_KIND, handOverBlocker } from "../../handover/blocker";
import { RUN_APPLICATIONS_COLLECTION, readRun, runRef, type RunRead } from "../../handover/run";
import type { IntakeEntry } from "../model";

/**
 * THE HAND-OVER OF ONE ACCEPTED PERSON ONTO THEIR INTAKE'S RUN, for a
 * per-course term, in the same transaction as the send that accepts them.
 *
 * The combined form's hand-over (`../../handover/handOver.ts`) is an admin's
 * press over the whole term's decisions and reads the combined form to know
 * who holds a place, so it cannot be called for one person of a per-course
 * term. This is its per-course form, BESIDE it, and it writes exactly the row
 * it writes: `courseApplications/{runId}__{uid}`, from `buildFormPlaceRow`,
 * with `fromForm { roundId: termId, programmeId: intakeId }`, its count moved
 * by one in the same transaction, and one line in the course log naming the
 * run and the person by account id. The combined form's own writer is
 * untouched.
 *
 * WHAT STOPS IT is what stops the press, asked of what this transaction
 * read (`handOverBlocker`): no run named, a run that no longer stands, and a
 * draft run whose week plan cannot leave draft. A send whose person cannot be
 * handed over is REFUSED with that sentence, so nobody is told they have a
 * place that the run's board will not list. A draft run that can leave draft
 * starts running with the first person handed over, as the press does.
 *
 * A row that is there already is never changed (a second accepted decision
 * after a reversal and a new send writes nothing): reads run first, then
 * writes, as a transaction needs.
 */

export type HandOverPlan =
  | { ok: false; error: string }
  | { ok: true; runId: string; read: RunRead; rowRef: DocumentReference; rowExists: boolean };

/** Read what the hand-over depends on. Call BEFORE any write of the transaction. */
export async function planHandOver(db: Firestore, tx: Transaction, entry: IntakeEntry, uid: string, now: Date): Promise<HandOverPlan> {
  const runId = entry.runId;
  const runSnap = runId ? await tx.get(runRef(db, runId)) : null;
  const read = runSnap && runSnap.exists ? readRun(runSnap.id, runSnap.data()) : null;
  // `decisionsSentAt` is the combined form's day; a rolling term has none, so "now" is what says decisions are going out.
  const blocked = handOverBlocker({ decisionsSentAt: now }, entry, read);
  if (blocked !== null || !runId || !read) return { ok: false, error: blocked ?? "Say which course run this programme places people on first." };
  const rowRef = db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(runId, uid));
  const row = await tx.get(rowRef);
  return { ok: true, runId, read, rowRef, rowExists: row.exists };
}

/** Write the hand-over a plan said could be done. A row already there is left exactly as it is. */
export function applyHandOver(
  tx: Transaction,
  db: Firestore,
  plan: Extract<HandOverPlan, { ok: true }>,
  input: { termId: string; intakeId: string; term: string; shortName: string; uid: string; displayName: string; actorUid: string },
): boolean {
  if (plan.rowExists) return false;
  tx.create(plan.rowRef, {
    ...buildFormPlaceRow({
      runId: plan.runId,
      courseId: plan.read.run.courseId,
      uid: input.uid,
      displayName: input.displayName,
      fromForm: { roundId: input.termId, programmeId: input.intakeId },
    }),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  const starting = plan.read.run.status === "draft";
  tx.update(runRef(db, plan.runId), {
    "applicationCounts.accepted": FieldValue.increment(1),
    ...(starting ? { status: "running" } : {}),
    updatedAt: FieldValue.serverTimestamp(),
  });
  tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), {
    kind: HAND_OVER_AUDIT_KIND,
    runId: plan.runId,
    roundId: null,
    groupId: null,
    subjectUid: input.uid,
    actorUid: input.actorUid,
    actorName: "",
    targetLabel: `${input.term} · ${input.shortName}`,
    detail: `Handed over to this run’s allocation board when their place on ${input.shortName} was sent.`,
    ...(starting ? { before: { status: "draft" }, after: { status: "running" } } : {}),
    at: FieldValue.serverTimestamp(),
  });
  return true;
}
