import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

/**
 * PUBLISH'S PRESS LOCK: the document a press of Publish holds while it works
 * (`courseNudges/publishing__<runId>`), how long a hold counts before another
 * press may take it, and taking and giving it. Its own file, importing
 * nothing of Publish, so that what has to know whether a Publish is under way
 * (the run's details on a programme's Settings, which refuse a new start date
 * while one is) can ask, and what has to keep a press out for a moment (a
 * place given by hand with its group's email, `src/lib/applications/intakes/byHand/`)
 * can hold it, without importing Publish and everything it sends.
 * `allocationPublish.ts` re-exports all of it.
 */

/** How long a press in progress holds the run before another may take it. */
export const PRESS_STALE_MS = 5 * 60_000;

export function pressLockId(runId: string): string {
  return `publishing__${runId}`;
}

/**
 * Whether a press holds the run now, from the lock's stored document as the
 * caller's own transaction read it (absent: none): held, and taken less than
 * `PRESS_STALE_MS` ago. A write that ends a seat or changes its group outside
 * a press, and is refused while one is under way, asks this in the
 * transaction that writes: a press that takes the lock after the read makes
 * that transaction run again, and then it is refused.
 */
export function pressIsUnderWay(lock: { claimedAtMs?: unknown } | undefined, nowMs: number = Date.now()): boolean {
  const since = lock?.claimedAtMs;
  return typeof since === "number" && nowMs - since < PRESS_STALE_MS;
}

export type PressLock = { ok: true; token: string } | { ok: false; since: Date | null };

/**
 * Take the run for one press. Refused while another press holds it, unless
 * that one started more than `PRESS_STALE_MS` ago: a request is long gone by
 * then, so its hold is left over from one that stopped.
 */
export async function takePressLock(db: Firestore, runId: string, byUid: string): Promise<PressLock> {
  const ref = db.collection("courseNudges").doc(pressLockId(runId));
  const token = randomUUID();
  return db.runTransaction<PressLock>(async (tx) => {
    const snap = await tx.get(ref);
    const held = snap.exists ? (snap.data() ?? {}) : null;
    const since = typeof held?.claimedAtMs === "number" ? held.claimedAtMs : null;
    if (held && since !== null && Date.now() - since < PRESS_STALE_MS) {
      return { ok: false, since: new Date(since) };
    }
    tx.set(ref, { kind: "allocation-press", runId, byUid, token, claimedAtMs: Date.now() });
    return { ok: true, token };
  });
}

/** Give the run back, if this press still holds it. */
export async function releasePressLock(db: Firestore, runId: string, token: string): Promise<void> {
  const ref = db.collection("courseNudges").doc(pressLockId(runId));
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && (snap.data() ?? {}).token === token) tx.delete(ref);
  });
}
