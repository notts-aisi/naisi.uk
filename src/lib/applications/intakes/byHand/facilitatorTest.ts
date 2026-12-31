import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { isId, own } from "@/lib/applications/keys";
import { ADDED_SAMPLE, facilitatorAddedEmail } from "@/lib/courses/facilitating/words";
import type { SessionUser } from "@/lib/firebase/session";
import { formRef } from "../../repo";
import { isDecider } from "../access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
// The outcome tests' own answers: no intake (or not a decider of it), no settings, and words that moved.
import { WORDS_MOVED_OUTCOME as WORDS_MOVED } from "../decide/model";
import { NO_INTAKE_TO_TEST, NO_SETTINGS_TO_TEST } from "../decide/outcomeRecord";
import type { IntakeSettingsDoc } from "../model";
import { normaliseIntakeSettings } from "../normalise";
import { readTerm } from "../view";
import { termRefusesWrites } from "../writable";

/**
 * THE TEST OF THE EMAIL TO SOMEBODY ADDED AS A FACILITATOR BY HAND, ON RECORD:
 * the mechanism every email of an intake is tested by (`./emailTestRecord.ts`
 * is this for the two emails of giving a place by hand). The email may go from
 * an intake only after somebody has sent themselves it, as it is worded now,
 * for THIS intake: `intakeSettings.emailTests["facilitator-added"]` (`byUid`,
 * `at`, and a fingerprint of the words, drawn with fixed sample values), which
 * stops counting the moment a sentence changes, because the comparison is made
 * here, where it is used.
 *
 * Who may send the test: an admin or the intake's lead or a co-lead (`isDecider`), as every
 * test of an intake's email. The record is written after the test was
 * delivered, in a transaction that asks again who may, whether the term takes
 * writes, and whether the words are still the ones it went with. The test
 * itself is sent by `src/lib/courses/facilitating/addEmail.ts`.
 */

export const FACILITATOR_TEST_KIND = "facilitator-added" as const;

/** What the email says now, drawn with the fixed sample values. */
export function facilitatorAddedFingerprint(): string {
  return createHash("sha256").update(JSON.stringify([FACILITATOR_TEST_KIND, facilitatorAddedEmail(ADDED_SAMPLE)]), "utf8").digest("hex");
}

/** Whether a test of the email as it is worded now is on record for this intake's settings. */
export function facilitatorTestIsCurrent(settings: Pick<IntakeSettingsDoc, "emailTests">): boolean {
  const test = settings.emailTests[FACILITATOR_TEST_KIND];
  return Boolean(test && test.wording === facilitatorAddedFingerprint());
}

/** Whether somebody has tested the email as it is worded now, for this intake: its settings, read by id. */
export async function facilitatorAddedTested(db: Firestore, termId: string, intakeId: string): Promise<boolean> {
  if (!isId(termId) || !isIdPart(intakeId)) return false;
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  return snap.exists && facilitatorTestIsCurrent(normaliseIntakeSettings(snap.id, snap.data()));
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

export type PreparedFacilitatorTest = { ok: false; status: 404 | 409; error: string } | { ok: true; courseName: string; fingerprint: string };

/** Who may send the test (an admin or the intake's lead or a co-lead), and the course it is drawn for. */
export async function prepareFacilitatorTest(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<PreparedFacilitatorTest> {
  const found = await readIntake(db, null, termId, intakeId);
  if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  return { ok: true, courseName: found.entry.name, fingerprint: facilitatorAddedFingerprint() };
}

/** Records the test after it went, asking again who may, whether the term takes writes, and whether the words are still the ones sent. */
export async function recordFacilitatorTest(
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
    if (facilitatorAddedFingerprint() !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED };
    tx.update(found.settingsRef, {
      [`emailTests.${FACILITATOR_TEST_KIND}`]: { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to: "me" },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
