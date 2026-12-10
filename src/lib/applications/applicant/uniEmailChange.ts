import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { findVerifiedUniEmailOwner } from "@/lib/firestore/uniEmailOwnership";
import { validateUniversityEmail } from "@/lib/firestore/users";
import { aboutYouFromAccount } from "./account";
import {
  UNI_EMAIL_ALREADY_CONFIRMED,
  UNI_EMAIL_CHANGE_ON_PROFILE,
  UNI_EMAIL_JOIN_FIRST,
  UNI_EMAIL_LOCKED,
} from "./uniEmailWords";

/**
 * A WAITING ACCOUNT ADDS OR CORRECTS ITS UNIVERSITY ADDRESS, from "Confirm it now" on a kept-back application.
 *
 * The profile page is behind approval, so an account that is still waiting had nowhere to give an address, or to
 * correct one it mistyped. This writes the address to `users/{uid}` the way the profile form does, UNCONFIRMED, and
 * holds it to every rule that form's own path holds an address to:
 *
 *  - the same validator (`validateUniversityEmail`), on the server;
 *  - one university address per account across the site (`findVerifiedUniEmailOwner`, the lookup the confirmation
 *    itself uses), answered in the confirmation's own sentence, which never says whose the address is;
 *  - the lock after a bounce (`profile.universityEmailLockUntil`), and the same hand-off to it when the address
 *    that bounced is replaced: `universityEmailWasSuppressed` is cleared and a lock of a day is set;
 *  - a changed address drops any confirmation stamp, as the profile form does (`profile.uniEmailVerifiedAt`).
 *
 * The profile form writes from the browser under the security rules. This writes through the server, the rules
 * unchanged and not bypassed in spirit: it makes the same change, with the same checks, from the Admin SDK.
 *
 * WHO MAY: an account that is still waiting AND whose address is not confirmed, read from the account's own record
 * in the transaction that writes. An approved account changes its address where it always has; an address that is
 * confirmed is never changed or cleared from here.
 *
 * It sends nothing: the route sends the confirmation through the site's one send route once this has stored the
 * address.
 */

/** The lock after a bounce lasts a day, as the profile form sets it. */
export const UNI_EMAIL_LOCK_MS = 24 * 60 * 60 * 1000;

export type UniEmailChange =
  | { ok: true; address: string; changed: boolean; preferredName: string }
  | { ok: false; status: 400 | 403 | 409; error: string };

const refuse = (status: 400 | 403 | 409, error: string): UniEmailChange => ({ ok: false, status, error });

function dateOf(value: unknown): Date | null {
  if (value instanceof Date) return value;
  const toDate = (value as { toDate?: unknown } | null)?.toDate;
  return typeof toDate === "function" ? ((toDate as () => Date).call(value) ?? null) : null;
}

export async function setWaitingAccountUniversityEmail(db: Firestore, uid: string, typed: string, now: Date = new Date()): Promise<UniEmailChange> {
  const address = typed.trim();
  const invalid = validateUniversityEmail(address);
  if (invalid) return refuse(400, invalid);

  // Another account holds it? A lookup over the accounts, as the confirmation's own is; asked again at the link. It is NOT
  // said: the answer is the same whether the address is free or taken (an oracle for "has a confirmed account" would
  // be a new disclosure), nothing is stored for a taken one, and the send route tells only the inbox's owner (its "you
  // already have an account" email). Every other check below runs the same for both.
  const taken = (await findVerifiedUniEmailOwner(db, address, uid)) !== null;

  const ref = db.collection("users").doc(uid);
  return db.runTransaction(async (tx): Promise<UniEmailChange> => {
    const snap = await tx.get(ref);
    if (!snap.exists) return refuse(409, UNI_EMAIL_JOIN_FIRST);
    const data = (snap.data() ?? {}) as Record<string, unknown>;
    const profile = data.profile && typeof data.profile === "object" && !Array.isArray(data.profile) ? (data.profile as Record<string, unknown>) : null;
    if (!profile) return refuse(409, UNI_EMAIL_JOIN_FIRST);
    // Fail closed: only an account that is exactly waiting may use this. A rejected one cannot apply at all.
    if (data.role === "rejected") return refuse(403, "This account cannot apply.");
    if (data.role !== "pending") return refuse(403, UNI_EMAIL_CHANGE_ON_PROFILE);
    const about = aboutYouFromAccount(data);
    if (about.universityEmailVerified) return refuse(409, UNI_EMAIL_ALREADY_CONFIRMED);

    const previous = typeof profile.universityEmail === "string" ? profile.universityEmail.trim() : "";
    const preferredName = about.preferredName || (typeof data.displayName === "string" ? data.displayName.trim() : "");
    const changed = address !== previous;
    if (!changed) return { ok: true, address, changed: false, preferredName };

    const lockUntil = dateOf(profile.universityEmailLockUntil);
    if (lockUntil && lockUntil > now) return refuse(409, UNI_EMAIL_LOCKED);

    const patch: Record<string, unknown> = {
      "profile.universityEmail": address,
      // Any change drops an old stamp: the new address has to be confirmed before it is trusted.
      "profile.uniEmailVerifiedAt": FieldValue.delete(),
    };
    if (profile.universityEmailWasSuppressed) {
      patch["profile.universityEmailLockUntil"] = new Date(now.getTime() + UNI_EMAIL_LOCK_MS);
      patch["profile.universityEmailWasSuppressed"] = FieldValue.delete();
    } else {
      patch["profile.universityEmailLockUntil"] = FieldValue.delete();
    }
    if (!taken) tx.update(ref, patch);
    return { ok: true, address, changed: !taken, preferredName };
  });
}
