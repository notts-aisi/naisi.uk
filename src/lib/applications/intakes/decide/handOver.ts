import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { draftExitBlocker } from "@/lib/courses/draftExit";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { buildFormPlaceRow, courseApplicationId } from "@/lib/firestore/courseApplications";
import type { CourseRunDoc, CourseRunStatus } from "@/lib/firestore/courses";
import { HAND_OVER_AUDIT_KIND, RUN_IS_A_DRAFT, handOverBlocker } from "../../handover/blocker";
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
 * read (`handOverBlocker`): no run named, and a run that no longer stands. A
 * send whose person cannot be handed over is REFUSED with that sentence, so
 * nobody is told they have a place that the run's board will not list. A
 * person who already has a record on the run that is not an accepted place is
 * refused.
 *
 * AN OFFER NEVER STARTS A RUN, AND NEVER CLOSES APPLICATIONS. Any decider's
 * send (an admin's or the intake's lead's, the first or not) hands the person
 * over. A run that is still a draft is moved on to Applications open in the
 * same transaction (`offerOpening`): the status people already land in while
 * an intake keeps taking applications, and the first one a run's own members
 * can read. Leaving draft freezes the week plan, so the move meets the check
 * every exit from draft meets (`draftExitBlocker`), and a plan whose week ids
 * have drifted refuses the send with that check's sentence. Nothing here sets
 * a run running: the run's own status route and the job that completes a run
 * do that.
 *
 * A row that is there already is never changed (a second accepted decision
 * after a reversal and a new send writes nothing): reads run first, then
 * writes, as a transaction needs.
 */

/** Where an offer moves a run that is still a draft: never further. */
export const OFFER_MOVES_DRAFT_TO = "applications-open" satisfies CourseRunStatus;

/** What an offer reaching this run does to its status: nothing, or move it out of draft, unless the week id check stops it. */
export type OfferOpening = { opens: false } | { opens: true; blocked: string | null };

/**
 * Whether an offer (a sent acceptance, or a sent invitation) reaching this
 * run moves it out of draft, and what stops that. Pure, asked of the run the
 * caller's transaction read. A run that is not a draft is left as it is.
 */
export function offerOpening(run: Pick<CourseRunDoc, "status" | "weekPlan">): OfferOpening {
  if (run.status !== "draft") return { opens: false };
  return { opens: true, blocked: draftExitBlocker("draft", OFFER_MOVES_DRAFT_TO, run.weekPlan, true) };
}

/** What a hand-over is told when the person already has a record on the run that is not an accepted place. */
export const ROW_IS_NOT_A_PLACE =
  "They already have a record on this course’s run that is not an accepted place, so this acceptance cannot be handed over. Ask an admin to look at the run’s list.";

export type HandOverPlan =
  | { ok: false; error: string }
  | {
      ok: true;
      runId: string;
      read: RunRead;
      rowRef: DocumentReference;
      rowExists: boolean;
      reopen: boolean;
      /** The run is still a draft, and this offer moves it on to Applications open. */
      opensRun: boolean;
    };

/** Read what the hand-over depends on. Call BEFORE any write of the transaction. */
export async function planHandOver(
  db: Firestore,
  tx: Transaction,
  termId: string,
  intakeId: string,
  entry: IntakeEntry,
  uid: string,
  now: Date,
): Promise<HandOverPlan> {
  const runId = entry.runId;
  const runSnap = runId ? await tx.get(runRef(db, runId)) : null;
  const read = runSnap && runSnap.exists ? readRun(runSnap.id, runSnap.data()) : null;
  // `decisionsSentAt` is the combined form's day; a rolling term has none, so "now" is what says decisions are going out.
  // Asked as the door that leaves a draft alone, so a draft is named rather than started: this offer opens it below.
  const blocked = handOverBlocker({ decisionsSentAt: now }, entry, read, "acceptance");
  if ((blocked !== null && blocked !== RUN_IS_A_DRAFT) || !runId || !read) {
    return { ok: false, error: blocked ?? "Say which course run this programme places people on first." };
  }
  const opening = offerOpening(read.run);
  if (opening.opens && opening.blocked) return { ok: false, error: opening.blocked };
  const rowRef = db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(runId, uid));
  const row = await tx.get(rowRef);
  // A row that is there is left exactly as it is, and it has to be a place: somebody else's record is not one. The one
  // exception is the person's OWN closed row from THIS intake (they gave the place back, or a reversal followed it): a
  // new acceptance reopens it. A row closed any other way, or handed over from anywhere else, still refuses.
  const stored = (row.data() ?? {}) as Record<string, unknown>;
  const from = stored.fromForm && typeof stored.fromForm === "object" ? (stored.fromForm as Record<string, unknown>) : null;
  const reopen = row.exists && stored.status === "withdrawn" && stored.uid === uid && from?.roundId === termId && from?.programmeId === intakeId;
  if (row.exists && stored.status !== "accepted" && !reopen) return { ok: false, error: ROW_IS_NOT_A_PLACE };
  return { ok: true, runId, read, rowRef, rowExists: row.exists, reopen, opensRun: opening.opens };
}

