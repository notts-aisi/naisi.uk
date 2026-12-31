import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { own } from "@/lib/applications/keys";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { isId } from "@/lib/applications/normalise";
import { loadTermForHub } from "@/lib/applications/repo";
import { SURVEYS_COLLECTION, normalizeSurvey, type SurveyAudience, type SurveyProgrammeKind } from "@/lib/firestore/surveys";
import { surveyQuestionsOf } from "./items";
import { openLeavingSurvey } from "./leaving";
import { namesOffDayFor } from "./namesOff";
import { courseLeavingItems, templateMinutes } from "./templates";
import { mintSurveyToken } from "./token";
import { STAGE_WORDS, introFor, surveyNameFor } from "./words";

/**
 * A COURSE'S OWN LEAVING SURVEY, MADE AND OPENED WITH THE COURSE: for a
 * course that takes its own applications (an intake of a per-course term),
 * nobody has to remember to make it or to open it (the owner, 27 Dec 2026).
 *
 * ONE FUNCTION, SAFE TO CALL AGAIN (`ensureCourseLeavingSurvey`), called:
 *
 *  - where an intake's course record is made and named on it, adding a course
 *    to a term (`POST /api/admissions/forms/[roundId]/courses`), once that has
 *    committed;
 *  - where somebody's leaving is recorded on such a course, once that has
 *    committed: leaving by their own press (`leaveRun`, from their programme
 *    page or "I can’t make it"), before their own link is made, so the first
 *    person to leave a course whose record existed before this was built is
 *    reached by it; and taking somebody off, or recording that they left
 *    (the run's remove route), so it is open for whoever is taken off next;
 *  - in that route's question (`preview`), just before it reads whether one
 *    is open, so the first person staff take off is offered it: the one
 *    write a question makes.
 *
 * So the survey is made with the course and opened the first time it is
 * needed: a leaving by somebody's own press, or a member of staff opening
 * the take-off dialog. While the course has no dated sessions it waits.
 *
 * What it does, decided from the stored term and the course's own surveys,
 * never from a request:
 *
 *  - a combined form's programme, a term or intake that is not there, or an
 *    intake that names no course record: nothing (a combined form's leaving
 *    survey is made and opened by an admin, as it always was);
 *  - the course has a leaving survey that is open, or that an admin closed
 *    by hand: nothing;
 *  - it has one not opened yet: it is opened (`openLeavingSurvey`, claimed
 *    once), once the course's last session can be dated;
 *  - it has none: one is made, at an id worked out from the term and the
 *    intake (`courseLeavingSurveyId`), so two calls at once make one; opened
 *    in the same write once the course's last session can be dated, and
 *    otherwise made and left for the next call to open.
 *
 * WHY "ONCE THE LAST SESSION CAN BE DATED": a leaving survey's page says the
 * day names come off it, fixed when it opens (two years after the course's
 * last session, `namesOffDayFor`), and a course just added to a term has no
 * first day and no groups, so that day cannot be worked out yet.
 *
 * MADE AS THE SITE: `createdByUid` is empty, and nothing a participant reads
 * names who made a survey. Its questions are a course's own leaving survey's
 * (`courseLeavingItems`), the same for every such course.
 *
 * NOBODY IS EMAILED by any of it: a leaving survey is never sent, and reaches
 * a person only as they leave (`reachLeaver`). Nothing is deleted.
 */

/**
 * The id of a course's own leaving survey, worked out from the term and the
 * intake: `lv-` and forty hex characters, a survey id this site accepts
 * (`isSurveyId`), with no `_`, so a person's row (`{surveyId}__{uid}`) reads
 * one way only. A hash, so the id carries no term or intake id into an
 * address or a log line.
 */
export function courseLeavingSurveyId(termId: string, intakeId: string): string {
  const digest = createHash("sha256").update(`leaving\u0000${termId}\u0000${intakeId}`).digest("hex");
  return `lv-${digest.slice(0, 40)}`;
}

/**
 * A course's own leaving survey's stored fields, as every survey is stored:
 * its own questions, no closing day, paired with nothing, its test link made
 * with it. `open` writes it opened (`firstSentAt`), which fixes it as an
 * admin's Open does; `namesOffOn` is the day names come off, or null while
 * the course cannot be dated (never with `open`).
 */
