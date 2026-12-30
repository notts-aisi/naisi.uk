import StartHereEditor from "@/features/courses/weekEditor/coursePage/StartHereEditor";
import { openStartHereEditor } from "@/features/courses/weekEditor/coursePage/open";

/**
 * A COURSE'S START HERE, IN THE EDITOR: a page of its own, with no site menu
 * and no intake tabs. Start here is drawn as a participant reads it, its
 * opening and its sections typed where they stand as one text editor (a
 * heading starts each section), its credit line typed at the foot, and
 * nothing typed reaches anybody until Save, which stores it in place, live at
 * once.
 *
 * FOR AN ADMIN AND THE INTAKE'S LEAD (`openStartHereEditor`, which asks the
 * gate the page's Save asks). A run no intake names keeps today's loader on
 * its Weeks tab, and whoever is admitted is forwarded there; the Glossary, for
 * now, is loaded there too. Everything the page reads is the run and its
 * course; nobody's work.
 */

export const dynamic = "force-dynamic";

export default async function CoursePageEditorPage({ params }: { params: Promise<{ runId: string; page: string }> }) {
  const { runId, page } = await params;
  const data = await openStartHereEditor(runId, page);
  return <StartHereEditor key={data.stored.mark} data={data} />;
}
