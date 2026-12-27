import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { AvailabilityMask } from "@/lib/admissions/availability";
import { campusListOf, mainCampusOf, type MainCampus } from "@/lib/courses/campus";
import { MAIN_CAMPUS_REFUSED } from "@/lib/courses/campusWords";
import { AVAILABILITY_COLLECTION, availabilityId } from "../intakes/collections";
import {
  ADD_AN_HOUR_TO_CONFIRM,
  AVAILABILITY_GRID,
  isChangeableWeek,
  normaliseAvailability,
  readDays,
  storedForm,
  withCampuses,
  withUsualRight,
  withUsualWeek,
  withWeek,
  withWeekRight,
  readWeek,
  viewOf,
  weekHasTime,
  type AvailabilityRecord,
  type CampusSave,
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
  /** Fields the route sends beside the sentence (the fresh view, on a refusal that shows it). */
  extra: Record<string, unknown>;
  constructor(message: string, status = 400, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = "AvailabilityError";
    this.status = status;
    this.extra = extra;
  }
}

export const USUAL_MOVED =
  "Your usual week changed after this page was drawn. We’ve put the current week on the page; check it and try again.";

export const WEEK_REFUSED = "That week can’t be changed. Pick this week or one of the next twelve.";
export const DAYS_REFUSED = "Send the week as seven days of the grid.";
/**
 * "Yes, this is right" of a usual week with no time marked: refused, because a
 * week with nothing in it says nothing to place a person by. The same words
 * the page shows beside its held button, so a request made by hand is told
 * what the page tells everybody else.
 */
export const NOTHING_TO_CONFIRM = ADD_AN_HOUR_TO_CONFIRM;

/**
 * THE MAIN CAMPUS A SAVE CARRIES: one of the three real campuses, or the
 * refusal. Every save on When you're free sends the person's main campus with
 * the week, and the form cannot be saved without it; Online is no main campus.
 */
export function requireMainCampus(raw: unknown): MainCampus {
  const campus = mainCampusOf(raw);
  if (!campus) throw new AvailabilityError(MAIN_CAMPUS_REFUSED);
  return campus;
}

/**
 * WHAT A SAVE SAYS ABOUT CAMPUSES, from a request's body: the main campus
 * (`campus`, required, as `requireMainCampus`), and the two lists as ticked
 * when the person saved (`weekdayCampuses`, `weekendCampuses`). A list is read
 * through `campusListOf`: a value that is not one of the three is dropped, and
 * a body that carries no list (a page drawn before the questions) leaves the
 * stored one as it is, said or not said.
 */
export function campusSaveOf(body: Record<string, unknown> | null | undefined): CampusSave {
  return {
    mainCampus: requireMainCampus(body?.campus),
    weekdayCampuses: campusListOf(body?.weekdayCampuses),
    weekendCampuses: campusListOf(body?.weekendCampuses),
  };
}

function refOf(db: Firestore, uid: string) {
  return db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid));
}

