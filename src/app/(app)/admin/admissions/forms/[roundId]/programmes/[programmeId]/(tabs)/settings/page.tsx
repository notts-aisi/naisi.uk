import { redirect } from "next/navigation";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import IntakeSettings from "@/features/applications/intakeSetUp/IntakeSettings";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { loadIntakeSetUp } from "@/lib/applications/intakes/setUp/load";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * AN INTAKE'S SETTINGS: everything an intake of a per-course term is set to,
 * in one place, for an admin and the intake's lead (`loadIntakeSetUp`): its
 * dates and weeks, its places and groups, how people join, and who leads and
 * reviews it, with what only an admin may change shown as such.
 *
 * Its reviewer is sent to Review, where their queue is; anybody else is shown
 * there is no programme here. A programme on a combined form keeps its own
 * Settings tab (`setup`): it is sent to its own address.
 */
export default async function IntakeSettingsPage({ params }: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const now = new Date();
  const outcome = db ? await loadIntakeSetUp(db, user, roundId, programmeId, now) : null;
  if (!outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  const base = `${applicationFormPath(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
  if (outcome.status === "not-yours") redirect(`${base}/review`);
  if (outcome.status === "combined") redirect(base);
  return <IntakeSettings view={outcome.view} now={now.toISOString()} />;
}
