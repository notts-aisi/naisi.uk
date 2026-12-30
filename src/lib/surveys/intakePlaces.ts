import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { PlaceHolder } from "@/lib/applications/handover/holders";
import type { ApplicationForm } from "@/lib/applications/normalise";
import type { SessionUser } from "@/lib/firebase/session";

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
 * The hub's reader is loaded here, on the first intake asked about, and not
 * when this module is: a programme's surveys on a combined form, and the many
 * senders that import the survey modules, never load it.
 */
export async function intakePlaceHolders(
  db: Firestore,
  reader: SessionUser | null,
  form: ApplicationForm,
  intakeId: string,
): Promise<PlaceHolder[] | null> {
  const { hubPlacesOn } = await import("@/lib/applications/intakes/everybody/load");
  const places = await hubPlacesOn(db, reader, form, intakeId);
  return places.status === "ok" ? places.places.holders : null;
}
