import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { isId, own } from "@/lib/applications/keys";
import type { SessionUser } from "@/lib/firebase/session";
import { formRef } from "../../repo";
import { isDecider } from "../access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
// The outcome tests' own answers: no intake (or not a decider of it), no settings, and words that moved.
import { WORDS_MOVED_OUTCOME as WORDS_MOVED } from "../decide/model";
import { NO_INTAKE_TO_TEST, NO_SETTINGS_TO_TEST } from "../decide/outcomeRecord";
import { normaliseIntakeSettings } from "../normalise";
import { readTerm } from "../view";
import { termRefusesWrites } from "../writable";
import { FREE_ASK_TEST_KIND, freeAskFingerprint, freeAskTestIsCurrent } from "./askTest";

/**
 * THE TEST OF "ASK N PEOPLE"'S EMAIL, ON RECORD: who may send it (an admin or
 * the intake's lead, `isDecider`, as every test of an intake's email), and the
 * record it leaves, `intakeSettings.emailTests["free-confirm"]`, written after
 * the test was delivered in a transaction that asks again who may and whether
 * the words are still the ones it went with. The email itself is sent by
 * `./ask.ts`; nothing here sends.
 */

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

/** Whether somebody has tested the email as it is worded now, for this intake: its settings, read by id. */
export async function freeAskTested(db: Firestore, termId: string, intakeId: string): Promise<boolean> {
  if (!isId(termId) || !isIdPart(intakeId)) return false;
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  return snap.exists && freeAskTestIsCurrent(normaliseIntakeSettings(snap.id, snap.data()));
}

export type PreparedAskTest = { ok: false; status: 404 | 409; error: string } | { ok: true; courseName: string; fingerprint: string };

/** Who may send the test (an admin or the intake's lead), and the course it is drawn for. */
export async function prepareFreeAskTest(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<PreparedAskTest> {
  const found = await readIntake(db, null, termId, intakeId);
  if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  return { ok: true, courseName: found.entry.shortName.trim() || found.entry.name.trim(), fingerprint: freeAskFingerprint() };
}


/** Records the test after it went, asking again who may and whether the words are still the ones sent. */
export async function recordFreeAskTest(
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
    if (freeAskFingerprint() !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED };
    tx.update(found.settingsRef, {
      [`emailTests.${FREE_ASK_TEST_KIND}`]: { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to: "me" },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
