import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { isId, own } from "@/lib/applications/keys";
import { INVITATION_SAMPLE, invitationEmail, reminderOf } from "@/lib/courses/facilitating/invitationWords";
import type { SessionUser } from "@/lib/firebase/session";
import { formRef } from "../../repo";
import { isDecider } from "../access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import { WORDS_MOVED_OUTCOME as WORDS_MOVED } from "../decide/model";
import { NO_INTAKE_TO_TEST, NO_SETTINGS_TO_TEST } from "../decide/outcomeRecord";
import type { IntakeSettingsDoc } from "../model";
import { normaliseIntakeSettings } from "../normalise";
import { readTerm } from "../view";
import { termRefusesWrites } from "../writable";

/**
 * THE TEST OF THE INVITATION TO FACILITATE, AND OF ITS REMINDER, ON RECORD:
 * the mechanism every email of an intake is tested by. The invitation may go
 * from an intake, and a reminder of one, only after somebody has sent
 * themselves it, as it is worded now, for THIS intake:
 * `intakeSettings.emailTests["facilitator-invitation"]` (`byUid`, `at`, and a
 * fingerprint of the words, drawn with fixed sample values). The fingerprint
 * takes the invitation AND its reminder, so the reminder's one added line is
 * covered by the same test, and the record stops counting the moment a
 * sentence of either changes.
 *
 * Who may send the test: an admin or the intake's lead (`isDecider`), as every
 * test of an intake's email. The record is written after the test was
 * delivered, in a transaction that asks again who may, whether the term takes
 * writes, and whether the words are still the ones it went with. The test
 * itself is sent by `src/lib/courses/facilitating/invitationEmail.ts`.
 */

export const INVITATION_TEST_KIND = "facilitator-invitation" as const;

/** What the invitation and its reminder say now, drawn with the fixed sample values. */
export function invitationFingerprint(): string {
  const email = invitationEmail(INVITATION_SAMPLE);
  return createHash("sha256")
    .update(JSON.stringify([INVITATION_TEST_KIND, email, reminderOf(email, INVITATION_SAMPLE.replyBy)]), "utf8")
    .digest("hex");
}

/** Whether a test of the words as they are now is on record for this intake's settings. */
export function invitationTestIsCurrent(settings: Pick<IntakeSettingsDoc, "emailTests">): boolean {
  const test = settings.emailTests[INVITATION_TEST_KIND];
  return Boolean(test && test.wording === invitationFingerprint());
}

/** Whether somebody has tested the invitation as it is worded now, for this intake: its settings, read by id. */
export async function invitationTested(db: Firestore, termId: string, intakeId: string): Promise<boolean> {
  if (!isId(termId) || !isIdPart(intakeId)) return false;
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  return snap.exists && invitationTestIsCurrent(normaliseIntakeSettings(snap.id, snap.data()));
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

export type PreparedInvitationTest =
  | { ok: false; status: 404 | 409; error: string }
  | { ok: true; courseName: string; week1: string | null; runId: string | null; fingerprint: string };

/** Who may send the test (an admin or the intake's lead), and the course it is drawn for. */
export async function prepareInvitationTest(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<PreparedInvitationTest> {
  const found = await readIntake(db, null, termId, intakeId);
  if (!found || !isDecider(user, accessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  return { ok: true, courseName: found.entry.name, week1: found.entry.week1, runId: found.entry.runId, fingerprint: invitationFingerprint() };
}

/** Records the test after it went, asking again who may, whether the term takes writes, and whether the words are still the ones sent. */
export async function recordInvitationTest(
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
    if (invitationFingerprint() !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED };
    tx.update(found.settingsRef, {
      [`emailTests.${INVITATION_TEST_KIND}`]: { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to: "me" },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
