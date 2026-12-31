import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { loadForm, loadTermForHub } from "@/lib/applications/repo";
import { asksKairos, isEventAudience, programmeOf, type SurveyDoc } from "@/lib/firestore/surveys";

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

/**
 * WHETHER THIS SURVEY'S FORM ENDS WITH THE KAIROS CHOICE, for the answer page
 * and the answer route alike: a programme survey of a combined form does, as
 * `asksKairos` says; a course's own survey does not, because nothing of such
 * a course goes to Kairos (the owner, 26 Dec 2026), so the box's sentence
 * would be untrue there and its tick would change the person's one Kairos
 * choice for nothing they are on.
 *
 * IT FAILS CLOSED: the box is drawn, and a choice taken, only while the
 * survey's own combined form is found (`loadForm`, which answers null for a
 * per-course term and for a round that is not there). So a survey still open
 * after its term was destroyed, of whichever kind, draws no box and refuses a
 * choice, rather than reading as a combined form's because nothing says it
 * is a course's. A combined form's survey whose form is there answers as it
 * always did.
 */
export async function asksKairosHere(db: Firestore, survey: Pick<SurveyDoc, "audience">): Promise<boolean> {
  if (!asksKairos(survey)) return false;
  const { roundId } = programmeOf(survey.audience);
  if (!roundId || roundId.includes("/")) return false;
  return (await loadForm(db, roundId)) !== null;
}
