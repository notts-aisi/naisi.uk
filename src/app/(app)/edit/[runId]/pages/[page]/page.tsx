import GlossaryEditor from "@/features/courses/weekEditor/coursePage/GlossaryEditor";
import StartHereEditor from "@/features/courses/weekEditor/coursePage/StartHereEditor";
import { openCoursePageEditor } from "@/features/courses/weekEditor/coursePage/open";

/**
 * A COURSE'S START HERE OR GLOSSARY, IN THE EDITOR: a page of its own, with
 * no site menu and no intake tabs, drawn as a participant reads it and typed
 * where it stands, and nothing typed reaches anybody until Save, which stores
 * it in place, live at once.
 *
 *  - Start here: its opening and its sections as one text editor (a heading
 *    starts each section), a date from the course put in from the toolbar,
 *    never typed, and its credit line at the foot.
 *  - The Glossary: its opening, the table of terms (the two column headings,
 *    each term and what it means on a line each, each row's menu, Add a
 *    term) and the words after the table.
 *
 * FOR AN ADMIN AND THE INTAKE'S LEAD (`openCoursePageEditor`, which asks
 * the gate the page's Save asks). A run no
 * intake names keeps today's loader on its Weeks tab, and whoever is admitted
 * is forwarded there. Everything the page reads is the run and its course;
 * nobody's work.
 */

export const dynamic = "force-dynamic";

export default async function CoursePageEditorPage({ params }: { params: Promise<{ runId: string; page: string }> }) {
  const { runId, page } = await params;
  const opened = await openCoursePageEditor(runId, page);
  if (opened.page === "glossary") return <GlossaryEditor key={opened.data.stored.mark} data={opened.data} />;
  return <StartHereEditor key={opened.data.stored.mark} data={opened.data} />;
}
