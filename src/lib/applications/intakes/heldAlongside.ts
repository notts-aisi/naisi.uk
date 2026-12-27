/**
 * IS A PLACE ON THIS INTAKE A SECOND PLACE, for somebody who holds a place on
 * that one? The ONE question, asked by every place that decides a second place
 * in a term today: planning an invitation (`./decide/invite.ts`), the reads
 * behind one application's decide panel and Ready to send
 * (`./decide/read.ts`), sending one decision and "Send n now", which sends
 * each through the same writer (`./decide/sendOne.ts`), the person's own
 * yes to an invitation (`./apply/replyStore.ts`), and putting somebody back
 * on a course after staff ended their place
 * (`src/lib/courses/takeOff/placeEnded.ts`).
 *
 * A second place is an admin's alone: a lead can decide it, only an admin can
 * send it, with their own message, and an invitation is taken up beside
 * another place only when an admin made it one.
 *
 * TODAY'S ANSWER IS ALWAYS YES for another intake of the same term. An admin
 * will be able to say that two intakes of a term may be held together; a
 * place on one of them beside a place on the other is then an ordinary place,
 * and that answer is given here and nowhere else, so its callers do not
 * change. Pure, and safe for an applicant's own request to reach.
 */

/** An intake of a term, by its ids. */
export type IntakeOfTerm = { termId: string; intakeId: string };

/**
 * Whether a place on `place` is a second place for somebody who already holds
 * one on `held`. Never for the same intake, nor for another term's.
 */
export function isSecondPlaceBeside(place: IntakeOfTerm, held: IntakeOfTerm): boolean {
  return place.termId === held.termId && place.intakeId !== held.intakeId;
}
