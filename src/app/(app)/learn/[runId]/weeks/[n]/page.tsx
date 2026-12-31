import Link from "next/link";
import { redirect } from "next/navigation";
import EmptyState from "@/components/ui/EmptyState";
import { BACK_TO_THE_COURSE, notUpYetWords } from "@/lib/courses/memberPageWords";
import { weekShutToParticipant } from "@/lib/courses/weekOpensRead";
import { getRunAccess, getSessionUser, type RunAccess } from "@/features/courses/runAccess";
import { leadFirstNamesOf, readRunLeads } from "@/lib/courses/programmeLead";
import WeekView from "@/features/courses/WeekView";
import { sharedNotesForWeekPage, type WeekSharedNotes } from "@/lib/courses/sharedNotes/readers";
import { getAdminDb } from "@/lib/firebase/admin";
import { runSharesGroupNotes } from "@/lib/firestore/courseGroupSharedNotes";
import { normalizeCourse, weekDocId } from "@/lib/firestore/courses";
import { guideLinksOf } from "@/lib/courses/guide/load";
import type { CourseRoutes } from "@/lib/courses/routes/model";
import type { OwnPair } from "@/lib/courses/pairs/model";
import { readOwnPairs } from "@/lib/courses/pairs/readers";
import { beforeSurveyCardFor, type SurveyCard } from "@/lib/surveys/waiting";
import { ownPredictionsView } from "@/lib/courses/predictions/own";
import { seeItAsLinkFor } from "@/features/courses/seeItAs/link";
import { guideDoor, opensWeekThrough } from "@/features/courses/guide/door";
import type { PredictionsView } from "@/lib/courses/predictions/wire";
import { weeksPath } from "@/lib/courses/weeksTab/paths";
import { askedAgainCardsFor } from "@/lib/courses/askAgain/own";
import type { AskedAgainCardView } from "@/lib/courses/askAgain/card";

/**
 * Server shell for the member week page. It decides whether this viewer
 * belongs in the learning space and hands a validated week number to the
 * client `WeekView` (data on this page is client-fetched: the tick listener
 * needs the client SDK anyway).
 *
 * Access via `getRunAccess` (React cache(), so the layout and sibling pages
 * share the reads): learners, facilitators and admins may learn; reviewers
 * and track leads are bounced to the admissions queue (their one course
 * surface, per the locked decision that admissions is a separate lane from
 * the cohort) and everyone else to the hub. Plain redirects, not 403s: a
 * member guessing run ids learns nothing about which runs exist.
 *
 * EVERY PUBLISHED WEEK IS OPEN on a combined form (Zach, 27 October 2026:
 * each week is published at the start, so people can read ahead). Once
 * Publish has told somebody their group, every published week of the run is
 * theirs to read and work in, whatever their group's sessions; an
 * unpublished one says so on the page itself. On a course of a per-course
 * term a week opens to them once it is marked ready, and a week shut to them
 * is answered here on the server (below). Facilitators and admins see every published week, as
 * they always have. The sealed predictions card keeps its own clock (its
 * reader, below), so reading a week early never opens a card early.
 *
 * Somebody holding a place whom Publish has not told yet reads week 1 alone,
 * once its door is open to them (`beforeGroups`): see below.
 *
 * WEEK 1'S FIRST CARD IS THE BEFORE SURVEY'S while it waits for the reader:
 * this run's before survey, open, sent to them, still theirs and not
 * answered, by the same answer Home asks (`beforeSurveyCardFor`). Asked of
 * week 1 alone, and read for the reader alone; nothing in a view-as session.
 *
 * A PIECE ASKED FOR AGAIN: the reader's own cards for this week, read here
 * for them alone (`askedAgainCardsFor`), first on the page.
 *
 * SEALED PREDICTIONS: on the week the course's card is sealed in and the week
 * it opens in, the reader's own card, as `ownPredictionsView` decides they may
 * read and change it now; nothing for anybody with no card, and nothing in a
 * view-as session.
 *
 * A SESSION IN PAIRS (Technical AI Safety's hands-on night): the reader's own
 * pairs, read here for them alone (`readOwnPairs`), go to the page only when
 * there is one, so every other week is handed exactly what it was before.
 */