/** The run's own fields an offer that moves it out of draft writes beside its counts. */
const opened = (plan: Extract<HandOverPlan, { ok: true }>) => (plan.opensRun ? { status: OFFER_MOVES_DRAFT_TO } : {});
/** The course log's record of that move, on the hand-over's own line. */
const openedLine = (plan: Extract<HandOverPlan, { ok: true }>) =>
  plan.opensRun ? { before: { status: "draft" }, after: { status: OFFER_MOVES_DRAFT_TO } } : {};

/**
 * Write the hand-over a plan said could be done. A row already there is left
 * exactly as it is; a draft run is moved on to Applications open whichever
 * way, so no offer leaves people on a run its members cannot read.
 */
export function applyHandOver(
  tx: Transaction,
  db: Firestore,
  plan: Extract<HandOverPlan, { ok: true }>,
  input: { termId: string; intakeId: string; term: string; shortName: string; uid: string; displayName: string; actorUid: string; actorName: string },
): boolean {
  if (plan.rowExists && !plan.reopen) {
    if (plan.opensRun) tx.update(runRef(db, plan.runId), { status: OFFER_MOVES_DRAFT_TO, updatedAt: FieldValue.serverTimestamp() });
    return false;
  }
  if (plan.reopen) {
    // The person's own closed row from this intake is made a place again, and the run's two counts move together.
    tx.update(plan.rowRef, { status: "accepted", updatedAt: FieldValue.serverTimestamp() });
    tx.update(runRef(db, plan.runId), {
      "applicationCounts.accepted": FieldValue.increment(1),
      "applicationCounts.withdrawn": FieldValue.increment(-1),
      ...opened(plan),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), {
      kind: HAND_OVER_AUDIT_KIND,
      runId: plan.runId,
      roundId: null,
      groupId: null,
      subjectUid: input.uid,
      actorUid: input.actorUid,
      actorName: input.actorName,
      targetLabel: `${input.term} · ${input.shortName}`,
      detail: `Their place on ${input.shortName} was reopened on this run’s allocation board when a new acceptance was sent.`,
      ...openedLine(plan),
      at: FieldValue.serverTimestamp(),
    });
    return true;
  }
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
  tx.update(runRef(db, plan.runId), {
    "applicationCounts.accepted": FieldValue.increment(1),
    ...opened(plan),
    updatedAt: FieldValue.serverTimestamp(),
  });
  tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), {
    kind: HAND_OVER_AUDIT_KIND,
    runId: plan.runId,
    roundId: null,
    groupId: null,
    subjectUid: input.uid,
    actorUid: input.actorUid,
    actorName: input.actorName,
    targetLabel: `${input.term} · ${input.shortName}`,
    detail: `Handed over to this run’s allocation board when their place on ${input.shortName} was sent.`,
    ...openedLine(plan),
    at: FieldValue.serverTimestamp(),
  });
  return true;
}
