import PublicPageEditor from "@/features/courses/weekEditor/publicPage/PublicPageEditor";
import { openCourseOwnPage, publicPageEditorData } from "@/features/courses/weekEditor/courseDetails/open";

/**
 * A COURSE'S PUBLIC PAGE, IN THE EDITOR: a page of its own, with no site menu
 * and no intake tabs. The older public page editor's form, but the pitch and
 * the cover picture, which stay there, with each journey step's date chosen
 * as a day; nothing typed reaches anybody until Save, which stores it in
 * place, and the course's public page draws it as it always has.
 *
 * FOR AN ADMIN AND THE LEAD OF AN INTAKE OF THE COURSE THAT IS NOT OVER
 * (`openCourseOwnPage`, which asks the course's own gate, the one the Save
 * asks). A run no intake names keeps the older course page: an admin is
 * forwarded to its Weeks tab, anybody else to My programmes, as is anybody
 * but an admin on a run of an intake they do not lead. Everything the page
 * reads is the run, its course, the course's page and the published courses'
 * names; nobody's work.
 */

export const dynamic = "force-dynamic";

export default async function CoursePublicPageEditorPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const opened = await openCourseOwnPage(runId, "public-page");
  const data = await publicPageEditorData(opened);
  return <PublicPageEditor key={data.stored.mark} data={data} />;
}
