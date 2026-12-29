import type { IntakeApplicationDoc } from "./model";

/**
 * WHETHER ONE PERSON HOLDS A PLACE ON AN INTAKE, FOR PLACING, from their own
 * records alone, and the address of the page that asks them whether their
 * week is still right.
 *
 * Holding a place, for placing, is what the intake's Everybody list calls
 * `coming` or `placed` (`../everybody/model.ts`): they said yes to a place,
 * accepted an invitation, or have a seat in one of the run's groups. Somebody
 * offered a place who has not answered is not placed and is not counted. A
 * place given by hand (`via: "hand"`) asks for no answer, so it holds from the
 * moment it was given, until "I can't make it" gives it back. A
 * place no offer and no invitation gave (their learner's seat on the run, or
 * their accepted row on it) holds the same way. The seat decides once there
 * is one: a seat they left, were taken off or finished holds nothing. A place
 * staff ended on their own application (`placeEnded`: taken off the course,
 * or recorded as having left it) holds nothing either, whatever else is
 * stored, as `holdsAPlace` reads it.
 *
 * This is the Everybody list's rule (`intakeSentPlace`, `sentWithoutOffer`
 * and `placeOf`) asked of one person, written here because the person's own
 * pages may not reach that module's staff reads;
 * `tests/intake-free-confirm.test.mjs` holds the two to one answer across
 * every case.
 *
 * Pure, with no server import.
 */

/** A learner's seat on the intake's run, as this reads it. */
export type PlacingSeat = {
  status: "active" | "withdrawn" | "removed" | "completed";
  groupId: string | null;
};

/** `coming` (holds a place, in no group that still meets) or `placed` (a seat in one), or null: holds none for placing. */
export type PlacingHold = "coming" | "placed" | null;

/** What was sent on the intake and what the person answered, as the placing readers read it. */
export type Sent = "offered" | "invited" | "coming" | "gave-back" | "declined" | "withdrawn";

/** The person's own record on the intake, as much of it as this reads. `via` absent reads as an application. */
type OwnRecord = Pick<IntakeApplicationDoc, "result" | "reply"> & {
  placeEnded?: IntakeApplicationDoc["placeEnded"];
  via?: IntakeApplicationDoc["via"];
};

/**
 * What was sent on the intake and what the person answered, as the Everybody list reads it; null when neither a place
 * nor an invitation was sent. "offered" and "invited" wait for an answer; a place given by hand never does, so it is
 * asked first. Exported for the test that holds every reader of an offer waiting for an answer to one rule.
 */
export function sentOf(application: OwnRecord | null): Sent | null {
  const result = application?.result ?? null;
  if (!result) return null;
  const answer = application?.reply?.answer ?? null;
  // A place given by hand is no offer: nobody is asked, so it is coming until "I can't make it" gives it back.
  if (application?.via === "hand") return result.outcome === "accept" ? (answer === "cannot" ? "gave-back" : "coming") : null;
  if (result.outcome === "accept") return answer === "cannot" ? "gave-back" : answer === "coming" ? "coming" : "offered";
  if (result.outcome === "invitation") return answer === "accepted" ? "coming" : answer === "declined" ? "declined" : "invited";
  // A place withdrawn before they answered holds nothing, whatever the run says, as the Everybody list reads it.
  if (result.outcome === "withdrawn") return "withdrawn";
  return null;
}

/**
 * `application`: the person's own application on the intake, or null.
 * `seat`: their LEARNER'S seat on the intake's run, or null (a facilitator's
 * own seat is no place). `isLiveGroup`: whether a group id is one of the
 * run's groups that still meet. `acceptedRow`: they have an accepted row on
 * the run (a place handed over or made by hand).
 */
export function placingHoldOf(
  application: OwnRecord | null,
  seat: PlacingSeat | null,
  isLiveGroup: (groupId: string) => boolean,
  acceptedRow: boolean,
): PlacingHold {
  // A place staff ended is held by nobody for placing: no page asks them when they are free.
  if (application?.placeEnded) return null;
  // A place nothing was sent for is held by the run alone: their seat, or their accepted row.
  const sent = sentOf(application) ?? (seat !== null || acceptedRow ? "coming" : null);
  if (sent === null) return null;
  if (seat !== null) {
    if (seat.status !== "active") return null;
    if (seat.groupId !== null && isLiveGroup(seat.groupId) && (sent === "offered" || sent === "coming")) return "placed";
  }
  return sent === "coming" ? "coming" : null;
}

/** "/applications/<term>/<intake>/free": where a person checks their week and campuses for a place on an intake. */
export function freeConfirmPath(termId: string, intakeId: string): string {
  return `/applications/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}/free`;
}

/**
 * WHETHER A PERSON'S OWN APPLICATION PAGE OFFERS THE WAY TO THE PAGE ABOVE,
 * for a place they have said yes to (or an invitation they accepted): exactly
 * while that page opens for them, which is while they hold the place for
 * placing (`placingHoldOf`). Neither the run's first Publish nor a group they
 * have been told about closes it: the page still opens then (naming no day to
 * be placed by once they are in a group they were told about), so the step
 * that says to check when they are free links to it. `seat` is their
 * learner's seat on the run as the caller read it (null with no run, or a run
 * that is gone). Once they have said yes, the place is held whatever group
 * the seat names, so no list of groups is asked.
 */
export function offersTheWayIn(
  application: OwnRecord | null,
  seat: PlacingSeat | null,
): boolean {
  return placingHoldOf(application, seat, () => false, false) !== null;
}