export const dynamic = "force-dynamic";

/** Notes shared with a group, for somebody with no group: none, which keeps the run's comments off the page too. */
const NO_SHARED_NOTES: WeekSharedNotes = { sections: [] };

/** Matches the rules' weekNumber bound and COURSE_FIELD_LIMITS.maxWeekPlanEntries. */
const MAX_WEEK_NUMBER = 60;

export default async function WeekPage({
  params,
}: {
  params: Promise<{ runId: string; n: string }>;
}) {
  const { runId, n } = await params;

  const access = await getRunAccess(runId);
  if (!access) {
    // Null is "no session" OR "no such run": getSessionUser (memoised, so
    // this is free) tells them apart without leaking which runs exist.
    const user = await getSessionUser();
    redirect(user ? "/learn" : "/login");
  }
  // WHICH WEEKS THIS READER OPENS is one answer, which "See it as" asks too:
  // the door they came in by (`guideDoor`) and `opensWeekThrough`.
  const door = guideDoor(access);
  if (door === null) {
    redirect(
      access.isReviewer || access.isTrackLead
        ? `/learn/${encodeURIComponent(runId)}/admissions`
        : "/learn",
    );
  }

  // WEEK 1 BEFORE GROUPS GO OUT: somebody holding a place whom
  // Publish has not told, once week 1's door is open to them (`beforeGroups`,
  // asked of `weekOneDoorFor` by the gate). Week 1 and nothing else of the
  // run: every other week sends them to week 1, and there is no group, no
  // session and no group notes. What it draws is the overview's week 1 alone.
  if (!access.canLearn && access.beforeGroups) {
    if (!opensWeekThrough(door, /^[1-9]\d?$/.test(n) ? Number(n) : NaN)) redirect(`/learn/${encodeURIComponent(runId)}/weeks/1`);
    // Week 1's page before groups go out shows "Start here · Glossary" for exactly this reader.
    const holderDb = getAdminDb();
    const holderGuide = holderDb ? await guideLinksOf(holderDb, access.run.id).catch(() => null) : null;
    const holderSurvey = await weekOneSurvey(access, 1);
    return <WeekView runId={runId} weekNumber={1} uid={access.user.uid} viewerRole="learner" sharedNotes={null} {...(holderGuide ? { guide: holderGuide } : {})} {...(holderSurvey ? { survey: holderSurvey } : {})} />;
  }

  // A positive int inside the plan's bounds; anything else (including "03",
  // one canonical URL per week) goes back to the run home rather than 404ing.
  const weekNumber = /^[1-9]\d?$/.test(n) ? Number(n) : NaN;
  if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) {
    redirect(`/learn/${encodeURIComponent(runId)}`);
  }

  // A WEEK SHUT TO SOMEBODY TAKING PART, on a course of a per-course term,
  // decided here, before anything of the week is read in the browser, by the
  // one function (`weekShutToParticipant`, which asks `weekOpensTo` of the
  // run's own week): a week of the plan not marked ready, and a week of the
  // plan with no page, answer alike, with Home's own sentence and the way
  // back, and nothing of the week's title or content. Staff (an admin, a
  // facilitator, the course's lead) read every week. A number past the plan
  // is asked too when the run holds a week there (a week left stored after the
  // plan shrank opens only as any other does); with nothing stored there, and
  // on every week of a combined form, as before.
  const takesPartOnly = !access.isAdmin && !access.isFacilitator && !access.intakeLead;
  const inPlan = access.run.weekPlan.some((entry) => entry.kind === "week" && entry.weekNumber === weekNumber);
  const shutDb = takesPartOnly ? getAdminDb() : null;
  if (shutDb && (await weekShutToParticipant(shutDb, access.run.id, weekNumber, { missingIsShut: inPlan }))) {
    return (
      <EmptyState
        title={notUpYetWords(weekNumber)}
        action={<Link href={`/learn/${encodeURIComponent(runId)}`}>{BACK_TO_THE_COURSE}</Link>}
      />
    );
  }

  // A PLACE AND NO GROUP YET, on a course of a per-course term: through
  // their own door (`placeNoGroup`, asked of `placeNoGroupDoorFor` by the
  // gate), every week of the run open to them as somebody with a place reads
  // it, from the run's own week, with no group, no session, no pairs and no
  // group notes. A week shut to them has been answered above.
  if (!access.canLearn && access.placeNoGroup && !access.intakeLead) {
    const placeDb = getAdminDb();
    const [placeGuide, placeSurvey] = await Promise.all([
      placeDb ? guideLinksOf(placeDb, access.run.id).catch(() => null) : Promise.resolve(null),
      weekOneSurvey(access, weekNumber),
    ]);
    return (
      <WeekView
        runId={runId}
        weekNumber={weekNumber}
        uid={access.user.uid}
        viewerRole="learner"
        // No group's notes, and never the run's comments under a reading (a null here would draw those): none at all.
        sharedNotes={NO_SHARED_NOTES}
        {...(placeGuide ? { guide: placeGuide } : {})}
        {...(placeSurvey ? { survey: placeSurvey } : {})}
      />
    );
  }

  // THE COURSE'S LEAD on a per-course term (`intakeLead`) reads every week of
  // their own course, drafts too, as an admin reads them, with none of an
  // admin's other powers; place or not, group or not. They take part only
  // through a seat of their own, as anybody does. With no way into the
  // course's home, their way back is the intake's Weeks tab.
  const viewerRole = access.isAdmin
    ? "admin"
    : access.isFacilitator
      ? "facilitator"
      : access.intakeLead
        ? "lead"
        : "learner";
  const leadBack =
    !access.canLearn && access.intakeLead ? weeksPath(access.intakeLead.roundId, access.intakeLead.programmeId, weekDocId(weekNumber)) : null;

  // The programme's Start here and Glossary, linked under a block week's
  // title when the run has either; nothing is handed for a run with neither.
  // The course's routes travel only when it has some: a course with none
  // hands the page nothing new, and the week shows the guide's own tables.
  const guideDb = getAdminDb();
  const [sharedNotes, guide, routes, survey, predictions, pairs, seeItAs, askedAgain] = await Promise.all([
    sharedNotesFor(access),
    guideDb ? guideLinksOf(guideDb, access.run.id).catch(() => null) : Promise.resolve(null),
    routesFor(access),
    weekOneSurvey(access, weekNumber),
    predictionsFor(access, weekNumber),
    pairsFor(access, weekNumber),
    // "See it as" this week, for an admin or the run's lead, never in a view-as session; nothing for anybody else.
    seeItAsLinkFor(access, { kind: "week", weekNumber }).catch(() => null),
    askedAgainFor(access, weekNumber),
  ]);
  return (
    <WeekView
      runId={runId}
      weekNumber={weekNumber}
      uid={access.user.uid}
      viewerRole={viewerRole}
      sharedNotes={sharedNotes}
      {...(guide ? { guide } : {})}
      {...(routes ? { routes } : {})}
      {...(survey ? { survey } : {})}
      {...(askedAgain.length > 0 ? { askedAgain } : {})}
      {...(predictions ? { predictions } : {})}
      {...(pairs.length > 0 ? { pairs } : {})}
      {...(seeItAs ? { seeItAsHref: seeItAs } : {})}
      {...(leadBack ? { backHref: leadBack } : {})}
    />
  );
}

