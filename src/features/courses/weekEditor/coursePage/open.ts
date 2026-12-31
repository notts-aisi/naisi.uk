import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { redirect } from "next/navigation";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { isGuideDocName, readRunGlossary, readRunStartHere } from "@/lib/courses/guide/model";
import { guidePageMark } from "@/lib/courses/guide/pageSave";
import { startHereFacts } from "@/lib/courses/guide/slots";
import { guideEyebrow } from "@/lib/courses/guide/words";
import { intakeLedBy } from "@/lib/courses/intakeLead";
import { readNamingProgramme } from "@/lib/courses/programmeLead";
import { seeAsPath } from "@/lib/courses/seeItAs/roles";
import type { CoursePageFrameData, GlossaryEditorData, StartHereEditorData } from "@/lib/courses/weekEditor/coursePageData";
import { editCoursePagePath } from "@/lib/courses/weekEditor/pagePaths";
import { weeksPath } from "@/lib/courses/weeksTab/paths";
import { crestForCourse } from "@/lib/crests/resolve";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourse, normalizeCourseRun, type CourseDoc, type CourseRunDoc } from "@/lib/firestore/courses";
import { getSessionUser } from "../../runAccess";

/**
 * THE GATE A COURSE PAGE IN THE EDITOR ASKS FIRST (`/edit/[runId]/pages/[page]`),
 * and what Start here's page and the Glossary's are drawn from.
 *
 * WHO: an admin, or THE LEAD OF THE INTAKE that names the run while they
 * stand (`intakeLedBy`), the gate the page's Save asks; never a facilitator,
 * a reviewer or the lead of another course, and not the lead of a programme
 * on a combined form. Never in a view-as session: the admin there IS the
 * member, so they are sent to the member's own course page. Signed out: to
 * sign in, coming back here. Anybody else: to My programmes. Redirects, never
 * a 403, so a guessed run id learns nothing.
 *
 * WHICH RUNS: only a run an intake of a per-course term names. A run no
 * intake names (a combined form's) keeps today's loader on its Weeks tab, and
 * an admin is forwarded there with nothing drawn (a run no form names: My
 * programmes). A page name that is neither Start here nor the Glossary goes
 * back to the intake's Weeks tab.
 *
 * The tree's layout asks `requireCoursePageEditor`; the page asks it again
 * through `openCoursePageEditor`, on purpose: a page whose only protection is
 * a level above it loses it the day somebody widens that level.
 */

/** The gate alone: signed in, not a view-as session, and an admin or the lead of the intake that names the run. */
export async function requireCoursePageEditor(runId: string, page: string): Promise<{ db: Firestore; actor: SessionUser }> {
  const actor = await getSessionUser();
  if (!actor) redirect(`/login?next=${encodeURIComponent(editCoursePagePath(runId, page))}`);
  // In a view-as session the admin is the member: the member's own course page, never this one.
  if (markerIsLive(await getImpersonator(), actor.uid)) redirect(`/learn/${encodeURIComponent(runId)}`);
  const db = getAdminDb();
  if (!db) redirect("/learn");
  if (actor.role !== "admin" && (await intakeLedBy(db, actor, runId)) === null) redirect("/learn");
  return { db, actor };
}

/** Where a run no intake names keeps its course pages: the Weeks tab of the programme naming it, or My programmes. */
async function weeksTabToday(db: Firestore, runId: string): Promise<string> {
  const naming = await readNamingProgramme(db, runId);
  return naming ? weeksPath(naming.roundId, naming.programmeId) : "/learn";
}

/** A course page in the editor, opened: which page, and what it is drawn from. */
export type OpenedCoursePage = { page: "start-here"; data: StartHereEditorData } | { page: "glossary"; data: GlossaryEditorData };

/**
 * The gate, then the page the address names as the editor draws it (Start
 * here, or the Glossary with its terms in their stored order), or a forward
 * to where the page is changed today.
 */
export async function openCoursePageEditor(runId: string, page: string): Promise<OpenedCoursePage> {
  const { db } = await requireCoursePageEditor(runId, page);
  const intake = await intakeNamingRun(db, runId);
  if (!intake) redirect(await weeksTabToday(db, runId));
  const weeksHref = weeksPath(intake.termId, intake.intakeId);
  // Any other name is no page.
  if (!isGuideDocName(page)) redirect(weeksHref);
  const snap = await db.collection("courseRuns").doc(runId).get();
  const raw = snap.exists ? (snap.data() ?? {}) : null;
  // A run that is gone, or being destroyed, has no page to change.
  if (!raw || raw.destroying === true) redirect(weeksHref);
  const run = normalizeCourseRun(runId, raw);
  const courseSnap = run.courseId ? await db.collection("courses").doc(run.courseId).get() : null;
  const course = courseSnap?.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}) : null;
  const courseName = course?.title || run.courseTitle;
  const frame: CoursePageFrameData = { runId, courseName, termLabel: run.label, shownCrest: crestForCourse(course), weeksHref };
  const eyebrow = guideEyebrow(course?.kind ?? null, courseName);
  if (page === "glossary") return { page, data: glossaryData(raw, frame, eyebrow) };
  return { page, data: startHereData(raw, run, course, frame, eyebrow) };
}

/** Start here as the editor draws it. */
function startHereData(raw: Record<string, unknown>, run: CourseRunDoc, course: CourseDoc | null, frame: CoursePageFrameData, eyebrow: string): StartHereEditorData {
  const stored = readRunStartHere(raw);
  return {
    ...frame,
    eyebrow,
    seeItAsHref: seeAsPath(frame.runId, "participant", { kind: "start-here" }),
    stored: { title: stored?.title ?? "", lead: stored?.lead ?? [], sections: stored?.sections ?? [], credit: stored?.credit ?? [], mark: guidePageMark(stored) },
    // Each date as a participant reads it now, from the run and its course, as the member's page fills it.
    dates: startHereFacts(run, course ? { dayBeforeTime: course.dayBeforeDueTime } : null),
  };
}

/** The Glossary as the editor draws it: its terms in their stored order. */
function glossaryData(raw: Record<string, unknown>, frame: CoursePageFrameData, eyebrow: string): GlossaryEditorData {
  const stored = readRunGlossary(raw);
  return {
    ...frame,
    eyebrow,
    seeItAsHref: seeAsPath(frame.runId, "participant", { kind: "glossary" }),
    stored: {
      title: stored?.title ?? "",
      lead: stored?.lead ?? [],
      columns: stored?.columns ?? ["", ""],
      terms: stored?.terms ?? [],
      after: stored?.after ?? [],
      mark: guidePageMark(stored),
    },
  };
}
