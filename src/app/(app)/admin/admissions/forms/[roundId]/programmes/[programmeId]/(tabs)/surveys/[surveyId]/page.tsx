import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import { SurveysFrame, type SurveysView } from "@/features/applications/surveys/SurveysViews";
import ResultsTab from "@/features/surveys/admin/ResultsTab";
import styles from "@/features/surveys/admin/surveyAdmin.module.css";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";
import { resultsView } from "@/lib/surveys/adminView";
import { leadSurveyOf } from "@/lib/surveys/leadResults";
import { stageOf, type LeadStage } from "@/lib/surveys/leadTab";
import { LEAD_RESULTS_WORDS, LEAD_TAB_WORDS } from "@/lib/surveys/words";

export const dynamic = "force-dynamic";

/**
 * ONE OF A PROGRAMME'S SURVEYS' RESULTS, for its lead and admins: totals and
 * comments for their own programme, made on the server, never a name, from
 * the first answer, under the programme's head. Linked from the programme's
 * Surveys tab.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadHubProgrammeRun`), decided from
 * the term before any survey is read, for a programme on a combined form or an
 * intake of a term whose courses each take their own applications alike; a
 * reviewer is told in a sentence that this is the lead's and an admins'. A
 * survey that is not this programme's or intake's (a
 * survey after an event, another programme's, or none) is answered in a
 * sentence too (`leadSurveyOf`). Its comments are listed by their words, not
 * in the order they came in, and the admins' switch that leaves out answers
 * sent after someone's first session is not drawn. Who answered is never
 * here: that is the admins' Answers tab.
 *
 * Under the tab's row of views, with the view its stage is listed on current:
 * Before, End (the survey at the end and the survey about leaving) or
 * Follow-ups.
 */
/** The view a survey's stage is listed on (`stageOf`, from the lists the views draw from), or none. */
function viewOf(stage: LeadStage | null): SurveysView | null {
  switch (stage) {
    case "before":
      return "before";
    case "end":
      return "end";
    case "followUps":
      return "follow-ups";
    default:
      return null;
  }
}

export default async function ProgrammeSurveyResultsPage({
  params,
}: {
  params: Promise<{ roundId: string; programmeId: string; surveyId: string }>;
}) {
  const [{ roundId, programmeId, surveyId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammeRun(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") {
    // An intake's reviewer is sent to its Review tab, as every page that turns one away does; a combined form's sentence is as before.
    if (outcome.perCourse) {
      return (
        <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title={LEAD_TAB_WORDS.refusalTitle}>
          {LEAD_RESULTS_WORDS.notYours}
        </ReviewerRefusal>
      );
    }
    return (
      <section className={styles.card}>
        <p className={styles.lead}>{LEAD_RESULTS_WORDS.notYours}</p>
      </section>
    );
  }
  // An intake's row of views draws only the views that open for one.
  const perCourse = isPerCourseReading(outcome.form);
  const survey = await leadSurveyOf(db, roundId, programmeId, surveyId);
  if (!survey) {
    return (
      <SurveysFrame roundId={roundId} programmeId={programmeId} perCourse={perCourse} current={null}>
        <section className={styles.card}>
          <p className={styles.lead}>{LEAD_RESULTS_WORDS.notHere}</p>
        </section>
      </SurveysFrame>
    );
  }
  const view = await resultsView(db, survey, false, { commentsInOrder: "words" });
  return (
    <SurveysFrame roundId={roundId} programmeId={programmeId} perCourse={perCourse} current={viewOf(stageOf(survey.kind))}>
      <div className={styles.section}>
        <section className={styles.card} aria-labelledby="programme-survey">
          <h2 id="programme-survey" className={styles.sectionTitle}>
            {survey.name}
          </h2>
          <p className={styles.muted}>{LEAD_RESULTS_WORDS.line}</p>
        </section>
        <ResultsTab view={view} surveyId={survey.id} beforeFirstSession={false} switches={false} />
      </div>
    </SurveysFrame>
  );
}
