import { redirect } from "next/navigation";
import { homeEvents } from "@/app/(app)/dashboard/homeData";
import { changeGroupFor } from "@/lib/courses/moveRequest/own";
import { nextSessionAnswersFor } from "@/lib/courses/nextSession/answers";
import { readOwnCertificates } from "@/lib/courses/certificates/own";
import { liveGroupsOf, runEndOf } from "@/lib/courses/finishing/runEnd";
import { endSurveyFor } from "@/lib/surveys/waiting";
import { leavePathFor } from "@/lib/courses/leaving";
import { leaveClosedLine } from "@/lib/courses/leavingWords";
import { loadLeftView } from "@/lib/courses/leftView";
import { pitchingCard } from "@/lib/courses/pitching/load";
import { teamCardFor } from "@/lib/courses/teamPage/load";
import { timeQuestionFor } from "@/lib/courses/timeAnswer/seat";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { NO_ENTRIES, messagesEntriesFor } from "@/lib/messages/handover";
import LeftProgramme from "@/features/courses/leaving/LeftProgramme";
import { leftPageSurvey } from "@/features/courses/leaving/leftSurvey";
import RunHome from "@/features/courses/RunHome";
import { getRunAccess } from "@/features/courses/runAccess";
import { seeItAsLinkFor } from "@/features/courses/seeItAs/link";
import { guideLinksOf } from "@/lib/courses/guide/load";
import { meetsLeadBar } from "@/lib/courses/programmeLead";
import { facilitatorGuideReader } from "@/lib/courses/facilitatorGuide/access";
import { GUIDE_READ_FAILED, facilitatorGuideProp, guideReadOfIndex, type GuideRead } from "@/lib/courses/facilitatorGuide/links";
import { readGuideIndex } from "@/lib/courses/facilitatorGuide/store";
import { askedAgainCardsFor } from "@/lib/courses/askAgain/own";

/**
 * The run home — the page a learner opens daily, and the stage for the
 * WeekRail's once-per-session draw.
 *
 * ROUTING IS THIS FILE'S WHOLE JOB. It resolves the caller's role on this run
 * and decides where they belong; everything visible lives in `RunHome`, a
 * client component, because the learning space's data moves under the reader
 * and the draw is a mount-time effect.
 *
 *   canLearn                    → the cohort view, and once the programme
 *                                 is over, for somebody who took part, the
 *                                 page that says so, handed
 *                                 the survey at the end and the next event
 *   left the run themselves     → the page that says so:
 *                                 that they left and the day, and the
 *                                 leaving survey's card while it is theirs
 *                                 to answer, and nothing else: not
 *                                 their marks or notes, not the reading
 *                                 list, nothing of the group's
 *   reviewer / track lead only  → /admissions, their entire surface on this
 *                                 run. Admissions is a separate lane from the
 *                                 cohort (locked decision, stated from the
 *                                 other side in the overview route): reviewing
 *                                 applications grants no sight of the people
 *                                 who were admitted.
 *   anyone else                 → /learn — a plain redirect rather than a 403,
 *                                 so a guessed run id reveals nothing about
 *                                 whether that run exists.
 *
 * The redirects are convenience, not the boundary: every route behind them
 * re-derives access from the session, so a member who reaches a surface they
 * shouldn't sees an error, not someone else's cohort.
 */

export const dynamic = "force-dynamic";

