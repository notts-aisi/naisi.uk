import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { isReviewable } from "../apply/model";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { QUESTION_SETS_SUBCOLLECTION } from "../../model";
import { isApplicationForm, isPerCourseTerm } from "../../normalise";
import { formRef } from "../../repo";
import { canWriteOwnReview } from "../access";
import { normaliseIntakeApplication } from "../apply/normalise";
import {
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  intakeApplicationId,
  intakeReviewId,
  intakeSettingsId,
  isIdPart,
} from "../collections";
import { formSetsInOrder, normaliseFormSet } from "../formNormalise";
import type { FormSet } from "../formModel";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "../normalise";
import { INTAKE_DECISIONS_COLLECTION, INTAKE_REVIEWS_COLLECTION } from "../staffCollections";
import { termRefusesWrites } from "../writable";
import { reviewsLocked } from "../decide/state";
import { normaliseIntakeDecision } from "./decision";
import { COULD_NOT_SAVE_REVIEW, DECISION_SENT_REVIEW, NEEDS_A_LEAN, NOT_FOUND_ERROR, type IntakeReviewDoc, type ReviewInput } from "./model";
import { normaliseIntakeReview } from "./normalise";
import { reviewKeys, reviewSections } from "./shape";
import { accessOfIntake } from "./world";

/**
 * WRITING ONE REVIEW. A reviewer writes only their own, and only while no
 * FINAL decision on the application has been sent: the waiting list and an
 * interview leave it open (`reviewsLocked`, `../decide/state.ts`).
 *
 * ONE TRANSACTION, EVERYTHING ASKED INSIDE IT, from what it read: whether
 * the term takes writes, who the caller is on the intake (the term's own
 * entry, so a reviewer taken off a moment ago meets the refusal), whether
 * they may read THIS application (a batch, the mode, their own application),
 * whether it is sent, and whether a final decision on it has been sent. A
 * decision that cannot be read counts as final.
 *
 * STAFF ONLY, and one of the two files that name the reviews and decisions.
 * Nothing is emailed and nothing is written to the applicant's own records.
 */

export type Refusal = { ok: false; status: 400 | 403 | 404 | 409; error: string };
export type Done<T> = { ok: true; value: T };

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

export const KEYS_NOT_HERE = "That review does not match this application’s questions. Reload the page and try again.";

export async function saveMyReview(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  applicantUid: string,
  input: ReviewInput,
): Promise<Done<{ submitted: boolean }> | Refusal> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(applicantUid) || !isIdPart(actor.uid)) return refuse(404, NOT_FOUND_ERROR);
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const applicationId = intakeApplicationId(termId, intakeId, applicantUid);
  const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(applicationId);
  const reviewRef = db.collection(INTAKE_REVIEWS_COLLECTION).doc(intakeReviewId(applicationId, actor.uid));
  const decisionRef = db.collection(INTAKE_DECISIONS_COLLECTION).doc(applicationId);

  return db.runTransaction(async (tx): Promise<Done<{ submitted: boolean }> | Refusal> => {
    const termSnap = await tx.get(termRef);
    if (!termSnap.exists) return refuse(404, NOT_FOUND_ERROR);
    const stored = termSnap.data();
    if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return refuse(404, NOT_FOUND_ERROR);
    const term = normalisePerCourseTerm(termSnap.id, stored);
    const entry = own(term.programmes, intakeId);
    if (!entry) return refuse(404, NOT_FOUND_ERROR);

    const [settingsSnap, appSnap, reviewSnap, decisionSnap, setsSnap] = await Promise.all([
      tx.get(settingsRef),
      tx.get(appRef),
      tx.get(reviewRef),
      tx.get(decisionRef),
      tx.get(termRef.collection(QUESTION_SETS_SUBCOLLECTION)),
    ]);
    const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
    // WHO MAY, from the term and settings THIS transaction read: the caller is
    // the reviewer the review is for, may read this application, and it is
    // not their own.
    const access = accessOfIntake(termId, intakeId, entry);
    if (!canWriteOwnReview(actor, access, settings, { termId, intakeId, uid: applicantUid }, actor.uid)) {
      return refuse(404, NOT_FOUND_ERROR);
    }
    // Asked after who the caller is, so a stranger is never told what state a term is in.
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const application = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
    // Only a sent application is reviewed.
    if (!application || !isReviewable(application)) return refuse(404, NOT_FOUND_ERROR);
    if (decisionSnap.exists) {
      // A document at an id that is not an application's is read as nothing at all, and locks, as one that cannot be read does.
      const decision = normaliseIntakeDecision(decisionSnap.id, decisionSnap.data());
      if (!decision || reviewsLocked(decision)) return refuse(409, DECISION_SENT_REVIEW);
    }
    const sets: FormSet[] = [];
    for (const doc of setsSnap.docs) {
      const set = normaliseFormSet(doc.id, termId, doc.data());
      if (set) sets.push(set);
    }
    const keys = reviewKeys(reviewSections(formSetsInOrder(term.questionSetIds, sets), intakeId));
    const onlyHere = (given: Record<string, unknown>, allowed: Set<string>) => Object.keys(given).every((key) => allowed.has(key));
    if (!onlyHere(input.scores, keys.scores) || !onlyHere(input.notes, keys.notes) || !onlyHere(input.sectionNotes, keys.sections)) {
      return refuse(400, KEYS_NOT_HERE);
    }
    if (input.submit && input.lean === null) return refuse(400, NEEDS_A_LEAN);

    const existing: IntakeReviewDoc | null = reviewSnap.exists ? normaliseIntakeReview(reviewSnap.id, reviewSnap.data()) : null;
    const submittedAt = input.submit ? (existing?.submittedAt ?? FieldValue.serverTimestamp()) : (existing?.submittedAt ?? null);
    tx.set(reviewRef, {
      termId,
      intakeId,
      applicantUid,
      reviewerUid: actor.uid,
      scores: { ...input.scores },
      notes: Object.fromEntries(Object.entries(input.notes).filter(([, text]) => text.trim() !== "")),
      sectionNotes: Object.fromEntries(Object.entries(input.sectionNotes).filter(([, text]) => text.trim() !== "")),
      candidateNote: input.candidateNote,
      lean: input.lean,
      flag: input.flag,
      submittedAt,
      createdAt: existing?.createdAt ?? FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true, value: { submitted: submittedAt !== null } };
  });
}

/** One sentence for a save that threw. */
export const SAVE_FAILED = COULD_NOT_SAVE_REVIEW;
