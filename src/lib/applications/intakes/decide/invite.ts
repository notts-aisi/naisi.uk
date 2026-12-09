import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeUser } from "@/lib/firestore/users";
import { canDecide } from "../access";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeSettings } from "../normalise";
import type { IntakeEntry, IntakeSettingsDoc } from "../model";
import { formRef } from "../../repo";
import { termRefusesWrites } from "../writable";
import { readDecisionFacts } from "./facts";
import { NOT_FOUND_ERROR, testFirst } from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import type { SentDecision } from "./sendOne";
import type { Done, Refusal } from "./store";
import { OUTCOME_KIND_LABEL } from "./words";

/**
 * INVITING SOMEBODY TO AN INVITATION-ONLY INTAKE: a decider's act (an admin,
 * or this intake's lead, never on their own account). The invitation is that
 * person's OWN application record at the intake, `via: "invitation"`, carrying
 * a `result` of `invitation`, so their Home and their application's page can
 * show it without reading anything staff-only. Only a decider's send creates
 * one: the person never does, and nobody applies to such an intake.
 *
 * ONE TRANSACTION asks again who may, whether the term takes writes, that the
 * intake is invitation-only, that the person has no record at it, that their
 * account may be invited (an approved member, committee or admin with an
 * address), and that the Invitation email has been tested for this intake.
 * The email goes after the commit, once, behind a claimed marker on the
 * record. Accepting or declining is the applicant's package's.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

export const NOT_BY_INVITATION = "This course takes applications by its form, so there is nobody to invite.";
export const ALREADY_THERE = "That person already has a record at this course.";
export const CANNOT_BE_INVITED = "That person cannot be invited.";

/** What an invitation is made of, read: the person's account, the record it will create and the intake's settings. */
export type InvitationPlan = {
  appRef: DocumentReference;
  email: string;
  displayName: string;
  settings: IntakeSettingsDoc;
  courseId: string | null;
};

/**
 * Read what an invitation to `entry` of this term needs, in the caller's
 * transaction, and refuse what cannot be: the intake takes no invitation (it
 * takes applications by its form), the person has a record there already, the
 * person's account may not be invited, or the Invitation email has not been
 * tested for THAT intake as it is worded now. The caller has asked who may.
 * Call BEFORE any write of the transaction.
 */
export async function planInvitation(
  db: Firestore,
  tx: Transaction,
  termId: string,
  intakeId: string,
  entry: IntakeEntry,
  uid: string,
): Promise<{ ok: true; plan: InvitationPlan } | Refusal> {
  if (entry.joinMode !== "invitation") return refuse(409, NOT_BY_INVITATION);
  const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid));
  const [appSnap, accountSnap, settingsSnap] = await Promise.all([
    tx.get(appRef),
    tx.get(db.collection("users").doc(uid)),
    tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
  ]);
  if (appSnap.exists) return refuse(409, ALREADY_THERE);
  const account = accountSnap.exists ? normalizeUser(accountSnap.id, accountSnap.data() ?? {}) : null;
  if (!account || !["member", "committee", "admin"].includes(account.role) || !account.email) return refuse(409, CANNOT_BE_INVITED);
  const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
  if (!settings || !outcomeTestIsCurrent("invitation", settings)) return refuse(409, testFirst(OUTCOME_KIND_LABEL.invitation));
  return { ok: true, plan: { appRef, email: account.email, displayName: account.displayName ?? "", settings, courseId: entry.courseId } };
}

/** Write the invitation a plan said could be made: the person's own record at the intake, with the invitation on it. */
export function applyInvitation(tx: Transaction, plan: InvitationPlan, input: { termId: string; intakeId: string; uid: string; actorUid: string; now: Date }) {
  tx.create(plan.appRef, {
    termId: input.termId,
    intakeId: input.intakeId,
    courseId: plan.courseId,
    uid: input.uid,
    email: plan.email,
    displayName: plan.displayName,
    via: "invitation",
    stage: "started",
    answers: {},
    sharedSnapshot: null,
    sentAt: null,
    afterDeadline: false,
    invitedByUid: input.actorUid,
    result: { outcome: "invitation", sentAt: input.now, message: "", bookingLink: null, suggestedIntake: null },
    reply: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function inviteToIntake(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date = new Date(),
): Promise<Done<SentDecision> | Refusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  return db.runTransaction(async (tx): Promise<Done<SentDecision> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const planned = await planInvitation(db, tx, termId, intakeId, facts.entry, uid);
    if (!planned.ok) return planned;
    applyInvitation(tx, planned.plan, { termId, intakeId, uid, actorUid: actor.uid, now });
    return {
      ok: true,
      value: {
        outcome: null,
        kind: "invitation",
        secondPlace: false,
        to: planned.plan.email,
        course: facts.entry.name,
        term: facts.term.round.label,
        message: "",
        bookingLink: "",
        otherCourse: "",
        wording: planned.plan.settings.outcomeWording.invitation ?? null,
        marker: "invitationEmail",
        markerOn: "application",
        handedOver: false,
      },
    };
  });
}