/**
 * THE READER'S OWN PIECES OF THIS WEEK ASKED FOR AGAIN, read here on the
 * server for them alone (`askedAgainCardsFor`), first on the page; none on a
 * week with none (every week of a combined form), and none when the read
 * fails, so the week shows as it did.
 */
async function askedAgainFor(access: RunAccess, weekNumber: number): Promise<AskedAgainCardView[]> {
  const db = getAdminDb();
  if (!db) return [];
  try {
    return await askedAgainCardsFor(db, { user: access.user, run: access.run, groups: access.groups, enrolment: access.enrolment, weekNumber, now: new Date() });
  } catch (err) {
    console.error("[week page] pieces asked for again read failed", access.run.id, err);
    return [];
  }
}

/**
 * The reader's own sealed predictions card on this week, or null: a week
 * that holds no card for them, or a read that fails, shows none.
 */
async function predictionsFor(access: RunAccess, weekNumber: number): Promise<PredictionsView | null> {
  const db = getAdminDb();
  if (!db) return null;
  try {
    return await ownPredictionsView(db, access.user, access.run.id, weekNumber, new Date());
  } catch (err) {
    console.error("[week page] predictions read failed", access.run.id, err);
    return null;
  }
}

/**
 * THE READER'S OWN PAIRS for a week whose session is in pairs, read here on
 * the server for them alone (`readOwnPairs`): who they are paired with, by
 * first name, and who in their pair is bringing a laptop, for each group they
 * take part in (their own place's, and each they facilitate). Empty on every
 * other week, before their group's facilitators pair them, for somebody who
 * takes part in no group, and when the read fails, so the week shows the
 * guide's own words.
 */
