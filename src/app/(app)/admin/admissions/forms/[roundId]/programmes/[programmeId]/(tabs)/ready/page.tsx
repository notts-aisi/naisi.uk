import ReadyToSendScreen from "@/features/applications/intakeReview/ReadyToSendScreen";
import ApplicationsViews from "@/features/applications/intakeReview/ApplicationsViews";
import EarlyRoundHead from "@/features/applications/intakeReview/EarlyRoundHead";
import { readEarlyRound } from "@/lib/applications/intakes/review/earlyRound";
import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import { isAddressableId } from "@/lib/addressableId";
import { readReadyToSend } from "@/lib/applications/intakes/decide/read";
import { readApplicationsCounts } from "@/lib/applications/intakes/review/applicationsCounts";
import { intakeRoleFor } from "@/lib/applications/intakes/review/read";
import { joinsByInvitation } from "@/lib/applications/intakes/review/world";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * An intake's Ready to send, with On hold and Interviews, a view of its
 * Applications tab under the tab's row of views (`ApplicationsViews`): for
 * its deciders alone (an admin, or the course's lead). The intake's reviewer is
 * turned away as every other page of an intake turns them away, with the way
 * to its Review tab (`ReviewerRefusal`), asked of the term alone once the
 * reader has said no. The lead of another intake, somebody with no role on
 * it and a programme of Autumn's combined form are all shown the same "there
 * is no programme here", as before.
 *
 * A COURSE PEOPLE JOIN BY INVITATION keeps this page, for an admin and its
 * lead: its invitation email is tested here. It has no Applications tab, so
 * this is its one page about applications, drawn with no row of views and no
 * early round, and nothing on it leads to a Review, Offers or Questions it
 * does not have. Its reviewer, whom every other page would send to a Review
 * this course does not have, is shown "there is no programme here", as its
 * Review, Offers and Questions show everybody.
 *
 * Server-rendered on the Admin SDK for its first view, through the reader the
 * GET route uses, which asks who the caller is on THIS intake. Above it, once
 * the early deadline has passed, the early round is named: how many were sent
 * by the deadline, when their decisions are due, and how many since
 * (`readEarlyRound`). THIS PAGE IS
 * NOT UNDER THE "ONE ADMIN USES A PAGE AT A TIME" LEASE, as the review pages
 * are not (`src/features/admin/leaseExempt.ts`): every write goes through a
 * route that asks again inside its transaction.
 */
export default async function IntakeReadyPage({ params }: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  if (!db || !isAddressableId(roundId) || !isAddressableId(programmeId)) return <NoProgrammeHere roundId={roundId} />;
  // Asked of the term alone: a course people join by invitation has no Applications tab, and no Review.
  const invitation = await joinsByInvitation(db, roundId, programmeId);
  const first = await readReadyToSend(db, user, roundId, programmeId);
  if (!first.ok) {
    // The role alone, from the term: an intake's reviewer, and nobody else, is sent to its Review, if it has one.
    if (!invitation && (await intakeRoleFor(db, user, roundId, programmeId)) === "reviewer") {
      return (
        <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title="Ready to send is for the lead and admins">
          This course’s lead and admins decide its applications and send what they decided. You can still read the applications.
        </ReviewerRefusal>
      );
    }
    return <NoProgrammeHere roundId={roundId} />;
  }
  const base = `forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
  const screen = <ReadyToSendScreen paths={{ api: `/api/admissions/${base}/decide`, page: `/admin/admissions/${base}/ready` }} initial={first.value} />;
  // A course people join by invitation: this page alone, with no row of views and no early round.
  if (invitation) return screen;
  // The tab's views with their numbers (this page's own count of what waits), and the early round, named, once its deadline has passed.
  const counts = await readApplicationsCounts(db, user, roundId, programmeId, { ready: first.value.ready.length });
  const early = await readEarlyRound(db, user, roundId, programmeId, new Date());
  return (
    <>
      {counts ? <ApplicationsViews roundId={roundId} programmeId={programmeId} current="ready" counts={counts} /> : null}
      {early ? <EarlyRoundHead lines={early} /> : null}
      {screen}
    </>
  );
}