/** The person's own record, and whether there is one at all. */
export async function readOwnAvailabilityState(
  db: Firestore,
  uid: string,
): Promise<{ record: AvailabilityRecord; exists: boolean }> {
  const snap = await refOf(db, uid).get();
  return { record: normaliseAvailability(snap.exists ? snap.data() : null), exists: snap.exists };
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

/**
 * WRITE THE CAMPUSES ON THEIR OWN, for the application's time step, where they
 * are saved as they are chosen and ticked. `current` is the person's record as
 * the caller read it inside `options.tx` (or just before, with no
 * transaction), because a new main campus leaves the weekday list as stored;
 * `save` is as `campusSaveOf` reads it. ONE merge write of the three fields,
 * so the week is left exactly as it is stored. It creates the record when
 * there is none.
 */
export async function saveCampuses(
  db: Firestore,
  uid: string,
  current: AvailabilityRecord,
  save: CampusSave,
  options: { tx?: Transaction; now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const next = withCampuses(current, { ...save, mainCampus: requireMainCampus(save.mainCampus) }, now);
  const write = {
    mainCampus: next.mainCampus,
    weekdayCampuses: next.weekdayCampuses === null ? null : [...next.weekdayCampuses],
    weekendCampuses: next.weekendCampuses === null ? null : [...next.weekendCampuses],
    updatedAt: now.toISOString(),
  };
  const ref = refOf(db, uid);
  if (options.tx) options.tx.set(ref, write, { merge: true });
  else await ref.set(write, { merge: true });
}

/**
 * THE ONE CHECK every save on When you're free makes inside its transaction:
 * the stored usual week is still the one the page was drawn from (`usual` in
 * the body). If it is not (another tab, another device, or the application's
 * time step painted it since), nothing is written and the refusal carries the
 * fresh view, so the page shows the week as it now stands. A save from a page
 * that is up to date goes through. A save never rewrites a week from a copy
 * older than what is stored.
 */
function stillDrawnFrom(record: AvailabilityRecord, drawnFrom: readonly string[], now: Date, exists: boolean): void {
  if (record.usualWeek.days.join("") !== drawnFrom.join("")) {
    throw new AvailabilityError(USUAL_MOVED, 409, { availability: viewOf(record, now, exists) });
  }
}

/**
 * The usual week, written by the person's own route: the same write, then the
 * record as it now stands. `usual` is the usual week the page was drawn from
 * (`stillDrawnFrom`). `campus`, when given, is what the save says about
 * campuses (`campusSaveOf`), written with it in the same transaction (the
 * route requires a main campus; see `requireMainCampus`).
 */
export async function changeUsualWeek(
  db: Firestore,
  uid: string,
  days: unknown,
  usual: unknown,
  now: Date,
  campus?: CampusSave,
): Promise<AvailabilityRecord> {
  const read = readDays(days);
  const drawnFrom = readDays(usual);
  if (!read || !drawnFrom) throw new AvailabilityError(DAYS_REFUSED);
  return db.runTransaction(async (tx) => {
    const ref = refOf(db, uid);
    const snap = await tx.get(ref);
    const record = normaliseAvailability(snap.exists ? snap.data() : null);
    stillDrawnFrom(record, drawnFrom, now, snap.exists);
    const next = withCampus(withUsualWeek(record, read, now), campus, now);
    tx.set(ref, storedForm(next));
    return next;
  });
}

/** The record with the campuses a save carried, or as it was when it carried none. */
function withCampus(record: AvailabilityRecord, campus: CampusSave | undefined, now: Date): AvailabilityRecord {
  return campus === undefined ? record : withCampuses(record, { ...campus, mainCampus: requireMainCampus(campus.mainCampus) }, now);
}

/**
 * One week as painted: only its differences from the usual week are kept.
 * `usual` and `campus` as `changeUsualWeek`'s.
 */
export async function changeWeek(
  db: Firestore,
  uid: string,
  monday: unknown,
  days: unknown,
  usual: unknown,
  now: Date,
  campus?: CampusSave,
): Promise<AvailabilityRecord> {
  if (!isChangeableWeek(monday, now)) throw new AvailabilityError(WEEK_REFUSED);
  const read = readDays(days);
  const drawnFrom = readDays(usual);
  if (!read || !drawnFrom) throw new AvailabilityError(DAYS_REFUSED);
  return db.runTransaction(async (tx) => {
    const ref = refOf(db, uid);
    const snap = await tx.get(ref);
    const record = normaliseAvailability(snap.exists ? snap.data() : null);
    stillDrawnFrom(record, drawnFrom, now, snap.exists);
    const next = withCampus(withWeek(record, monday, read, now), campus, now);
    tx.set(ref, storedForm(next));
    return next;
  });
}

/**
 * "This week is right", for the week AS THE PERSON SEES IT, in one
 * transaction: `days` is the week as painted and `usual` the usual week the
 * page drew it from. If the stored usual week is no longer that, nothing is
 * written and the refusal carries the fresh view (`stillDrawnFrom`).
 * Otherwise the week is saved when it differs from what is stored, and
 * stamped, together or not at all. `campus` as `changeUsualWeek`'s, written
 * in the same transaction.
 */
export async function markWeekRight(
  db: Firestore,
  uid: string,
  monday: unknown,
  days: unknown,
  usual: unknown,
  now: Date,
  campus?: CampusSave,
): Promise<AvailabilityRecord> {
  if (!isChangeableWeek(monday, now)) throw new AvailabilityError(WEEK_REFUSED);
  const week = readDays(days);
  const drawnFrom = readDays(usual);
  if (!week || !drawnFrom) throw new AvailabilityError(DAYS_REFUSED);
  return db.runTransaction(async (tx) => {
    const ref = refOf(db, uid);
    const snap = await tx.get(ref);
    let record = normaliseAvailability(snap.exists ? snap.data() : null);
    stillDrawnFrom(record, drawnFrom, now, snap.exists);
    if (readWeek(record, monday).mask.days.join("") !== week.join("")) record = withWeek(record, monday, week, now);
    record = withCampus(withWeekRight(record, monday, now), campus, now);
    tx.set(ref, storedForm(record));
    return record;
  });
}

/**
 * "YES, THIS IS RIGHT" FOR THE USUAL WEEK, the confirm step a place leads to,
 * in one transaction and one write:
 *
 *  - `usual` is the usual week the page was drawn from. If the stored one is
 *    no longer that, nothing is written and the refusal carries the fresh
 *    view (`stillDrawnFrom`, the one check every save here makes).
 *  - `days` is the week as the person changed it on the page, or null (or
 *    absent) when they did not touch it. When it differs from what is stored
 *    it is written as the usual week, as `changeUsualWeek` writes one.
 *  - `campus` is the three answers as ticked (`campusSaveOf`), written as
 *    said (`withCampuses`, the shape `saveCampuses` writes).
 *  - Then the mark, from the usual week as it now stands (`withUsualRight`),
 *    unless that week has no time marked: then nothing is written and the
 *    press is refused (`NOTHING_TO_CONFIRM`), so an empty week is never
 *    confirmed.
 *
 * The person's own record only: `uid` is the session's.
 */
export async function confirmUsualWeek(
  db: Firestore,
  uid: string,
  days: unknown,
  usual: unknown,
  now: Date,
  campus: CampusSave,
): Promise<AvailabilityRecord> {
  const drawnFrom = readDays(usual);
  const changed = days === null || days === undefined ? null : readDays(days);
  if (!drawnFrom || (days !== null && days !== undefined && !changed)) throw new AvailabilityError(DAYS_REFUSED);
  const said = { ...campus, mainCampus: requireMainCampus(campus.mainCampus) };
  return db.runTransaction(async (tx) => {
    const ref = refOf(db, uid);
    const snap = await tx.get(ref);
    let record = normaliseAvailability(snap.exists ? snap.data() : null);
    stillDrawnFrom(record, drawnFrom, now, snap.exists);
    if (changed && changed.join("") !== record.usualWeek.days.join("")) record = withUsualWeek(record, changed, now);
    // An empty week is never confirmed: nothing is written, the week and the ticks included.
    if (!weekHasTime(record.usualWeek.days)) throw new AvailabilityError(NOTHING_TO_CONFIRM);
    record = withUsualRight(withCampuses(record, said, now), now);
    tx.set(ref, storedForm(record));
    return record;
  });
}
