import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { buildFormPlaceRow, courseApplicationId, normalizeCourseApplication } from "@/lib/firestore/courseApplications";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { HAND_OVER_AUDIT_KIND } from "../../handover/blocker";
import { RUN_APPLICATIONS_COLLECTION, readRun, runRef, runStanding } from "../../handover/run";
import { isId, own } from "../../keys";
import { approveWaiting, inviterStillMay, isWaiting } from "../accountApproval";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeSettings } from "../normalise";
import { OFFER_MOVES_DRAFT_TO, offerOpening } from "../offerOpening";
import { readerOf } from "./context";
import { NO_SUCH_FORM } from "./model";
import { normaliseIntakeApplication } from "./normalise";
import { readReply, readResult, storedReplySaysAnswered, type ReplyAnswer } from "./outcome";
import {
  COULD_NOT_RECORD_REPLY,
  DOES_NOT_FIT,
  inAGroup,
  noPlaceSentence,
  type NoPlaceWhy,
  PLACEMENT_IN_HAND,
  alreadyHoldsAPlace,
  holdsAPlace,
  PLACE_NOT_OPEN,
  decideReply,
} from "./replyRules";
import { ApplyRefusal, openContext, type Applicant } from "./store";
import { alongsideOf, isSecondPlaceBeside } from "../heldAlongside";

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
 *    reply is still recorded (and the card then does not say a place went
 *    back). A person already in a group is refused, in a sentence that names
 *    the society's address and, for somebody told their group, the leave on
 *    their course's own page, and nothing is written: that leave tells their
 *    facilitators and sends its own note.
 *  - "accepted" TAKES THE PLACE. The row is made the way the combined form's
 *    hand-over makes one (`buildFormPlaceRow`, from this intake, accepted),
 *    with the run's accepted count, and one line in the course log. A row
 *    that is already theirs and accepted is left as it is. Placing them in a
 *    group stays somebody's decision. A run that is still a DRAFT is moved on
 *    to Applications open in the same transaction, as a decider's offer moves
 *    one (`../offerOpening.ts`), and never further: an invitation sent before
 *    offers moved runs on can still sit on a draft, and taking it up must
 *    not meet one. A draft whose week ids have drifted cannot leave draft, so
 *    that one acceptance is refused in the words for a run not ready yet. A
 *    run that is over, and one in open enrolment, are each refused in a
 *    sentence that is true of it.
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

