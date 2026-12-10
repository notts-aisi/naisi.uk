import "server-only";
import { FieldValue, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeUser } from "@/lib/firestore/users";
import { aboutYouFromAccount } from "../applicant/account";
import type { IntakeEntry } from "./model";

/**
 * A PLACE ON A PER-COURSE TERM APPROVES AN ACCOUNT THAT IS STILL WAITING.
 *
 * A person can apply before their join request has been looked at. If a
 * course then gives them a place, there is nothing left to look at: the people
 * who decide that course have just said yes to them. So a place SENT on an
 * intake (an accept), and an invitation ACCEPTED, approve the account. This is
 * the per-course term's own way to do what Autumn's form does beside it
 * (`../accounts/approve.ts`, which is unchanged and answers to an admin alone).
 *
 * ## The same change the Approvals tab makes, recorded where Autumn records it
 *
 * On `users/{uid}`: `role` becomes `member`, `approvedAt` is the server's clock,
 * `approvedBy` is the uid it was approved in the name of, and `rejectedAt` and
 * `rejectedBy` are removed. Nothing else on the account is touched, and nothing
 * is emailed from here.
 *
 * ## One difference from Autumn, decided by the owner
 *
 * On a per-course term the approval may be in the name of the COURSE'S LEAD
 * when the lead sent the place. Autumn's form allows only an admin's name, and
 * keeps allowing only that.
 *
 * ## It cannot do twice, and it cannot do harm
 *
 * It runs INSIDE the transaction that writes the place (or the reply), and
 * reads the account in that transaction, so the account's own role is the
 * marker that makes a retry safe: only `pending` becomes `member`. A member, a
 * committee member, an admin and a refused account are each left exactly as
 * they are, so it can never demote anybody, never undo a refusal, and a second
 * call finds nothing waiting.
 */

/** The account's own record, read in the transaction that will approve it (a read: do it before the first write). */
export function readAccountToApprove(tx: Transaction, accountRef: DocumentReference): Promise<DocumentSnapshot> {
  return tx.get(accountRef);
}

/** Whether this stored account is waiting to be approved: its role is exactly `pending`. Anything else is left alone. */
export function isWaiting(account: DocumentSnapshot): boolean {
  return account.exists && (account.data() ?? {}).role === "pending";
}

/** Whether this stored account has been turned down in Approvals, or is gone: nothing of its is let into review. */
export function accountIsRefused(account: DocumentSnapshot): boolean {
  return !account.exists || (account.data() ?? {}).role === "rejected";
}

/** Whether this stored account is an admin's NOW, from the record a transaction read and not from a session made before it. */
export function isAdminNow(account: DocumentSnapshot): boolean {
  return account.exists && (account.data() ?? {}).role === "admin";
}

/**
 * Approve a waiting account whose university email is CONFIRMED, in the name of `approvedByUid`, inside `tx`. Writes nothing
 * and answers `left` for an account that is not waiting and `unconfirmed` for one that is waiting with its address not
 * confirmed. The caller has already asked that `approvedByUid` may approve (a decider of the intake,
 * read in this transaction, or an inviter {@link inviterStillMay} says still may).
 */
export function approveWaiting(tx: Transaction, account: DocumentSnapshot, approvedByUid: string): "approved" | "left" | "unconfirmed" {
  if (!isWaiting(account)) return "left";
  // The emailed link is the only check that a waiting account's owner is at the university, and the combined form's rule
  // relies on it having happened before there is a place. A place does not stand in for it: the account stays waiting
  // (the place is sent, the invitation accepted, exactly as before) and is approved from Approvals once it is confirmed.
  if (!aboutYouFromAccount(account.data()).universityEmailVerified) return "unconfirmed";
  tx.update(account.ref, {
    role: "member",
    approvedAt: FieldValue.serverTimestamp(),
    approvedBy: approvedByUid,
    rejectedAt: FieldValue.delete(),
    rejectedBy: FieldValue.delete(),
  });
  return "approved";
}

/**
 * Whether the person who sent an invitation may still stand behind an approval, from their own account as the
 * transaction read it: an admin now, or this intake's lead with the standing the lead's appointment needs. Somebody who
 * has been taken off the course, or has lost their standing, approves nobody.
 */
export function inviterStillMay(inviter: DocumentSnapshot, entry: Pick<IntakeEntry, "leadUid">): boolean {
  if (!inviter.exists) return false;
  const data = (inviter.data() ?? {}) as Record<string, unknown>;
  const user = normalizeUser(inviter.id, data);
  if (user.role === "admin") return true;
  const asSession = { uid: inviter.id, role: user.role, suRecognised: user.suRecognised === true } as unknown as SessionUser;
  return isNamedWithStanding(asSession, "admissionRounds.leadUid", entry.leadUid);
}
