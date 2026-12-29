import { redirect } from "next/navigation";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import IntakeHome from "@/features/applications/intakeHome/IntakeHome";
import { applicationFormPath } from "@/lib/applications/editor/olderRounds";
import { loadIntakeHome } from "@/lib/applications/intakes/home/load";
import { joinsByInvitation } from "@/lib/applications/intakes/review/world";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * AN INTAKE'S HOME: the first page of an intake of a per-course term, for an
 * admin and the intake's lead. The milestone line, Needs you, This week (or,
 * while groups are being made, the groups) and People, each worked out from
 * records at every load (`loadIntakeHome`).
 *
 * The intake's own address forwards an admin and its lead here. Its reviewer
 * is sent to Review, where their queue is, as the intake's own address sends
 * them, except on a course people join by invitation, which has no Review:
 * there they are shown there is no programme here, as anybody else is. A
 * programme on a combined form has no home: it is sent to its own address,
 * which forwards to its Overview.
 */
export default async function IntakeHomePage({ params }: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadIntakeHome(db, user, roundId, programmeId) : null;
  if (!outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  const base = `${applicationFormPath(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
  if (outcome.status === "not-yours") {
    // A course people join by invitation has no Review to send its reviewer to.
    if (db && (await joinsByInvitation(db, roundId, programmeId))) return <NoProgrammeHere roundId={roundId} />;
    redirect(`${base}/review`);
  }
  if (outcome.status === "combined") redirect(base);
  return <IntakeHome home={outcome.home} />;
}
