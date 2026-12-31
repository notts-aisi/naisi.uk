import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { redirect } from "next/navigation";
import { isAddressableId } from "@/lib/addressableId";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { detailsMark, detailsOfCourse } from "@/lib/courses/courseOwnPages/details";
import type { CourseDetailsEditorData } from "@/lib/courses/courseOwnPages/editorData";
import { courseOwnPagesGate, intakesLedBy, type CourseOwnPagesAccess } from "@/lib/courses/courseOwnPages/gate";
import { olderPublicPagePath } from "@/lib/courses/courseOwnPages/paths";
import { publicPageFieldsOf, publicPageMark, type PublicPageEditorData } from "@/lib/courses/courseOwnPages/publicPage";
import { meetsLeadBar, readNamingProgramme } from "@/lib/courses/programmeLead";
import { editCoursePartPath } from "@/lib/courses/weekEditor/pagePaths";
import { weeksPath } from "@/lib/courses/weeksTab/paths";
import { crestForCourse } from "@/lib/crests/resolve";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_PAGES_COLLECTION, normalizeCoursePage } from "@/lib/firestore/coursePages";
import { normalizeCourse, normalizeCourseRun, type CourseDoc, type CourseRunDoc } from "@/lib/firestore/courses";
import { getSessionUser } from "../../runAccess";

/**
 * THE GATE THE COURSE'S OWN PAGES IN THE EDITOR ASK FIRST
 * (`/edit/[runId]/course/<part>`: Course details, and the public page), and
 * what each page is drawn from. One place, for every part.
 *
 * The run gives the course and the way back; the gate is the COURSE's
 * (`courseOwnPagesGate`, the one their Saves and every other page of the
 * course's own pages ask): an admin, or the lead of an intake of the run's
 * course that is not over, while they stand. Never a facilitator, a reviewer,
 * the lead of another course or of a programme on a combined form. Never in a
 * view-as session: the admin there IS the member, so they are sent to the
 * member's own course page. Signed out: to sign in, coming back to the part.
 * Anybody else, and a run that is not there: to My programmes. Redirects,
 * never a 403, so a guessed run id learns nothing.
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
 * programmes. A course that is not there, or being deleted, has nothing to
 * change: back to the intake's Weeks tab.
 *
 * The tree's layouts ask `requireCourseOwnPageEditor`; each page asks it
 * again through `openCourseOwnPage`, on purpose: a page whose only protection
 * is a level above it loses it the day somebody widens that level.
 */

/** The parts of the course's own pages in the editor, by the last part of their address. */
export type CourseOwnPart = "details" | "public-page";

/** What the gate hands on: the database, who is asking, the run, and what the course's gate admitted them as. */
type CourseOwnPageGate = { db: Firestore; actor: SessionUser; run: CourseRunDoc; access: CourseOwnPagesAccess };

/** The gate alone: signed in, not a view-as session, the run read, and the course's gate for the run's course. */
export async function requireCourseOwnPageEditor(runId: string, part: CourseOwnPart): Promise<CourseOwnPageGate> {
  const actor = await getSessionUser();
  if (!actor) redirect(`/login?next=${encodeURIComponent(editCoursePartPath(runId, part))}`);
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

/** What a page of the course's own pages opens on: the gate's answer, the run's id, the intake's Weeks tab and the course as read. */
export type OpenedCourseOwnPage = CourseOwnPageGate & { runId: string; weeksHref: string; course: CourseDoc };

/** The gate, then the run an intake names and its course, or a forward to where the course is changed today. */
export async function openCourseOwnPage(runId: string, part: CourseOwnPart): Promise<OpenedCourseOwnPage> {
  const { db, actor, run, access } = await requireCourseOwnPageEditor(runId, part);
  const intake = await intakeNamingRun(db, runId);
  // Another term's address is an admin's to be sent to; a lead of this course goes to their own courses.
  if (!intake) redirect(access.who === "admin" ? await weeksTabToday(db, runId) : "/learn");
  // Drawn as the intake's term, with its Weeks tab: for anybody but an admin, only an intake they lead.
  if (access.who !== "admin" && !(await leadsIntakeNaming(db, actor, runId, intake))) redirect("/learn");
  const weeksHref = weeksPath(intake.termId, intake.intakeId);
  const courseSnap = run.courseId && isAddressableId(run.courseId) ? await db.collection("courses").doc(run.courseId).get() : null;
  const raw = courseSnap?.exists ? (courseSnap.data() ?? {}) : null;
  // A course that is gone, or being deleted, has nothing to change.
  if (!raw || raw.destroying === true) redirect(weeksHref);
  return { db, actor, run, access, runId, weeksHref, course: normalizeCourse(run.courseId, raw) };
}

/** The frame's course, term, crest and way back, as every part draws them. Pure. */
function frameOf({ run, runId, weeksHref, course }: OpenedCourseOwnPage) {
  return { runId, courseName: course.title || run.courseTitle, termLabel: run.label, shownCrest: crestForCourse(course), weeksHref };
}

/** Course details as its page draws them, from what the page opened on. Pure. */
export function courseDetailsEditorData(opened: OpenedCourseOwnPage): CourseDetailsEditorData {
  const stored = detailsOfCourse(opened.course);
  return {
    ...frameOf(opened),
    courseId: opened.course.id,
    admin: opened.access.who === "admin",
    stored: { ...stored, mark: detailsMark(stored) },
  };
}

/**
 * The public page as its page draws it, from what the page opened on: the
 * course's page as stored (`coursePages/{courseId}`, none yet reading as the
 * empty page) with its mark, and the published courses other than this one,
 * by id, name and kind, for "Invites from". For an admin, the older public
 * page editor's address, where the pitch and the cover picture are changed.
 */
export async function publicPageEditorData(opened: OpenedCourseOwnPage): Promise<PublicPageEditorData> {
  const { db, access, course } = opened;
  const [pageSnap, published] = await Promise.all([
    db.collection(COURSE_PAGES_COLLECTION).doc(course.id).get(),
    db.collection("courses").where("status", "==", "published").get(),
  ]);
  const stored = publicPageFieldsOf(normalizeCoursePage(course.id, pageSnap.data() ?? {}));
  const inviteFrom = published.docs
    .map((doc) => normalizeCourse(doc.id, doc.data() ?? {}))
    .filter((each) => each.id !== course.id && each.status === "published")
    .map((each) => ({ id: each.id, title: each.title, kind: each.kind }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  return {
    ...frameOf(opened),
    courseId: course.id,
    courseTitle: course.title,
    olderHref: access.who === "admin" ? olderPublicPagePath(course.id) : null,
    inviteFrom,
    stored: { ...stored, mark: publicPageMark(stored) },
  };
}
