import CourseDetailsEditor from "@/features/courses/weekEditor/courseDetails/CourseDetailsEditor";
import { courseDetailsEditorData, openCourseOwnPage } from "@/features/courses/weekEditor/courseDetails/open";

/**
 * A COURSE'S DETAILS, IN THE EDITOR: a page of its own, with no site menu and
 * no intake tabs. Six fields the course already has (its name, tagline, hours
 * a week, crest, colour and the line on certificates), typed where they stand,
 * and nothing typed reaches anybody until Save, which stores them in place.
 * The name is an admin's to change; anybody else is shown it, with a line
 * that says so.
 *
 * FOR AN ADMIN AND THE LEAD OF AN INTAKE OF THE COURSE THAT IS NOT OVER
 * (`openCourseOwnPage`, which asks the course's own gate, the one the Save
 * asks). A run no intake names keeps the older course page: an admin is
 * forwarded to its Weeks tab, anybody else to My programmes, as is anybody
 * but an admin on a run of an intake they do not lead. Everything the page
 * reads is the run and its course; nobody's work.
 */

export const dynamic = "force-dynamic";

export default async function CourseDetailsEditorPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const opened = await openCourseOwnPage(runId, "details");
  const data = courseDetailsEditorData(opened);
  return <CourseDetailsEditor key={data.stored.mark} data={data} />;
}
