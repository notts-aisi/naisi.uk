import { redirect } from "next/navigation";
import ReadingView from "@/features/courses/coursework/ReadingView";
import DeskView from "@/features/courses/coursework/desk/DeskView";
import { getRunAccess, getSessionUser } from "@/features/courses/runAccess";
import { runProgrammeOf } from "@/lib/applications/handover/runProgramme";
import { isAddressableId } from "@/lib/addressableId";
import { deskRunOf, loadDesk } from "@/lib/courses/coursework/deskLoad";
import { loadGroupPersonWeek } from "@/lib/courses/coursework/readingLoad";
import { liveGroupsOf, reviewerFactsOf } from "@/lib/courses/writtenAnswers/access";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";

/**
 * ONE PERSON OF A GROUP, ONE WEEK (the reading view, Fri 13 Nov 2026), from
 * the group's side: `/learn/[runId]/group/[groupId]/coursework/[uid]?week=N`,
 * reached from the group page's Feedback to write and This week's work, from
 * the page of one question across the group, and from the older address of a
 * person's written answer, which forwards here. With no week named it opens
 * the newest week the person has anything in, else the newest that has begun
 * for them.
 *
 * THE GATE is the one the group's written answer review page had: the run's
 * layout has decided the caller holds some role on the run; this page admits
 * the group's live facilitators, the lead of the programme that names the run
 * and admins, and the group must belong to this run. Then, for the person named,
 * the one gate on whose work a reader may act on (`loadGroupPersonWeek`
 * asks `reviewableIn`, which asks `writtenReviewRole`): somebody placed in
 * this group, or one of its facilitators for the lead and admins; a
 * facilitator never reads a co-facilitator's own work, and nobody reads their
 * own. Everybody else, and anybody named who is not theirs to read, is sent
 * to the run's home: redirects, never 403s, so guessing ids says nothing.
 *
 * ON A RUN AN INTAKE OF A PER-COURSE TERM NAMES it is drawn as the desk
 * (`loadDesk` over the same view): the group's people still to read on the
 * left, the person's week, and the panel: feedback, pointing a piece out,
 * asking for it again and one Save and next for the group's facilitator;
 * for the lead and admins the rating and the team's note too. No first-read
 * beacon. A run of a combined form keeps `ReadingView` exactly as it was.
 *
 * What each reader is handed is the readers' own (`readPersonWeek`): a
 * facilitator writes feedback and never sees a rating, the lead never a
 * private note, and only an admin Claude's draft grade or the sealed
 * prediction's row. The routes behind the page ask their own gates again.
 */

export const dynamic = "force-dynamic";

export default async function GroupPersonWeekPage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string; groupId: string; uid: string }>;
  searchParams?: Promise<{ week?: string | string[] }>;
}) {
  const { runId, groupId, uid } = await params;
  const query = await (searchParams ?? Promise.resolve({} as { week?: string | string[] }));

  const access = await getRunAccess(runId);
  if (!access) {
    const user = await getSessionUser();
    redirect(user ? "/learn" : "/login");
  }
  const runHome = `/learn/${encodeURIComponent(runId)}`;
  if (!isAddressableId(groupId) || !isAddressableId(uid)) redirect(runHome);

  const db = getAdminDb();
  if (!db) redirect(runHome);

  const groupSnap = await db.collection("courseGroups").doc(groupId).get();
  if (!groupSnap.exists) redirect(runHome);
  const group = normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {});
  if (group.runId !== runId) redirect(runHome);

  const [liveGroups, facts] = await Promise.all([liveGroupsOf(db, runId), reviewerFactsOf(db, access.user, runId)]);
  const facilitatesThisGroup =
    !group.archived && isNamedWithStanding(access.user, "courseGroups.facilitatorUids", group.facilitatorUids);
  if (!facilitatesThisGroup && !facts.isAdmin && !facts.isLead) redirect(runHome);
  // The run layout lets the lead of a course of a per-course term in to read
  // its weeks (`intakeLead`). That lead is drawn this page only when the run
  // admits them some other way (somebody taking part, a reviewer or a track
  // lead), as before: they read the same work on the course's own pages, so
  // this page restates the layout's old refusal, as the register page does.
  const runAdmits = access.canLearn || access.isReviewer || access.isTrackLead;
  if (!facilitatesThisGroup && !facts.isAdmin && access.intakeLead && !runAdmits) redirect(runHome);

  const programme = await runProgrammeOf(db, runId).catch(() => null);
  const outcome = await loadGroupPersonWeek(db, access.user, {
    run: access.run,
    group,
    liveGroups,
    facts,
    facilitatesThisGroup,
    uid,
    askedWeek: query.week ?? null,
    programmeName: programme?.shortName || access.run.courseTitle,
    groupPath: `${runHome}/group/${encodeURIComponent(groupId)}`,
    runHome,
  });
  // Nobody this reader may read in this group, or a run with no week to read: the run's home.
  if (outcome.status !== "ok") redirect(runHome);

  if (outcome.door && (await deskRunOf(db, runId))) {
    const desk = await loadDesk(db, access.user, {
      view: outcome.view,
      run: access.run,
      groups: liveGroups,
      seats: outcome.door.seats,
      facts,
      people: outcome.door.people,
      base: `${runHome}/group/${encodeURIComponent(groupId)}/coursework`,
      chosen: null,
      notAnsweredYet: outcome.door.notAnsweredYet,
    });
    return <DeskView desk={desk} />;
  }
  return <ReadingView view={outcome.view} />;
}
