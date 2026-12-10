import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { QUESTION_SETS_SUBCOLLECTION } from "../../model";
import { isApplicationForm, isPerCourseTerm } from "../../normalise";
import { formRef } from "../../repo";
import { canDecide, roleOnIntake } from "../access";
import { accountIsRefused, isAdminNow } from "../accountApproval";
import { KEPT_BACK_ACCOUNT_REFUSED, KEPT_BACK_ALREADY_THROUGH, KEPT_BACK_NO_LONGER_FITS, KEPT_BACK_ONLY_ADMINS, SETTINGS_UNREADABLE, TERM_UNREADABLE } from "../apply/model";
import { normaliseIntakeApplication } from "../apply/normalise";
import { applySections, sectionProblems, type Problem } from "../apply/progress";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { formSetsInOrder, lockStateOf, normaliseFormSet } from "../formNormalise";
import type { FormSet } from "../formModel";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "../normalise";
import { termRefusesWrites } from "../writable";
import { NOT_FOUND_ERROR } from "./model";
import { accessOfIntake } from "./world";

/**
 * LETTING ONE APPLICATION THROUGH FROM "SENT, WAITING FOR A CHECK". An admin's
 * alone. The application was sent by a waiting account whose university email
 * was absent or not confirmed, and has been kept out of review (`KeptBack`)
 * since. This is the only thing that ever clears the mark, and it cannot be
 * put back: from here on the application is an ordinary sent one.
 *
 * ONE TRANSACTION, EVERYTHING ASKED INSIDE IT from what it read: the caller's
 * role on the intake (the term's own entry), whether the term takes writes,
 * and whether the application is still kept back. It stamps the two question
 * locks a send would have stamped (the send did not, so somebody with a
 * throwaway account cannot freeze a form), refuses when the questions changed
 * in the meantime so that the stored answers no longer fit, and records who
 * did it and when, on the application, as `letThrough`.
 *
 * It returns what the one receipt email needs. The route sends that email once
 * the transaction has committed: the mark is cleared in this same transaction,
 * so a second press finds nothing kept back and is refused before any email.
 *
 * STAFF ONLY: nothing an applicant's request loads reaches this file.
 */

/** `noLongerFits` is on the refusal that says the questions changed, so the screen can offer the second step. */
export type Refusal = { ok: false; status: 403 | 404 | 409; error: string; noLongerFits?: true };
export type Done<T> = { ok: true; value: T };

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/** What the receipt email is made from, as a send hands it over. */
export type LetThrough = {
  to: string;
  course: string;
  term: string;
  wording: { subject: string; body: string } | null;
};

export async function letKeptBackThrough(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  applicantUid: string,
  now: Date,
  /**
   * The admin's second press, after being told the questions changed: let it through although some answers no longer
   * fit. The same transaction and checks as any let-through; it records that it was let through that way.
   */
  anyway = false,
): Promise<Done<LetThrough> | Refusal> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(applicantUid) || !isIdPart(actor.uid)) return refuse(404, NOT_FOUND_ERROR);
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, applicantUid));

  return db.runTransaction(async (tx): Promise<Done<LetThrough> | Refusal> => {
    const termSnap = await tx.get(termRef);
    if (!termSnap.exists) return refuse(404, NOT_FOUND_ERROR);
    const stored = termSnap.data();
    if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return refuse(404, NOT_FOUND_ERROR);
    const term = normalisePerCourseTerm(termSnap.id, stored);
    const entry = own(term.programmes, intakeId);
    if (!entry) return refuse(404, NOT_FOUND_ERROR);
    const users = db.collection("users");
    const [settingsSnap, appSnap, setsSnap, actorSnap, accountSnap] = await Promise.all([
      tx.get(settingsRef),
      tx.get(appRef),
      tx.get(termRef.collection(QUESTION_SETS_SUBCOLLECTION)),
      tx.get(users.doc(actor.uid)),
      tx.get(users.doc(applicantUid)),
    ]);

    // WHO MAY, from the entry THIS transaction read. A decider of the intake sees the row, so a lead is told what
    // this is; anybody else, and the applicant's own application, is "Not found".
    const access = accessOfIntake(termId, intakeId, entry);
    if (!canDecide(actor, access, { termId, intakeId, uid: applicantUid })) return refuse(404, NOT_FOUND_ERROR);
    if (roleOnIntake(actor, access) !== "admin") return refuse(403, KEPT_BACK_ONLY_ADMINS);
    // And an admin NOW, from the caller's own record as this transaction read it: a session made before a change of
    // role does not let anything through.
    if (!isAdminNow(actorSnap)) return refuse(403, KEPT_BACK_ONLY_ADMINS);
    // Asked after who the caller is, so a stranger is never told what state a term is in.
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);

    const application = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
    if (!application || application.stage !== "sent" || application.keptBack === null) return refuse(409, KEPT_BACK_ALREADY_THROUGH);
    // The account as it stands now: one turned down in Approvals (or deleted) since it sent is not put in front of reviewers.
    if (accountIsRefused(accountSnap)) return refuse(409, KEPT_BACK_ACCOUNT_REFUSED);

    // The locks, read as a send reads them: one that cannot be read refuses, and nothing is created.
    const intakeLock = settingsSnap.exists ? lockStateOf(settingsSnap.data(), "questionsLockedAt") : "unreadable";
    if (intakeLock === "unreadable") return refuse(409, SETTINGS_UNREADABLE);
    const termLock = lockStateOf(stored, "sharedLockedAt");
    if (termLock === "unreadable") return refuse(409, TERM_UNREADABLE);

    // The questions as they are stored NOW, against what was sent: if they changed so that an answer no longer fits,
    // it stays waiting, unless the admin presses again to let it through anyway (`anyway`), when it is let through as any other is
    // and the record says so (`letThrough.withAnswersThatDidNotFit`). Whoever reads it is shown what no longer fits, marked.
    const sets: FormSet[] = [];
    for (const doc of setsSnap.docs) {
      const set = normaliseFormSet(doc.id, termId, doc.data());
      if (set) sets.push(set);
    }
    const sections = applySections(formSetsInOrder(term.questionSetIds, sets), intakeId);
    const problems: Problem[] = [];
    const sentShared = application.sharedSnapshot?.answers ?? {};
    for (const set of sections.shared) problems.push(...sectionProblems(set, (id) => own(sentShared, id)));
    for (const set of [...sections.own, ...(sections.timeSet ? [sections.timeSet] : [])]) {
      problems.push(...sectionProblems(set, (id) => own(own(application.answers, set.id), id)));
    }
    if (problems.length > 0 && !anyway) return { ...refuse(409, KEPT_BACK_NO_LONGER_FITS), noLongerFits: true };

    tx.update(appRef, {
      keptBack: FieldValue.delete(),
      letThrough: { byUid: actor.uid, at: now, ...(problems.length > 0 ? { withAnswersThatDidNotFit: true } : {}) },
      updatedAt: FieldValue.serverTimestamp(),
    });
    // Letting it through stamps the locks, as the send would have.
    if (intakeLock === "open") {
      tx.update(settingsRef, { questionsLockedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
    if (termLock === "open") {
      tx.update(termRef, { sharedLockedAt: FieldValue.serverTimestamp() });
    }
    const settings = normaliseIntakeSettings(settingsSnap.id, settingsSnap.data());
    const wording = settings.outcomeWording.confirmation ?? null;
    return {
      ok: true,
      value: {
        to: application.email.trim(),
        course: entry.name,
        term: term.round.label,
        wording: wording ? { subject: wording.subject, body: wording.body } : null,
      },
    };
  });
}
