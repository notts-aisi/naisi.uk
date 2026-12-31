import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { hubPlacesOn } from "@/lib/applications/intakes/everybody/load";
import type { SessionUser } from "@/lib/firebase/session";
import type { IntakePlacesOf } from "./audience";

/**
 * WHO HOLDS A PLACE ON AN INTAKE OF A PER-COURSE TERM, for a survey: the
 * hub's one answer for an intake (`hubPlacesOn`, the coursework door's
 * branch), asked as `reader` (the admin making, sending or reading the
 * survey). A place sent and still held, or, with nothing sent, a learner's
 * seat on the intake's run or its accepted row; never somebody who left the
 * run or was taken off it. Null when the hub refuses the reader (nobody, a
 * reader who is neither an admin nor the course's lead, a view-as session),
 * so a caller refuses instead of reading an empty course.
 *
 * STAFF ONLY, and handed in. The hub's reader names what the team decides
 * about applicants, so the survey modules a public page reaches (sending,
 * the audience, making a survey) never import it: the admins' routes and
 * pages that read an intake's survey build this for their own session and
 * hand it to them (`IntakePlacesOf`).
 */
export function intakePlacesFor(db: Firestore, reader: SessionUser | null): IntakePlacesOf {
  return async (form, intakeId) => {
    const places = await hubPlacesOn(db, reader, form, intakeId);
    return places.status === "ok" ? places.places.holders : null;
  };
}
