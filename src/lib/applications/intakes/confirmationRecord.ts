import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { own } from "../keys";
import { formRef } from "../repo";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "./collections";
import { isDecider } from "./access";
import { confirmationWordingFingerprint } from "./confirmationTest";
import { normaliseIntakeSettings } from "./normalise";
import type { TestTo } from "./testDestination";
import type { IntakeSettingsDoc } from "./model";
import { readTerm } from "./view";
import { termRefusesWrites } from "./writable";

/**
 * SENDING AN INTAKE'S CONFIRMATION EMAIL TO ITS DECIDER AS A TEST, and
 * recording that it went.
 *
 * `prepareConfirmationTest` reads the term and the intake and answers who may
 * ask (a decider: an admin or that intake's lead, never a reviewer, a lead of
 * another intake or a member), with the words the email carries now.
 * `recordConfirmationTest` runs after the email has gone, in a transaction
 * that asks again who may, and writes `emailTests.confirmation` (`byUid`,
 * `at`, and the fingerprint of the wording the email was SENT with, so a
 * test that was overtaken by an edit is refused instead of recorded against
 * words nobody read).
 *
 * It sends to the caller's own address from their session, or, when they ask
 * for it by the word `shared`, to the society's shared inbox
 * (`./testDestination.ts`), and nowhere else. The record says where it went, and
 * writes nothing else of the intake: no switch moves.
 */

export const ONLY_DECIDERS_TEST = "Only an admin or this course’s lead can send a test of the confirmation email.";
export const NO_INTAKE_TO_TEST = "There is no course on this term with that id.";
export const NO_SETTINGS_TO_TEST = "This course’s settings could not be read, so a test cannot be recorded.";
export const WORDS_MOVED = "The wording changed while the test was going. Send it again.";

export type Prepared =
  | { ok: false; status: 403 | 404 | 409; error: string }
  | { ok: true; course: string; term: string; settings: IntakeSettingsDoc; fingerprint: string };

type Access = { termId: string; intakeId: string; leadUid: string | null; coLeadUids: readonly string[]; reviewerUids: readonly string[] };

async function read(db: Firestore, tx: Transaction | null, termId: string, intakeId: string) {
  if (!isIdPart(intakeId)) return null;
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const [termSnap, settingsSnap] = tx
    ? await Promise.all([tx.get(termRef), tx.get(settingsRef)])
    : await Promise.all([termRef.get(), settingsRef.get()]);
  if (!termSnap.exists) return null;
  const term = readTerm(termSnap.id, termSnap.data());
  if (!term || term.kind !== "per-course") return null;
  const entry = own(term.term.programmes, intakeId);
  if (!entry) return null;
  // Whether the term takes writes, of the term this read saw: asked here so the transaction that records asks it too.
  return { term: term.term, entry, settingsRef, settingsSnap, closed: termRefusesWrites(termSnap.data()) };
}

export async function prepareConfirmationTest(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<Prepared> {
  const found = await read(db, null, termId, intakeId);
  if (!found) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  const access: Access = { termId, intakeId, leadUid: found.entry.leadUid, coLeadUids: found.entry.coLeadUids, reviewerUids: found.entry.reviewerUids };
  if (!isDecider(user, access)) return { ok: false, status: 403, error: ONLY_DECIDERS_TEST };
  // Before anything is sent: a term that takes no writes records nothing, so it is sent nothing either.
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  const settings = normaliseIntakeSettings(found.settingsSnap.id, found.settingsSnap.data());
  return { ok: true, course: found.entry.name, term: found.term.round.label, settings, fingerprint: confirmationWordingFingerprint(settings) };
}

export type Recorded = { ok: true } | { ok: false; status: 403 | 404 | 409; error: string };

export async function recordConfirmationTest(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  sentWith: string,
  /** Where the test went, as the word it was asked for with. */
  to: TestTo = "me",
): Promise<Recorded> {
  return db.runTransaction(async (tx: Transaction): Promise<Recorded> => {
    const found = await read(db, tx, termId, intakeId);
    if (!found) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
    const access: Access = { termId, intakeId, leadUid: found.entry.leadUid, coLeadUids: found.entry.coLeadUids, reviewerUids: found.entry.reviewerUids };
    if (!isDecider(user, access)) return { ok: false, status: 403, error: ONLY_DECIDERS_TEST };
    if (found.closed) return { ok: false, status: 409, error: found.closed };
    if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
    const settings = normaliseIntakeSettings(found.settingsSnap.id, found.settingsSnap.data());
    if (confirmationWordingFingerprint(settings) !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED };
    tx.update(found.settingsRef, {
      "emailTests.confirmation": { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
