import ApplicationsViews from "@/features/applications/intakeReview/ApplicationsViews";
import OffersScreen from "@/features/applications/intakeReview/OffersScreen";
import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import { isAddressableId } from "@/lib/addressableId";
import { loadOffersView } from "@/lib/applications/intakes/decide/offers";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * An intake's Offers, a view of its Applications tab under the tab's row of
 * views: where everybody whose application the committee reads stands, a row
 * a person with four pills in their one order (Course review, Decision,
 * Place, Group), what needs the reader first, and the waiting list under it.
 * Applicants never see it.
 *
 * For the intake's deciders alone (an admin, or its lead), worked out on the
 * server (`loadOffersView`), never with the reader's own application in it.
 * The intake's reviewer is turned away as every page of an intake that is not
 * theirs turns them away, with the way to its Review. Everybody else, a view-as
 * session, a programme of Autumn's combined form and a course people join by
 * invitation are shown "there is no programme here".
 *
 * Needs you sits above the table: each person past their day to reply by or
 * after three reminders, with "Remind", "Give more time" and "Withdraw the
 * offer", and "Remind everyone who hasn't answered". Its buttons press the
 * deciding routes, which ask everything again; the page itself writes
 * nothing. Each person's name and the waiting list's two buttons open their
 * application, where the decide panel and the interview dialog are.
 *
 * THIS PAGE IS NOT UNDER THE "ONE ADMIN USES A PAGE AT A TIME" LEASE, as the
 * Applications tab's other pages are not (`src/features/admin/leaseExempt.ts`):
 * every press on it is a route that asks everything again and claims before it
 * emails.
 */
export default async function IntakeOffersPage({ params }: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  if (!db || !isAddressableId(roundId) || !isAddressableId(programmeId)) return <NoProgrammeHere roundId={roundId} />;
  const outcome = await loadOffersView(db, user, roundId, programmeId);
  if (outcome.status === "reviewer") {
    return (
      <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title="Offers are for the lead and admins">
        This course’s lead and admins decide its applications and follow each offer. You can still read the applications.
      </ReviewerRefusal>
    );
  }
  if (outcome.status !== "ok") return <NoProgrammeHere roundId={roundId} />;
  const { view } = outcome;
  return (
    <>
      <ApplicationsViews roundId={roundId} programmeId={programmeId} current="offers" counts={view.counts} />
      <OffersScreen view={view} />
    </>
  );
}
