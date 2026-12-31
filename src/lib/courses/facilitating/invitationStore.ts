import "server-only";
import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import {
  FACILITATING_COLLECTION,
  INVITATION_KIND,
  normaliseInvitation,
  reminderBlock,
  type FacilitatorInvitation,
  type InvitationAnswer,
  type InvitationDelivery,
  type SentInvitationEmail,
} from "./invitation";

/**
 * THE ONE STORE OF AN INVITATION TO FACILITATE (`./invitation.ts` says what
 * one is). Nothing else in the tree writes a document with
 * `kind: "invitation"` in `courseFacilitating`.
 *
 *  - `readInvitation`: one invitation by its id (the address in the email).
 *  - `readInvitationsOfRun`: THE STAFF READER, every invitation on a run,
 *    answers included, by ONE equality on `runId` (no declared index), the
 *    other kinds of the collection dropped in memory. Its callers answer only
 *    an admin and the intake's lead (`tests/facilitator-invitation.test.mjs`
 *    lists every file that reads an invitation's answers).
 *  - `createInvitationIn`: creates one inside the caller's transaction, which
 *    has read every invitation of the run (`invitationsOfRunIn`) and refused
 *    somebody already waiting on one, so two presses at once make one.
 *  - `settleDelivery`: what became of its email.
 *  - `claimReminder` and `releaseReminder`: a reminder, counted before it goes
 *    and taken back when it did not go, the house way (claim, send, settle).
 *  - `recordAnswerIn`: the person's answer, in the caller's transaction.
 */

export function invitationRef(db: Firestore, inviteId: string): DocumentReference {
  return db.collection(FACILITATING_COLLECTION).doc(inviteId);
}

/** A fresh document, at an id the database makes. */
export function newInvitationRef(db: Firestore): DocumentReference {
  return db.collection(FACILITATING_COLLECTION).doc();
}

/** One invitation by its id, or null for anything that is not one. */
export async function readInvitation(db: Firestore, inviteId: string): Promise<FacilitatorInvitation | null> {
  if (!isAddressableId(inviteId)) return null;
  const snap = await invitationRef(db, inviteId).get();
  return snap.exists ? normaliseInvitation(snap.id, snap.data()) : null;
}

function invitationsOf(docs: readonly { id: string; data: () => Record<string, unknown> | undefined }[], runId: string) {
  const out: FacilitatorInvitation[] = [];
  let documents = 0;
  for (const doc of docs) {
    const data = doc.data() ?? {};
    if (data.kind !== INVITATION_KIND) continue;
    documents += 1;
    const invitation = normaliseInvitation(doc.id, data);
    if (invitation && invitation.runId === runId) out.push(invitation);
  }
  return { invitations: out, documents };
}

/** THE STAFF READER: every invitation on a run, by one equality on `runId`. */
export async function readInvitationsOfRun(db: Firestore, runId: string): Promise<FacilitatorInvitation[]> {
  if (!isAddressableId(runId)) return [];
  const snap = await db.collection(FACILITATING_COLLECTION).where("runId", "==", runId).get();
  return invitationsOf(snap.docs, runId).invitations;
}

/** The same read inside a transaction, with how many invitation documents the run holds. */
export async function invitationsOfRunIn(tx: Transaction, db: Firestore, runId: string): Promise<{ invitations: FacilitatorInvitation[]; documents: number }> {
  const snap = await tx.get(db.collection(FACILITATING_COLLECTION).where("runId", "==", runId));
  return invitationsOf(snap.docs, runId);
}

export type NewInvitation = {
  runId: string;
  termId: string;
  intakeId: string;
  uid: string;
  byUid: string;
  replyBy: string;
  line: string;
  email: SentInvitationEmail;
  toName: string;
  firstName: string;
  senderName: string;
};

/** Create the invitation in the caller's transaction, its email still to go (`delivery: "sending"`). */
export function createInvitationIn(tx: Transaction, ref: DocumentReference, input: NewInvitation, now: Date): void {
  tx.create(ref, {
    kind: INVITATION_KIND,
    runId: input.runId,
    termId: input.termId,
    intakeId: input.intakeId,
    uid: input.uid,
    byUid: input.byUid,
    at: now,
    replyBy: input.replyBy,
    line: input.line,
    answer: null,
    answeredAt: null,
    answers: { why: "" },
    remindedAt: null,
    reminders: 0,
    delivery: "sending",
    email: input.email,
    toName: input.toName,
    firstName: input.firstName,
    senderName: input.senderName,
  });
}

/** What became of the invitation's own email. */
export async function settleDelivery(db: Firestore, inviteId: string, delivery: Exclude<InvitationDelivery, "sending">): Promise<void> {
  await invitationRef(db, inviteId).update({ delivery });
}

export type ReminderClaim =
  | { ok: true; invitation: FacilitatorInvitation; previous: { at: Date | null; reminders: number } }
  | { ok: false; invitation: FacilitatorInvitation | null; block: ReturnType<typeof reminderBlock> | "missing" };

/**
 * Claim a reminder, before it goes: in one transaction the invitation is read
 * again, refused while a reminder may not go (`reminderBlock`), and counted.
 * Two presses at once claim once: the second reads the first's claim.
 */
export async function claimReminder(db: Firestore, inviteId: string, runId: string, now: Date): Promise<ReminderClaim> {
  const ref = invitationRef(db, inviteId);
  return db.runTransaction(async (tx): Promise<ReminderClaim> => {
    const snap = await tx.get(ref);
    const invitation = snap.exists ? normaliseInvitation(snap.id, snap.data()) : null;
    if (!invitation || invitation.runId !== runId) return { ok: false, invitation: null, block: "missing" };
    const block = reminderBlock(invitation, now);
    if (block) return { ok: false, invitation, block };
    tx.update(ref, { remindedAt: now, reminders: invitation.reminders + 1 });
    return { ok: true, invitation, previous: { at: invitation.remindedAt, reminders: invitation.reminders } };
  });
}

/** Take a reminder back after an email that did not go: only while it is still this claim. */
export async function releaseReminder(db: Firestore, inviteId: string, claimedAt: Date, previous: { at: Date | null; reminders: number }): Promise<void> {
  const ref = invitationRef(db, inviteId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const invitation = snap.exists ? normaliseInvitation(snap.id, snap.data()) : null;
    if (!invitation || invitation.remindedAt?.getTime() !== claimedAt.getTime()) return;
    tx.update(ref, { remindedAt: previous.at, reminders: previous.reminders });
  });
}

/** The person's answer, in the caller's transaction: why is kept only with a yes. */
export function recordAnswerIn(tx: Transaction, ref: DocumentReference, answer: InvitationAnswer, why: string, now: Date): void {
  tx.update(ref, { answer, answeredAt: now, answers: { why: answer === "yes" ? why : "" } });
}
