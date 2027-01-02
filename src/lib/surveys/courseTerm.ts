import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { loadTermForHub } from "@/lib/applications/repo";
import { isEventAudience, programmeOf, type SurveyDoc } from "@/lib/firestore/surveys";

/**
 * WHETHER A SURVEY IS A COURSE'S OWN: one about an intake of a per-course
 * term, a course that takes its own applications, rather than a programme of
 * a combined form. Decided from the survey's own term, read through the
 * hub's door for either kind (`loadTermForHub`), never from anything a
 * request says. A survey after an event is nobody's course; a term that is
 * not there is read as no course of that kind, so a combined form's survey is
 * treated exactly as it always was.
 */
export async function isCourseSurvey(db: Firestore, survey: Pick<SurveyDoc, "audience">): Promise<boolean> {
  if (isEventAudience(survey.audience)) return false;
  const { roundId } = programmeOf(survey.audience);
  if (!roundId || roundId.includes("/")) return false;
  const term = await loadTermForHub(db, roundId);
  return term !== null && isPerCourseReading(term);
}
