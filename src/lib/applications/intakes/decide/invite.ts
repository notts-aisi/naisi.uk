import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeUser } from "@/lib/firestore/users";
import { canDecide, roleOnIntake } from "../access";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeSettings } from "../normalise";
import { normaliseIntakeApplication } from "../apply/normalise";
import { storedReplySaysAnswered, storedResultSaysSent } from "../apply/outcome";
import type { IntakeEntry, IntakeSettingsDoc } from "../model";
import { isId } from "../../keys";
import { readRun, runRef, runStanding } from "../../handover/run";
import { formRef } from "../../repo";
import { termRefusesWrites } from "../writable";
import { readDecisionFacts } from "./facts";
import { OFFER_MOVES_DRAFT_TO, offerOpening } from "../offerOpening";
import { NEEDS_THE_MESSAGE, NOT_FOUND_ERROR, SECOND_PLACE_ADMIN_ONLY, testFirst } from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { holdsAPlace } from "./state";
import { alongsideOf, isSecondPlaceBeside } from "../heldAlongside";
import type { SentDecision } from "./sendOne";
import type { Done, Refusal } from "./store";
import { OUTCOME_KIND_LABEL } from "./words";
import { OFFERS_WAIT_FOR_CERTIFICATE_RULE } from "../certificateRuleWords";
import { offersWaitForCertificateRule } from "../offerHold";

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
 *
 * AN INVITATION IS AN OFFER, so it never starts the intake's run either: a
 * run that is still a draft (and stands, for the intake's course) is moved on
 * to Applications open in the same transaction, past the week id check every
 * exit from draft meets (`../offerOpening.ts`), so accepting it
 * never meets a draft. A run that does not stand is left alone, and the
 * acceptance says so in its own words, as before.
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
  /**
   * The person already holds a place on another intake of the term, so this invitation is a second place: an admin's
   * alone, with the admin's own message. The invitation then carries the admin's account id as its one mark.
   */
  secondPlace: boolean;
  /** The admin's own message, when it is a second place; "" otherwise. */
  message: string;
  /** A withdrawn invitation is there: the new one replaces it whole, so nothing of the old record (its mark above all) survives. */
  overwrite: boolean;
  /** The intake's run, when it is still a draft that this invitation moves on to Applications open; null otherwise. */
  opensRun: DocumentReference | null;
};

/**
 * Read what an invitation to `entry` of this term needs, in the caller's
 * transaction, and refuse what cannot be: the intake takes no invitation (it
 * takes applications by its form), the person has a record there already, the
 * person's account may not be invited, or the Invitation email has not been
 * tested for THAT intake as it is worded now. The caller has asked who may.
 * When the person already holds a place on another intake of the term, the
 * invitation is a second place: refused for anybody who is not an admin, and
 * an admin must give their own message (the email that goes is then the
 * second-place one, so that is the kind tested).
 * Call BEFORE any write of the transaction.
 */
