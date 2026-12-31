/**
 * WHAT IS SAID OF A CERTIFICATE'S RULE ON A COURSE THAT TAKES ITS OWN
 * APPLICATIONS, before each course has certificate settings of its own: the
 * words, in one place. Pure, so a page, a client component and a route all
 * read the same sentence.
 *
 * Somebody applying reads that the rule comes with their offer, never the
 * fixed sentence the older combined form's courses are told
 * (`certificateNeedsWords`). Staff read why an offer cannot go out yet
 * (`./offerHold.ts`).
 */

/** To somebody who may apply: the course page beside the facts about applying, and the apply page. */
export const CERTIFICATE_RULE_COMES_WITH_OFFER = "The certificate’s rule comes with your offer.";

/** Why offers are held, alone: said beside an offer that WAS sent, where "Nothing was sent." would read as untrue. */
const OFFERS_HELD_BECAUSE = "Offers for this course can’t go out yet. The offer carries the certificate’s rule, and that isn’t set for this course.";

/** To the course's lead and admins: why an offer is refused, and beside a Send that is off, while offers are held. */
export const OFFERS_WAIT_FOR_CERTIFICATE_RULE = `${OFFERS_HELD_BECAUSE} Nothing was sent.`;

/**
 * The same, for an offer already sent, while offers are held: its email sent again, a reminder of it, and the row of
 * an offer whose email did not go. Never "Nothing was sent." beside a decision that was sent.
 */
export const SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE = OFFERS_HELD_BECAUSE;
