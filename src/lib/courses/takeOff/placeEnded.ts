import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { normaliseIntakeApplication } from "@/lib/applications/intakes/apply/normalise";
import { holdsAPlace } from "@/lib/applications/intakes/apply/replyRules";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "@/lib/applications/intakes/collections";
import { alongsideOf, isSecondPlaceBeside } from "@/lib/applications/intakes/heldAlongside";
import { normaliseIntakeSettings } from "@/lib/applications/intakes/normalise";
import { isId } from "@/lib/applications/keys";

/**
 * THE MARK ON A PERSON'S OWN INTAKE APPLICATION THAT THE PLACE IT GAVE HAS
 * ENDED (`placeEnded` in `src/lib/applications/intakes/apply/model.ts`), read
 * and written inside the caller's transaction, by the routes that end a place
 * with its seat and give it back:
 *
 *  - Taking somebody off an intake's course (the run's remove route) ENDS IT,
 *    in the transaction that ends their seat, on an application that holds a
 *    place (`holdsAPlace`: a sent accept not given back, or an accepted
 *    invitation): `{ how, at, byUid }`, and NO WORDS. The person reads their
 *    own application, so why stays on the course's History.
 *  - Leaving the course themselves (`leaveRun` in `../leaveRun.ts`, "Leave
 *    the programme") ENDS IT the same way, in the transaction that ends their
 *    seat: how "left", and their own account as who recorded it.
 *  - Putting them back on the run (the allocate route) CLEARS IT, in the
 *    transaction that puts their seat back, so the place counts again.
 *  - Reversing the decision (`decide/reverse.ts`) CLEARS IT in the write that
 *    clears the result and the reply: the mark goes with the place it marked,
 *    so a place sent again does not begin ended (`placeEndedCleared`).
 *
 * PUTTING BACK NEVER MAKES A SECOND PLACE WITHOUT AN ADMIN. While the place
 * stood ended, the person may have been given one on another intake of the
 * term. So before the mark is cleared the put-back asks the tree's one
 * second-place question (`isSecondPlaceBeside`, as the invitation, the send
 * and the person's own yes ask it, with the intakes the course's settings say
 * a place may be held beside) of the places they hold on the term as the
 * transaction reads them: somebody who is not an admin is refused with
 * those paths' sentence and nothing is written; an admin's put-back goes
 * through and the place is marked as a second place the way an invitation
 * marks one (`secondPlaceByUid`, the admin who made it so). A place already
 * marked as an admin's second place is asked nothing more.
 *
 * Each is a server write to an application the rules shut to every browser.
 * The person's own leave is the only route of theirs that writes it, and only
 * to end the place their own seat held; their reply refuses to answer a place
 * that has ended (`recordIntakeReply`).
 */

/** The refusal of a put-back that would make a second place, to somebody who is not an admin: the send's and the invitation's own sentence. */
export { SECOND_PLACE_ADMIN_ONLY } from "@/lib/applications/intakes/decide/model";

/** Where the person's application to an intake is: the term and the intake, as the term names the run. */
export type IntakeOfRun = { termId: string; intakeId: string };

/** A place staff ended, being put back: the application to clear, and whether giving it back makes a second place this term. */
export type EndedPlace = { ref: DocumentReference; secondPlace: boolean };

function applicationRef(db: Firestore, at: IntakeOfRun, uid: string): DocumentReference | null {
  if (!isId(at.termId) || !isIdPart(at.intakeId) || !isIdPart(uid)) return null;
  return db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(at.termId, at.intakeId, uid));
}

/** Their own application to this intake as the transaction reads it, or null when there is none of theirs there. */
async function readOwn(tx: Transaction, ref: DocumentReference, at: IntakeOfRun, uid: string) {
  const snap = await tx.get(ref);
  if (!snap.exists) return null;
  const application = normaliseIntakeApplication(snap.id, snap.data());
  if (!application || application.uid !== uid || application.termId !== at.termId || application.intakeId !== at.intakeId) return null;
  return application;
}

/**
 * The person's own application, when it holds the place a take-off ends: the
 * reference to write the mark on, or null when it gave no place (nothing
 * sent, given back, or ended already).
 */
export async function readPlaceToEnd(tx: Transaction, db: Firestore, at: IntakeOfRun, uid: string): Promise<DocumentReference | null> {
  const ref = applicationRef(db, at, uid);
  if (!ref) return null;
  const application = await readOwn(tx, ref, at, uid);
  return application && holdsAPlace(application) ? ref : null;
}

/** Ends the place, in the caller's transaction: how, when and who, and nothing else. */
export function endPlace(tx: Transaction, ref: DocumentReference, how: "left" | "taken-off", byUid: string): void {
  tx.update(ref, { placeEnded: { how, at: FieldValue.serverTimestamp(), byUid } });
}

/**
 * The person's own application, when its place was ended and they are being
 * put back: the reference to clear and whether giving the place back makes a
 * second place this term (see the note at the top), or null. Every read is
 * the caller's transaction's, made before any write.
 */
export async function readEndedPlace(tx: Transaction, db: Firestore, at: IntakeOfRun, uid: string): Promise<EndedPlace | null> {
  const ref = applicationRef(db, at, uid);
  if (!ref) return null;
  const application = await readOwn(tx, ref, at, uid);
  if (!application || application.placeEnded === null) return null;
  // Already a second place an admin made: giving it back makes nothing new.
  if (application.secondPlaceByUid !== null) return { ref, secondPlace: false };
  const { termId, intakeId } = at;
  // The person's places on the term, and which intakes this one's settings say a place may be held beside.
  const [mine, settingsSnap] = await Promise.all([
    tx.get(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", uid)),
    tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
  ]);
  const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
  let secondPlace = false;
  for (const doc of mine.docs) {
    const other = normaliseIntakeApplication(doc.id, doc.data());
    if (other && other.uid === uid && holdsAPlace(other) && isSecondPlaceBeside({ termId, intakeId }, other, alongsideOf(settings))) secondPlace = true;
  }
  return { ref, secondPlace };
}

/**
 * Gives the place back to them, in the caller's transaction: the mark goes,
 * so the place counts again. A place that is a second place this term is
 * marked as one, by `byUid` (the admin putting them back: anybody else was
 * refused before this was reached).
 */
export function clearEndedPlace(tx: Transaction, ended: EndedPlace, byUid: string): void {
  tx.update(ended.ref, { placeEnded: FieldValue.delete(), ...(ended.secondPlace ? { secondPlaceByUid: byUid } : {}) });
}

/** The field a reversal writes beside `result: null` and `reply: null`, in that one write: the mark goes with the place. */
export function placeEndedCleared(): { placeEnded: FieldValue } {
  return { placeEnded: FieldValue.delete() };
}