async function pairsFor(access: RunAccess, weekNumber: number): Promise<OwnPair[]> {
  if (access.groups.length === 0) return [];
  const db = getAdminDb();
  if (!db) return [];
  try {
    return await readOwnPairs(db, access.user, access.run.id, access.groups, access.enrolment, weekNumber, new Date());
  } catch (err) {
    console.error("[week page] pairs read failed", access.run.id, err);
    return [];
  }
}

/**
 * THE RUN'S COURSE'S ROUTES AND DEADLINES (`CourseDoc.routes`), read here on
 * the server and handed to the page as the list alone: a week that lists
 * routes shows them in place of the guide's tables. Null for a course with
 * none, a run with no course, or a read that fails, so the week shows the
 * guide's own tables rather than nothing.
 */
async function routesFor(access: RunAccess): Promise<CourseRoutes | null> {
  if (!access.run.courseId) return null;
  const db = getAdminDb();
  if (!db) return null;
  try {
    const snap = await db.collection("courses").doc(access.run.courseId).get();
    return snap.exists ? normalizeCourse(snap.id, snap.data() ?? {}).routes : null;
  } catch (err) {
    console.error("[week page] routes read failed", access.run.id, err);
    return null;
  }
}

/**
 * Week 1's first card: this run's before survey while it waits for
 * the reader, or null; null on every other week, and when it cannot be read.
 */
async function weekOneSurvey(access: RunAccess, weekNumber: number): Promise<SurveyCard | null> {
  if (weekNumber !== 1) return null;
  const db = getAdminDb();
  if (!db) return null;
  try {
    return await beforeSurveyCardFor(db, access.user, access.run.id, new Date());
  } catch (err) {
    console.warn("[week page] could not read the before survey waiting for this reader", access.run.id, err);
    return null;
  }
}

/**
 * NOTES SHARED WITH THE GROUP, read here on the server for this reader
 * and handed to the page: a section for the group their place is in and one
 * for each group they facilitate (`sharedNotesForWeekPage`, which asks who
 * they are first). Null on a run whose groups share none, or with no live
 * group, so the page keeps the run's comments on each reading there.
 *
 * A read that fails leaves the sections empty rather than putting the run's
 * comments back on a run with groups.
 */
async function sharedNotesFor(access: RunAccess): Promise<WeekSharedNotes> {
  if (!runSharesGroupNotes(access.run) || access.groups.length === 0) return null;
  const db = getAdminDb();
  if (!db) return { sections: [] };
  try {
    // Every lead of the programme or intake that names the run, while they stand: they read the notes on its Attendance tab.
    const leads = leadFirstNamesOf(await readRunLeads(db, access.run.id).catch(() => []));
    return await sharedNotesForWeekPage(db, access.user, access.run, access.groups, leads);
  } catch (err) {
    console.error("[week page] shared notes read failed", access.run.id, err);
    return { sections: [] };
  }
}
