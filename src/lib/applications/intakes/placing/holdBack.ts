import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { formRef } from "@/lib/applications/repo";
import type { SessionUser } from "@/lib/firebase/session";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId } from "../collections";
import { readPlacingWeeks } from "../whenFree/read";
import { ASK_REFUSAL } from "../whenFree/words";
import { termRefusesWrites } from "../writable";
import { HELD_BACK_MOST, heldBackOf } from "./heldBack";
import { HOLD_REFUSAL } from "./words";

/**
 * HOLD SOMEBODY BACK, OR STOP: the one writer of
 * `intakeSettings/{termId}__{intakeId}.heldBack` (`./heldBack.ts`).
 *
 * WHO MAY: the placing board's own gate (`readPlacingWeeks`): an admin or the
 * intake's lead. A reviewer is refused (403); anybody else, a view-as
 * session, a combined form and an intake with no run named, as a course that
 * is not there (404). The route turns a view-as session away before this is
 * reached.
 *
 * WHOM: somebody holding a place for placing on the intake (coming or
 * placed). Only somebody in no group may be held back; stopping holds for
 * anybody, so placing a person ends their hold whatever order things arrive
 * in. At most `HELD_BACK_MOST` at once.
 *
 * One transaction over the term (a term being destroyed or archived takes no
 * writes) and the intake's settings. No words are stored, and nobody is
 * emailed.
 */

export type HoldOutcome = { ok: true; held: boolean } | { ok: false; status: 400 | 403 | 404 | 409; error: string };

const refuse = (status: 400 | 403 | 404 | 409, error: string): HoldOutcome => ({ ok: false, status, error });

export async function setHeldBack(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  held: boolean,
  now: Date = new Date(),
): Promise<HoldOutcome> {
  const read = await readPlacingWeeks(db, actor, termId, intakeId, now);
  if (read.status === "not-yours") return { ok: false, status: 403, error: ASK_REFUSAL.notYours };
  if (read.status !== "ok" || !read.reading.run) return { ok: false, status: 404, error: ASK_REFUSAL.notHere };
  const { reading } = read;
  const person = reading.people.find((each) => each.uid === uid);
  if (held) {
    if (!person) return { ok: false, status: 409, error: HOLD_REFUSAL.notHolding };
    const live = new Set(reading.groups.map((group) => group.id));
    if (person.group && live.has(person.group.id)) return { ok: false, status: 409, error: HOLD_REFUSAL.placed };
  }

  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(reading.termId, reading.intakeId));
  return db.runTransaction(async (tx: Transaction): Promise<HoldOutcome> => {
    const [termSnap, settingsSnap] = await Promise.all([tx.get(formRef(db, reading.termId)), tx.get(settingsRef)]);
    if (!termSnap.exists || !settingsSnap.exists) return refuse(404, ASK_REFUSAL.notHere);
    const stored = termSnap.data();
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const current = heldBackOf((settingsSnap.data() ?? {}).heldBack);
    if (held) {
      if (current.has(uid)) return { ok: true, held: true };
      if (current.size >= HELD_BACK_MOST) return { ok: false, status: 409, error: HOLD_REFUSAL.tooMany(HELD_BACK_MOST) };
      tx.update(settingsRef, { [`heldBack.${uid}`]: { byUid: actor.uid, at: FieldValue.serverTimestamp() }, updatedAt: FieldValue.serverTimestamp() });
      return { ok: true, held: true };
    }
    if (!Object.hasOwn((settingsSnap.data() ?? {}).heldBack ?? {}, uid)) return { ok: true, held: false };
    tx.update(settingsRef, { [`heldBack.${uid}`]: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
    return { ok: true, held: false };
  });
}
