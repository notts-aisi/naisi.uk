import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { markerShownAs, type IntakeRole } from "@/lib/applications/intakes/access";
import { flagToday, normalizeMemberConductFlag } from "./memberConductFlags";

/**
 * THE MARKER, AND NOTHING ELSE OF A FLAG: whether one person's record holds a
 * Deprioritise flag, asked for somebody with a role on an intake. One boolean
 * leaves this file. Not the kind of any other flag, not a reason, not what it
 * is about, not how many there are, not who set one or when.
 *
 * WHO IS TOLD, ASKED FIRST: `markerShownAs` (beside who leads an intake, in
 * `src/lib/applications/intakes/access.ts`). Only a standing lead of the
 * intake is ever told; for an admin (who reads the flags themselves) and for
 * anybody else, a reviewer above all, this answers false and reads nothing.
 * The role handed in is the caller's on that intake, as `roleOnIntake`
 * answers it.
 *
 * Where it is read: where a decision about the person is made by the
 * intake's lead. There the lead is shown "Talk to an admin first" and nothing
 * more, and the lead's decision is refused
 * (`src/lib/applications/intakes/decide/adminFirst.ts`). Every answer that
 * carries the marker is recorded first, as a showing, with who it was shown
 * to (`recordConductFlagMarkerShown`, `src/lib/firestore/recordOpenings.ts`);
 * this file records nothing, so it is never called but by a file that does.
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

export async function needsAnAdminFirst(db: Firestore, role: IntakeRole | null, uid: string, tx: Transaction | null = null): Promise<boolean> {
  if (markerShownAs(role) !== "marker") return false;
  const ref = db.collection(COLLECTION).doc(uid);
  const snap = tx ? await tx.get(ref) : await ref.get();
  if (!snap.exists) return false;
  const record = normalizeMemberConductFlag(uid, (snap.data() ?? {}) as Record<string, unknown>, flagToday());
  return record.entries.some((entry) => entry.kind === "deprioritise");
}
