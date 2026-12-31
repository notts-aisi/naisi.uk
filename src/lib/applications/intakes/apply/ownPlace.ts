import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { courseApplicationId, normalizeCourseApplication } from "@/lib/firestore/courseApplications";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId } from "../collections";
import { normaliseIntakeApplication } from "./normalise";
import { holdsAPlace } from "./replyRules";

/**
 * WHETHER A PERSON HOLDS A PLACE ON A COURSE OF A PER-COURSE TERM NOW, by
 * their own records alone, for a page of their own (a survey's card on Home,
 * My programmes, week 1's page and the course's own page). Never the staff
 * reader of places (`hubPlacesOn`), which answers admins and the course's
 * lead only.
 *
 * The rule is the one the course's list of places holds a place by, asked of
 * one person: their own application to the intake holds one by the
 * applicant's own rule (`holdsAPlace`: a sent place not given back, or an
 * accepted invitation, and not ended by staff); or, with nothing sent on it
 * (no offer, no invitation), their own learner's seat on the course's run or
 * their accepted row on its list does; and never once their seat says they
 * left or were taken off. Somebody who declined gives the place back, so
 * holds none.
 *
 * Reads three documents, each by its id from the term, the intake, the run
 * and the person's own uid: their application, their seat and their row.
 */
export async function holdsOwnIntakePlace(
  db: Firestore,
  course: { termId: string; intakeId: string; runId: string },
  uid: string,
): Promise<boolean> {
  if (!uid || uid.includes("/") || !course.runId || course.runId.includes("/")) return false;
  let applicationPath: string;
  try {
    applicationPath = intakeApplicationId(course.termId, course.intakeId, uid);
  } catch {
    return false;
  }
  const [applicationSnap, seatSnap, rowSnap] = await db.getAll(
    db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(applicationPath),
    db.collection("courseEnrolments").doc(courseEnrolmentId(course.runId, uid)),
    db.collection("courseApplications").doc(courseApplicationId(course.runId, uid)),
  );
  const application = applicationSnap.exists ? normaliseIntakeApplication(applicationSnap.id, applicationSnap.data()) : null;
  const ownApplication = application && application.uid === uid ? application : null;
  const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
  const ownSeat = seat && seat.uid === uid && seat.runId === course.runId && seat.role === "learner" ? seat : null;
  // Left, or taken off: no place, whatever any record says.
  if (ownSeat && (ownSeat.status === "withdrawn" || ownSeat.status === "removed")) return false;
  if (ownApplication?.placeEnded) return false;
  if (ownApplication?.result) return holdsAPlace(ownApplication);
  if (ownSeat) return true;
  const row = rowSnap.exists ? normalizeCourseApplication(rowSnap.id, rowSnap.data() ?? {}) : null;
  return row !== null && row.uid === uid && row.runId === course.runId && row.status === "accepted";
}
