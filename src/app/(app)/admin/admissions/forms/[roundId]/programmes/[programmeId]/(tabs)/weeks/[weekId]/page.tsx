import { redirect } from "next/navigation";
import { NoProgrammeHere } from "@/features/applications/editor/Refusals";
import RunBlank from "@/features/applications/groups/RunBlank";
import WeekPageView from "@/features/applications/weeks/WeekPageView";
import WeeksList from "@/features/applications/weeks/WeeksList";
import WeeksNotYours from "@/features/applications/weeks/WeeksNotYours";
import styles from "@/features/applications/weeks/weeks.module.css";
import ExplainerList from "@/features/courses/explainers/ExplainerList";
import explainerStyles from "@/features/courses/explainers/explainers.module.css";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { explainersFromWeek } from "@/lib/courses/explainers/readers";
import { WEEK_EXPLAINER_WORDS } from "@/lib/courses/explainers/words";
import { facilitatorGuideReader, facilitatorGuideWriter } from "@/lib/courses/facilitatorGuide/access";
import { readGuideIndex } from "@/lib/courses/facilitatorGuide/store";
import { readWeekInUse } from "@/lib/courses/olderEditor/weekInUse";
import { weekStaysPublishedWords } from "@/lib/courses/olderEditor/words";
import { loadWeekEditor } from "@/lib/courses/weekEdit/editor";
import { loadEditWeek } from "@/lib/courses/weekEdit/gate";
import { loadWeeksTab } from "@/lib/courses/weeksTab/load";
import { weeksPath } from "@/lib/courses/weeksTab/paths";
import { loadWeekPage, weekGuideBox } from "@/lib/courses/weeksTab/weekPage";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { groupsEmailedOnReady } from "@/lib/courses/weekEmails/onReady";
import { normalizeCourseRun } from "@/lib/firestore/courses";

/**
 * ONE WEEK OF A PROGRAMME'S RUN, ON ITS WEEKS TAB: the list
 * of weeks with this one marked current, and below it the week's own page,
 * where its Markdown is pasted and checked, its owner chosen, how it meets
 * set, its facilitator guide loaded, and it is previewed as a fellow reads it
 * and marked ready.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadHubProgrammeRun`), as the tab
 * is, on a term of either kind: a programme on a combined form, or an intake
 * of a per-course term, whose run is its own. A reviewer is told the tab is
 * the lead's and an admin's; the lead of another programme or intake, and
 * anybody with no role on it, are shown there is no programme here.
 * `weekId` must be a taught week of the run's plan ("w03"): anything else
 * goes back to the tab. Every control on the page sends its own route, which
 * asks again who the caller is (the run's routes decide the lead through
 * `programmeLedBy`, which reads terms of either kind).
 *
 * The facilitator guide box reads the course's guide here, after the guide's
 * own gate (`facilitatorGuideReader`): the titles loaded in the week's two
 * places, and the box itself only for whom `facilitatorGuideWriter` admits.
 * The guide is one per course, read by the facilitators of every run of it,
 * so on an intake of a per-course term the box that loads it is an admin's
 * alone until each term has its own copy: an intake's lead is shown the link
 * to the guide's week, and nothing that changes it.
 *
 * WHAT READY MEANS, under the press and in the line over the weeks, is said
 * for the kind of term: on an intake nothing opens before groups go out.
 *
 * THE WEEK AS IT READS, TO CHANGE IN PLACE. The week as the in-place editor
 * reads it (`loadWeekEditor`: its blocks, each block's fields and how many
 * people have ticked or answered it, numbers only, who it reaches and the
 * week's lock) is read here for the same lead and admins, and handed to the
 * page's client half, which reads it again through the editor route after a
 * save. Every change goes through the editing routes, which ask again.
 *
 * PUBLISHED. Whether the week is in use (`readWeekInUse`: somebody has
 * ticked or written in it, or a group's session for it has passed) is asked
 * here, the question the unpublish route asks again with its write, so the
 * page says before the press what the route would answer: the route's own
 * sentence for a week in use, counts only, no names.
 *
 * PITCHING WEEK, as the pitching pages decide it (`view.pitchingWeek`, the
 * lowest week ticked), names the week under the tick on every week's page.
 * WEEK 1 OPEN EARLY (ready, decisions sent, groups not gone out) adds a line
 * to the unpublish question: it closes week 1, Start here and the Glossary
 * to everybody holding a place. A per-course term has no decision day, and
 * week 1's door does not open early on an intake's run, so an intake's week
 * 1 never carries the line.
 *
 * HOW IT LANDED is read in the browser from the run's look back, whose
 * route admits both the admins and the lead this page is drawn for; the page
 * hands it only the ids of this week's readings.
 *
 * The explainers an admin scheduled from the week's review are listed under
 * the week, for the lead as for an admin: each one's topic (the admin's
 * words), how long, who explains and the sessions it opens. Never the review
 * they came from: the record holds nothing of it.
 */
