import "server-only";
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";

/**
 * THE CLAIMED MARKER THAT MAKES AN EMAIL GO ONCE.
 *
 * A send commits first and emails after. Between the two a request can be cut
 * off, a second press can arrive, and a retry can run, and none of them may
 * email a person twice or skip them silently. So before it sends, the code
 * CLAIMS a marker on the document the send wrote, in a transaction: the claim
 * succeeds for one caller only, and when the email has gone the marker is
 * finished. A marker that was claimed and never finished is taken over only
 * once it is older than any press can live (`CLAIM_MS`), which is what makes a
 * retry safe and a double press harmless.
 *
 * `path` is a field path with a dot (`emails.s0_1`), so each send of a
 * decision has its own marker and a reversal followed by a new send does not
 * find the old one done.
 */

export const CLAIM_MS = 5 * 60_000;

type Marker = { claimedAt?: unknown; doneAt?: unknown };

function markerOf(data: Record<string, unknown> | undefined, path: string): Marker | null {
  let at: unknown = data;
  for (const part of path.split(".")) {
    if (!at || typeof at !== "object") return null;
    at = (at as Record<string, unknown>)[part];
  }
  return at && typeof at === "object" ? (at as Marker) : null;
}

const timeOf = (v: unknown): number | null => {
  if (v instanceof Date) return v.getTime();
  const t = (v as { toDate?: () => Date } | null)?.toDate?.();
  return t ? t.getTime() : null;
};

/** True for the one caller that may send the email. */
export async function claimEmail(db: Firestore, ref: DocumentReference, path: string, now: Date = new Date()): Promise<boolean> {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    const marker = markerOf(snap.data(), path);
    if (marker?.doneAt) return false;
    const claimedAt = timeOf(marker?.claimedAt);
    if (marker && claimedAt !== null && now.getTime() - claimedAt <= CLAIM_MS) return false;
    tx.update(ref, { [`${path}.claimedAt`]: now });
    return true;
  });
}

/** The email went: finish the marker so nothing sends it again. */
export async function finishEmail(ref: DocumentReference, path: string): Promise<void> {
  await ref.update({ [`${path}.doneAt`]: FieldValue.serverTimestamp() });
}

/** The email did not go: let the claim go, so the same press can be made again, once, through the same claim. */
export async function releaseEmail(ref: DocumentReference, path: string): Promise<void> {
  try {
    await ref.update({ [`${path}.claimedAt`]: FieldValue.delete() });
  } catch (err) {
    console.error("[intake-decide] could not let an email's claim go", err);
  }
}
