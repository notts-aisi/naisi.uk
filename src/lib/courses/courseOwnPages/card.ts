import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { editCoursePartPath } from "@/lib/courses/weekEditor/pagePaths";
import type { SessionUser } from "@/lib/firebase/session";
import { courseOwnPagesGate } from "./gate";
import { olderCourseCardPath, olderPublicPagePath, type OlderCourseCard } from "./paths";

/**
 * THE COURSE'S OWN PAGES CARD on an intake's Weeks tab, under its Course pages
 * card: Course details, with Edit into the editor; and the public page, the
 * rubric for written answers, the routes and deadlines and the predictions,
 * which an admin still changes on the older course pages (a link to each),
 * and the lead is told so.
 *
 * FOR WHOEVER THE COURSE'S OWN GATE ADMITS (`courseOwnPagesGate`): an admin,
 * or the lead of an intake of this course that is not over. Anybody else, and
 * a course the run does not name, is drawn no card. The tab's page asks this
 * only on an intake's tab. Nothing here writes, and nothing about any person
 * is read: the course keeps no record of who last changed its details, so
 * the card says nobody's name.
 */

export type CourseOwnPagesCard = {
  /** An admin is given the older pages' links; the lead is told an admin changes those for now. */
  admin: boolean;
  /** Course details, in the editor. */
  detailsHref: string;
  /** An admin's links to where the other four are changed today; null for the lead. */
  older: { publicPage: string; cards: Record<OlderCourseCard, string> } | null;
};

/** The card, for the reader, on the run's own course; null when the course's gate refuses them. */
export async function loadCourseOwnPages(db: Firestore, user: SessionUser, run: { runId: string; courseId: string }): Promise<CourseOwnPagesCard | null> {
  if (!run.courseId) return null;
  const access = await courseOwnPagesGate(db, user, run.courseId);
  if (!access) return null;
  const admin = access.who === "admin";
  return {
    admin,
    detailsHref: editCoursePartPath(run.runId, "details"),
    older: admin
      ? {
          publicPage: olderPublicPagePath(run.courseId),
          cards: {
            rubric: olderCourseCardPath(run.courseId, "rubric"),
            routes: olderCourseCardPath(run.courseId, "routes"),
            predictions: olderCourseCardPath(run.courseId, "predictions"),
          },
        }
      : null,
  };
}
