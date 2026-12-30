import WeekEditor from "@/features/courses/weekEditor/WeekEditor";
import { openWeekEditor } from "@/features/courses/weekEditor/open";

/**
 * ONE WEEK OF AN INTAKE'S COURSE, IN THE WEEK EDITOR: a page of its own, with
 * no site menu and no intake tabs. The week is drawn as a participant reads
 * it, each block selectable, the week's title and each section's title typed
 * in place, and nothing typed reaches anybody until Save.
 *
 * FOR AN ADMIN AND THE INTAKE'S LEAD (`openWeekEditor`, which asks the gate
 * every route the page calls asks). A run no intake names keeps the week page
 * it has today: whoever is admitted is forwarded there. Everything the page
 * reads is the run, its week, its course and the week's lock; nobody's work.
 */

export const dynamic = "force-dynamic";

export default async function WeekEditorPage({ params }: { params: Promise<{ runId: string; weekId: string }> }) {
  const { runId, weekId } = await params;
  const { data } = await openWeekEditor(runId, weekId);
  return <WeekEditor key={data.stored.mark} data={data} />;
}
