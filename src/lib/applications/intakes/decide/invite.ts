import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeUser } from "@/lib/firestore/users";
import { canDecide } from "../access";
import { isIdPart } from "../collections";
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
    if (facts.entry.joinMode !== "invitation") return refuse(409, NOT_BY_INVITATION);
    if (facts.app) return refuse(409, ALREADY_THERE);
    const accountSnap = await tx.get(db.collection("users").doc(uid));
    const account = accountSnap.exists ? normalizeUser(accountSnap.id, accountSnap.data() ?? {}) : null;
    if (!account || !["member", "committee", "admin"].includes(account.role) || !account.email) return refuse(409, CANNOT_BE_INVITED);
    if (!facts.settings || !outcomeTestIsCurrent("invitation", facts.settings)) return refuse(409, testFirst(OUTCOME_KIND_LABEL.invitation));

    tx.create(facts.appRef, {
      termId,
      intakeId,
      courseId: facts.entry.courseId,
      uid,
      email: account.email,
      displayName: account.displayName ?? "",
      via: "invitation",
      stage: "started",
      answers: {},
      sharedSnapshot: null,
      sentAt: null,
      afterDeadline: false,
      invitedByUid: actor.uid,
      result: { outcome: "invitation", sentAt: now, message: "", bookingLink: null, suggestedIntake: null },
      reply: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return {
      ok: true,
      value: {
        outcome: null,
        kind: "invitation",
        secondPlace: false,
        to: account.email,
        course: facts.entry.name,
        term: facts.term.round.label,
        message: "",
        bookingLink: "",
        otherCourse: "",
        wording: facts.settings.outcomeWording.invitation ?? null,
        marker: "invitationEmail",
        markerOn: "application",
        handedOver: false,
      },
    };
  });
}
