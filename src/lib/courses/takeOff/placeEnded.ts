import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { normaliseIntakeApplication } from "@/lib/applications/intakes/apply/normalise";
import { holdsAPlace } from "@/lib/applications/intakes/apply/replyRules";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "@/lib/applications/intakes/collections";
import { isId } from "@/lib/applications/keys";

/**
 * THE MARK ON A PERSON'S OWN INTAKE APPLICATION THAT THE PLACE IT GAVE HAS
 * ENDED (`placeEnded` in `src/lib/applications/intakes/apply/model.ts`), read
 * and written inside the caller's transaction, by the two staff routes that
 * end a place and give it back:
 *
 *  - Taking somebody off an intake's course (the run's remove route) ENDS IT,
 *    in the transaction that ends their seat, on an application that holds a
 *    place (`holdsAPlace`: a sent accept not given back, or an accepted
 *    invitation): `{ how, at, byUid }`, and NO WORDS. The person reads their
 *    own application, so why stays on the course's History.
 *  - Putting them back on the run (the allocate route) CLEARS IT, in the
 *    transaction that puts their seat back, so the place counts again.
 *
 * Both are staff writes to an application the rules shut to every browser.
 * A person's own routes never write it, and refuse to answer a place that
 * has ended (`recordIntakeReply`).
 */

/** Where the person's application to an intake is: the term and the intake, as the term names the run. */
export type IntakeOfRun = { termId: string; intakeId: string };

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

/** The person's own application, when its place was ended and they are being put back: the reference to clear, or null. */
export async function readEndedPlace(tx: Transaction, db: Firestore, at: IntakeOfRun, uid: string): Promise<DocumentReference | null> {
  const ref = applicationRef(db, at, uid);
  if (!ref) return null;
  const application = await readOwn(tx, ref, at, uid);
  return application && application.placeEnded !== null ? ref : null;
}

/** Gives the place back to them, in the caller's transaction: the mark goes, so the place counts again. */
export function clearEndedPlace(tx: Transaction, ref: DocumentReference): void {
  tx.update(ref, { placeEnded: FieldValue.delete() });
}
