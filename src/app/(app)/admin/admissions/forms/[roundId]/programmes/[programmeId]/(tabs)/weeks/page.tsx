import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import RunBlank from "@/features/applications/groups/RunBlank";
import CourseDocuments from "@/features/applications/weeks/CourseDocuments";
import CourseOwnPages from "@/features/applications/weeks/CourseOwnPages";
import OutlineHead from "@/features/applications/weeks/outline/OutlineHead";
import OutlineWeeks from "@/features/applications/weeks/outline/OutlineWeeks";
import WeeksList from "@/features/applications/weeks/WeeksList";
import styles from "@/features/applications/weeks/weeks.module.css";
import WeeksNotYours from "@/features/applications/weeks/WeeksNotYours";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { loadCourseOwnPages } from "@/lib/courses/courseOwnPages/card";
import { facilitatorGuideReader, facilitatorGuideWriter } from "@/lib/courses/facilitatorGuide/access";
import { readCourseDocumentsLoaded, readGuideIndex } from "@/lib/courses/facilitatorGuide/store";
import { loadCourseDocuments } from "@/lib/courses/weeksTab/documents";
import { loadWeekPlanView } from "@/lib/courses/weekPlanEdit/view";
import { loadWeeksTabRead } from "@/lib/courses/weeksTab/load";
import { loadOutline } from "@/lib/courses/weeksTab/outline";
import { getAdminDb } from "@/lib/firebase/admin";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * One programme's Weeks tab: first the course's documents (the run's Start
 * here and Glossary, the course's Handbook and Printables) for an admin, and
 * one line for the lead (`loadCourseDocuments`; the course's two are read
 * here, behind `facilitatorGuideWriter`); then when weeks open, "Copy weeks
 * from the course", and every week of the run the programme names, in order,
 * with its state, first session, ready-by day and owner, each a link to the
 * week's own page, and the run's breaks between them; with the plan's
 * controls, each only where its route would take it now
 * (`loadWeekPlanView`, the same judgement the route asks).
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadHubProgrammeRun`), decided from
 * the form before the run is read, as the programme's other run tabs are. A
 * term of either kind: a programme on a combined form, or an intake of a
 * per-course term, whose run is its own. A
 * reviewer is told the tab is the lead's and an admin's; anybody with no
 * role on the programme is shown there is no programme here (the layout's).
 * A week whose first session has started offers its review to an admin, and
 * says "admins only" to the lead.
 *
 * AN INTAKE'S TAB IS DRAWN AS ITS OUTLINE (`OutlineHead`, `OutlineWeeks`),
 * the head first, then the weeks, then the course's documents: each week's
 * sections and minutes, what a draft lacks by name, whether participants can
 * open it, who has it open in the editor, and Edit or Read it
 * (`loadOutline`, from the week documents the tab's loader read); for an
 * admin, whether the course's guide holds each week's session plan, read
 * here behind the guide's own gates, as the course's two documents are, and
 * nothing said of any week when the guide could not be read; the lead is
 * read nothing of the guide. Under the course pages, the course's own pages
 * (`loadCourseOwnPages`: its details, its public page, its rubric, routes and
 * predictions), for whoever the course's own gate admits. A programme on a
 * combined form keeps its list (`WeeksList`) as it is, under the course's
 * documents.
 */
export default async function ProgrammeWeeksPage({
  params,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
}) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") return <WeeksNotYours roundId={roundId} programmeId={programmeId} perCourse={outcome.perCourse} />;
  const { view } = outcome;
  if (!view.run) return <RunBlank view={view} />;
  const read = await loadWeeksTabRead(db, view.run.id, view.programmeName, user);
  if (!read) return <RunBlank view={{ ...view, blank: "run-gone" }} />;
  const { tab, weekDocs } = read;
  // The course's Handbook and Printables, for an admin alone, read only once
  // the facilitator guide's loader gate has admitted them for this course.
  const writer = user.role === "admin" && tab.courseId ? await facilitatorGuideWriter(db, user, tab.courseId) : null;
  const now = new Date();
  const perCourse = isPerCourseReading(outcome.form);
  // The outline's facilitators' column, for an admin alone: the guide's own reader, asked once its loader's gate has admitted them.
  const guideReader = perCourse && writer ? await facilitatorGuideReader(db, user, tab.courseId) : null;
  const [course, plan, outline, guide] = await Promise.all([
    writer ? readCourseDocumentsLoaded(db, writer, ["handbook", "printables"]) : Promise.resolve(null),
    loadWeekPlanView(db, tab.runId, now),
    perCourse ? loadOutline(db, tab, weekDocs, user, perCourse, now) : Promise.resolve(null),
    guideReader ? readGuideIndex(db, guideReader) : Promise.resolve(null),
  ]);
  const [documents, ownPages] = await Promise.all([
    loadCourseDocuments(db, user, { runId: tab.runId }, course),
    outline ? loadCourseOwnPages(db, user, { runId: tab.runId, courseId: tab.courseId }) : Promise.resolve(null),
  ]);
  // Which weeks' session plans the course's guide holds, by title alone, for an admin; "not read" when the guide could not be read, so no week is said to have none.
  const planWeeks =
    view.viewer !== "admin" ? null : guide ? new Set(guide.weeks.filter((week) => week.plan !== null).map((week) => week.weekNumber)) : ("not read" as const);
  const card = <CourseDocuments runId={tab.runId} courseId={tab.courseId} documents={documents} />;
  return (
    <div className={styles.stack}>
      {outline ? (
        <>
          <OutlineHead roundId={view.roundId} programmeId={view.programmeId} plan={plan} />
          <OutlineWeeks
            tab={tab}
            rows={outline}
            roundId={view.roundId}
            programmeId={view.programmeId}
            review={{ viewer: view.viewer, now }}
            plan={plan}
            planWeeks={planWeeks}
          />
          {card}
          {ownPages && <CourseOwnPages card={ownPages} />}
        </>
      ) : (
        <>
          {card}
          <WeeksList
            tab={tab}
            roundId={view.roundId}
            programmeId={view.programmeId}
            review={{ viewer: view.viewer, now }}
            plan={plan}
            perCourse={perCourse}
          />
        </>
      )}
    </div>
  );
}
