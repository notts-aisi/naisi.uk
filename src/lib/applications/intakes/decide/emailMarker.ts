import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";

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

type Marker = { claimedAt?: unknown; doneAt?: unknown; outcome?: unknown; threwAt?: unknown };

/**
 * An email that went is marked `outcome: "went"` BEFORE its finish write, and one kept back is marked `"held"`: a
 * claim with either mark is never taken over and never counted as missed, whatever becomes of its finish write.
 */
export type SentOutcome = "went" | "held";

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

/**
 * Whether what the claim is FOR still stands, asked inside the claim's own transaction of the marker's document as
 * that transaction reads it (and of any other document it reads through `tx`, before the claim writes).
 */
export type StillStands = (tx: Transaction, data: Record<string, unknown>) => Promise<boolean>;

export type ClaimResult = "claimed" | "taken" | "changed";

/**
 * The claim, said in full: `claimed` for the one caller that may send, `taken` when the email has gone, is being
 * sent or is held, and `changed` when `stands` says what it is for no longer stands (a decision reversed since the
 * email was planned), in which case nothing is claimed and nothing may be sent.
 */
export async function claimEmailResult(
  db: Firestore,
  ref: DocumentReference,
  path: string,
  now: Date = new Date(),
  stands?: StillStands,
): Promise<ClaimResult> {
  return db.runTransaction(async (tx): Promise<ClaimResult> => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "taken";
    const marker = markerOf(snap.data(), path);
    if (marker?.doneAt || marker?.outcome === "went" || marker?.outcome === "held") return "taken";
    const claimedAt = timeOf(marker?.claimedAt);
    if (marker && claimedAt !== null && now.getTime() - claimedAt <= CLAIM_MS) return "taken";
    if (stands && !(await stands(tx, (snap.data() ?? {}) as Record<string, unknown>))) return "changed";
    tx.update(ref, { [`${path}.claimedAt`]: now });
    return "claimed";
  });
}

/** True for the one caller that may send the email. */
export async function claimEmail(db: Firestore, ref: DocumentReference, path: string, now: Date = new Date(), stands?: StillStands): Promise<boolean> {
  return (await claimEmailResult(db, ref, path, now, stands)) === "claimed";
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

/**
 * The mail call THREW: the mail service may have taken the email before its answer was lost, so nobody can say it did
 * not go. Let the claim go, so the same press can be made again, and mark the marker (`threwAt`), so whatever sends it
 * again treats it as an email that may have reached the person (`./resend.ts` sends it with the days it was sent with,
 * never today's). Never throws.
 */
export async function releaseEmailMayHaveGone(ref: DocumentReference, path: string): Promise<void> {
  try {
    await ref.update({ [`${path}.claimedAt`]: FieldValue.delete(), [`${path}.threwAt`]: FieldValue.serverTimestamp() });
  } catch (err) {
    console.error("[intake-decide] could not let an email's claim go", err);
  }
}

/** Whether a marker says its email may have reached the person: a claim never let go, or a mail call that threw. */
export function mayHaveGone(marker: Record<string, unknown> | null): boolean {
  if (!marker) return false;
  const set = (value: unknown) => value !== undefined && value !== null;
  return set(marker.claimedAt) || set(marker.threwAt);
}

/**
 * After an email went (or was kept back): say so, then finish. The mark is written first and each write is tried
 * twice on its own. If a write still fails the claim STAYS (it is never released after a good send, which would email
 * the person again), and `log` is told so the caller can name the account. Never throws.
 */
export async function finishAfterSend(ref: DocumentReference, path: string, outcome: SentOutcome, log: (err: unknown, attempt: number) => void): Promise<void> {
  for (const write of [
    () => ref.update({ [`${path}.outcome`]: outcome }),
    () => finishEmail(ref, path),
  ]) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await write();
        break;
      } catch (err) {
        log(err, attempt);
      }
    }
  }
}