export default async function ProgrammeWeekPage({
  params,
}: {
  params: Promise<{ roundId: string; programmeId: string; weekId: string }>;
}) {
  const [{ roundId, programmeId, weekId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") return <WeeksNotYours roundId={roundId} programmeId={programmeId} perCourse={outcome.perCourse} />;
  const { view } = outcome;
  if (!view.run) return <RunBlank view={view} />;
  const tab = await loadWeeksTab(db, view.run.id, view.programmeName, user);
  if (!tab) return <RunBlank view={{ ...view, blank: "run-gone" }} />;
  const week = tab.weeks.find((entry) => entry.weekId === weekId);
  if (!week) redirect(weeksPath(view.roundId, view.programmeId));
  const perCourse = isPerCourseReading(outcome.form);
  // The facilitator guide box, behind the guide's own gates: titles only for
  // whom the reader admits, the paste box only for whom the writer admits, and
  // on an intake only for an admin (the guide is shared by every run of the
  // course; each term's own copy is not built yet).
  const [reader, writer] = await Promise.all([
    facilitatorGuideReader(db, user, tab.courseId),
    facilitatorGuideWriter(db, user, tab.courseId),
  ]);
  const loads = writer !== null && (view.viewer === "admin" || !perCourse);
  const loadedWeeks = reader && loads ? (await readGuideIndex(db, reader)).weeks : [];
  const guide = weekGuideBox(tab.courseId, week.weekNumber, { reads: reader !== null, loads }, loadedWeeks);
  const [page, explainers, editWeek, inUse, runSnap] = await Promise.all([
    loadWeekPage(db, tab, week, guide),
    explainersFromWeek(db, user, tab.runId, week.weekNumber, tab.groups),
    loadEditWeek(db, tab.runId, week.weekId),
    week.published ? readWeekInUse(db, { runId: tab.runId, weekId: week.weekId, now: new Date() }) : Promise.resolve(null),
    week.weekNumber === 1 || perCourse ? db.collection("courseRuns").doc(tab.runId).get() : Promise.resolve(null),
  ]);
  // On a course of a per-course term, while the week is not marked ready: the groups Mark ready would email at the
  // scheduler's next check (their session is inside the weekly email's window), said beside the press.
  const readyEmails =
    perCourse && !page.ready && runSnap?.exists
      ? await groupsEmailedOnReady(db, normalizeCourseRun(runSnap.id, runSnap.data() ?? {}), week.weekNumber, new Date())
      : [];
  // Week 1 open early: ready, decisions sent, and groups not gone out yet
  // (`allocationPublishedAt`), so week 1's door opens it, with Start here and
  // the Glossary, to everybody holding a place (`weekOne/door.ts`).
  const weekOneOpen =
    week.weekNumber === 1 && page.ready && view.decisionsSent && runSnap !== null && (runSnap.data() ?? {}).allocationPublishedAt == null;
  const editor = "status" in editWeek ? null : await loadWeekEditor(db, editWeek, user.uid, new Date());

  return (
    <div className={styles.stack}>
      <WeeksList
        tab={tab}
        roundId={view.roundId}
        programmeId={view.programmeId}
        current={week.weekId}
        review={{ viewer: view.viewer, now: new Date() }}
        perCourse={perCourse}
      />
      <WeekPageView
        page={page}
        runId={tab.runId}
        roundId={view.roundId}
        programmeId={view.programmeId}
        viewer={view.viewer}
        editor={editor}
        programme={view.programmeName}
        stays={inUse?.inUse ? weekStaysPublishedWords(inUse.weekNumber) : null}
        pitchingWeek={view.pitchingWeek}
        weekOneOpen={weekOneOpen}
        perCourse={perCourse}
        readyEmails={readyEmails}
      />
      {explainers.length > 0 && (
        <section className={explainerStyles.weekCard} aria-labelledby="week-explainers-title">
          <h3 id="week-explainers-title" className={explainerStyles.weekTitle}>
            {WEEK_EXPLAINER_WORDS.title(week.weekNumber)}
          </h3>
          <ExplainerList rows={explainers} />
          <p className={explainerStyles.hint}>{WEEK_EXPLAINER_WORDS.line}</p>
        </section>
      )}
    </div>
  );
}
