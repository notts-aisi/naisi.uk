import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { KAIROS_CHOICES_COLLECTION } from "./model";

/**
 * THE KAIROS CHOICE'S ONE DELETER, and the only code in `src` that touches
 * the collection (`./model.ts` says why nothing reads or writes it any more).
 * The account's deletion calls it, so a document written before then goes
 * with its person.
 */

/** The person's choice goes with their account. True when there was one. */
export async function deleteKairosChoice(db: Firestore, uid: string): Promise<boolean> {
  if (!uid || uid.includes("/")) return false;
  const ref = db.collection(KAIROS_CHOICES_COLLECTION).doc(uid);
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.delete();
  return true;
}
