import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { formRef } from "../../repo";
import { isDecider } from "../access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import type { IntakeSettingsDoc } from "../model";
import { normaliseIntakeSettings } from "../normalise";
import { readTerm } from "../view";
import { termRefusesWrites } from "../writable";
import type { TestTo } from "../testDestination";
import { WORDS_MOVED_OUTCOME } from "./model";
import { outcomeWordingFingerprint } from "./outcomeTest";
import type { OutcomeEmailKind } from "./words";

/**
 * SENDING ONE OF AN INTAKE'S OUTCOME EMAILS TO ITS DECIDER AS A TEST, and
 * recording that it went. The confirmation test's mechanism
 * (`../confirmationRecord.ts`) for the seven kinds a decision sends.
 *
 * `prepareOutcomeTest` reads the term and the intake and answers who may ask
 * (a decider: an admin or that intake's lead, never a reviewer, a lead of
 * another intake or a member), with the words the email carries now.
 * `recordOutcomeTest` runs after the email has gone, in a transaction that
 * asks again who may, and writes `emailTests.<kind>` (`byUid`, `at`, and the
 * fingerprint of the wording the email was SENT with, so a test overtaken by
 * an edit is refused instead of recorded against words nobody read).
 *
 * It sends to the caller's own address from their session, or, when they ask
 * for it by the word `shared`, to the society's shared inbox
 * (`../testDestination.ts`), and nowhere else.
 */

/** The one answer for no term, no intake and anybody who is not a decider of it. */
export const NO_INTAKE_TO_TEST = "Not found";
export const NO_SETTINGS_TO_TEST = "This course’s settings could not be read, so a test cannot be recorded.";

export type PreparedOutcome =
  | { ok: false; status: 404 | 409; error: string }
  | { ok: true; course: string; term: string; settings: IntakeSettingsDoc; fingerprint: string };

type Access = { termId: string; intakeId: string; leadUid: string | null; coLeadUids: readonly string[]; reviewerUids: readonly string[] };

async function read(db: Firestore, tx: Transaction | null, termId: string, intakeId: string) {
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

export async function prepareOutcomeTest(db: Firestore, user: SessionUser, termId: string, intakeId: string, kind: OutcomeEmailKind): Promise<PreparedOutcome> {
  const found = await read(db, null, termId, intakeId);
  if (!found) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  const access: Access = { termId, intakeId, leadUid: found.entry.leadUid, coLeadUids: found.entry.coLeadUids, reviewerUids: found.entry.reviewerUids };
  // ONE ANSWER for no term, no intake and a caller who does not decide on it, asked before anything else.
  if (!isDecider(user, access)) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  // Whether the term takes writes is asked BEFORE the test is sent: a record that cannot be written is not worth an email.
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  const settings = normaliseIntakeSettings(found.settingsSnap.id, found.settingsSnap.data());
  return { ok: true, course: found.entry.name, term: found.term.round.label, settings, fingerprint: outcomeWordingFingerprint(kind, settings) };
}

export type RecordedOutcome = { ok: true } | { ok: false; status: 404 | 409; error: string };

export async function recordOutcomeTest(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  kind: OutcomeEmailKind,
  sentWith: string,
  /** Where the test went, as the word it was asked for with. */
  to: TestTo = "me",
): Promise<RecordedOutcome> {
  return db.runTransaction(async (tx: Transaction): Promise<RecordedOutcome> => {
    const found = await read(db, tx, termId, intakeId);
    if (!found) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
    const access: Access = { termId, intakeId, leadUid: found.entry.leadUid, coLeadUids: found.entry.coLeadUids, reviewerUids: found.entry.reviewerUids };
    if (!isDecider(user, access)) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
    if (found.closed) return { ok: false, status: 409, error: found.closed };
    if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
    const settings = normaliseIntakeSettings(found.settingsSnap.id, found.settingsSnap.data());
    if (outcomeWordingFingerprint(kind, settings) !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED_OUTCOME };
    tx.update(found.settingsRef, {
      [`emailTests.${kind}`]: { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
