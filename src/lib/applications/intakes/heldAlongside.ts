/**
 * IS A PLACE ON THIS INTAKE A SECOND PLACE, for somebody who holds a place on
 * that one? The ONE question, asked by every place that decides a second place
 * in a term today: planning an invitation (`./decide/invite.ts`), the reads
 * behind one application's decide panel and Ready to send
 * (`./decide/read.ts`), sending one decision and "Send n now", which sends
 * each through the same writer (`./decide/sendOne.ts`), the person's own
 * yes to an invitation (`./apply/replyStore.ts`), putting somebody back
 * on a course after staff ended their place
 * (`src/lib/courses/takeOff/placeEnded.ts`), and giving somebody a place by
 * hand (`./byHand/add.ts`).
 *
 * A second place is an admin's alone: a lead can decide it, only an admin can
 * send it, with their own message, and an invitation is taken up beside
 * another place only when an admin made it one.
 *
 * HELD ALONGSIDE. An admin can tick, on an intake's Settings, the term's other
 * intakes a place on it may be held beside (`IntakeSettingsDoc.heldAlongside`,
 * written on both intakes at once by `updateIntake`). Between two intakes
 * ticked that way a place is an ordinary place, and that answer is given here
 * and nowhere else. Every caller hands in the list the PLACE'S intake holds,
 * read from its settings as the caller reads them (inside its transaction
 * where it has one); a caller that has no settings to read hands in null and
 * is answered as before any intake was ticked: a second place, closed, never
 * open. Pure, and safe for an applicant's own request to reach.
 */

/** An intake of a term, by its ids. */
export type IntakeOfTerm = { termId: string; intakeId: string };

/**
 * Whether a place on `place` is a second place for somebody who already holds
 * one on `held`. Never for the same intake, nor for another term's; never for
 * an intake `alongside` names (the list the place's own intake holds, or null
 * when it could not be read).
 */
export function isSecondPlaceBeside(place: IntakeOfTerm, held: IntakeOfTerm, alongside: readonly string[] | null): boolean {
  if (place.termId !== held.termId || place.intakeId === held.intakeId) return false;
  return !(alongside ?? []).includes(held.intakeId);
}

/** The list an intake's settings hold, or null when there are no settings to read: the third argument above. */
export function alongsideOf(settings: { heldAlongside: readonly string[] } | null | undefined): readonly string[] | null {
  return settings ? settings.heldAlongside : null;
}
