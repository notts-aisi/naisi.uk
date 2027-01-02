import "server-only";
import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import { AVAILABILITY_COLLECTION, availabilityId } from "@/lib/applications/intakes/collections";
import type { AvailabilityRecord } from "@/lib/applications/availability/model";
import { isAddressableId } from "@/lib/addressableId";
import {
  FACILITATING_COLLECTION,
  STANDING_KIND,
  availabilityRecordOf,
  normaliseStanding,
  standingFor,
  standingId,
  type FacilitatorStanding,
  type StandingHow,
  type StandingRole,
} from "./standing";

/**
 * THE ONE WRITER, AND THE READERS, OF A FACILITATOR'S STANDING
 * (`./standing.ts` says what one is). Nothing else in the tree writes a
 * document at `standingId(…)` or with `kind: "standing"`, and only the callers
 * named in `tests/facilitator-standing.test.mjs` call `writeStandingIn`.
 *
 *  - `readStanding`: one person's standing on one run, by id.
 *  - `readStandingsOfRun`: every standing on a run, by ONE equality on
 *    `runId` (no declared index), the other kinds of the collection dropped in
 *    memory.
 *  - `readStandingsOf`: every standing naming one person, by ONE equality on
 *    `uid`, the same way, for the person's own doors (`./noGroup.ts`).
 *  - `writeStandingIn`: creates a standing inside the caller's transaction,
 *    which has read the document first (`standingRef`) and refused somebody
 *    whose standing holds. Created, so two presses at once make one: the
 *    second transaction finds the first's document there. A standing that has
 *    ended is replaced whole.
 *  - `endStandingIn`: ends a standing inside the caller's transaction, which
 *    has read it and found it holding (`endedAt`, `endedByUid`): putting a
 *    co-facilitator back to a participant. Nothing else of it changes.
 *  - `claimAvailabilityAsk` and `releaseAvailabilityAsk`: the email asking
 *    when they are free, claimed before it goes (`availabilityAskedAt`, one
 *    more in `availabilityAsks`) and taken back when it did not go, the house
 *    way (claim, send, settle).
 */

export function standingRef(db: Firestore, runId: string, uid: string): DocumentReference {
  return db.collection(FACILITATING_COLLECTION).doc(standingId(runId, uid));
}

const usable = (runId: string, uid: string) => isAddressableId(runId) && isAddressableId(uid);

/** One person's standing on one run, or null for none (or a damaged one, which grants nothing). */
export async function readStanding(db: Firestore, runId: string, uid: string): Promise<FacilitatorStanding | null> {
  if (!usable(runId, uid)) return null;
  const snap = await standingRef(db, runId, uid).get();
  return snap.exists ? standingFor(snap.data(), runId, uid) : null;
}

/** Every standing on a run, ended ones included, by one equality on `runId`. */
export async function readStandingsOfRun(db: Firestore, runId: string): Promise<FacilitatorStanding[]> {
  if (!isAddressableId(runId)) return [];
  const snap = await db.collection(FACILITATING_COLLECTION).where("runId", "==", runId).get();
  const out: FacilitatorStanding[] = [];
  for (const doc of snap.docs) {
    const data = doc.data() ?? {};
    if (data.kind !== STANDING_KIND) continue;
    const standing = normaliseStanding(data);
    if (standing && doc.id === standingId(standing.runId, standing.uid)) out.push(standing);
  }
  return out;
}

/**
 * Every standing naming this person, on any run, ended ones included, by ONE
 * equality on `uid` (no declared index): the collection's other kinds that
 * carry a `uid` (an ask) are dropped in memory, and so is any document whose
 * id is not the standing's own.
 */
export async function readStandingsOf(db: Firestore, uid: string): Promise<FacilitatorStanding[]> {
  if (!isAddressableId(uid)) return [];
  const snap = await db.collection(FACILITATING_COLLECTION).where("uid", "==", uid).get();
  const out: FacilitatorStanding[] = [];
  for (const doc of snap.docs) {
    const data = doc.data() ?? {};
    if (data.kind !== STANDING_KIND) continue;
    const standing = normaliseStanding(data);
    if (standing && standing.uid === uid && doc.id === standingId(standing.runId, standing.uid)) out.push(standing);
  }
  return out;
}

