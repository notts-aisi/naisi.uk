import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { courseApplicationId } from "@/lib/firestore/courseApplications";
import { courseEnrolmentId } from "@/lib/firestore/courseEnrolments";
import type { SessionUser } from "@/lib/firebase/session";
import { canReverseSentDecision } from "../access";
import { isIdPart } from "../collections";
import { RUN_APPLICATIONS_COLLECTION, runRef } from "../../handover/run";
import { formRef } from "../../repo";
import { termRefusesWrites } from "../writable";
import { readDecisionFacts } from "./facts";
import {
  DECIDE_LIMITS,
  IN_A_GROUP_STILL,
  NOTHING_TO_REVERSE,
  NOT_FOUND_ERROR,
  REVERSAL_NEEDS_MESSAGE,
  REVERSAL_NEEDS_REASON,
  testFirst,
} from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import type { SentDecision } from "./sendOne";
import { lastSentOutcome } from "./state";
import type { Done, Refusal } from "./store";
import { OUTCOME_KIND_LABEL } from "./words";

/**
 * REVERSING A SENT DECISION: an admin's alone (`canReverseSentDecision`,
 * asked of the intake this transaction read), with a REASON, kept by account
 * id in `reversals[]`, and a MESSAGE TO THE PERSON that the admin wrote or
 * edited from a template and pressed send on themselves. A blank reason or a
 * blank message is refused, and nothing is sent by itself.
 *
 * ONE TRANSACTION writes together: the decision goes back to unsent and blank
 * (it returns to the deciders' list, and a new decision goes through Ready to
 * send as any other), the person's own `result` is cleared (their page reads
 * the one pending sentence again), and for an accepted person the place on the
 * intake's run is given back: the row the send handed them over with is
 * removed and the run's count moves back. `leaveRun` cannot be used for this:
 * it is the leaver's own door, and it emails them that they left. A person
 * who is already in a group of the run is refused with a sentence: take them
 * off the run first. The email goes after the commit, once, behind a claimed
 * marker.
 *
 * Their `reply` is cleared in the same write as their `result`, so an old
 * answer never sits beside the next outcome (the only time a reply is written
 * here). Reversing a DECLINE takes a reason only and sends nothing: the person
 * was never told anything. A place is given back once: only a row that is
 * still an accepted place from this intake comes down, with its count.
 */
export async function reverseDecision(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  input: { reason: string; message: string },
  now: Date = new Date(),
): Promise<Done<SentDecision> | Refusal> {
  const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  const reason = input.reason.trim().slice(0, DECIDE_LIMITS.reversalReason);
  const message = input.message.trim().slice(0, DECIDE_LIMITS.message);

  return db.runTransaction(async (tx): Promise<Done<SentDecision> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    // WHO MAY, from the entry this transaction read: an admin, never on their own application.
    if (!canReverseSentDecision(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    if (!reason) return refuse(400, REVERSAL_NEEDS_REASON);
    const { app, decision, entry, settings } = facts;
    if (!app || !decision || !decision.wasSent) return refuse(409, NOTHING_TO_REVERSE);
    // A declined person was never told anything, so reversing a decline takes a reason and sends no message.
    const wasDecline = lastSentOutcome(decision) === "decline";
    if (!wasDecline) {
      if (!message) return refuse(400, REVERSAL_NEEDS_MESSAGE);
      if (!settings || !outcomeTestIsCurrent("reversal", settings)) return refuse(409, testFirst(OUTCOME_KIND_LABEL.reversal));
    }

    // The place on the run, if they were handed one.
    const wasAccepted = app.result?.outcome === "accept";
    let rowRef = null;
    let giveBack = false;
    let seated = false;
    if (wasAccepted && entry.runId) {
      rowRef = db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(entry.runId, uid));
      const [row, seat] = await Promise.all([tx.get(rowRef), tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(entry.runId, uid)))]);
      const seatStatus = seat.exists ? (seat.data() ?? {}).status : null;
      seated = seat.exists && seatStatus !== "withdrawn";
      const from = row.exists ? ((row.data() ?? {}).fromForm as { roundId?: unknown; programmeId?: unknown } | undefined) : undefined;
      // A place is given back once: only a row that is still an accepted place from THIS intake is taken down, and
      // the count moves with it. A row that has gone, or moved to another status (the person was taken off the run),
      // changes nothing, and the answer says so.
      giveBack = row.exists && from?.roundId === termId && from?.programmeId === intakeId && (row.data() ?? {}).status === "accepted";
    }
    if (seated) return refuse(409, IN_A_GROUP_STILL);

    const was = lastSentOutcome(decision);
    tx.update(facts.decisionRef, {
      outcome: null,
      hold: null,
      message: "",
      bookingLink: "",
      suggestedIntake: null,
      decidedByUid: null,
      decidedAt: null,
      sentAt: null,
      sentByUid: null,
      sent: [],
      interview: { invitedAt: null, metAt: null, notes: "" },
      reversals: [...decision.reversals.map((each) => ({ byUid: each.byUid, at: each.at, reason: each.reason })), { byUid: actor.uid, at: now, reason, was }],
      updatedAt: FieldValue.serverTimestamp(),
    });
    // Their reply goes with their result, in the same write, so an old "I'm coming" never sits beside the next outcome.
    tx.update(facts.appRef, { result: null, reply: null, updatedAt: FieldValue.serverTimestamp() });
    if (giveBack && rowRef && entry.runId) {
      tx.delete(rowRef);
      tx.update(runRef(db, entry.runId), { "applicationCounts.accepted": FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() });
    }
    return {
      ok: true,
      value: {
        outcome: null,
        kind: wasDecline ? null : "reversal",
        secondPlace: false,
        to: app.email,
        course: entry.name,
        term: facts.term.round.label,
        message: wasDecline ? "" : message,
        bookingLink: "",
        otherCourse: "",
        wording: settings ? (settings.outcomeWording.reversal ?? null) : null,
        marker: `emails.r${decision.reversals.length + 1}`,
        handedOver: false,
        placeGivenBack: wasAccepted ? giveBack : undefined,
      },
    };
  });
}