export function courseLeavingSurveyFields(input: {
  termId: string;
  intakeId: string;
  name: string;
  kind: SurveyProgrammeKind;
  runId: string;
  namesOffOn: string | null;
  createdByUid: string;
  open: boolean;
}): Record<string, unknown> {
  const items = courseLeavingItems();
  const minutes = templateMinutes("leaving");
  const audience: SurveyAudience = { kind: "leaving", roundId: input.termId, programmeId: input.intakeId };
  return {
    kind: "leaving",
    privacy: "confidential",
    name: surveyNameFor(input.name, "leaving"),
    title: STAGE_WORDS.leaving.title,
    intro: introFor("leaving", surveyQuestionsOf(items).length, minutes),
    items,
    minutes,
    audience,
    roundId: input.termId,
    programmeName: input.name,
    programmeKind: input.kind,
    runId: input.runId,
    pairOf: null,
    strand: null,
    closesAt: null,
    closedAt: null,
    namesOffOn: input.namesOffOn,
    namesOffAt: null,
    firstSentAt: input.open && input.namesOffOn ? FieldValue.serverTimestamp() : null,
    presses: [],
    reached: 0,
    tests: { survey: null, reminder: null },
    // Nobody is sent a leaving survey, so no test email makes its test link: it is made here.
    testToken: mintSurveyToken(),
    createdByUid: input.createdByUid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

/** What a call found and did. Nobody is emailed by any of them. */
export type CourseLeavingOutcome =
  /** A combined form's programme, or no intake with a course record here: nothing. */
  | "not-a-course"
  /** It has one open already: nothing. */
  | "open"
  /** It has one an admin closed by hand: nothing. */
  | "closed"
  /** None was there: one is made, and opened. */
  | "made-open"
  /** None was there: one is made, and waits to be opened until the course can be dated. */
  | "made"
  /** One not opened yet: opened now. */
  | "opened"
  /** One not opened yet, and the course cannot be dated yet: nothing. */
  | "waiting";

const alreadyThere = (err: unknown): boolean => {
  const code = (err as { code?: number | string } | null)?.code;
  return code === 6 || code === "already-exists";
};

/** Make and open the course's own leaving survey, or nothing: see the note at the top. */
export async function ensureCourseLeavingSurvey(
  db: Firestore,
  course: { termId: string; intakeId: string },
  now: Date,
): Promise<CourseLeavingOutcome> {
  const { termId, intakeId } = course;
  if (!isId(termId) || !isId(intakeId)) return "not-a-course";
  const term = await loadTermForHub(db, termId);
  if (!term || !isPerCourseReading(term)) return "not-a-course";
  const intake = own(term.programmes, intakeId);
  if (!intake || !intake.runId) return "not-a-course";

  // Every leaving survey of this course, by whoever made it: one equality on the term's surveys, the rest in memory.
  const snap = await db.collection(SURVEYS_COLLECTION).where("roundId", "==", termId).get();
  const leaving = snap.docs
    .map((doc) => normalizeSurvey(doc.id, doc.data() ?? {}))
    .filter((survey) => survey.kind === "leaving" && survey.audience.kind === "leaving" && survey.audience.roundId === termId && survey.audience.programmeId === intakeId);
  if (leaving.some((survey) => survey.closedAt)) return "closed";
  if (leaving.some((survey) => survey.firstSentAt)) return "open";

  const namesOffOn = await namesOffDayFor(db, intake.runId, now);
  const waiting = leaving[0];
  if (waiting) {
    if (!namesOffOn) return "waiting";
    const opened = await openLeavingSurvey(db, waiting.id, now);
    return opened.ok ? "opened" : "open";
  }

  const ref = db.collection(SURVEYS_COLLECTION).doc(courseLeavingSurveyId(termId, intakeId));
  try {
    await ref.create(
      courseLeavingSurveyFields({
        termId,
        intakeId,
        name: intake.shortName.trim() || intake.name.trim(),
        kind: intake.kind,
        runId: intake.runId,
        namesOffOn,
        createdByUid: "",
        open: namesOffOn !== null,
      }),
    );
  } catch (err) {
    // Another call made it first: there is one, and that call opened it if it could.
    if (alreadyThere(err)) return "open";
    throw err;
  }
  return namesOffOn ? "made-open" : "made";
}

/**
 * `ensureCourseLeavingSurvey`, whose failure is logged and never turns what
 * called it (adding a course, a leave, a take-off) into an error: the next
 * call makes it.
 */
export async function ensureCourseLeavingSurveySafely(
  db: Firestore,
  course: { termId: string; intakeId: string },
  now: Date,
): Promise<CourseLeavingOutcome | null> {
  try {
    return await ensureCourseLeavingSurvey(db, course, now);
  } catch (err) {
    console.error("[surveys] could not make or open a course's leaving survey", err);
    return null;
  }
}
