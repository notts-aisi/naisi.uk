import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { readEveryTerm } from "@/lib/applications/intakes/load";
import { listTermIntakes } from "@/lib/applications/intakes/view";
import { groupHistoryRow } from "@/lib/courses/groupChange/facts";
import { namingProgrammeIn, type NamingProgramme } from "@/lib/courses/programmeLead";
import type { SessionUser } from "@/lib/firebase/session";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { surveyQuestionsOf } from "@/lib/surveys/items";
import { leavingSurveyOf } from "@/lib/surveys/leaving";
import type { IntakeOfRun } from "./placeEnded";
import { leftRecordedHistoryWords, takenOffHistoryWords, type TakeOffHow } from "./intakeWords";

/**
 * TAKING SOMEBODY OFF AN INTAKE'S COURSE: what the run's remove route reads
 * and writes beyond a combined form's take-off, for a run an intake of a
 * per-course term names. Which run that is, is decided here from the term
 * that names it (`namingOfRun`), never from the request.
 *
 * Nothing here reads or writes a flag: an admin's flag is the route's own.
 */

/** The run's intake (`formVersion: 3`), or null for a run no intake names: a combined form's programme's, or none. */
export type RunIntake = IntakeOfRun & {
  /** The uid the term names as the intake's lead, or null. Not held to any bar here. */
  leadUid: string | null;
};

/**
 * The programme that names the run, as every sentence of the question calls
 * it (`readNamingProgramme`'s answer, from the same one listing of every
 * term), and whether it is an intake of a per-course term, from that term's
 * own kind.
 */
export async function namingOfRun(db: Firestore, runId: string): Promise<{ naming: NamingProgramme | null; intake: RunIntake | null }> {
  if (!runId) return { naming: null, intake: null };
  const forms = await listTermsForHub(db);
  const naming = namingProgrammeIn(forms, runId);
  const form = naming ? forms.find((each) => each.round.id === naming.roundId) : undefined;
  const intake = naming && form && isPerCourseReading(form) ? { termId: naming.roundId, intakeId: naming.programmeId, leadUid: naming.leadUid } : null;
  return { naming, intake };
}

/** The leaving survey this intake has open now, by its size, or null: read in `tx` when one is handed. */
export async function openLeavingSurvey(
  db: Firestore,
  intake: IntakeOfRun,
  now: Date,
  tx?: Transaction,
): Promise<{ surveyId: string; questions: number; minutes: number } | null> {
  const survey = await leavingSurveyOf(db, intake.termId, intake.intakeId, now, tx);
  return survey ? { surveyId: survey.id, questions: surveyQuestionsOf(survey.items).length, minutes: survey.minutes } : null;
}

/**
 * What a flag set in the take-off is about, labelled as the flags' choices
 * route labels a course ("<course>, <term>", the ids a flag keeps), and the
 * terms' own first and last days, which say the day it is looked at again
 * unless changed. Null when the term no longer lists the intake.
 */
export async function courseForFlag(
  db: Firestore,
  intake: IntakeOfRun,
  now: Date,
): Promise<{ about: { termId: string; intakeId: string; courseId: string | null; runId: string | null; label: string }; terms: Array<{ startsOn: string | null; endsOn: string | null }> } | null> {
  const terms = await readEveryTerm(db);
  const read = terms.find((each) => each.kind === "per-course" && each.term.round.id === intake.termId);
  const course = read ? listTermIntakes(read, new Map(), now).find((each) => each.intakeId === intake.intakeId) : undefined;
  if (!course) return null;
  return {
    about: { termId: course.termId, intakeId: course.intakeId, courseId: course.courseId, runId: course.runId, label: `${course.name}, ${course.termLabel}`.slice(0, 120) },
    terms: terms.flatMap((each) => (each.kind === "per-course" ? [{ startsOn: each.term.startsOn, endsOn: each.term.endsOn }] : [])),
  };
}

/** What the History row says of the leaving survey: sent, chosen not to be, or none open to send. */
export type LeavingSurveyOnRow = "sent" | "not-sent" | "none-open";

/**
 * THE ONE HISTORY ROW of taking somebody off an intake's course, written
 * whether or not their seat had a group: on the group when it had one, with
 * `groupId` null and the course's name when it had none. `member-taken-off`
 * for taking them off, `member-left-recorded` for recording that they left.
 * It keeps the team's reason (`reason`, read by the course's lead and admins
 * alone: `LEAD_ONLY_REASON_KINDS`), what became of the leaving survey, and
 * whether an admin pressed. Never the line typed for the person.
 */
export function intakeHistoryRow(input: {
  how: TakeOffHow;
  run: Pick<CourseRunDoc, "id">;
  group: Pick<CourseGroupDoc, "id" | "name"> | null;
  courseName: string;
  actor: Pick<SessionUser, "uid" | "displayName">;
  personName: string;
  subjectUid: string;
  reason: string;
  emailed: number;
  leavingSurvey: LeavingSurveyOnRow;
  byAdmin: boolean;
}): Record<string, unknown> {
  const kind = input.how === "left" ? "member-left-recorded" : "member-taken-off";
  const actorName = input.actor.displayName ?? "";
  const detail = input.how === "left" ? leftRecordedHistoryWords(actorName, input.personName) : takenOffHistoryWords(actorName, input.personName);
  const base = input.group
    ? groupHistoryRow({
        kind,
        run: input.run,
        group: input.group,
        actor: input.actor,
        detail,
        reason: input.reason,
        emailed: input.emailed,
        subjectUid: input.subjectUid,
      })
    : {
        kind,
        runId: input.run.id,
        groupId: null,
        subjectUid: input.subjectUid,
        actorUid: input.actor.uid,
        actorName,
        targetLabel: input.courseName.trim() || "The course",
        detail,
        reason: input.reason,
        emailed: input.emailed,
        at: FieldValue.serverTimestamp(),
      };
  return { ...base, leavingSurvey: input.leavingSurvey, byAdmin: input.byAdmin };
}