/** What each way a named run can fail to stand is told as. */
const NO_PLACE_WHY: Record<Exclude<ReturnType<typeof runStanding>, { ok: true }>["why"], NoPlaceWhy> = {
  "no-course": "not-ready",
  gone: "not-ready",
  "other-course": "not-ready",
  archived: "ended",
  over: "ended",
  "open-enrolment": "open-enrolment",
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
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: false, uid: user.uid });
    const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, user.uid));
    const appSnap = await reader.doc(appRef);
    if (!appSnap.exists) throw gone();
    const application = normaliseIntakeApplication(appSnap.id, appSnap.data());
    // Another person's document at this address is nobody's.
    if (!application || application.uid !== user.uid) throw gone();
    // A place staff ended (taken off the course, or recorded as having left it) takes no answer of any kind.
    if (application.placeEnded) throw new ApplyRefusal(409, PLACE_NOT_OPEN);

    const stored = (appSnap.data() ?? {}) as Record<string, unknown>;
    const sent = readResult(stored.result);
    const said = readReply(stored.reply);
    const existing: ReplyAnswer | "unreadable" | null = storedReplySaysAnswered(stored.reply) ? (said ? said.answer : "unreadable") : null;
    // A place given by hand asks for no answer: only "I can't make it", which gives it back as it gives back any place.
    if (application.via === "hand" && answer !== "cannot") throw new ApplyRefusal(409, DOES_NOT_FIT);
    const decision = decideReply(sent ? sent.outcome : null, existing, answer);
    if (decision.kind === "refuse") throw new ApplyRefusal(decision.status, decision.error);
    if (decision.kind === "same") return { answer, changed: false };

    // A SECOND PLACE IN A TERM IS AN ADMIN'S ALONE, wherever the place is taken: an invitation is accepted beside
    // another place only when an admin's own account made it one, or when the intake's settings say a place on it
    // may be held beside the other (read here, in this transaction). The person's OWN other applications are read.
    if (answer === "accepted" && application.secondPlaceByUid === null) {
      const [mine, settingsSnap] = await Promise.all([
        reader.query(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", user.uid)),
        reader.doc(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
      ]);
      const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
      for (const doc of mine.docs) {
        const other = normaliseIntakeApplication(doc.id, doc.data());
        if (!other || other.uid !== user.uid) continue;
        if (holdsAPlace(other) && isSecondPlaceBeside({ termId, intakeId }, other, alongsideOf(settings))) {
          const there = own(ctx.term.programmes, other.intakeId);
          throw new ApplyRefusal(409, alreadyHoldsAPlace(there ? there.name : ""));
        }
      }
    }

    // Everything the place needs is read before anything is written.
    const entry = ctx.entry;
    const runId = entry.runId && isId(entry.runId) ? entry.runId : null;
    const moves = answer === "cannot" || answer === "accepted";
    let rowRef: DocumentReference | null = null;
    let rowStatus: string | null = null;
    let rowIsOurs = false;
    let courseId = "";
    // The run is still a draft and this acceptance moves it on to Applications open.
    let opensRun = false;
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
          if (!placementIsTold(seat)) throw new ApplyRefusal(409, PLACEMENT_IN_HAND);
          // Told: the member's own leave page is where a person in a group leaves, and the society's address is the other way.
          throw new ApplyRefusal(409, inAGroup(entry.name), { leaveHref: `/learn/${encodeURIComponent(runId)}/leave` });
        }
      }
      if (answer === "accepted") {
        const standing = runStanding(run, entry.courseId);
        if (!standing.ok) throw new ApplyRefusal(409, noPlaceSentence(NO_PLACE_WHY[standing.why], entry.name));
        if (!run) throw new ApplyRefusal(409, noPlaceSentence("not-ready", entry.name));
        // A draft run's own members cannot read it, so nobody is put on one: taking up the place moves it on, as an offer does.
        const opening = offerOpening(run.run);
        if (opening.opens && opening.blocked) throw new ApplyRefusal(409, noPlaceSentence("not-ready", entry.name));
        opensRun = opening.opens;
        courseId = run.run.courseId;
        if (rowSnap.exists && !(rowIsOurs && rowStatus === "accepted")) throw new ApplyRefusal(409, PLACE_NOT_OPEN);
      }
    } else if (answer === "accepted") {
      throw new ApplyRefusal(409, noPlaceSentence("not-ready", entry.name));
    }

    // An invitation ACCEPTED approves an account that is still waiting, in the name of whoever sent the invitation (an
    // admin, or this intake's lead, as they stand now). Read here with the rest, before the first write.
    let toApprove: Awaited<ReturnType<typeof reader.doc>> | null = null;
    let approvedBy: string | null = null;
    if (answer === "accepted" && application.via === "invitation") {
      const sender = stored.invitedByUid;
      if (isIdPart(sender)) {
        const [accountSnap, senderSnap] = await reader.docs([db.collection("users").doc(user.uid), db.collection("users").doc(sender)]);
        if (isWaiting(accountSnap) && inviterStillMay(senderSnap, ctx.entry)) {
          toApprove = accountSnap;
          approvedBy = sender;
        }
      }
    }

    // ---- writes ----------------------------------------------------------
    tx.update(appRef, {
      reply: { answer, at: FieldValue.serverTimestamp(), reason: answer === "cannot" ? reason : "" },
    });
    if (toApprove && approvedBy) approveWaiting(tx, toApprove, approvedBy);

    if (runId && rowRef) {
      if (answer === "cannot" && rowIsOurs && rowStatus === "accepted") {
        tx.update(rowRef, { status: "withdrawn", updatedAt: FieldValue.serverTimestamp() });
        tx.update(runRef(db, runId), {
          "applicationCounts.accepted": FieldValue.increment(-1),
          "applicationCounts.withdrawn": FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      if (answer === "accepted" && rowStatus !== null && opensRun) {
        // Their place is already on the run: the run still leaves draft, so they can read what they hold.
        tx.update(runRef(db, runId), { status: OFFER_MOVES_DRAFT_TO, updatedAt: FieldValue.serverTimestamp() });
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
          ...(opensRun ? { status: OFFER_MOVES_DRAFT_TO } : {}),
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
          ...(opensRun ? { before: { status: "draft" }, after: { status: OFFER_MOVES_DRAFT_TO } } : {}),
          at: FieldValue.serverTimestamp(),
        });
      }
    }
    return { answer, changed: true };
  });
}

/** What a failure that is not a refusal is told as. */
export const REPLY_FAILED = COULD_NOT_RECORD_REPLY;
