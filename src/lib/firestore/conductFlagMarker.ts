import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { flagToday, normalizeMemberConductFlag } from "./memberConductFlags";

/**
 * THE MARKER, AND NOTHING ELSE OF A FLAG: whether one person's record holds a
 * Deprioritise flag. One boolean leaves this file. Not the kind of any other
 * flag, not a reason, not what it is about, not how many there are, not who
 * set one or when.
 *
 * Where it is read: where a decision about the person is made by somebody who
 * is not an admin. There a lead or a reviewer is shown "Talk to an admin
 * first" and nothing more, and a decision by anybody who is not an admin is
 * refused (`src/lib/applications/intakes/decide/adminFirst.ts`). Every
 * answer that carries the marker is recorded first, as a showing, with who it
 * was shown to (`recordConductFlagMarkerShown`,
 * `src/lib/firestore/recordOpenings.ts`); this file records nothing, so it is
 * never called but by a file that does.
 *
 * Prioritise and For the record add no marker. A flag stored before there
 * were several reads as For the record (`normalizeMemberConductFlag`), so it
 * adds none either.
 *
 * The record is read BY ITS ID through the reader the caller hands it: a
 * transaction's `get`, so a flag set while a page was open still holds for a
 * press made from it, or the database's own. No query, no list.
 */

const COLLECTION = "memberConductFlags";

export async function needsAnAdminFirst(db: Firestore, uid: string, tx: Transaction | null = null): Promise<boolean> {
  const ref = db.collection(COLLECTION).doc(uid);
  const snap = tx ? await tx.get(ref) : await ref.get();
  if (!snap.exists) return false;
  const record = normalizeMemberConductFlag(uid, (snap.data() ?? {}) as Record<string, unknown>, flagToday());
  return record.entries.some((entry) => entry.kind === "deprioritise");
}
