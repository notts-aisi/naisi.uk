import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { isId, own } from "@/lib/applications/keys";
import { DECISION_SAMPLE, TESTED_EMAIL, TESTED_EMAIL_KINDS, type TestedEmailKind } from "@/lib/courses/facilitating/decideWords";
import { intakeAccessOf } from "@/lib/courses/facilitating/intakeAccess";
import type { SessionUser } from "@/lib/firebase/session";
import { formRef } from "../../repo";
import { isDecider } from "../access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import type { IntakeEmailKind, IntakeSettingsDoc } from "../model";
import { normaliseIntakeSettings } from "../normalise";
import { readTerm } from "../view";
import { termRefusesWrites } from "../writable";
import { WORDS_MOVED_OUTCOME as WORDS_MOVED } from "./model";
import { NO_INTAKE_TO_TEST, NO_SETTINGS_TO_TEST } from "./outcomeRecord";

/**
 * THE TESTS OF THE EMAILS A DECISION ON AN APPLICATION TO FACILITATE SENDS,
 * AND OF PUTTING A CO-FACILITATOR BACK, ON RECORD: the mechanism every email
 * of an intake is tested by. An email may go from an intake only after
 * somebody has sent themselves it, as it is worded now, for THIS intake:
 * `intakeSettings.emailTests["facilitator-application-yes"]` ("You're
 * facilitating …"), `["facilitator-application-no"]` ("Your application to
 * facilitate …"), `["facilitator-application-co-facilitator"]` ("An offer
 * for …") and `["co-facilitator-put-back"]` ("Your part in …"), each
 * `byUid`, `at`, and a fingerprint of the words drawn with fixed sample
 * values, which stops counting the moment a sentence changes, because the
 * comparison is made here, where it is used.
 *
 * Who may send a test: an admin or the intake's lead (`isDecider`), the two
 * who decide, of the intake as `intakeAccessOf` says who leads it (the one
 * place the reader and the decision's writer ask too). The record is written after the test was delivered, in a
 * transaction that asks again who may, whether the term takes writes, and
 * whether the words are still the ones it went with. The test itself is sent
 * by `src/lib/courses/facilitating/applicationEmails.ts`.
 */

/** Each email's kind among an intake's tested emails. */
export const DECISION_TEST_KIND: Record<TestedEmailKind, IntakeEmailKind> = {
  yes: "facilitator-application-yes",
  no: "facilitator-application-no",
  "co-facilitator": "facilitator-application-co-facilitator",
  "put-back": "co-facilitator-put-back",
};

/** What the email says now, drawn with the fixed sample values. */
export function facilitatorDecisionFingerprint(kind: TestedEmailKind): string {
  const email = TESTED_EMAIL[kind](DECISION_SAMPLE);
  return createHash("sha256").update(JSON.stringify([DECISION_TEST_KIND[kind], email]), "utf8").digest("hex");
}

/** Whether a test of the email as it is worded now is on record for this intake's settings. */
export function facilitatorDecisionTestIsCurrent(settings: Pick<IntakeSettingsDoc, "emailTests">, kind: TestedEmailKind): boolean {
  const test = settings.emailTests[DECISION_TEST_KIND[kind]];
  return Boolean(test && test.wording === facilitatorDecisionFingerprint(kind));
}

/** Which of the emails somebody has tested as they are worded now, for this intake: its settings, read by id. */
export async function facilitatorDecisionsTested(db: Firestore, termId: string, intakeId: string): Promise<Record<TestedEmailKind, boolean>> {
  const none = Object.fromEntries(TESTED_EMAIL_KINDS.map((kind) => [kind, false])) as Record<TestedEmailKind, boolean>;
  if (!isId(termId) || !isIdPart(intakeId)) return none;
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  if (!snap.exists) return none;
  const settings = normaliseIntakeSettings(snap.id, snap.data());
  return Object.fromEntries(TESTED_EMAIL_KINDS.map((kind) => [kind, facilitatorDecisionTestIsCurrent(settings, kind)])) as Record<TestedEmailKind, boolean>;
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

export type PreparedDecisionTest = { ok: false; status: 404 | 409; error: string } | { ok: true; courseName: string; runId: string; fingerprint: string };

/** Who may send the test (an admin or the intake's lead), and the course it is drawn for. */
export async function prepareDecisionTest(db: Firestore, user: SessionUser, termId: string, intakeId: string, kind: TestedEmailKind): Promise<PreparedDecisionTest> {
  const found = await readIntake(db, null, termId, intakeId);
  if (!found || !isDecider(user, intakeAccessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
  if (found.closed) return { ok: false, status: 409, error: found.closed };
  if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
  return { ok: true, courseName: found.entry.name, runId: found.entry.runId ?? "", fingerprint: facilitatorDecisionFingerprint(kind) };
}

/** Records the test after it went, asking again who may, whether the term takes writes, and whether the words are still the ones sent. */
export async function recordDecisionTest(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  kind: TestedEmailKind,
  sentWith: string,
): Promise<{ ok: true } | { ok: false; status: 404 | 409; error: string }> {
  return db.runTransaction(async (tx: Transaction) => {
    const found = await readIntake(db, tx, termId, intakeId);
    if (!found || !isDecider(user, intakeAccessOf(termId, intakeId, found.entry))) return { ok: false, status: 404, error: NO_INTAKE_TO_TEST };
    if (found.closed) return { ok: false, status: 409, error: found.closed };
    if (!found.settingsSnap.exists) return { ok: false, status: 409, error: NO_SETTINGS_TO_TEST };
    if (facilitatorDecisionFingerprint(kind) !== sentWith) return { ok: false, status: 409, error: WORDS_MOVED };
    tx.update(found.settingsRef, {
      [`emailTests.${DECISION_TEST_KIND[kind]}`]: { byUid: user.uid, at: FieldValue.serverTimestamp(), wording: sentWith, to: "me" },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
}
