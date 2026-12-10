import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import OneApplication from "@/features/applications/intakeReview/OneApplication";
import NotHere from "@/features/applications/review/NotHere";
import { isAddressableId } from "@/lib/addressableId";
import { readIntakeApplication } from "@/lib/applications/intakes/review/read";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * One application of an intake, opened to review it.
 *
 * Server-rendered on the Admin SDK through the reader the GET route uses,
 * which asks who the caller is on this intake, whether this application is
 * theirs to read (their batch, the mode, and never their own) and what each
 * role is shown. A reviewer's page holds no address and nothing of another
 * reviewer's. Somebody with no claim on it is shown the same "not here" as
 * for one that does not exist.
 *
 * THIS PAGE STANDS ALONE (outside the `(tabs)` group, so it is drawn with no
 * programme head), and is not under the one-admin-at-a-time lease
 * (`src/features/admin/leaseExempt.ts`): reviewers work in parallel and every
 * write is a transaction. The key is the applicant, so moving to the next
 * one starts from that application's own state.
 */
export default async function IntakeApplicationPage({
  params,
}: {
  params: Promise<{ roundId: string; programmeId: string; uid: string }>;
}) {
  const [{ roundId, programmeId, uid }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const result =
    db && isAddressableId(roundId) && isAddressableId(programmeId) && isAddressableId(uid)
      ? await readIntakeApplication(db, user, roundId, programmeId, uid)
      : null;
  if (!result || !result.ok) {
    return (
      <ApplicationsRoot>
        <NotHere what="application" />
      </ApplicationsRoot>
    );
  }
  const base = `forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/review`;
  return (
    <OneApplication
      key={uid}
      application={result.value.application}
      api={`/api/admissions/${base}`}
      back={`/admin/admissions/${base}`}
      admin={result.value.role === "admin"}
    />
  );
}
