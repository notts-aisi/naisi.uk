import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { applyHandOver, type HandOverPlan } from "../decide/handOver";

/**
 * THE ONE WRITER OF A PLACE GIVEN BY HAND: the person's own record at the
 * intake, `intakeApplications/{termId}__{intakeId}__{uid}`, `via: "hand"`,
 * and their hand-over onto the intake's run (their row, the run's count and
 * one line in the course log: `../decide/handOver.ts`), inside the caller's
 * transaction, after every read and refusal of the caller's.
 *
 * Two callers, held by `tests/co-facilitator-offer.test.mjs` both ways:
 *
 *  - "Add somebody" (`./add.ts`), an admin or the intake's lead, whose every
 *    refusal, warning and email stay its own.
 *  - The person's own answer to an offer to co-facilitate, when they held no
 *    place on the intake (`src/lib/courses/facilitating/coFacilitatorAnswer.ts`):
 *    the place the offer said they would take, given by the admin or lead who
 *    made the offer (`addedByUid`), with no group, no email of the add's, and
 *    the day their group was promised by as the add writes it.
 *
 * The record: no answers, no shared copy, never sent (so never reviewed), a
 * `result` of a place with no message, no booking link and no suggested
 * course, `sentAt` the moment it was given, with `groupsBy` when the caller
 * says so, and `secondPlaceByUid` when it is a second place in the term. A
 * record that was there (a withdrawn invitation nobody answered) is
 * overwritten whole; otherwise it is CREATED, so two presses at once give one.
 */

export type HandPlace = {
  /** Their record's reference, and whether the caller read one there to overwrite. */
  appRef: DocumentReference;
  overwrite: boolean;
  termId: string;
  intakeId: string;
  courseId: string | null;
  uid: string;
  /** Their account's address and name as the transaction read them, or "". */
  email: string;
  displayName: string;
  /** Who gave the place, and the name the course log records them by. */
  addedByUid: string;
  actorName: string;
  now: Date;
  /** The day their group was promised by, written as `result.groupsBy` when given; absent otherwise. */
  groupsBy?: string | null;
  /** Who made it a second place in the term, or null when it is not one. */
  secondPlaceByUid: string | null;
  /** The hand-over the caller planned in the same transaction, and the words of the log's line. */
  plan: Extract<HandOverPlan, { ok: true }>;
  termLabel: string;
  shortName: string;
};

/** Write the place, in the caller's transaction, after every read. */
export function writeHandPlaceIn(tx: Transaction, db: Firestore, place: HandPlace): void {
  const record = {
    termId: place.termId,
    intakeId: place.intakeId,
    courseId: place.courseId,
    uid: place.uid,
    email: place.email,
    displayName: place.displayName,
    via: "hand",
    stage: "started",
    answers: {},
    sharedSnapshot: null,
    sentAt: null,
    afterDeadline: false,
    addedByUid: place.addedByUid,
    result: {
      outcome: "accept",
      sentAt: place.now,
      message: "",
      bookingLink: null,
      suggestedIntake: null,
      // The day their group was promised by, while the groups have not gone out: what their page says.
      ...(place.groupsBy !== undefined ? { groupsBy: place.groupsBy } : {}),
    },
    reply: null,
    ...(place.secondPlaceByUid ? { secondPlaceByUid: place.secondPlaceByUid } : {}),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  // A withdrawn invitation is overwritten whole; anything else there was refused by the caller.
  if (place.overwrite) tx.set(place.appRef, record);
  else tx.create(place.appRef, record);
  applyHandOver(tx, db, place.plan, {
    termId: place.termId,
    intakeId: place.intakeId,
    term: place.termLabel,
    shortName: place.shortName,
    uid: place.uid,
    displayName: place.displayName,
    actorUid: place.addedByUid,
    actorName: place.actorName,
  });
}
