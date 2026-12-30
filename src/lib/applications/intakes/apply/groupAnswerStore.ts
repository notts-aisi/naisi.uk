import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { isId } from "../../keys";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { readerOf } from "./context";
import { groupAnswerStateOf } from "./groupAnswer";
import { closeOwnAsk, openOwnAskIn } from "./groupAskStore";
import { NO_SUCH_FORM } from "./model";
import { normaliseIntakeApplication } from "./normalise";
import { DOES_NOT_FIT, GROUP_CHANGED, NOTHING_SENT_YET, PLACE_NOT_OPEN } from "./replyRules";
import { ApplyRefusal, openContext, type Applicant } from "./store";

/**
 * A PERSON ACCEPTS THEIR GROUP ("Accept this group"), in one
 * transaction, by the account id the session names. THIS EMAILS NOBODY.
 *
 * It reads the term and the intake, the person's OWN application to it, their
 * OWN learner's seat on the run the intake names, and the group the page
 * showed them; nothing anybody else holds. It writes two fields on their own
 * seat, together (`groupAcceptedAt`, `groupAcceptedGroupId`, which the seat's
 * reader reads only as a pair), and, when an ask of theirs for a different
 * group is open, closes it in the same write (withdrawn, by them): they have
 * settled on their group. Nothing else of anybody's. Their group's
 * facilitators hear that they have joined at the next press of Send groups
 * ("Who has joined" waits for this), never from here.
 *
 * Refused, each in one sentence, with nothing written:
 *  - no application of theirs here, or a term or intake that is not one: the
 *    page's own "not here" (404);
 *  - the place given back ("I can’t make it") or ended by staff, or a seat
 *    that is no longer on the course: `PLACE_NOT_OPEN`;
 *  - a learner's seat told its group with no question (a place given by
 *    hand, an invitation, a place in the group they facilitate):
 *    `DOES_NOT_FIT`;
 *  - nothing told yet (no seat, a seat nobody has told, no run named), and a
 *    facilitator's own seat, which is read as no seat (only a learner's is
 *    theirs to answer about): `NOTHING_SENT_YET`;
 *  - the group shown is not the one they are in now, or no longer meets:
 *    `GROUP_CHANGED`.
 * Already accepted is a quiet no-op (`changed: false`), as saying "coming"
 * twice is. The day to answer by having passed refuses nothing: nothing
 * lapses.
 *
 * Neither the told stamp nor the seat's group changes here, so Send groups'
 * press lock is not asked: a press reads who has accepted when it plans, and
 * a yes it did not see is announced by the next press.
 */

export type RecordedGroupAnswer = { changed: boolean };

const gone = () => new ApplyRefusal(404, NO_SUCH_FORM);

export async function recordGroupAnswer(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  groupId: string,
  now: Date,
): Promise<RecordedGroupAnswer> {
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
    if (application.placeEnded || (application.result?.outcome === "accept" && application.reply?.answer === "cannot")) {
      throw new ApplyRefusal(409, PLACE_NOT_OPEN);
    }

    const runId = ctx.entry.runId && isId(ctx.entry.runId) ? ctx.entry.runId : null;
    if (!runId) throw new ApplyRefusal(409, NOTHING_SENT_YET);
    const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(runId, user.uid));
    const seatSnap = await reader.doc(seatRef);
    const stored = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    // Their own learner's seat, at the id that is theirs, or none.
    const seat = stored && stored.uid === user.uid && stored.runId === runId && stored.role === "learner" ? stored : null;
    if (seat && seat.status !== "active") throw new ApplyRefusal(409, PLACE_NOT_OPEN);

    // Whether Send groups has told them their group: the one question every reader of a seat asks.
    const told = seat !== null && placementIsTold(seat);
    const state = groupAnswerStateOf(application, seat ? { ...seat, told } : null);
    if (state === "accepted") return { changed: false };
    if (state === null) throw new ApplyRefusal(409, seat && seat.groupId !== null && told ? DOES_NOT_FIT : NOTHING_SENT_YET);
    // Asked about the group they are in NOW: a page drawn before a move shows another.
    if (seat?.groupId !== groupId) throw new ApplyRefusal(409, GROUP_CHANGED);
    const groupSnap = await reader.doc(db.collection("courseGroups").doc(groupId));
    const group = groupSnap.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
    if (!group || group.archived || group.runId !== runId) throw new ApplyRefusal(409, GROUP_CHANGED);
    // An ask of theirs for a different group, open: they have settled on this group, so it closes in the same write.
    const ask = await openOwnAskIn(reader, db, user.uid, runId, seat);

    // ---- the write: the pair, on their own seat, and any open ask closed ---
    tx.update(seatRef, {
      groupAcceptedAt: FieldValue.serverTimestamp(),
      groupAcceptedGroupId: groupId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (ask) closeOwnAsk(tx, db, ask, user.uid, now);
    return { changed: true };
  });
}