/** Their `availability/{uid}`, or null for none. */
export async function readAvailabilityOf(db: Firestore, uid: string): Promise<AvailabilityRecord | null> {
  if (!isAddressableId(uid)) return null;
  const snap = await db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid)).get();
  return snap.exists ? availabilityRecordOf(snap.data()) : null;
}

/** Several people's `availability/{uid}`, by id, in one read. */
export async function readAvailabilitiesOf(db: Firestore, uids: readonly string[]): Promise<Map<string, AvailabilityRecord | null>> {
  const wanted = [...new Set(uids)].filter(isAddressableId);
  const out = new Map<string, AvailabilityRecord | null>();
  if (wanted.length === 0) return out;
  const snaps = await db.getAll(...wanted.map((uid) => db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid))));
  snaps.forEach((snap, at) => out.set(wanted[at], snap.exists ? availabilityRecordOf(snap.data()) : null));
  return out;
}

export type NewStanding = {
  runId: string;
  termId: string;
  intakeId: string;
  uid: string;
  role: StandingRole;
  how: StandingHow;
  byUid: string;
};

/**
 * Create the standing in the caller's transaction. `replacing` is true only
 * when the transaction read an ENDED standing at the id: it is replaced whole.
 * The caller has refused somebody whose standing holds.
 */
export function writeStandingIn(tx: Transaction, db: Firestore, input: NewStanding, now: Date, replacing: boolean): void {
  const data = {
    kind: STANDING_KIND,
    runId: input.runId,
    termId: input.termId,
    intakeId: input.intakeId,
    uid: input.uid,
    role: input.role,
    how: input.how,
    byUid: input.byUid,
    at: now,
    availabilityAskedAt: null,
    availabilityAsks: 0,
    endedAt: null,
    endedByUid: "",
  };
  const ref = standingRef(db, input.runId, input.uid);
  if (replacing) tx.set(ref, data);
  else tx.create(ref, data);
}

/** End the standing in the caller's transaction: when, and who ended it. The caller has read it and found it holding. */
export function endStandingIn(tx: Transaction, db: Firestore, runId: string, uid: string, byUid: string, now: Date): void {
  tx.update(standingRef(db, runId, uid), { endedAt: now, endedByUid: byUid });
}

export type AskClaim =
  | { ok: true; claimedAt: Date; previous: { at: Date | null; asks: number } }
  | { ok: false; refusal: string };

/**
 * Claim the email that asks somebody when they are free, before it goes: in one
 * transaction, the standing and their week are read, `check` decides (a
 * sentence refuses, null goes on), and the claim is written. Two presses at
 * once claim once: the second reads the first's claim.
 */
export async function claimAvailabilityAsk(
  db: Firestore,
  runId: string,
  uid: string,
  now: Date,
  check: (standing: FacilitatorStanding | null, record: AvailabilityRecord | null) => string | null,
): Promise<AskClaim> {
  if (!usable(runId, uid)) return { ok: false, refusal: check(null, null) ?? "" };
  const ref = standingRef(db, runId, uid);
  const weekRef = db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid));
  return db.runTransaction(async (tx): Promise<AskClaim> => {
    const [snap, week] = await Promise.all([tx.get(ref), tx.get(weekRef)]);
    const standing = snap.exists ? standingFor(snap.data(), runId, uid) : null;
    const record = week.exists ? availabilityRecordOf(week.data()) : null;
    const refusal = check(standing, record);
    if (refusal !== null || standing === null) return { ok: false, refusal: refusal ?? "" };
    tx.update(ref, { availabilityAskedAt: now, availabilityAsks: standing.availabilityAsks + 1 });
    return { ok: true, claimedAt: now, previous: { at: standing.availabilityAskedAt, asks: standing.availabilityAsks } };
  });
}

/** Take the claim back after an email that did not go: only while it is still this claim. */
export async function releaseAvailabilityAsk(
  db: Firestore,
  runId: string,
  uid: string,
  claimedAt: Date,
  previous: { at: Date | null; asks: number },
): Promise<void> {
  if (!usable(runId, uid)) return;
  const ref = standingRef(db, runId, uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const standing = snap.exists ? standingFor(snap.data(), runId, uid) : null;
    if (!standing || standing.availabilityAskedAt?.getTime() !== claimedAt.getTime()) return;
    tx.update(ref, { availabilityAskedAt: previous.at, availabilityAsks: previous.asks });
  });
}
