import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { buildFormPlaceRow, courseApplicationId, normalizeCourseApplication } from "@/lib/firestore/courseApplications";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { HAND_OVER_AUDIT_KIND } from "../../handover/blocker";
import { RUN_APPLICATIONS_COLLECTION, readRun, runRef, runStanding } from "../../handover/run";
import { isId } from "../../keys";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { readerOf } from "./context";
import { NO_SUCH_FORM } from "./model";
import { normaliseIntakeApplication } from "./normalise";
import { readReply, readResult, storedReplySaysAnswered, type ReplyAnswer } from "./outcome";
import {
  COULD_NOT_RECORD_REPLY,
  IN_A_GROUP,
  NO_PLACE_TO_TAKE,
  PLACEMENT_IN_HAND,
  PLACE_NOT_OPEN,
  decideReply,
} from "./replyRules";
import { ApplyRefusal, openContext, type Applicant } from "./store";

/**
 * A PERSON'S ANSWER TO WHAT THEY WERE SENT, written in one transaction.
 *
 * Everything is decided from what the transaction reads, by the account id
 * the session names: the term, the intake, the person's own application, and
 * (for a place) the intake's run, the person's row on it and their seat. The
 * only thing read about the person's standing is their OWN record; nothing a
 * committee wrote is read here, and nothing here emails anybody.
 *
 * ## What it writes
 *
 * `reply { answer, at, reason }` on the person's own application, and nothing
 * else of theirs. Then, for the two answers that move a place:
 *
 *  - "cannot" ("I can’t make it") GIVES THE PLACE BACK. The place is the row
 *    the intake's run lists (`courseApplications/{runId}__{uid}`, from this
 *    intake). An accepted row is closed (`withdrawn`), exactly as Course
 *    run's take-off closes one, and the run's own counts move with it, in the
 *    same transaction. A person with no row has nothing to give back and the
 *    reply is still recorded. A person already in a group is refused, in a
 *    sentence, and nothing is written: leaving a group is the leave on the
 *    course's own page, which tells their facilitators and sends its own
 *    note.
 *  - "accepted" TAKES THE PLACE. The row is made the way the combined form's
 *    hand-over makes one (`buildFormPlaceRow`, from this intake, accepted),
 *    with the run's accepted count, and one line in the course log. A row
 *    that is already theirs and accepted is left as it is. Placing them in a
 *    group stays somebody's decision: a draft run is left a draft.
 *
 * Because the reply and the place are one transaction, a retry that finds the
 * reply written finds the place moved as well, and a press that fails writes
 * neither.
 */

export type RecordedReply = {
  answer: ReplyAnswer;
  /** False when the same answer had been given already and nothing was written. */
  changed: boolean;
};

const gone = () => new ApplyRefusal(404, NO_SUCH_FORM);

export async function recordIntakeReply(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  answer: ReplyAnswer,
  reason: string,
  now: Date,
): Promise<RecordedReply> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(user.uid)) throw gone();
  return db.runTransaction(async (tx: Transaction) => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: false });
    const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, user.uid));
    const appSnap = await reader.doc(appRef);
    if (!appSnap.exists) throw gone();
    const application = normaliseIntakeApplication(appSnap.id, appSnap.data());
    // Another person's document at this address is nobody's.
    if (!application || application.uid !== user.uid) throw gone();

    const stored = (appSnap.data() ?? {}) as Record<string, unknown>;
    const sent = readResult(stored.result);
    const said = readReply(stored.reply);
    const existing: ReplyAnswer | "unreadable" | null = storedReplySaysAnswered(stored.reply) ? (said ? said.answer : "unreadable") : null;
    const decision = decideReply(sent ? sent.outcome : null, existing, answer);
    if (decision.kind === "refuse") throw new ApplyRefusal(decision.status, decision.error);
    if (decision.kind === "same") return { answer, changed: false };

    // Everything the place needs is read before anything is written.
    const entry = ctx.entry;
    const runId = entry.runId && isId(entry.runId) ? entry.runId : null;
    const moves = answer === "cannot" || answer === "accepted";
    let rowRef: DocumentReference | null = null;
    let rowStatus: string | null = null;
    let rowIsOurs = false;
    let courseId = "";
    if (moves && runId) {
      const runSnap = await reader.doc(runRef(db, runId));
      const run = runSnap.exists ? readRun(runSnap.id, runSnap.data()) : null;
      rowRef = db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(runId, user.uid));
      const [rowSnap, seatSnap] = await reader.docs([rowRef, db.collection("courseEnrolments").doc(courseEnrolmentId(runId, user.uid))]);
      if (rowSnap.exists) {
        const row = normalizeCourseApplication(rowSnap.id, rowSnap.data() ?? {});
        rowStatus = row.status;
        rowIsOurs =
          row.uid === user.uid &&
          row.runId === runId &&
          row.fromForm !== null &&
          row.fromForm.roundId === termId &&
          row.fromForm.programmeId === intakeId;
      }
      if (answer === "cannot" && seatSnap.exists) {
        const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
        if (seat.uid === user.uid && seat.runId === runId && seat.role === "learner" && seat.status === "active") {
          throw new ApplyRefusal(409, placementIsTold(seat) ? IN_A_GROUP : PLACEMENT_IN_HAND);
        }
      }
      if (answer === "accepted") {
        const standing = runStanding(run, entry.courseId);
        if (!standing.ok || !run) throw new ApplyRefusal(409, NO_PLACE_TO_TAKE);
        courseId = run.run.courseId;
        if (rowSnap.exists && !(rowIsOurs && rowStatus === "accepted")) throw new ApplyRefusal(409, PLACE_NOT_OPEN);
      }
    } else if (answer === "accepted") {
      throw new ApplyRefusal(409, NO_PLACE_TO_TAKE);
    }

    // ---- writes ----------------------------------------------------------
    tx.update(appRef, {
      reply: { answer, at: FieldValue.serverTimestamp(), reason: answer === "cannot" ? reason : "" },
    });

    if (runId && rowRef) {
      if (answer === "cannot" && rowIsOurs && rowStatus === "accepted") {
        tx.update(rowRef, { status: "withdrawn", updatedAt: FieldValue.serverTimestamp() });
        tx.update(runRef(db, runId), {
          "applicationCounts.accepted": FieldValue.increment(-1),
          "applicationCounts.withdrawn": FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      if (answer === "accepted" && rowStatus === null) {
        const name = (application.displayName || user.displayName || "").trim() || "A member";
        tx.create(rowRef, {
          ...buildFormPlaceRow({ runId, courseId, uid: user.uid, displayName: name, fromForm: { roundId: termId, programmeId: intakeId } }),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.update(runRef(db, runId), {
          "applicationCounts.accepted": FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), {
          kind: HAND_OVER_AUDIT_KIND,
          runId,
          roundId: null,
          groupId: null,
          subjectUid: user.uid,
          // Their own acceptance is what did it.
          actorUid: user.uid,
          actorName: name,
          targetLabel: `${ctx.term.round.label} · ${entry.shortName}`,
          detail: `${name} accepted an invitation to ${entry.shortName} and was put on this run’s list by it.`,
          at: FieldValue.serverTimestamp(),
        });
      }
    }
    return { answer, changed: true };
  });
}

/** What a failure that is not a refusal is told as. */
export const REPLY_FAILED = COULD_NOT_RECORD_REPLY;
