import type { IntakeApplicationDoc } from "./model";
import { holdsAPlace } from "./replyRules";

/**
 * WHO THE COURSE'S APPLY PAGE SHOWS THEIR PLACE TO, in place of the card about
 * an application: one decision, by how the place was reached.
 *
 * A person who holds a place on the course reached it one of three ways: it
 * was given to them by hand, they said yes to an offer, or they said yes to an
 * invitation. The apply page's card says the place ("You have a place on
 * {course}, {term}." and "See your place") for the ways ticked below. Pure,
 * with no imports that run, so the page and its tests read one definition.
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
 * Which ways of reaching a place the apply page shows the place to: all three. Each holds while `holdsAPlace` says
 * so: a place given by hand until it is given back or ended; an accepted offer while its answer is "coming" and it
 * has not been ended (an answered offer is never withdrawn, and a reversal clears the result and the answer); an
 * accepted invitation, whose answer is final, until it is ended.
 */
const SHOWN_THE_PLACE: Readonly<Record<PlaceReached, boolean>> = {
  "given-by-hand": true,
  "offer-accepted": true,
  "invitation-accepted": true,
};

/** Whether the apply page shows somebody their place, by how they reached it (`placeReachedOf`). */
export function applyPageShowsThePlace(reached: PlaceReached | null): boolean {
  return reached !== null && SHOWN_THE_PLACE[reached];
}

/**
 * How a place that NO LONGER HOLDS was once reached, or null for a record that holds one or never held one this
 * way: a place given by hand given back or ended; an offer given back ("I can’t make it", which gives an offered
 * place back whether or not it was accepted first) or, once accepted, ended; an accepted invitation ended. Such a
 * record is no application waiting to be read, so the apply page answers it as it answers somebody with no
 * application, wherever those words are true for them.
 */
export function placeGoneOf(app: Pick<IntakeApplicationDoc, "via" | "result" | "reply" | "placeEnded">): PlaceReached | null {
  if (holdsAPlace(app)) return null;
  if (app.via === "hand") return "given-by-hand";
  const answer = app.reply?.answer;
  if (app.result?.outcome === "invitation" && answer === "accepted") return "invitation-accepted";
  if (app.result?.outcome === "accept" && (answer === "cannot" || (answer === "coming" && app.placeEnded))) return "offer-accepted";
  return null;
}
