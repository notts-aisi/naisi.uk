import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { own } from "@/lib/applications/keys";
import { isId } from "@/lib/applications/normalise";
import { formRef } from "@/lib/applications/repo";
import type { SessionUser } from "@/lib/firebase/session";
import { isDecider } from "../access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
// The outcome tests' own answers: no intake (or not a decider of it), no settings, and words that moved.
import { WORDS_MOVED_OUTCOME as WORDS_MOVED } from "../decide/model";
import { NO_INTAKE_TO_TEST, NO_SETTINGS_TO_TEST } from "../decide/outcomeRecord";
import { normaliseIntakeSettings } from "../normalise";
import { readTerm } from "../view";
import { termRefusesWrites } from "../writable";
import { ELSEWHERE_TEST_KIND, elsewhereFingerprint, elsewhereTestIsCurrent } from "./elsewhereTest";

/**
 * THE TEST OF "ASK IF THEY CAN GET ELSEWHERE"'S EMAIL, ON RECORD: who may
 * send it (an admin or the intake's lead, `isDecider`, as every test of an
 * intake's email), whether one counts now, and the record it leaves,
 * `intakeSettings.emailTests["free-elsewhere"]`, written after the test was
 * delivered in a transaction that asks again who may and whether the words
 * are still the ones it went with. The email itself is sent by
 * `./elsewhere.ts`; nothing here sends.
 */

/** Whether somebody has tested the email as it is worded now, for this intake: its settings, read by id. */
export async function elsewhereTested(db: Firestore, termId: string, intakeId: string): Promise<boolean> {
  if (!isId(termId) || !isIdPart(intakeId)) return false;
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  return snap.exists && elsewhereTestIsCurrent(normaliseIntakeSettings(snap.id, snap.data()));
}

async function readIntake(db: Firestore, tx: Transaction | null, termId: string, intakeId: string) {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const [termSnap, settingsSnap] = tx ? await Promise.all([tx.get(termRef), tx.get(settingsRef)]) : await Promise.all([termRef.get(), settingsRef.get()]);
  if (!termSnap.exists) return null;
  const term = readTerm(termSnap.id, termSnap.data());
  if (!term || term.kind !== "per-course") return null;
  const entry = own(term.term.programmes, intakeId);
  if (!entry) return null;
  return { entry, settingsRef, settingsSnap, closed: termRefusesWrites(termSnap.data()) };
}

const accessOf = (termId: string, intakeId: string, entry: { leadUid: string | null; coLeadUids: readonly string[]; reviewerUids: readonly string[] }) => ({
  termId,
  intakeId,
  leadUid: entry.leadUid,
  coLeadUids: entry.coLeadUids,
  reviewerUids: entry.reviewerUids,
});

export type PreparedElsewhereTest = { ok: false; status: 404 | 409; error: string } | { ok: true; fingerprint: string };

/** Who may send the test (an admin or the intake's lead, `isDecider`, as every test of an intake's email). */
export async function prepareElsewhereTest(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<PreparedElsewhereTest> {
  const found = await readIntake(db, null, termId, intakeId);
  if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  return { ok: true, fingerprint: elsewhereFingerprint() };
}

/** Records the test after it went, asking again who may and whether the words are still the ones sent. */
export async function recordElsewhereTest(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  sentWith: string,
): Promise<{ ok: true } | { ok: false; status: 404 | 409; error: string }> {
  return db.runTransaction(async (tx: Transaction) => {
    const found = await readIntake(db, tx, termId, intakeId);
    if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
    if (found.closed) return { ok: false, status: 409, error: found.closed };
    if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
    if (elsewhereFingerprint() !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED };
    tx.update(found.settingsRef, {
      [`emailTests.${ELSEWHERE_TEST_KIND}`]: { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to: "me" },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
