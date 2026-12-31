/**
 * THE WORDS OF TAKING A ROLE OFF FROM PEOPLE, beside the words of giving one
 * (`@/lib/applications/intakes/byHand/roleWords`). Staff read these alone, and
 * nobody is emailed by a role. Pure.
 */

/** The row menu's and the panel's line. */
export const takeOffAsLead = (first: string) => `Take ${first} off as a lead`;
export const takeOffAsReviewer = (first: string) => `Take ${first} off as a reviewer`;

/** Asked once. */
export const addReviewerTitle = (name: string) => `Add ${name} as a reviewer?`;
export const takeOffLeadTitle = (name: string) => `Take ${name} off as a lead?`;
export const takeOffReviewerTitle = (name: string) => `Take ${name} off as a reviewer?`;
export const takeOff = (first: string) => `Take ${first} off`;
export const KEEP_AS_LEAD = "Keep as lead";

/** Asked before the last lead who meets the bar is taken off. */
export const onlyLead = (first: string) => `${first} is the only lead. This intake will have no lead until an admin makes one.`;

/** After it is done. */
export const noLongerALead = (first: string) => `${first} is no longer a lead of this intake.`;
export const noLongerReviews = (first: string) => `${first} no longer reviews this intake.`;

