import type { IntakeApplicationDoc } from "./model";
import { holdsAPlace } from "./replyRules";

/**
 * WHO THE COURSE'S APPLY PAGE SHOWS THEIR PLACE TO, in place of the card about
 * an application: one decision, by how the place was reached.
 *
 * A person who holds a place on the course reached it one of three ways: it
 * was given to them by hand, they said yes to an offer, or they said yes to an
 * invitation. The apply page's card says the place ("You have a place on
 * {course}, {term}." and "See your place") for the ways ticked below, and the
 * card about an application for the others. Pure, with no imports that run,
 * so the page and its tests read one definition.
 */

/** How somebody who holds a place on a course came by it. */
export type PlaceReached = "given-by-hand" | "offer-accepted" | "invitation-accepted";

/**
 * How the record's place was reached, or null when it holds none it has taken up: nothing given, a place given back
 * or ended, or an offer not answered yet. How the place was given is asked first, so a place given by hand is never
 * read as an offer.
 */
export function placeReachedOf(app: Pick<IntakeApplicationDoc, "via" | "result" | "reply" | "placeEnded">): PlaceReached | null {
  if (!holdsAPlace(app)) return null;
  if (app.via === "hand") return "given-by-hand";
  if (app.result?.outcome === "invitation") return "invitation-accepted";
  if (app.result?.outcome === "accept" && app.reply?.answer === "coming") return "offer-accepted";
  return null;
}

/**
 * Which ways of reaching a place the apply page shows the place to. An accepted offer and an accepted invitation
 * still read the card about an application: turning either on is its one line here.
 */
const SHOWN_THE_PLACE: Readonly<Record<PlaceReached, boolean>> = {
  "given-by-hand": true,
  "offer-accepted": false,
  "invitation-accepted": false,
};

/** Whether the apply page shows somebody their place, by how they reached it (`placeReachedOf`). */
export function applyPageShowsThePlace(reached: PlaceReached | null): boolean {
  return reached !== null && SHOWN_THE_PLACE[reached];
}
