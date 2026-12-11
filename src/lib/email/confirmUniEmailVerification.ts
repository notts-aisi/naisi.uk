import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { Timestamp } from "firebase-admin/firestore";
import { verifyToken } from "@/lib/signedTokens";
import { safeFunnelReturn } from "@/lib/authReturn";
import { findVerifiedUniEmailOwner } from "@/lib/firestore/uniEmailOwnership";

export type ConfirmUniEmailResult =
  | { ok: true; email: string; /** A path on this site the link carried, held to the funnel allowlist again here, or null. */ next: string | null }
  | { ok: false; error: string; status: number; /** The link was for an address that is no longer on the account: the landing page says so in its own words. */ stale?: true };

/** Said where "University email verified" would have been, for a link made for an address the account no longer holds. */
export const STALE_LINK = "This link was for an address that’s no longer on your account. Use the link in the newest email we sent.";
/** Said after the stale-link sentence on the landing page: a link sent before the profile was saved is for an address the account does not hold yet. */
export const STALE_LINK_PROFILE_HINT = "If you have just changed it on your profile, save your profile and open this link again.";

/**
 * Shared confirmation logic for the uni-email magic link. Called both by the
 * `/api/verify-email/confirm` route (client-side POST path, used by other
 * consumers) and directly from the `/verify-email/[tokenId]` server component
 * (no internal HTTP roundtrip).
 *
 * OWNERSHIP BINDING (`callerUid`). Confirming a uni-email link marks the
 * `authUid` recorded on the token as the verified owner of that address — it
 * stamps `users/{authUid}.profile.uniEmailVerifiedAt` and closes the address
 * against every other account (`findVerifiedUniEmailOwner`). The token binds to
 * the uid of the account that requested the link, not to whoever ends up
 * clicking. Uni-email verification is an attribute proof on an
 * ALREADY-SIGNED-IN account (unlike the login-email magic link, which mints a
 * session and is cross-device by design), so the confirming request must be
 * authenticated as `authUid`. `callerUid` is the uid the confirming request
 * resolves (`null` when signed out); a mismatch is refused before `verifiedAt`
 * is flipped or the user doc is stamped. Guard: tests/uni-email-ownership.test.mjs.
 */
export async function confirmUniEmailVerification(
  db: Firestore,
  signed: string | undefined | null,
  callerUid: string | null,
): Promise<ConfirmUniEmailResult> {
  if (!signed) {
    return { ok: false, error: "Missing token", status: 400 };
  }

  const payload = verifyToken(signed, "verify-uni-email");
  if (!payload || payload.s !== "verify-uni-email") {
    return { ok: false, error: "Invalid or expired link", status: 400 };
  }

  const ref = db.collection("emailVerifications").doc(payload.v);
  const snap = await ref.get();
  if (!snap.exists) {
    console.warn("[confirmUniEmail] Firestore doc missing", { tokenId: payload.v });
    return { ok: false, error: "Verification request not found", status: 404 };
  }

  const data = snap.data()!;
  const expiresAt = data.expiresAt as Timestamp | undefined;
  if (expiresAt && expiresAt.toMillis() <= Date.now()) {
    console.warn("[confirmUniEmail] Firestore doc expiresAt in past", {
      tokenId: payload.v,
      expiresAt: expiresAt.toDate().toISOString(),
      now: new Date().toISOString(),
    });
    return { ok: false, error: "Link has expired", status: 410 };
  }

  const authUid = data.authUid as string | undefined;

  // Ownership binding — see the function's docblock. The confirming caller must
  // be the account the token was minted for. Refused before any state change.
  if (!callerUid) {
    return {
      ok: false,
      error:
        "You need to be signed in as the account you started signing up with to verify this email. Open the link in that browser, or sign in first.",
      status: 401,
    };
  }
  if (!authUid || callerUid !== authUid) {
    return {
      ok: false,
      error:
        "This verification link is for a different account. Open it in the browser where you started signing up, or sign in with that account first.",
      status: 403,
    };
  }

  const verifiedEmail = (data.email as string | undefined)?.trim().toLowerCase() ?? "";

  // A link made for an address the account no longer holds (it was replaced, on the profile or from "Confirm it now"):
  // confirm NOTHING, and do not mark the token used, so the old click cannot later stand as proof of that address. An
  // account with no profile yet, or no address on it (the joining flow), is as it always was.
  if (verifiedEmail && authUid) {
    const userSnap = await db.collection("users").doc(authUid).get();
    const profile = userSnap.exists ? (userSnap.data()?.profile as Record<string, unknown> | undefined) : undefined;
    const current = typeof profile?.universityEmail === "string" ? profile.universityEmail.trim().toLowerCase() : "";
    if (current && current !== verifiedEmail) return { ok: false, error: STALE_LINK, status: 409, stale: true };
  }

  // A uni email belongs to at most one NAISI account. The send route
  // already branches duplicates to the "already registered" email, but
  // re-check here to catch the race where two people requested verification
  // of the same address before either confirmed. Reject the second click.
  // Excludes authUid so an idempotent re-click of an already-verified link
  // does not flag the caller's own row.
  if (verifiedEmail && authUid) {
    const owner = await findVerifiedUniEmailOwner(db, verifiedEmail, authUid);
    if (owner) {
      console.warn("[confirmUniEmail] uni email already verified elsewhere", {
        tokenId: payload.v,
        verifiedEmail,
        ownerUid: owner.uid,
      });
      return {
        ok: false,
        error:
          "This university email is already linked to another NAISI account. Sign in with that account, or email accounts@naisi.uk if you have lost access to it.",
        status: 409,
      };
    }
  }

  if (!data.verifiedAt) {
    const now = Timestamp.now();
    // The check that the account still holds this address and the stamp are ONE transaction: an address swapped in
    // between (on the profile, or from "Confirm it now") makes the transaction run again against the new address,
    // so it is never stamped on the strength of a link made for the old one.
    const gone = await db.runTransaction(async (tx): Promise<boolean> => {
      const userRef = authUid && verifiedEmail ? db.collection("users").doc(authUid) : null;
      const userSnap = userRef ? await tx.get(userRef) : null;
      let stamp = false;
      if (userRef && userSnap?.exists) {
        const profile = userSnap.data()?.profile as Record<string, unknown> | undefined;
        const currentUniEmail = (profile?.universityEmail as string | undefined)?.trim().toLowerCase() ?? "";
        // Only stamp if the user's current `profile.universityEmail` still matches the address that was just
        // verified: the old verification does not apply to a new address, and we would be falsely marking them
        // verified. An address that has been replaced is the stale link's case, and marks nothing used.
        if (currentUniEmail === verifiedEmail) stamp = true;
        else if (currentUniEmail) return true;
        else {
          console.log("[confirmUniEmail] user has no uni email on the account — skipping user-doc stamp", { authUid, verifiedEmail });
        }
      }
      tx.update(ref, { verifiedAt: now });
      if (stamp && userRef) tx.update(userRef, { "profile.uniEmailVerifiedAt": now });
      return false;
    });
    if (gone) return { ok: false, error: STALE_LINK, status: 409, stale: true };
  }

  console.log("[confirmUniEmail] verified", { tokenId: payload.v, email: data.email });
  return { ok: true, email: (data.email as string) ?? "", next: typeof payload.n === "string" ? safeFunnelReturn(payload.n) : null };
}