export async function planInvitation(
  db: Firestore,
  tx: Transaction,
  termId: string,
  intakeId: string,
  entry: IntakeEntry,
  uid: string,
  caller: { isAdmin: boolean; message: string },
): Promise<{ ok: true; plan: InvitationPlan } | Refusal> {
  if (entry.joinMode !== "invitation") return refuse(409, NOT_BY_INVITATION);
  const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid));
  const [appSnap, accountSnap, settingsSnap, mine] = await Promise.all([
    tx.get(appRef),
    tx.get(db.collection("users").doc(uid)),
    tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
    tx.get(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", uid)),
  ]);
  // A WITHDRAWN invitation (a reversal cleared its result, and nobody answered it) is nobody's record: it is made again
  // from scratch. Anything else that is there, readable or not, is a record the person has.
  let withdrawn = false;
  if (appSnap.exists) {
    const raw = (appSnap.data() ?? {}) as Record<string, unknown>;
    const old = normaliseIntakeApplication(appSnap.id, raw);
    withdrawn = old !== null && old.via === "invitation" && !old.wasSent && !storedResultSaysSent(raw.result) && !storedReplySaysAnswered(raw.reply);
    if (!withdrawn) return refuse(409, ALREADY_THERE);
  }
  const account = accountSnap.exists ? normalizeUser(accountSnap.id, accountSnap.data() ?? {}) : null;
  if (!account || !["member", "committee", "admin"].includes(account.role) || !account.email) return refuse(409, CANNOT_BE_INVITED);
  const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
  let secondPlace = false;
  for (const doc of mine.docs) {
    const other = normaliseIntakeApplication(doc.id, doc.data());
    if (other && other.uid === uid && holdsAPlace(other) && isSecondPlaceBeside({ termId, intakeId }, other, alongsideOf(settings))) secondPlace = true;
  }
  const message = caller.message.trim();
  if (secondPlace) {
    if (!caller.isAdmin) return refuse(403, SECOND_PLACE_ADMIN_ONLY);
    if (!message) return refuse(400, NEEDS_THE_MESSAGE);
  }
  const kind = secondPlace ? "second-place" : "invitation";
  if (!settings || !outcomeTestIsCurrent(kind, settings)) return refuse(409, testFirst(OUTCOME_KIND_LABEL[kind]));
  // The intake's run, read here with the rest: a draft that stands is moved on by this offer, unless its week ids stop it.
  let opensRun: DocumentReference | null = null;
  if (entry.runId && isId(entry.runId)) {
    const ref = runRef(db, entry.runId);
    const snap = await tx.get(ref);
    const read = snap.exists ? readRun(snap.id, snap.data()) : null;
    if (read && runStanding(read, entry.courseId).ok) {
      const opening = offerOpening(read.run);
      if (opening.opens && opening.blocked) return refuse(409, opening.blocked);
      if (opening.opens) opensRun = ref;
    }
  }
  return {
    ok: true,
    plan: { appRef, email: account.email, displayName: account.displayName ?? "", settings, courseId: entry.courseId, secondPlace, message: secondPlace ? message : "", overwrite: withdrawn, opensRun },
  };
}

/** Write the invitation a plan said could be made: the person's own record at the intake, with the invitation on it. */
export function applyInvitation(tx: Transaction, plan: InvitationPlan, input: { termId: string; intakeId: string; uid: string; actorUid: string; now: Date }) {
  const record = {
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
    result: { outcome: "invitation", sentAt: input.now, message: plan.message, bookingLink: null, suggestedIntake: null },
    reply: null,
    ...(plan.secondPlace ? { secondPlaceByUid: input.actorUid } : {}),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  // A full overwrite (never a merge) over a withdrawn invitation, so nothing of the old record carries into the new one.
  if (plan.overwrite) tx.set(plan.appRef, record);
  else tx.create(plan.appRef, record);
  // An offer moves a draft run on, never further: the status the person lands in while applications stay open.
  if (plan.opensRun) tx.update(plan.opensRun, { status: OFFER_MOVES_DRAFT_TO, updatedAt: FieldValue.serverTimestamp() });
}

export async function inviteToIntake(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date = new Date(),
  input: { message: string } = { message: "" },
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
    // AN INVITATION IS HELD while offers are (`../offerHold.ts`): it is accepted on the person's own page, so it offers
    // a place. Asked of an intake that takes invitations, before the plan reads anything else or anything is written.
    if (facts.entry.joinMode === "invitation" && offersWaitForCertificateRule()) return refuse(409, OFFERS_WAIT_FOR_CERTIFICATE_RULE);
    const planned = await planInvitation(db, tx, termId, intakeId, facts.entry, uid, { isAdmin: roleOnIntake(actor, facts.access) === "admin", message: input.message });
    if (!planned.ok) return planned;
    applyInvitation(tx, planned.plan, { termId, intakeId, uid, actorUid: actor.uid, now });
    return {
      ok: true,
      value: {
        outcome: null,
        kind: planned.plan.secondPlace ? "second-place" : "invitation",
        secondPlace: planned.plan.secondPlace,
        to: planned.plan.email,
        course: facts.entry.name,
        term: facts.term.round.label,
        message: planned.plan.message,
        bookingLink: "",
        otherCourse: "",
        wording: planned.plan.settings.outcomeWording[planned.plan.secondPlace ? "second-place" : "invitation"] ?? null,
        marker: "invitationEmail",
        markerOn: "application",
        handedOver: false,
      },
    };
  });
}
