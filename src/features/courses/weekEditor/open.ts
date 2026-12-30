import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { redirect } from "next/navigation";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { readNamingProgramme } from "@/lib/courses/programmeLead";
import { WEEK_BLOCK_LIMITS } from "@/lib/courses/weekBlocks/limits";
import { allBlocks, isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { blockCounts, readWeekWork, type BlockCounts } from "@/lib/courses/weekEdit/counts";
import { loadEditWeek, weekEditGate, type EditWeek } from "@/lib/courses/weekEdit/gate";
import { lockStateFor, readHold, weekLockRef } from "@/lib/courses/weekEdit/lock";
import { saveMarkOf } from "@/lib/courses/weekEdit/saveWeek";
import type { WeekEditorData } from "@/lib/courses/weekEditor/pageData";
import { editWeekPath } from "@/lib/courses/weekEditor/paths";
import { publicPageDrawsWeeksOf } from "@/lib/courses/weekEditor/publicMarks";
import { isTestCopy } from "@/lib/courses/weekEditor/testCopy";
import { groupsEmailedOnReady } from "@/lib/courses/weekEmails/onReady";
import { weekIsReady } from "@/lib/courses/weekReady";
import { weekOwnersOf } from "@/lib/courses/weeksTab/load";
import { weeksPath } from "@/lib/courses/weeksTab/paths";
import { crestForCourse } from "@/lib/crests/resolve";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_FIELD_LIMITS, normalizeCourse, type CourseWeekDoc } from "@/lib/firestore/courses";
import { getSessionUser } from "../runAccess";

/**
 * THE GATE THE WEEK EDITOR'S PAGE ASKS FIRST, and what the page is drawn from.
 *
 * WHO: an admin, or the lead of the programme or intake that names the run
 * while they stand: `weekEditGate`, the very gate every route the page calls
 * asks (the Save, the lock). Never in a view-as session: the admin there IS
 * the member, so they are sent to the member's own course page. Signed out:
 * to sign in, coming back here. Anybody else: to My programmes. Redirects,
 * never a 403, so a guessed run id learns nothing.
 *
 * WHICH WEEKS: only a week of a run an intake of a per-course term names
 * (`intakeNamingRun`). A run no intake names (Autumn's combined form, and any
 * run no form names) keeps the week page it has today, and whoever this gate
 * admits is forwarded there with nothing drawn: the Weeks tab's week page of
 * the programme naming it (a run no form names: My programmes). A week the run's plan
 * does not hold goes back to the intake's Weeks tab; a week written the
 * older way, with content the editor cannot hold, goes to its page on that
 * tab, where it is changed by pasting as today.
 *
 * The tree's layout asks `requireWeekEditor`; the page asks it again through
 * `openWeekEditor`, on purpose: a page whose only protection is a level above
 * it loses it the day somebody widens that level.
 */

/** The gate alone: signed in, not a view-as session, and an admin or the run's lead (`weekEditGate`). */
export async function requireWeekEditor(runId: string, weekId: string): Promise<{ db: Firestore; actor: SessionUser }> {
  const actor = await getSessionUser();
  if (!actor) redirect(`/login?next=${encodeURIComponent(editWeekPath(runId, weekId))}`);
  // In a view-as session the admin is the member: the member's own course page, never this one.
  if (markerIsLive(await getImpersonator(), actor.uid)) redirect(`/learn/${encodeURIComponent(runId)}`);
  const db = getAdminDb();
  if (!db) redirect("/learn");
  const gated = await weekEditGate(db, actor, { runId, weekId });
  if (!gated.ok) redirect("/learn");
  return { db, actor };
}

/** A page not written as blocks that holds the older kind of content, which the editor cannot hold (the Save refuses it). */
function holdsOlderContent(week: CourseWeekDoc): boolean {
  return week.guideBlocks.length > 0 || week.materials.length > 0 || week.exercises.length > 0 || week.checklist.length > 0;
}

/**
 * Where a week of a run no intake names is changed today: the week's page on
 * the Weeks tab of the programme naming it. A run no form names at all has no
 * Weeks tab (only an admin passes the gate for one): My programmes, never a
 * door into the older course editor, which is being retired.
 */
async function weekPageToday(db: Firestore, runId: string, weekId: string): Promise<string> {
  const naming = await readNamingProgramme(db, runId);
  return naming ? weeksPath(naming.roundId, naming.programmeId, weekId) : "/learn";
}

export type OpenedWeekEditor = { db: Firestore; actor: SessionUser; loaded: EditWeek; data: WeekEditorData };

/** The gate, then the week as the page draws it, or a forward to where the week is changed today. */
export async function openWeekEditor(runId: string, weekId: string): Promise<OpenedWeekEditor> {
  const { db, actor } = await requireWeekEditor(runId, weekId);
  const intake = await intakeNamingRun(db, runId);
  if (!intake) redirect(await weekPageToday(db, runId, weekId));
  const loaded = await loadEditWeek(db, runId, weekId);
  if ("status" in loaded) redirect(weeksPath(intake.termId, intake.intakeId));
  if (loaded.exists && !isBlockWeek(loaded.week) && holdsOlderContent(loaded.week)) redirect(weeksPath(intake.termId, intake.intakeId, weekId));

  const { run, week, weekNumber, exists } = loaded;
  const blocks = isBlockWeek(week) ? week.blocks : [];
  const [courseSnap, lockSnap, work, owners, readyEmails] = await Promise.all([
    run.courseId ? db.collection("courses").doc(run.courseId).get() : Promise.resolve(null),
    weekLockRef(db, runId, weekId).get(),
    // What people have done with each block, read as the editor's own read reads it: counts only.
    readWeekWork(db, runId, weekId, blocks),
    // Who the week's owner can be, named as the Weeks tab's Owner list names them to this reader.
    weekOwnersOf(db, run, actor),
    // The groups marking it ready would email at the next check, as the Weeks tab's week page reads them beside its Mark ready.
    groupsEmailedOnReady(db, run, weekNumber, new Date()),
  ]);
  const course = courseSnap?.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}) : null;
  const lock = await lockStateFor(db, readHold(lockSnap), actor.uid, weekNumber, new Date());
  const counts: Record<string, BlockCounts> = {};
  for (const block of allBlocks(blocks)) {
    const each = blockCounts(block, work);
    if (each.ticks > 0 || each.answers > 0 || each.sent > 0) counts[block.id] = each;
  }
  const data: WeekEditorData = {
    runId,
    weekId,
    weekNumber,
    totalWeeks: run.weekPlan.filter((entry) => entry.kind === "week").length,
    courseName: course?.title || run.courseTitle,
    termLabel: run.label,
    shownCrest: crestForCourse(course),
    weeksHref: weeksPath(intake.termId, intake.intakeId),
    stored: { title: week.title, summary: week.summary, blocks, mark: saveMarkOf({ title: week.title, summary: week.summary, blocks }) },
    // Ready as the one answer gives it (`weekIsReady`: only on a published week).
    facts: { published: exists && week.published === true, ready: exists && weekIsReady(week), ownerUid: exists ? week.ownerUid : null },
    owners,
    counts,
    lock,
    publicPage: { drawsWeeks: publicPageDrawsWeeksOf(course, run) },
    limits: { weekTitle: COURSE_FIELD_LIMITS.weekTitle, sectionTitle: WEEK_BLOCK_LIMITS.partTitle },
    dayBeforeTime: loaded.dayBeforeTime,
    testCopy: isTestCopy(process.env),
    readyEmails,
  };
  return { db, actor, loaded, data };
}
