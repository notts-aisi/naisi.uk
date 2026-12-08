import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { AvailabilityMask } from "@/lib/admissions/availability";
import { AVAILABILITY_COLLECTION, availabilityId } from "../intakes/collections";
import {
  AVAILABILITY_GRID,
  isChangeableWeek,
  normaliseAvailability,
  readDays,
  storedForm,
  withUsualWeek,
  withWeek,
  withWeekRight,
  type AvailabilityRecord,
} from "./model";

/**
 * READING AND WRITING `availability/{uid}`, on the Admin SDK, for ONE PERSON:
 * every function takes the account id and builds the document's id from it.
 * Nothing here takes an id from a request; a route passes the session's.
 *
 * The collection is closed to browsers (`allow read, write: if false`).
 */

/** A request that cannot be honoured, with the sentence to say. The routes answer with `status`. */
export class AvailabilityError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AvailabilityError";
    this.status = status;
  }
}

export const WEEK_REFUSED = "That week can’t be changed. Pick this week or one of the next twelve.";
export const DAYS_REFUSED = "Send the week as seven days of the grid.";

function refOf(db: Firestore, uid: string) {
  return db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid));
}

/** The person's own record: an empty one when they have none, or when what is stored cannot be read. */
export async function readOwnAvailability(db: Firestore, uid: string): Promise<AvailabilityRecord> {
  const snap = await refOf(db, uid).get();
  return normaliseAvailability(snap.exists ? snap.data() : null);
}

/**
 * WRITE THE USUAL WEEK.
 *
 * `saveUsualWeek(db, uid, mask, options?)`: `db` is the Admin Firestore
 * handle; `uid` is the account's id; `mask` is the week as painted (`days`:
 * seven hex strings on the default grid, 09:00 to 21:00 in quarter hours);
 * `options.tx` is a transaction the caller is already in, which the write
 * joins, and `options.now` is the clock. The package that applies to an
 * intake calls it when somebody saves the grid in an application.
 *
 * It throws an `AvailabilityError` for a mask that does not fit the grid and
 * writes nothing. It makes ONE write and no read, so it is safe after a
 * transaction's reads and writes; for that reason it leaves the pruning of
 * old weeks to the next write of a single week. Every stored week's
 * differences stay as they are. It creates the record when there is none.
 */
export async function saveUsualWeek(
  db: Firestore,
  uid: string,
  mask: Pick<AvailabilityMask, "days"> & Partial<AvailabilityMask>,
  options: { tx?: Transaction; now?: Date } = {},
): Promise<void> {
  const fits =
    (mask.startMinute === undefined || mask.startMinute === AVAILABILITY_GRID.startMinute) &&
    (mask.endMinute === undefined || mask.endMinute === AVAILABILITY_GRID.endMinute) &&
    (mask.slotMinutes === undefined || mask.slotMinutes === AVAILABILITY_GRID.slotMinutes);
  const days = fits ? readDays(mask.days) : null;
  if (!days) throw new AvailabilityError(DAYS_REFUSED);
  const write = {
    grid: { ...AVAILABILITY_GRID },
    usualWeek: { ...AVAILABILITY_GRID, days },
    updatedAt: (options.now ?? new Date()).toISOString(),
  };
  const ref = refOf(db, uid);
  if (options.tx) options.tx.set(ref, write, { merge: true });
  else await ref.set(write, { merge: true });
}

/** The usual week, written by the person's own route: the same write, then the record as it now stands. */
export async function changeUsualWeek(db: Firestore, uid: string, days: unknown, now: Date): Promise<AvailabilityRecord> {
  const read = readDays(days);
  if (!read) throw new AvailabilityError(DAYS_REFUSED);
  return db.runTransaction(async (tx) => {
    const ref = refOf(db, uid);
    const snap = await tx.get(ref);
    const next = withUsualWeek(normaliseAvailability(snap.exists ? snap.data() : null), read, now);
    tx.set(ref, storedForm(next));
    return next;
  });
}

/** One week as painted: only its differences from the usual week are kept. */
export async function changeWeek(
  db: Firestore,
  uid: string,
  monday: unknown,
  days: unknown,
  now: Date,
): Promise<AvailabilityRecord> {
  if (!isChangeableWeek(monday, now)) throw new AvailabilityError(WEEK_REFUSED);
  const read = readDays(days);
  if (!read) throw new AvailabilityError(DAYS_REFUSED);
  return db.runTransaction(async (tx) => {
    const ref = refOf(db, uid);
    const snap = await tx.get(ref);
    const next = withWeek(normaliseAvailability(snap.exists ? snap.data() : null), monday, read, now);
    tx.set(ref, storedForm(next));
    return next;
  });
}

/** "This week is right": stamps the week as it stands. */
export async function markWeekRight(db: Firestore, uid: string, monday: unknown, now: Date): Promise<AvailabilityRecord> {
  if (!isChangeableWeek(monday, now)) throw new AvailabilityError(WEEK_REFUSED);
  return db.runTransaction(async (tx) => {
    const ref = refOf(db, uid);
    const snap = await tx.get(ref);
    const next = withWeekRight(normaliseAvailability(snap.exists ? snap.data() : null), monday, now);
    tx.set(ref, storedForm(next));
    return next;
  });
}
