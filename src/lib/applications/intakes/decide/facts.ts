import "server-only";
import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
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
  termRef: DocumentReference;
  appRef: DocumentReference;
  decisionRef: DocumentReference;
  settingsRef: DocumentReference;
};

export async function readDecisionFacts(db: Firestore, tx: Transaction, termId: string, intakeId: string, uid: string): Promise<DecisionFacts | null> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(uid)) return null;
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const applicationId = intakeApplicationId(termId, intakeId, uid);
  const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(applicationId);
  const decisionRef = db.collection(INTAKE_DECISIONS_COLLECTION).doc(applicationId);
  const termSnap = await tx.get(termRef);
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
    termRef,
    appRef,
    decisionRef,
    settingsRef,
  };
}

/** The outcome of the last thing sent, or null when nothing has been. */
export function lastSentOutcome(decision: IntakeDecisionDoc | null): string | null {
  const last = decision && decision.sent.length > 0 ? decision.sent[decision.sent.length - 1] : null;
  return last ? (last.outcome ?? "unreadable") : null;
}

/**
 * What the decision says is waiting to be sent: the chosen outcome, when it is
 * not what was last sent. Null when nothing is chosen, when it is on hold, or
 * when it cannot be read.
 */
export function pendingOutcome(decision: IntakeDecisionDoc | null): string | null {
  if (!decision || decision.unreadable || decision.outcome === null || decision.hold) return null;
  if (decision.wasSent && decision.sent.length === 0) return null;
  return lastSentOutcome(decision) === decision.outcome ? null : decision.outcome;
}

/** A final outcome has gone: something other than an interview was the last thing sent, or the record cannot say. */
export function finalWasSent(decision: IntakeDecisionDoc | null): boolean {
  if (!decision || !decision.wasSent) return false;
  const last = lastSentOutcome(decision);
  return last === null || last !== "interview";
}

/** An interview was sent and nothing has followed it. */
export function interviewIsOpen(decision: IntakeDecisionDoc | null): boolean {
  return Boolean(decision && decision.wasSent && !decision.unreadable && lastSentOutcome(decision) === "interview");
}
