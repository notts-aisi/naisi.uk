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
import { BY_HAND_TEST_KIND, byHandFingerprint, byHandTestIsCurrent, type ByHandEmail } from "./emailTest";

/**
 * THE TEST OF EACH EMAIL OF GIVING A PLACE BY HAND, ON RECORD: who may send it
 * (an admin or the intake's lead, `isDecider`, as every test of an intake's
 * email), whether one counts now, and the record it leaves,
 * `intakeSettings.emailTests["added-by-hand"]` or `["join-link"]`, written
 * after the test was delivered in a transaction that asks again who may and
 * whether the words are still the ones it went with. The test itself is sent
 * by `./email.ts`; nothing here sends. The When people are free asks' own
 * record (`../whenFree/askTestRecord.ts`) is this, for one email.
 */

/** Whether somebody has tested the email as it is worded now, for this intake: its settings, read by id. */
export async function byHandTested(db: Firestore, termId: string, intakeId: string, email: ByHandEmail): Promise<boolean> {
  if (!isId(termId) || !isIdPart(intakeId)) return false;
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  return snap.exists && byHandTestIsCurrent(email, normaliseIntakeSettings(snap.id, snap.data()));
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
  return { term: term.term, entry, settingsRef, settingsSnap, closed: termRefusesWrites(termSnap.data()) };
}

const accessOf = (termId: string, intakeId: string, entry: { leadUid: string | null; coLeadUids: readonly string[]; reviewerUids: readonly string[] }) => ({
  termId,
  intakeId,
  leadUid: entry.leadUid,
  coLeadUids: entry.coLeadUids,
  reviewerUids: entry.reviewerUids,
});

export type PreparedByHandTest = { ok: false; status: 404 | 409; error: string } | { ok: true; courseName: string; term: string; fingerprint: string };

/** Who may send the test (an admin or the intake's lead), and the course and term it is drawn for. */
export async function prepareByHandTest(db: Firestore, user: SessionUser, termId: string, intakeId: string, email: ByHandEmail): Promise<PreparedByHandTest> {
  const found = await readIntake(db, null, termId, intakeId);
  if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  return { ok: true, courseName: found.entry.name, term: found.term.round.label, fingerprint: byHandFingerprint(email) };
}

/** Records the test after it went, asking again who may and whether the words are still the ones sent. */
export async function recordByHandTest(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  email: ByHandEmail,
  sentWith: string,
): Promise<{ ok: true } | { ok: false; status: 404 | 409; error: string }> {
  return db.runTransaction(async (tx: Transaction) => {
    const found = await readIntake(db, tx, termId, intakeId);
    if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
    if (found.closed) return { ok: false, status: 409, error: found.closed };
    if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
    if (byHandFingerprint(email) !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED };
    tx.update(found.settingsRef, {
      [`emailTests.${BY_HAND_TEST_KIND[email]}`]: { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to: "me" },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
