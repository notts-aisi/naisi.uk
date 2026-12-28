import { redirect } from "next/navigation";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import RunBlank from "@/features/applications/groups/RunBlank";
import WeeksNotYours from "@/features/applications/weeks/WeeksNotYours";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { seeAsPath } from "@/lib/courses/seeItAs/roles";
import { readTabRun } from "@/lib/courses/weeksTab/load";
import { weekNumberOfId, weeksPath } from "@/lib/courses/weeksTab/paths";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * THE WEEK'S OLD "PREVIEW AS A FELLOW" ADDRESS: it now opens "See it as" for a
 * participant on the same week (`/see-as/[runId]/participant/weeks/[n]`),
 * with the group asked for (`?group=<id>`) carried across. For an admin and
 * the programme's or intake's lead (`loadHubProgrammeRun`), as the tab is;
 * "See it as" asks its own gate again. It reads nothing else and writes
 * nothing.
 */
export default async function PreviewWeekPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string; weekId: string }>;
  searchParams: Promise<{ group?: string | string[] }>;
}) {
  const [{ roundId, programmeId, weekId }, query, user] = await Promise.all([params, searchParams, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") return <WeeksNotYours roundId={roundId} programmeId={programmeId} perCourse={outcome.perCourse} />;
  const { view } = outcome;
  if (!view.run) return <RunBlank view={view} />;
  const run = await readTabRun(db, view.run.id);
  if (!run) return <RunBlank view={{ ...view, blank: "run-gone" }} />;
  const weekNumber = weekNumberOfId(weekId);
  const inPlan = weekNumber !== null && run.weekPlan.some((entry) => entry.kind === "week" && entry.weekNumber === weekNumber);
  if (weekNumber === null || !inPlan) redirect(weeksPath(view.roundId, view.programmeId));
  const asked = Array.isArray(query.group) ? query.group[0] : query.group;
  redirect(seeAsPath(run.id, "participant", { kind: "week", weekNumber }, asked ?? null));
}
