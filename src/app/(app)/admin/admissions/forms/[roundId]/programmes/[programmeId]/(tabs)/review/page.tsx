import IntakeReviewScreen from "@/features/applications/intakeReview/IntakeReviewScreen";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import { isAddressableId } from "@/lib/addressableId";
import { intakeRoleFor, readIntakeList, readReviewSetup } from "@/lib/applications/intakes/review/read";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { NO_FILTERS } from "@/lib/applications/intakes/review/parse";

/**
 * An intake's Review tab: "All applications" and "Reviewers and batches" for
 * its deciders (admins and the course's lead), "My queue" for everybody who
 * reviews. A reviewer is drawn "My queue" alone.
 *
 * Server-rendered on the Admin SDK for its first view, through the same
 * reader the GET route uses, which asks who the caller is on THIS intake
 * before it reads an application. Somebody with no role on it, and a
 * programme of Autumn's combined form, are shown the same "there is no
 * programme here".
 *
 * THIS PAGE IS NOT UNDER THE "ONE ADMIN USES A PAGE AT A TIME" LEASE: several
 * people review at once, and every write goes through a route that checks
 * inside a transaction (`src/features/admin/leaseExempt.ts`).
 */
export default async function IntakeReviewPage({
  params,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
}) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  if (!db || !isAddressableId(roundId) || !isAddressableId(programmeId)) return <NoProgrammeHere roundId={roundId} />;
  const role = await intakeRoleFor(db, user, roundId, programmeId);
  if (!role) return <NoProgrammeHere roundId={roundId} />;
  const decider = role === "admin" || role === "lead";
  const first = await readIntakeList(db, user, roundId, programmeId, decider ? "all" : "queue", NO_FILTERS);
  if (!first.ok) return <NoProgrammeHere roundId={roundId} />;
  const setup = decider ? await readReviewSetup(db, user, roundId, programmeId) : null;
  const base = `forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/review`;
  return (
    <IntakeReviewScreen
      paths={{ api: `/api/admissions/${base}`, page: `/admin/admissions/${base}` }}
      role={role}
      initialAll={first.value.view.kind === "all" ? first.value.view : null}
      initialSetup={setup && setup.ok ? setup.value : null}
      initialQueue={first.value.view.kind === "queue" ? first.value.view : null}
    />
  );
}
