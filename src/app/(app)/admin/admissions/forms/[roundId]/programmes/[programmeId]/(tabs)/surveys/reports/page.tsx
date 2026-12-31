import { redirect } from "next/navigation";
import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import RunBlank from "@/features/applications/groups/RunBlank";
import { SurveysFrame } from "@/features/applications/surveys/SurveysViews";
import ReportCard from "@/features/courses/report/ReportCard";
import styles from "@/features/courses/report/sessionReport.module.css";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { readRunSessionReports } from "@/lib/courses/sessionReports/readers";
import { RUN_REPORTS_WORDS, reportAnchorId, sessionName } from "@/lib/courses/sessionReports/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { feedbackViewPath } from "@/lib/surveys/feedbackTab/paths";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

export const dynamic = "force-dynamic";

/**
 * A PROGRAMME'S SESSION REPORTS, for its lead and admins (privacy policy v15,
 * "Session reports"): what each group's facilitators reported after each
 * session, week by week, newest first, each report whole with its group, its
 * writer and its day, and the people it picks by name.
 *
 * Its own page under the Surveys tab, its Facilitators' reports view, apart
 * from the tab's Overview, because the Overview names nobody and these name
 * the people in each group. The Overview counts them and links here, to a
 * week (`#reports-week-3`); each report has an anchor of its own, from its
 * id (`reportAnchorId`), for a page that links to one report.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadHubProgrammeRun`), decided from
 * the term before any report is read, for a programme on a combined form or an
 * intake of a term whose courses each take their own applications alike: the
 * reports are the run's own; a reviewer is told the reports are the
 * lead's and admins', and anybody with no role on the programme that there is
 * no programme here. Never a group's facilitators, who each read only their
 * own report on their own page, and never the people a report is about. The
 * admin area is closed during a view-as session (`(app)/admin/layout.tsx`).
 * Nothing here writes, and nothing is filed in the notes kept about a person.
 *
 * AN INTAKE of a term whose courses each take their own applications reads
 * its reports on its Feedback tab's From facilitators view: this address
 * forwards its admins and its lead there once the gate has answered, and
 * reads no report.
 */
export default async function ProgrammeSessionReportsPage({
  params,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
}) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") {
    return (
      <ReviewerRefusal
        roundId={roundId}
        programmeId={programmeId}
        perCourse={outcome.perCourse === true}
        title={RUN_REPORTS_WORDS.refusalTitle}
        action={RUN_REPORTS_WORDS.refusalAction}
      >
        {RUN_REPORTS_WORDS.refusalBody}
      </ReviewerRefusal>
    );
  }
  const { view } = outcome;
  // An intake: its reports are read on its Feedback tab.
  if (isPerCourseReading(outcome.form)) redirect(feedbackViewPath(view.roundId, view.programmeId, "facilitators"));
  if (!view.run) {
    return (
      <SurveysFrame roundId={view.roundId} programmeId={view.programmeId} current="reports">
        <RunBlank view={view} />
      </SurveysFrame>
    );
  }
  // Named as this reader is shown people (`nameForViewer`).
  const weeks = await readRunSessionReports(db, view.run.id, user);
  return (
    <SurveysFrame roundId={view.roundId} programmeId={view.programmeId} current="reports">
      <div className={styles.page}>
        <header className={styles.head}>
          <h2 className={styles.title}>{RUN_REPORTS_WORDS.title}</h2>
          <p className={styles.intro}>{RUN_REPORTS_WORDS.line}</p>
        </header>
        {weeks.length === 0 ? (
          <p className={styles.note}>{RUN_REPORTS_WORDS.none}</p>
        ) : (
          <div className={styles.reports}>
            {weeks.map((week) => (
              <section key={week.weekNumber} className={styles.week} aria-labelledby={`reports-week-${week.weekNumber}`}>
                <h3 id={`reports-week-${week.weekNumber}`} className={styles.weekTitle}>
                  {sessionName(week.weekNumber)}
                </h3>
                {week.reports.map((report) => (
                  <ReportCard key={report.id} report={report} headingLevel={4} anchorId={reportAnchorId(report.id)} />
                ))}
              </section>
            ))}
          </div>
        )}
      </div>
    </SurveysFrame>
  );
}
