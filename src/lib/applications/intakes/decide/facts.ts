import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import { isId, own } from "../../keys";
import { isApplicationForm, isPerCourseTerm } from "../../normalise";
import { formRef } from "../../repo";
import { normaliseIntakeApplication } from "../apply/normalise";
import type { IntakeApplicationDoc } from "../apply/model";
import {
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  intakeApplicationId,
  intakeSettingsId,
  isIdPart,
} from "../collections";
import type { IntakeEntry, IntakeSettingsDoc, PerCourseTerm } from "../model";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "../normalise";
import { normaliseIntakeDecision, type IntakeDecisionDoc } from "../review/decision";
import { accessOfIntake } from "../review/world";
import { INTAKE_DECISIONS_COLLECTION } from "../staffCollections";

/**
 * WHAT A WRITER OF A DECISION READS, once, in its own transaction: the term
 * and the intake's entry on it, the intake's settings, one person's
 * application and the decision on it. A read, never a judgment: whoever calls
 * this asks the shared predicates (`../access.ts`) of what it returns, in the
 * same transaction, before it writes anything.
 *
 * STAFF ONLY: it names the decisions collection.
 */

export type DecisionFacts = {
  stored: unknown;
  term: PerCourseTerm;
  entry: IntakeEntry;
  access: ReturnType<typeof accessOfIntake>;
  settings: IntakeSettingsDoc | null;
  app: IntakeApplicationDoc | null;
  decision: IntakeDecisionDoc | null;
  /** The decision document as stored, for the few things its reader does not carry (an email's marker, a second place's flag). */
  decisionRaw: Record<string, unknown>;
  termRef: DocumentReference;
  appRef: DocumentReference;
  decisionRef: DocumentReference;
  settingsRef: DocumentReference;
};

/**
 * `termSnap` is the term, read by the CALLER through its own transaction as
 * the first read, so that the caller's own code shows the term was read
 * before it asks whether the term takes writes.
 */
export async function readDecisionFacts(
  db: Firestore,
  tx: Transaction,
  termSnap: DocumentSnapshot,
  termId: string,
  intakeId: string,
  uid: string,
): Promise<DecisionFacts | null> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(uid)) return null;
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const applicationId = intakeApplicationId(termId, intakeId, uid);
  const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(applicationId);
  const decisionRef = db.collection(INTAKE_DECISIONS_COLLECTION).doc(applicationId);
  if (!termSnap.exists) return null;
  const stored = termSnap.data();
  if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;
  const term = normalisePerCourseTerm(termSnap.id, stored);
  const entry = own(term.programmes, intakeId);
  if (!entry) return null;
  const [settingsSnap, appSnap, decisionSnap] = await Promise.all([tx.get(settingsRef), tx.get(appRef), tx.get(decisionRef)]);
  return {
    stored,
    term,
    entry,
    access: accessOfIntake(termId, intakeId, entry),
    settings: settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null,
    app: appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null,
    decision: decisionSnap.exists ? normaliseIntakeDecision(decisionSnap.id, decisionSnap.data()) : null,
    decisionRaw: decisionSnap.exists && decisionSnap.data() && typeof decisionSnap.data() === "object" ? (decisionSnap.data() as Record<string, unknown>) : {},
    termRef,
    appRef,
    decisionRef,
    settingsRef,
  };
}

export { finalWasSent, interviewIsOpen, lastSentOutcome, openAfterSend, pendingOutcome, waitingListIsOpen, withdrawalIsOpen } from "./state";