export default async function RunHomePage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;

  // Free: `[runId]/layout.tsx` already called this, and `getRunAccess` is
  // `cache()`-wrapped, so the second call is the same object, not a second pair
  // of reads.
  const access = await getRunAccess(runId);
  // Null fuses "no session" with "no such run" on purpose (run ids stay
  // unenumerable). The layout has already split those two and redirected, so
  // reaching this line means a request raced a change; the hub is the right
  // landing for every branch of it.
  if (!access) redirect("/learn");

  if (!access.canLearn) {
    // Somebody with a place and no group yet, on a course of a per-course
    // term, through their own door (`placeNoGroup`): the course's home as
    // somebody with a place, drawn from the overview's own answer for them
    // ("Your session" with when their group will be confirmed, the weeks,
    // Start here and the Glossary). Nothing a group, a session or staff
    // reads is asked for them: they hold no seat that is told, and run nothing.
    if (access.placeNoGroup) {
      const placeDb = getAdminDb();
      const placeGuide = placeDb ? await guideLinksOf(placeDb, access.run.id).catch(() => null) : null;
      return (
        <RunHome
          runId={runId}
          isAdmin={false}
          canEmailCohort={false}
          viewAs={false}
          uid={access.user.uid}
          {...(placeGuide ? { guide: placeGuide } : {})}
        />
      );
    }
    // Somebody who left the run themselves reads the page that says so,
    // and nothing else of the run.
    if (access.hasLeft && access.enrolment) {
      const leftDb = getAdminDb();
      if (leftDb) {
        const view = await loadLeftView(leftDb, { run: access.run, enrolment: access.enrolment });
        return <LeftProgramme view={view} survey={await leftPageSurvey(leftDb, access)} />;
      }
    }
    if (access.isReviewer || access.isTrackLead) {
      redirect(`/learn/${encodeURIComponent(runId)}/admissions`);
    }
    redirect("/learn");
  }

  // "See it as" this course home, for an admin or the run's lead, never in a
  // view-as session; nothing for anybody else. Asked now, beside the page's
  // other reads, and waited for last.
  const seeItAsAsked = seeItAsLinkFor(access, { kind: "home" }).catch(() => null);

  // `isAdmin` travels as a prop rather than being read off the overview
  // payload: that payload's `access` block is a mirror of the server's
  // decision, and this one is the decision.
  //
  // `canEmailCohort` is the announcement lane's gate, spelled the same way
  // here, on `/learn/[runId]/email` and in the send route: run facilitators,
  // track leads and admins. It CANNOT come off `access.isFacilitator`, which
  // is also true for someone who merely holds one group — the person that
  // lane deliberately excludes.
  const canEmailCohort =
    access.isAdmin ||
    access.isTrackLead ||
    isNamedWithStanding(
      access.user,
      "courseRuns.runFacilitatorUids",
      access.run.runFacilitatorUids,
    );

  // Pitching week's card, for somebody taking part, while it is on (see
  // `pitchingCard`). Worked out here so the run home's one fetch stays as it
  // is; a run with no pitching week costs one query.
  const db = getAdminDb();
  const pitching = access.isEnrolled && db ? await pitchingCard(db, access.user, runId) : null;
  // "Your team", for somebody among a team's people who has been told their
  // team (`teamCardFor`, the team page's own gate). A run with no teams costs
  // the gate's reads only for somebody taking part.
  const team = access.isEnrolled && db ? await teamCardFor(db, access.user, runId) : null;

  // "Leave the programme" at the foot, for somebody taking
  // part whose seat they can leave themselves, until the run's last session
  // is over: the same rule the leave route asks (`leavePathFor`), so the link
  // is drawn exactly where the press works.
  const own = access.enrolment;
  const leave =
    access.isEnrolled && own !== null && own.role === "learner" && own.status === "active" && db !== undefined
      ? await leavePathFor(db, access.run, access.user.uid, new Date())
      : null;
  const canLeave = leave !== null && "path" in leave;
  // A facilitator who holds a place is told why there is no way out here,
  // and who gives them one.
  const leaveNote = leave !== null && "closed" in leave && leave.closed === "facilitating" ? leaveClosedLine(leave, access.run.courseTitle) : null;

  // "Can you make this time most weeks?", for somebody taking part whom
  // Publish has told their group (`timeQuestionFor`), from what the gate
  // already read and one read of their group's registers still to come, so
  // "Most weeks, not all" lists which sessions they already told us about.
  // Every answer keeps their place: none is the leave at the foot. A read
  // that fails draws nothing.
  const timeQuestion =
    access.isEnrolled && db
      ? await timeQuestionFor(db, {
          user: access.user,
          run: access.run,
          enrolment: access.enrolment,
          groups: access.groups,
          now: new Date(),
        }).catch(() => null)
      : null;

  // What the card for their next session can be told, for somebody taking
  // part (`nextSessionAnswersFor`, which Home asks through its own route, so
  // the two places say one thing): "Can't make it" on the next session's
  // card until it starts (one read, of that session's register), "I'm
  // joining online" beside it for a session held in a room (one read, of the
  // same register), and being excused, each of their sessions as their card
  // needs it and their own requests, read by their own uid, which decides the
  // way in: a request an admin decides, or, for somebody who facilitates the
  // group they hold a place in, today's instant "Can't make it". Never a
  // count. A read that fails draws nothing. When the course's kind could not
  // be known, nothing is offered and the card says so in one sentence.
  const { cantMakeIt, joiningOnline, excused, anotherSession, fourChoices, acceptGroupFirst, onIntake, courseNotChecked } = await nextSessionAnswersFor(db, {
    user: access.user,
    run: access.run,
    enrolment: access.enrolment,
    groups: access.groups,
    takesPart: access.isEnrolled,
    now: new Date(),
  });
  // Changing group for good, on this page alone (never Home): its button, a
  // request waiting, its decision's message and their own such requests, for
  // somebody taking part (`changeGroupFor`, their own records by their own
  // uid). A read that fails draws nothing.
  const changeGroup =
    db && access.isEnrolled
      ? await changeGroupFor(db, { user: access.user, run: access.run, enrolment: access.enrolment, now: new Date() }).catch(() => null)
      : null;
  // Where "Email the group" and "Email the whole cohort" open Messages, set
  // to that audience (`messagesEntriesFor`), for somebody who staffs the run
  // or facilitates one of its groups; read for nobody else. A link with no
  // entry keeps its old page on the run.
  const messages =
    db && (canEmailCohort || access.isFacilitator)
      ? await messagesEntriesFor(db, access.user, runId, new Date()).catch(() => NO_ENTRIES)
      : NO_ENTRIES;

  // "About this course": the programme's Start here and
  // Glossary, each linked when the run has it; nothing for a run with neither.
  const guide = db ? await guideLinksOf(db, access.run.id).catch(() => null) : null;

  // The course's facilitator guide: "About this course" gains its row, and
  // each group's card its week, for somebody the guide admits. Asked of the
  // guide's own gate ONLY for a facilitator, a track lead, an admin, or
  // somebody who meets the bar a programme's lead is held to
  // (`admissionRounds.leadUid`, decided on the session with no read, so an
  // ordinary member's page asks nothing and is handed nothing about the
  // guide; whether they lead a programme naming this run is the gate's own
  // question, and the row is offered only when it lets them in). A read that
  // fails hands the course page's link on only to somebody the page knows
  // the guide admits (an admin, a facilitator of one of the run's live
  // groups), and never takes the page down.
  const asksGuide =
    access.isFacilitator ||
    access.isTrackLead ||
    access.isAdmin ||
    meetsLeadBar(access.user);
  const knownGuideReader =
    access.isAdmin ||
    access.groups.some((group) => !group.archived && isNamedWithStanding(access.user, "courseGroups.facilitatorUids", group.facilitatorUids));
  let guideRead: GuideRead = GUIDE_READ_FAILED;
  if (db && asksGuide) {
    try {
      const guideReader = await facilitatorGuideReader(db, access.user, access.run.courseId);
      guideRead = guideReadOfIndex(guideReader ? await readGuideIndex(db, guideReader) : null);
    } catch (err) {
      console.error("[programme page] the facilitator guide's read failed", runId, err);
    }
  }
  const facilitatorGuide = asksGuide ? facilitatorGuideProp(guideRead, access.run.courseId, knownGuideReader) : null;

  // "Your certificate": the caller's own, by their two
  // addresses, and none during a view-as session, which is never the owner.
  const viewAs = markerIsLive(await getImpersonator(), access.user.uid);
  const certificates = db
    ? await readOwnCertificates(db, access.run.id, access.user.uid, viewAs, process.env.NEXT_PUBLIC_APP_URL)
    : [];

  // Once the programme is over, for
  // somebody who took part: the survey at the end as it stands for them
  // (`endSurveyFor`: theirs to answer, or sent; nothing in a view-as session)
  // and Home's next event, as Home picks it. Read only once their own group's
  // last session is over (`runEndOf`, which the gate's groups answer with no
  // read), so the page people open while it runs reads nothing more. A read
  // that fails draws nothing.
  const now = new Date();
  const ownGroups = own?.groupId ? liveGroupsOf(access.run.id, access.groups).filter((group) => group.id === own.groupId) : [];
  const over = access.isEnrolled && own?.role === "learner" && runEndOf(access.run, ownGroups, now).over;
  const endSurvey = over && db ? await endSurveyFor(db, access.user, access.run.id, now).catch(() => null) : null;
  const next = over ? (await homeEvents(now)).upcoming[0] ?? null : null;
  const nextEvent = next
    ? { eventId: next.eventId, title: next.title, tile: next.tile, clock: next.clock, place: next.place }
    : null;

  // The reader's own pieces asked for again and not yet read (`askedAgainCardsFor`), first among the
  // week's work. A read that fails draws nothing.
  const askedAgain = db ? await askedAgainCardsFor(db, { user: access.user, run: access.run, groups: access.groups, enrolment: access.enrolment, weekNumber: null, now }).catch(() => []) : [];

  const seeItAs = await seeItAsAsked;

  return (
    <RunHome
      runId={runId}
      isAdmin={access.isAdmin}
      canEmailCohort={canEmailCohort}
      messages={messages}
      pitching={pitching}
      team={team}
      canLeave={canLeave}
      leaveNote={leaveNote}
      timeQuestion={timeQuestion}
      cantMakeIt={cantMakeIt}
      joiningOnline={joiningOnline}
      excused={excused}
      anotherSession={anotherSession}
      changeGroup={changeGroup}
      {...(fourChoices ? { fourChoices } : {})}
      {...(acceptGroupFirst ? { acceptGroupFirst } : {})}
      {...(onIntake ? { onIntake } : {})}
      {...(courseNotChecked ? { courseNotChecked } : {})}
      viewAs={viewAs}
      uid={access.user.uid}
      {...(guide ? { guide } : {})}
      {...(facilitatorGuide ? { facilitatorGuide } : {})}
      {...(certificates.length > 0 ? { certificates } : {})}
      {...(endSurvey ? { endSurvey } : {})}
      {...(nextEvent ? { nextEvent } : {})}
      {...(seeItAs ? { seeItAsHref: seeItAs } : {})}
      {...(askedAgain.length > 0 ? { askedAgain } : {})}
    />
  );
}
