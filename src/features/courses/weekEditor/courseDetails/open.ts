import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { redirect } from "next/navigation";
import { isAddressableId } from "@/lib/addressableId";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { detailsMark, detailsOfCourse } from "@/lib/courses/courseOwnPages/details";
import type { CourseDetailsEditorData } from "@/lib/courses/courseOwnPages/editorData";
import { courseOwnPagesGate, intakesLedBy, type CourseOwnPagesAccess } from "@/lib/courses/courseOwnPages/gate";
import { meetsLeadBar, readNamingProgramme } from "@/lib/courses/programmeLead";
import { editCoursePartPath } from "@/lib/courses/weekEditor/pagePaths";
import { weeksPath } from "@/lib/courses/weeksTab/paths";
import { crestForCourse } from "@/lib/crests/resolve";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourse, normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { getSessionUser } from "../../runAccess";

/**
 * THE GATE COURSE DETAILS IN THE EDITOR ASKS FIRST (`/edit/[runId]/course/details`),
 * and what its page is drawn from.
 *
 * The run gives the course and the way back; the gate is the COURSE's
 * (`courseOwnPagesGate`, the one its Save and every other page of the course's
 * own pages ask): an admin, or the lead of an intake of the run's course that
 * is not over, while they stand. Never a facilitator, a reviewer, the lead of
 * another course or of a programme on a combined form. Never in a view-as
 * session: the admin there IS the member, so they are sent to the member's own
 * course page. Signed out: to sign in, coming back here. Anybody else, and a
 * run that is not there: to My programmes. Redirects, never a 403, so a guessed
 * run id learns nothing.
 *
 * WHICH RUNS: a run an intake of a per-course term names, reached from that
 * intake's Weeks tab. A run no intake names (a combined form's) keeps the
 * older course page: an admin is forwarded to the Weeks tab of the programme
 * naming it (a run no form names: My programmes), and anybody else the gate
 * admits (the lead of an intake of the same course in another term) to My
 * programmes, never to another term's address. The same for a run ANOTHER
 * intake names: the page is drawn as that intake's term, with its Weeks tab
 * as the way back, so anybody but an admin is drawn it only when that intake
 * is one they lead (`intakesLedBy`, the gate's own list of the intakes a
 * standing lead leads), and anybody else the gate admits goes to My
 * programmes. A course that is not there, or being deleted, has no details
 * to change: back to the intake's Weeks tab.
 *
 * The tree's layout asks `requireCourseDetailsEditor`; the page asks it again
 * through `openCourseDetails`, on purpose: a page whose only protection is a
 * level above it loses it the day somebody widens that level.
 */

/** The gate alone: signed in, not a view-as session, the run read, and the course's gate for the run's course. */
export async function requireCourseDetailsEditor(
  runId: string,
): Promise<{ db: Firestore; actor: SessionUser; run: CourseRunDoc; access: CourseOwnPagesAccess }> {
  const actor = await getSessionUser();
  if (!actor) redirect(`/login?next=${encodeURIComponent(editCoursePartPath(runId, "details"))}`);
  // In a view-as session the admin is the member: the member's own course page, never this one.
  if (markerIsLive(await getImpersonator(), actor.uid)) redirect(`/learn/${encodeURIComponent(runId)}`);
  const db = getAdminDb();
  if (!db) redirect("/learn");
  // Nobody below the lead's bar who is not an admin can be admitted, so nothing is read for them.
  if (actor.role !== "admin" && !meetsLeadBar(actor)) redirect("/learn");
  const snap = isAddressableId(runId) ? await db.collection("courseRuns").doc(runId).get() : null;
  if (!snap?.exists) redirect("/learn");
  const run = normalizeCourseRun(runId, snap.data() ?? {});
  const access = await courseOwnPagesGate(db, actor, run.courseId);
  if (!access) redirect("/learn");
  return { db, actor, run, access };
}

/** Where a run no intake names keeps its course: the Weeks tab of the programme naming it, or My programmes. */
async function weeksTabToday(db: Firestore, runId: string): Promise<string> {
  const naming = await readNamingProgramme(db, runId);
  return naming ? weeksPath(naming.roundId, naming.programmeId) : "/learn";
}

/** Whether the intake naming the run is one the caller leads while they stand: an entry of `intakesLedBy` for that intake and run. */
async function leadsIntakeNaming(db: Firestore, actor: SessionUser, runId: string, intake: { termId: string; intakeId: string }): Promise<boolean> {
  const led = intakesLedBy(actor, await listTermsForHub(db));
  return led.some((each) => each.runId === runId && each.roundId === intake.termId && each.programmeId === intake.intakeId);
}

/** The gate, then the course's details as the page draws them, or a forward to where the course is changed today. */
export async function openCourseDetails(runId: string): Promise<CourseDetailsEditorData> {
  const { db, actor, run, access } = await requireCourseDetailsEditor(runId);
  const intake = await intakeNamingRun(db, runId);
  // Another term's address is an admin's to be sent to; a lead of this course goes to their own courses.
  if (!intake) redirect(access.who === "admin" ? await weeksTabToday(db, runId) : "/learn");
  // Drawn as the intake's term, with its Weeks tab: for anybody but an admin, only an intake they lead.
  if (access.who !== "admin" && !(await leadsIntakeNaming(db, actor, runId, intake))) redirect("/learn");
  const weeksHref = weeksPath(intake.termId, intake.intakeId);
  const courseSnap = run.courseId && isAddressableId(run.courseId) ? await db.collection("courses").doc(run.courseId).get() : null;
  const raw = courseSnap?.exists ? (courseSnap.data() ?? {}) : null;
  // A course that is gone, or being deleted, has no details to change.
  if (!raw || raw.destroying === true) redirect(weeksHref);
  const course = normalizeCourse(run.courseId, raw);
  const stored = detailsOfCourse(course);
  return {
    runId,
    courseName: course.title || run.courseTitle,
    termLabel: run.label,
    shownCrest: crestForCourse(course),
    weeksHref,
    courseId: course.id,
    admin: access.who === "admin",
    stored: { ...stored, mark: detailsMark(stored) },
  };
}
