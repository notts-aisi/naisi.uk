import "server-only";
import { FieldValue, type DocumentData, type Firestore, type Transaction } from "firebase-admin/firestore";
import { DEFAULT_AVAILABILITY_GRID } from "@/lib/admissions/availability";
import type { SessionUser } from "@/lib/firebase/session";
import {
  ADMISSION_ROUND_FIELD_LIMITS,
  DEFAULT_SCORE_SCALE,
  EMPTY_PROGRAMME_PREFERENCE,
  ROUNDS_COLLECTION,
  admissionRoundId,
  zeroApplicationCounts,
} from "@/lib/firestore/admissionRounds";
import { normalizeCourse, normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { sanitizeWeeklyThemes } from "@/lib/firestore/coursePages";
import { slugify } from "@/lib/firestore/slugId";
import { currentAcademicYear } from "@/lib/firestore/users";
import { isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { startDateRefusal } from "@/lib/courses/runStands/saveDetails";
import { pressLockId } from "@/lib/courses/publishLock";
import { canRunTerm } from "../access";
import { isEligibleAdmissionsReviewer } from "@/lib/firestore/users";
import type { GuideWeeksReader } from "@/lib/courses/weekPlanEdit/guide";
import { wantedWeeksOf } from "@/lib/courses/weekPlanEdit/fromTimeline";
import { RUN_GONE as WEEK_PLAN_RUN_GONE } from "@/lib/courses/weekPlanEdit/words";
import { readWeeksFromTimeline, type WeeksFromTimeline } from "@/lib/courses/weekPlanEdit/write";
import { roleOnIntake } from "./access";
import { countPlaces, readPlaceHolders } from "./decide/places";
import { datesOnlyAnAdminChanges } from "./setUp/datesForm";
import {
  GROUPS_AFTER_WEEK1,
  GROUPS_BEFORE_DECISIONS,
  RESULTS_BEFORE_DEADLINE,
  WEEK1_BEFORE_DEADLINE,
  WEEK1_CANNOT_CLEAR,
  daysOutOfOrder,
} from "./dayOrder";
import { waitingSentence, waitingToOpen } from "./setUp/steps";
import { cannotBeNamed, ensureReviewerFlags, everyoneNamedOn, firstWhoMayBeNamed, syncReviewerFlags } from "../roles";
import { mintId } from "../editor/ids";
import { RUNS_COLLECTION, newDraftRun, sameRunLabel } from "../handover/run";
import { own } from "../keys";
import { leadsOf } from "../leads";
import {
  APPLICATION_LIMITS,
  FORM_VERSION,
  PER_COURSE_FORM_VERSION,
  QUESTION_SETS_SUBCOLLECTION,
  type QuestionSetDoc,
} from "../model";
import { isApplicationForm, isId, isPerCourseTerm, normaliseQuestionSet } from "../normalise";
import { formRef, questionSetRef } from "../repo";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "./collections";
import {
  CHECKED_STEPS,
  INTAKE_LIMITS,
  type IntakeEntry,
  type IntakeEntryFields,
  type IntakeSettingsDoc,
  type PerCourseTerm,
  type TimelinePhase,
  type TimelineWeek,
} from "./model";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "./normalise";
import { confirmationTestIsCurrent } from "./confirmationTest";
import { copyOfFormSetData } from "./formNormalise";
import { ADMIN_ONLY_KEYS, APPLY_BY_AFTER_OPEN, LEAD_CHANGED_SINCE, NOT_ALONGSIDE, TOO_MANY_LEADS, type AddCourse, type IntakeChange, type NewTerm } from "./parse";
import { readTerm, termStartKey, type TermRead } from "./view";
import { termRefusesWrites } from "./writable";

/**
 * MAKING A PER-COURSE TERM, AND ADDING A COURSE TO ONE. The two writers.
 *
 * Both are an admin's, and nobody else's: a programme's lead neither makes a
 * term nor adds a course to one. The one question is the session's own role
 * (`canRunTerm`), so it is asked before anything is read and asked again
 * inside the transaction that writes, as every writer in this library asks
 * who may.
 *
 * Neither emails anybody, and neither writes anything of the combined form's.
 */

export type Refusal = { ok: false; status: 400 | 403 | 404 | 409; error: string };
export type Done<T> = { ok: true; value: T };

function refuse(status: Refusal["status"], error: string): Refusal {
  return { ok: false, status, error };
}

export const ONLY_ADMINS_MAKE_TERMS = "Only an admin can make a term.";
export const ONLY_ADMINS_ADD_COURSES = "Only an admin can add a course to a term.";
export const NO_TERM = "There is no term here.";
export const COMBINED_FORM =
  "This term takes one application for every programme on its application form, so a course is not added to it here.";
export const COURSE_ON_TERM = "That course is already on this term.";
export const NO_COURSE = "That course is not on the site.";
export const COURSE_ARCHIVED = "That course has been archived, so it cannot be added to a term.";
export const COURSE_HAS_NO_KIND =
  "Say whether this course is a fellowship or an incubator before adding it to a term.";
export const TRY_AGAIN = "That did not save. Try again.";

/** A term holds no more courses than a combined form holds programmes. */
export function termFull(): string {
  return `A term takes at most ${APPLICATION_LIMITS.maxProgrammes} courses.`;
}

/** The last intake asks more sets of questions than one intake on a term may hold. */
export function tooManySetsToCopy(count: number): string {
  return (
    `The last intake of this course asks ${count} sets of questions, and an intake on this term holds at most ` +
    `${INTAKE_LIMITS.maxSetsPerIntake}. Add the course without starting from its questions.`
  );
}

/** The term's order of question sets has no room for the last intake's. */
export function termOrderFull(): string {
  return (
    `This term already holds as many sets of questions as it can (${INTAKE_LIMITS.maxQuestionSets}), so the last ` +
    "intake's questions cannot be added to it. Add the course without starting from them."
  );
}

/** A run of the course already carries the term's name. */
export function runLabelTaken(label: string): string {
  return `This course already has a run called ${label}. Rename that run, then add the course again.`;
}

// ---------------------------------------------------------------------------
// A new term
// ---------------------------------------------------------------------------

/** The academic year a civil date falls in ("2026/27"), read at midday so no clock change moves it. */
function academicYearOf(day: string): string {
  return currentAcademicYear(new Date(`${day}T12:00:00Z`));
}

/**
 * MAKE A TERM WHOSE COURSES EACH TAKE THEIR OWN APPLICATIONS: an admission
 * round carrying `formVersion: 3`, with no courses on it and no shared
 * sections yet.
 *
 * It is written with every field the round's own reader expects, as a
 * combined form is (`createForm` in `../editor/write.ts`), so everything that
 * reads a round's window, grid and counters reads this one: a draft, no
 * stages, no reminders of the older kind, the default availability grid. Its
 * own fields beside them are its first and last day, and an empty list of
 * intakes and of question sets.
 *
 * It asks no stored term whether it takes writes (`./writable.ts`): there is
 * none to ask. It writes with `create`, which refuses an id already stored,
 * so it can never write over a term that is being destroyed.
 */
export async function createPerCourseTerm(
  db: Firestore,
  actor: SessionUser,
  input: NewTerm,
): Promise<Done<{ id: string }> | Refusal> {
  if (!canRunTerm(actor)) return refuse(403, ONLY_ADMINS_MAKE_TERMS);
  const id = admissionRoundId(input.label);
  const batch = db.batch();
  batch.create(formRef(db, id), {
    // The round, as the round's own reader expects it.
    kind: "enrolment",
    label: input.label,
    slug: slugify(input.label, ADMISSION_ROUND_FIELD_LIMITS.slug),
    blurb: "",
    academicYear: academicYearOf(input.startsOn),
    status: "draft",
    opensAt: null,
    closesAt: null,
    decisionsByDate: null,
    stageIds: [],
    programmePreference: { ...EMPTY_PROGRAMME_PREFERENCE },
    availabilityGrid: { ...DEFAULT_AVAILABILITY_GRID },
    accessRequirementsPrompt: "",
    criteria: [],
    scoreScale: { ...DEFAULT_SCORE_SCALE },
    reviewersPerApplication: 1,
    reviewerUids: [],
    finalDeciderUid: null,
    blind: { hideNames: false, hideMembership: true },
    evidenceRunIds: [],
    reminderOffsets: [],
    outcomeRunIds: [],
    applicationCounts: zeroApplicationCounts(),
    archived: false,
    clonedFromRoundId: null,
    authorUid: actor.uid,
    // What makes it a per-course term.
    formVersion: PER_COURSE_FORM_VERSION,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    sharedLockedAt: null,
    programmeIds: [],
    programmes: {},
    questionSetIds: [],
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    // The id ends in eight random characters, so a collision is a retry.
    const code = (err as { code?: number | string } | null)?.code;
    if (code === 6 || code === "already-exists") return refuse(409, TRY_AGAIN);
    throw err;
  }
  return { ok: true, value: { id } };
}

// ---------------------------------------------------------------------------
// Adding a course to a term
// ---------------------------------------------------------------------------

/** Where the questions a new intake starts from came from. */
export type CopiedFrom = { termId: string; intakeId: string };

export type Added = {
  intakeId: string;
  runId: string;
  /** How many of the last intake's question sets were copied. Nought when none was asked for or found. */
  copiedSets: number;
  copiedFrom: CopiedFrom | null;
  /**
   * Sentences for the questions of a combined form's section that a per-course
   * form cannot hold, and so were left out of the copy. Empty when nothing was.
   */
  notCopied: string[];
};

/** A question of a combined form's section that this form has no type for. */
export const notCopiedSentence = (n: number, type: string) =>
  `${n} ${n === 1 ? "question" : "questions"} could not be copied because this form has no ${type} question.`;

/** A choice that lists the courses a person ranked: a per-course form has no such question. */
export const notCopiedRankedChoiceSentence = (n: number) =>
  `${n} ${n === 1 ? "question" : "questions"} could not be copied because this form has no question that lists the courses a person ranked.`;

/** An intake's own fields as a new one stores them: a draft that takes applications by its form. */
const NEW_INTAKE: Omit<IntakeEntryFields, "rollingEndsAt" | "coLeadUids"> = {
  opensAt: null,
  applyBy: null,
  resultsBy: null,
  week1: null,
  joinMode: "form",
  applications: "draft",
};

/** A new intake's run's first day: none, until the intake's own week 1 is saved. */
export const NEW_INTAKE_RUN_START = "";

/** A phase's id: the one phase a new timeline holds. */
const FIRST_PHASE_ID = "course-weeks";

/**
 * A NEW INTAKE'S TIMELINE: a copy of the course page's weekly themes (number,
 * title, blurb becoming number, title, summary), all in one phase named for
 * the course, in the course's own colour. A course page with no themes gives
 * a timeline with nothing on it.
 *
 * The phase's name is the course's title cut at the last whole word that fits
 * (`shortNameFrom`). An intake made before was given the title cut at the
 * limit wherever that fell (`cut: "at-limit"`), which Start from still reads
 * as the course's own weeks (`courseWeeksOf`).
 */
export function timelineFromThemes(
  courseTitle: string,
  page: unknown,
  cut: "whole-word" | "at-limit" = "whole-word",
): { phases: TimelinePhase[]; weeks: TimelineWeek[] } {
  const themes = sanitizeWeeklyThemes((page as { weeklyThemes?: unknown } | null | undefined)?.weeklyThemes)
    .slice(0, INTAKE_LIMITS.maxTimelineWeeks);
  if (themes.length === 0) return { phases: [], weeks: [] };
  const name = cut === "whole-word" ? shortNameFrom(courseTitle, INTAKE_LIMITS.phaseName) : courseTitle.trim().slice(0, INTAKE_LIMITS.phaseName);
  return {
    phases: [
      {
        id: FIRST_PHASE_ID,
        name: name || "The course",
        colour: "programme",
      },
    ],
    weeks: themes.map((theme) => ({
      number: theme.weekNumber,
      title: theme.title.slice(0, INTAKE_LIMITS.weekTitle),
      phaseId: FIRST_PHASE_ID,
      summary: theme.blurb.slice(0, INTAKE_LIMITS.weekSummary),
    })),
  };
}

/** Every term of either kind, read through the transaction. Two equalities on one field. */
async function everyTermIn(tx: Transaction, db: Firestore): Promise<TermRead[]> {
  const forms = await tx.get(db.collection(ROUNDS_COLLECTION).where("formVersion", "==", FORM_VERSION));
  const terms = await tx.get(db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION));
  const out: TermRead[] = [];
  for (const doc of [...forms.docs, ...terms.docs]) {
    const read = readTerm(doc.id, doc.data());
    if (read) out.push(read);
  }
  return out;
}

/**
 * THE COURSE'S LAST INTAKE, on any term of either kind but this one: the
 * intake of the course on the term that began last (a per-course term's first
 * day, a combined form's opening), then the term made last. Null when the
 * course has run on no other term.
 */
export function lastIntakeOf(reads: readonly TermRead[], courseId: string, exceptTermId: string): CopiedFrom | null {
  let best: { from: CopiedFrom; start: string; made: number } | null = null;
  for (const read of reads) {
    const termId = read.kind === "legacy" ? read.form.round.id : read.term.round.id;
    if (termId === exceptTermId) continue;
    const ids = read.kind === "legacy" ? read.form.programmeIds : read.term.programmeIds;
    for (const intakeId of ids) {
      const programme = read.kind === "legacy" ? own(read.form.programmes, intakeId) : own(read.term.programmes, intakeId);
      if (programme?.courseId !== courseId) continue;
      const round = read.kind === "legacy" ? read.form.round : read.term.round;
      const candidate = { from: { termId, intakeId }, start: termStartKey(read), made: round.createdAt?.getTime() ?? 0 };
      if (
        best === null ||
        candidate.start > best.start ||
        (candidate.start === best.start && candidate.made > best.made)
      ) {
        best = candidate;
      }
      // One intake of a course on a term is the first in the term's order.
      break;
    }
  }
  return best?.from ?? null;
}

/**
 * The question sets scoped to one programme of a term, in the term's order,
 * read through the transaction. A set the order does not name comes last.
 */
async function setsOfIntake(
  tx: Transaction,
  db: Firestore,
  read: TermRead,
  intakeId: string,
): Promise<(QuestionSetDoc & { raw: unknown })[]> {
  const termId = read.kind === "legacy" ? read.form.round.id : read.term.round.id;
  const order = read.kind === "legacy" ? read.form.questionSetIds : read.term.questionSetIds;
  const snap = await tx.get(formRef(db, termId).collection(QUESTION_SETS_SUBCOLLECTION));
  const sets: (QuestionSetDoc & { raw: unknown })[] = [];
  for (const doc of snap.docs) {
    const set = normaliseQuestionSet(doc.id, doc.data());
    if (set && set.scope.type === "programme" && set.scope.programmeId === intakeId) sets.push({ ...set, raw: doc.data() });
  }
  const at = (id: string) => {
    const index = order.indexOf(id);
    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };
  return sets.sort((a, b) => at(a.id) - at(b.id) || a.id.localeCompare(b.id));
}

/**
 * ADD A COURSE TO A PER-COURSE TERM, making its intake. Admin only. In one
 * transaction, which reads everything it decides from before it writes:
 *
 *  1. the term: there has to be one (404), it may not be a combined form
 *     (409: a combined form's programmes are added on its own form), a
 *     round of the older kind is no term (404), and it may not be being
 *     destroyed or archived (409, `termRefusesWrites` in `./writable.ts`);
 *  2. the term may not hold its limit of courses already (409), nor this
 *     course (409);
 *  3. the course has to be on the site (404), not archived (409), and say
 *     which kind it is (409): nothing guesses a kind;
 *  4. no run of the course may carry the term's name already (409), compared
 *     the way the run picker compares labels (`sameRunLabel`);
 *  5. when asked to start from the last intake's questions, the copy has to
 *     fit: at most `INTAKE_LIMITS.maxSetsPerIntake` sets for the intake, and
 *     the term's stored order no longer than `INTAKE_LIMITS.maxQuestionSets`
 *     after it (409 either way). Nothing is cut to fit.
 *
 * Then it writes, and all of it in the same commit:
 *
 *  - the intake: `programmes.<intakeId>` on the term, named for the course,
 *    of the course's kind, with nobody leading or reviewing it yet,
 *    applications a draft and joining by its form, and the intake's id added
 *    to the end of `programmeIds` as it is stored;
 *  - its run, a draft named for the term, made exactly as a programme's new
 *    run is made (`newDraftRun`) but with no first day (`NEW_INTAKE_RUN_START`:
 *    the intake's week 1 is set on its Dates, and nothing on the run may count
 *    from a day nobody set), and named on the intake;
 *  - `intakeSettings/{termId}__{intakeId}`, empty: reviewed by everybody, once
 *    each, with no timeline yet;
 *  - when `startFromLastIntake`, a copy of every question set scoped to the
 *    course's last intake (`lastIntakeOf`), each with a new set id and the
 *    SAME question ids, scoped to the new intake and added to the end of the
 *    term's order as it is stored. A course that has run on no other term
 *    copies nothing.
 *
 * BOTH ORDERS ARE ADDED TO, NEVER REWRITTEN (`arrayUnion`): a reader cuts an
 * order to its cap and drops what is not an id, and an order written back
 * from that reading would lose for good whatever it dropped.
 *
 * TWO PRESSES AT ONCE both read and write the term's document, so the second
 * runs again once the first commits, finds the course on the term, and is
 * refused: one intake is made.
 */
export async function addCourseToTerm(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  input: AddCourse,
): Promise<Done<Added> | Refusal> {
  if (!canRunTerm(actor)) return refuse(403, ONLY_ADMINS_ADD_COURSES);
  if (!isId(termId)) return refuse(404, NO_TERM);
  if (!isId(input.courseId)) return refuse(404, NO_COURSE);
  const termRef = formRef(db, termId);
  const courseRef = db.collection("courses").doc(input.courseId);

  return db.runTransaction(async (tx): Promise<Done<Added> | Refusal> => {
    // Who may, asked again in the transaction that writes. The answer is the
    // session's alone, so nothing read here can change it; it is asked here
    // so the rule reads the same in this writer as in every other.
    if (!canRunTerm(actor)) return refuse(403, ONLY_ADMINS_ADD_COURSES);

    const termSnap = await tx.get(termRef);
    if (!termSnap.exists) return refuse(404, NO_TERM);
    const stored = termSnap.data();
    if (isApplicationForm(stored)) return refuse(409, COMBINED_FORM);
    if (!isPerCourseTerm(stored)) return refuse(404, NO_TERM);
    // A term being destroyed, or archived, takes nothing more: asked of the
    // term this transaction read, so a destroy that marks it while this runs
    // makes it run again and meet the refusal.
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const term: PerCourseTerm = normalisePerCourseTerm(termSnap.id, stored);
    // The two orders as they are STORED, which a reader may have cut or
    // cleaned: a cap is held against what is there, and nothing below is
    // written back from a list a reader made.
    const raw = (stored ?? {}) as Record<string, unknown>;
    const storedIntakeOrder = Array.isArray(raw.programmeIds) ? raw.programmeIds : [];
    const storedSetOrder = Array.isArray(raw.questionSetIds) ? raw.questionSetIds : [];
    if (Math.max(term.programmeIds.length, storedIntakeOrder.length) >= APPLICATION_LIMITS.maxProgrammes) {
      return refuse(409, termFull());
    }
    if (term.programmeIds.some((id) => own(term.programmes, id)?.courseId === input.courseId)) {
      return refuse(409, COURSE_ON_TERM);
    }

    const courseSnap = await tx.get(courseRef);
    if (!courseSnap.exists) return refuse(404, NO_COURSE);
    const course = normalizeCourse(courseSnap.id, courseSnap.data() ?? {});
    if (course.status === "archived") return refuse(409, COURSE_ARCHIVED);
    if (course.kind === null) return refuse(409, COURSE_HAS_NO_KIND);

    // The run is named for the term. One equality on one field: every run of
    // the course, whatever its state.
    const runs = await tx.get(db.collection(RUNS_COLLECTION).where("courseId", "==", course.id));
    const label = term.round.label.trim();
    if (runs.docs.some((doc) => sameRunLabel(typeof doc.data()?.label === "string" ? doc.data().label : "", label))) {
      return refuse(409, runLabelTaken(label));
    }

    // The last intake's questions, when asked for: every read before any write.
    let copied: { from: CopiedFrom; sets: (QuestionSetDoc & { raw: unknown })[]; perCourse: boolean } | null = null;
    let takenSetIds: string[] = [
      ...new Set([...term.questionSetIds, ...storedSetOrder.filter((id): id is string => typeof id === "string")]),
    ];
    if (input.startFromLastIntake) {
      const reads = await everyTermIn(tx, db);
      const from = lastIntakeOf(reads, course.id, termId);
      const source = from ? reads.find((read) => (read.kind === "legacy" ? read.form.round.id : read.term.round.id) === from.termId) : null;
      if (from && source) copied = { from, sets: await setsOfIntake(tx, db, source, from.intakeId), perCourse: source.kind === "per-course" };
      // An intake on this term holds at most so many sets, and the term's
      // order at most so many: refused before anything is written, never cut.
      if (copied && copied.sets.length > INTAKE_LIMITS.maxSetsPerIntake) {
        return refuse(409, tooManySetsToCopy(copied.sets.length));
      }
      if (copied && storedSetOrder.length + copied.sets.length > INTAKE_LIMITS.maxQuestionSets) {
        return refuse(409, termOrderFull());
      }
      // The term's own sets, so a new set id cannot land on one the order has lost.
      const termSets = await tx.get(termRef.collection(QUESTION_SETS_SUBCOLLECTION));
      takenSetIds = [...new Set([...takenSetIds, ...termSets.docs.map((doc) => doc.id)])];
    }

    // The course page's weekly themes, which the intake's timeline starts as
    // a copy of. Read before any write.
    const pageSnap = await tx.get(db.collection("coursePages").doc(course.id));
    const timeline = timelineFromThemes(course.title, pageSnap.exists ? pageSnap.data() : undefined);

    const intakeId = mintId(course.title || course.id, term.programmeIds);
    const { ref: runRef, data: runData } = newDraftRun(
      db,
      course.id,
      course.title,
      {
        label,
        academicYear: term.startsOn ? academicYearOf(term.startsOn) : term.round.academicYear,
        cohort: null,
        // NO FIRST DAY NOBODY SET: the run's first day is the intake's week 1, written onto the run when it is saved
        // on the intake's Dates (`updateIntake`), and none until then. Never the term's first day, which every
        // session, register and email on the run would count from.
        startDate: NEW_INTAKE_RUN_START,
      },
      actor.uid,
    );
    const L = APPLICATION_LIMITS;
    const name = course.title.trim().slice(0, L.programmeName) || "Untitled course";
    const entry: DocumentData = {
      kind: course.kind,
      name,
      shortName: shortNameFrom(name, L.programmeShortName),
      pitch: "",
      facts: "",
      starts: "",
      places: null,
      groupCount: null,
      groupSize: "",
      leadUid: null,
      reviewerUids: [],
      useScores: true,
      closed: false,
      runId: runRef.id,
      courseId: course.id,
      // The intake shows its course's crest until somebody sets one of its own.
      crest: null,
      emailWording: {},
      ...NEW_INTAKE,
    };

    const newSets: { id: string; data: DocumentData }[] = [];
    let leftOutRanking = 0;
    let leftOutRankedChoice = 0;
    for (const set of copied?.sets ?? []) {
      const id = mintId(set.label || "Questions", [...takenSetIds, ...newSets.map((each) => each.id)]);
      // A copy from a per-course term keeps what the per-course reader reads
      // of each question (its word range, its link type, the time-question
      // mark) and no grid: a course's own section never holds the term's one.
      const kept = copied?.perCourse ? copyOfFormSetData(termId, set.raw, intakeId) : null;
      if (copied?.perCourse && !kept) continue;
      newSets.push({
        id,
        data: kept ? { ...kept, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() } : {
          roundId: termId,
          role: set.role,
          scope: { type: "programme", programmeId: intakeId },
          label: set.label,
          intro: set.intro,
          applicantLine: set.applicantLine,
          // The same questions, under the same ids: an answer given to the
          // last intake's question is an answer to this one's.
          // A combined form's section can hold two types a per-course form has none of: a scale (its labelled points
          // are options, so it is the nearest, a choice) and a ranking (an order has no counterpart, so it is left
          // out and counted).
          questions: set.questions.flatMap((question) => {
            if (question.type === "rank") {
              leftOutRanking += 1;
              return [];
            }
            if (question.optionsFromRanking === true) {
              leftOutRankedChoice += 1;
              return [];
            }
            return [{ ...question, type: question.type === "scale" ? "choice" : question.type, options: [...question.options] }];
          }),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
      });
    }

    tx.create(runRef, runData);
    // Each order is added to where it is stored, never rewritten from what a
    // reader handed back, so an id the reader would leave out is kept.
    tx.update(termRef, {
      programmeIds: FieldValue.arrayUnion(intakeId),
      [`programmes.${intakeId}`]: entry,
      ...(newSets.length > 0 ? { questionSetIds: FieldValue.arrayUnion(...newSets.map((set) => set.id)) } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)), {
      termId,
      intakeId,
      timeline,
      reviewMode: "everyone",
      reviewsNeeded: 1,
      batches: [],
      emailTests: {},
      outcomeWording: {},
      questionsLockedAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    for (const set of newSets) tx.create(questionSetRef(db, termId, set.id), set.data);

    return {
      ok: true,
      value: {
        intakeId,
        runId: runRef.id,
        copiedSets: newSets.length,
        copiedFrom: copied ? copied.from : null,
        notCopied: [
          ...(leftOutRanking > 0 ? [notCopiedSentence(leftOutRanking, "ranking")] : []),
          ...(leftOutRankedChoice > 0 ? [notCopiedRankedChoiceSentence(leftOutRankedChoice)] : []),
        ],
      },
    };
  });
}

/** Words a short name never ends on: it would read as cut. */
const NOT_LAST = new Set(["and", "of", "the"]);

/**
 * THE SHORT NAME A NEW INTAKE IS GIVEN FROM ITS COURSE'S TITLE, at most `max`
 * characters: the whole title when it fits, else the last whole word that
 * fits, never cut inside a word and never ending on "and", "of", "the", a
 * hyphen or a mark that joins on to more. A first word longer than `max` is
 * the one case with no whole word to keep: it is cut at `max`, as the stored
 * limit would cut it anyway. Only a new intake's name is made here; a stored
 * one is never changed.
 */
export function shortNameFrom(name: string, max: number): string {
  const whole = name.trim().replace(/\s+/g, " ");
  if (whole.length <= max) return whole;
  const words = whole.slice(0, max + 1).split(" ");
  // The last piece is whole only when the cut fell on a space.
  if (whole[max] !== " ") words.pop();
  while (words.length > 0) {
    const last = words[words.length - 1];
    const bare = last.replace(/[-\u2010-\u2015,;:&/]+$/, "");
    if (bare === "" || NOT_LAST.has(bare.toLowerCase())) {
      words.pop();
      continue;
    }
    words[words.length - 1] = bare;
    break;
  }
  const kept = words.join(" ").trim();
  return kept || whole.slice(0, max).trim();
}

// ---------------------------------------------------------------------------
// Configuring an intake
// ---------------------------------------------------------------------------

export const ONLY_ADMINS_CONFIGURE = "Only an admin can change an intake.";
export const ONLY_DECIDERS_CONFIGURE = "Only an admin or the intake’s lead can change an intake.";
export const ONLY_ADMINS_FIELDS =
  "Only an admin can change who leads an intake, how people join it, whether it takes applications or which courses can be held alongside it, or take a course off its term.";
export const NO_INTAKE = "There is no intake here.";
export const INVITATION_ONLY = "An intake people join by invitation has no application form, so it has no applications to open.";
export const NEEDS_APPLY_BY = "Set the apply-by date before opening applications.";
export const BACK_TO_DRAFT = "An intake that has opened cannot go back to a draft. Close its applications instead.";
export const CLOSE_AFTER_OPEN = APPLY_BY_AFTER_OPEN;
export const NO_RUN_FOR_START = "The course run for this intake is no longer on the site, so the day week 1 starts cannot be changed.";
export const RUN_BEING_DESTROYED = "The course run for this intake is being deleted, so the day week 1 starts cannot be changed.";
export const RUN_STARTED = "The course run for this intake has started, so the day week 1 starts can no longer be changed.";
// The order of the four days and the refusal to clear week 1, in their own browser-safe module (`./dayOrder.ts`).
export { GROUPS_AFTER_WEEK1, GROUPS_BEFORE_DECISIONS, RESULTS_BEFORE_DEADLINE, WEEK1_BEFORE_DEADLINE, WEEK1_CANNOT_CLEAR };
export const UNOPENED_CLOSE = "Open applications before closing them.";
export const NO_RUN_FOR_GROUPS = "The course run for this intake is no longer on the site, so the day groups go out cannot be set.";
export const ROLLING_NEEDS_APPLY_BY = "Set the apply-by date before the day applications close.";
export const ROLLING_BEFORE_DEADLINE = "Applications have to close after the apply-by date.";
export const NO_RUN_FOR_WEEKS = "The course run for this intake is no longer on the site, so its weeks cannot be set.";
export const WEEKS_NOT_IN_ORDER = "Number the weeks 1, 2, 3 in order, with none missing.";
export const TAKEN_OFF = "This course has been taken off its term, so its intake can’t be changed.";
export const REPLY_BY_PASSED = "Choose a day to reply by that is today or later.";

/**
 * EVERYTHING OPENING APPLICATIONS STILL WAITS FOR, named in one refusal, in
 * the words the guided page's foot and the home's checklist use
 * (`waitingToOpen` in `./setUp/steps.ts`): an apply-by date, a decisions-by
 * date and the confirmation email tested as it is worded now; and on a FIRST opening
 * (`first`, from a draft) a reviewer, the questions said to be ready and, on
 * an intake started from another term, the dates said to be right. Null when
 * nothing does.
 */
export function openingWaitsFor(intake: {
  applyBy: Date | null;
  resultsBy: string | null;
  confirmationTested: boolean;
  reviewerUids: readonly string[];
  questionsChecked: boolean;
  startedFrom: boolean;
  datesChecked: boolean;
  first: boolean;
}): string | null {
  return waitingSentence(
    waitingToOpen(
      {
        applyBy: intake.applyBy,
        resultsBy: intake.resultsBy,
        reviewers: intake.reviewerUids,
        checked: { questions: intake.questionsChecked, dates: intake.datesChecked },
        confirmation: intake.confirmationTested ? "fresh" : "none",
        joinMode: "form",
        startedFrom: intake.startedFrom ? true : null,
      },
      intake.first,
    ),
  );
}

/**
 * Whether a lead's change opens or closes applications through a date, which
 * only an admin does (`datesOnlyAnAdminChanges`): a change to the day rolling
 * applications end once it has passed, or a new one at or before now; a
 * change to the opening day once the intake switched open has opened, or, on
 * an intake switched open, a new opening day at or before now (clearing it
 * opens them now too). A date sent as it is stored is no change.
 */
function leadOpensOrCloses(entry: Pick<IntakeEntry, "applications" | "opensAt" | "rollingEndsAt">, change: IntakeChange, now: Date): boolean {
  const differs = (sent: Date | null, stored: Date | null) => (sent?.getTime() ?? null) !== (stored?.getTime() ?? null);
  const atOrBeforeNow = (at: Date | null) => at === null || at.getTime() <= now.getTime();
  const locked = datesOnlyAnAdminChanges(
    { applications: entry.applications, opensAt: entry.opensAt?.toISOString() ?? null, rollingEndsAt: entry.rollingEndsAt?.toISOString() ?? null },
    now,
  );
  if (change.rollingEndsAt !== undefined && differs(change.rollingEndsAt, entry.rollingEndsAt)) {
    if (locked.closes || (change.rollingEndsAt !== null && atOrBeforeNow(change.rollingEndsAt))) return true;
  }
  if (change.opensAt !== undefined && differs(change.opensAt, entry.opensAt)) {
    if (locked.opens || (entry.applications === "open" && atOrBeforeNow(change.opensAt))) return true;
  }
  return false;
}

/** "It can’t be done while 38 people hold a place." */
export function placesHeldWords(n: number): string {
  return `It can’t be done while ${n} ${n === 1 ? "person holds" : "people hold"} a place.`;
}

/** What an intake's configuration saved, and who it newly names or no longer names. */
export type Configured = { runId: string | null; added: string[]; removed: string[]; named: string[] };

/** What the intake's transaction read, for a check a caller asks of it before anything is written. */
export type IntakeAsRead = {
  entry: IntakeEntry;
  settings: IntakeSettingsDoc;
  /** The settings document as stored, for a field whose absence the normaliser fills in. */
  settingsData: DocumentData | undefined;
  /** The intake's run, or null when it names none or it is not there. */
  run: CourseRunDoc | null;
};

/**
 * What the writer is handed beside the change: the guide's week numbers, for
 * a change that writes the week plan; and `onlyIf`, a check asked of the
 * intake THIS TRANSACTION READ before anything is written, answering a 409's
 * sentence to refuse (Start from asks that the intake is still a draft, never
 * started from another, with nothing set it would fill).
 */
export type ConfigureOptions = { guideWeeksOf?: GuideWeeksReader; now?: Date; onlyIf?: (read: IntakeAsRead) => string | null };

/** The keys of a change only an admin may send, present in this one. */
function adminOnlyKeysIn(change: IntakeChange): string[] {
  return ADMIN_ONLY_KEYS.filter((key) => change[key] !== undefined);
}

/**
 * Whether this caller may configure this intake at all, from the term as
 * stored: an admin, or the intake's lead while they stand as one (an admin
 * or SU-recognised committee, `roleOnIntake`). For a route to ask before it
 * reads a body, so everybody else is turned away with one answer whether or
 * not the intake exists. The writer asks again in its transaction.
 */
export async function mayConfigureIntake(db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<boolean> {
  if (canRunTerm(actor)) return true;
  // Nobody below the lead's bar can be one, so the term is not read for them.
  if (!isEligibleAdmissionsReviewer(actor)) return false;
  if (!isId(termId) || !isIdPart(intakeId)) return false;
  const snap = await formRef(db, termId).get();
  const stored = snap.exists ? snap.data() : undefined;
  if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return false;
  const entry = own(normalisePerCourseTerm(snap.id, stored).programmes, intakeId);
  if (!entry) return false;
  return roleOnIntake(actor, { termId, intakeId, leadUid: entry.leadUid, coLeadUids: entry.coLeadUids, reviewerUids: entry.reviewerUids }) === "lead";
}

/** The same uids in the same order. */
function sameUids(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((uid, i) => uid === b[i]);
}

/**
 * The ticks of "People can hold this alongside" a change sends, against those stored: refused unless every id is
 * another intake of this term, and an intake taken off its term is never newly ticked (one already ticked can be
 * unticked). Which ticks are new and which went, for the other side of each to be written too.
 */
function alongsideChange(
  term: PerCourseTerm,
  intakeId: string,
  before: readonly string[],
  sent: readonly string[],
): { ok: true; after: string[]; added: string[]; removed: string[] } | { ok: false } {
  for (const id of sent) {
    const other = id === intakeId ? undefined : own(term.programmes, id);
    if (!other || (other.closed && !before.includes(id))) return { ok: false };
  }
  return { ok: true, after: [...sent], added: sent.filter((id) => !before.includes(id)), removed: before.filter((id) => !sent.includes(id)) };
}

/** A settings document as a change that finds none makes it. */
function newSettings(termId: string, intakeId: string): DocumentData {
  return {
    termId,
    intakeId,
    timeline: { phases: [], weeks: [] },
    reviewMode: "everyone",
    reviewsNeeded: 1,
    batches: [],
    emailTests: {},
    outcomeWording: {},
    questionsLockedAt: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

/**
 * A timeline as it is stored from a change: every phase as sent, and a phase
 * sent without saying whether its weeks have a session keeps what its stored
 * phase of the same id says. Only "none" is stored.
 */
function timelineToStore(
  sent: NonNullable<IntakeChange["timeline"]>,
  stored: readonly TimelinePhase[],
): { phases: TimelinePhase[]; weeks: TimelineWeek[] } {
  return {
    phases: sent.phases.map((phase) => {
      const sessions = phase.sessions ?? stored.find((each) => each.id === phase.id)?.sessions;
      return { id: phase.id, name: phase.name, colour: phase.colour, ...(sessions === "none" ? { sessions: "none" as const } : {}) };
    }),
    weeks: sent.weeks.map((week) => ({ ...week })),
  };
}

/**
 * CONFIGURE ONE INTAKE OF A PER-COURSE TERM. In one transaction, which reads
 * everything it decides from before it writes, and asks who may inside it:
 *
 *  - WHO. An admin, or the intake's lead while they stand as one (asked of
 *    the entry this transaction read, `roleOnIntake`, so a lead replaced or
 *    a standing lost meets the refusal). Everybody else is refused (403). A
 *    lead changes the dates, the places, the people in a group, where
 *    sessions are held, the two checked marks and the weeks; WHO LEADS, HOW
 *    PEOPLE JOIN, THE APPLICATIONS SWITCH, WHICH INTAKES A PLACE MAY BE HELD
 *    BESIDE AND TAKING THE COURSE OFF ITS TERM ARE AN ADMIN'S ALONE
 *    (`ADMIN_ONLY_KEYS`): a change that carries any of
 *    them from a lead is refused whole (403). Reviewers are their own writer
 *    (`setIntakeReviewers`), a decider's already;
 *  - the term (404 for none or a round of the older kind; 409 for a combined
 *    form, which this never writes to, and for a term being destroyed or
 *    archived, `termRefusesWrites` in `./writable.ts`) and the intake on it
 *    (404), not taken off its term (409);
 *  - the lead, when it changes, against their LIVE user document: an admin or
 *    SU-recognised committee, as `setProgrammeRoles` asks (`cannotBeNamed`).
 *    The round's `reviewerUids` union is kept as that function keeps it
 *    (`everyoneNamedOn`) and the `users.admissionsReviewer` flag is kept in
 *    step after the commit (`syncReviewerFlags`), so every gate that keys off
 *    those two means the same here;
 *  - the switch: draft to open, open to closed and closed to open again,
 *    never back to a draft. OPENING IS REFUSED unless the confirmation email
 *    has a current test (`confirmationTestIsCurrent`), for an intake people
 *    join by invitation, and without an apply-by date; and an open intake is
 *    held to the last two as its dates and join mode change;
 *  - the order of the four days, asked of all four as they will stand
 *    whenever the save touches any of them (`daysOutOfOrder` in
 *    `./dayOrder.ts`): results by and week 1 not before the apply-by day;
 *    groups going out not before results by nor after week 1 starts; a day
 *    not set never compared. And rolling applications ending after the
 *    apply-by instant, when the save touches either;
 *  - `week1` is written to the intake's run as its `startDate` through the
 *    run's own refusals (`startDateRefusal`): not once its groups have gone
 *    out, nor while a publish is under way; `groupsOutOn` is written to the
 *    run as `groupsGoOutOn`, the day every sentence that names it reads (the
 *    programme's Groups tab writes the same field);
 *  - the timeline, into `intakeSettings`, as parsed against its limits, and
 *    with `writeWeekPlan` the run's week plan made from it
 *    (`readWeeksFromTimeline`), judged a step at a time as the Weeks tab
 *    judges each;
 *  - people in a group, where sessions are held and the two checked marks,
 *    into `intakeSettings`;
 *  - the day offers sent from now ask to be answered by, into
 *    `intakeSettings` (set on Ready to send), never a day already gone in
 *    London; the offers already sent keep the day each was sent with;
 *  - the term's other intakes a place may be held beside (an admin's alone,
 *    `heldAlongside`), each another intake of this term: written into this
 *    intake's settings and the other side of each tick that changed into that
 *    intake's, in this one transaction, so unticking takes it off both. No
 *    place already held is touched;
 *  - taking the course off its term (`closed: true`, nothing deleted),
 *    refused while anybody holds a place: on the intake's applications
 *    (`readPlaceHolders`, `countPlaces`) or a seat on its run.
 *
 * Nobody is emailed. A route hands over a change already parsed
 * (`parseIntakeChange`).
 */
export async function updateIntake(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  change: IntakeChange,
  options: ConfigureOptions = {},
): Promise<Done<Configured> | Refusal> {
  // Nobody below the lead's bar can be a lead, so they are refused before anything is read.
  if (!canRunTerm(actor) && !isEligibleAdmissionsReviewer(actor)) return refuse(403, ONLY_ADMINS_CONFIGURE);
  if (!isId(termId)) return refuse(404, NO_TERM);
  // An intake's id is one part of its side document's id, so it is held to
  // the rule every such part is (`isIdPart`): one that breaks it names no
  // intake a writer could have made, and is refused here, never thrown on.
  if (!isIdPart(intakeId)) return refuse(404, NO_INTAKE);
  if (change.writeWeekPlan && !options.guideWeeksOf) {
    throw new Error("updateIntake writes a week plan only when it is handed the guide's week numbers");
  }
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const newLead = typeof change.leadUid === "string" ? change.leadUid : null;
  const now = options.now ?? new Date();

  const outcome = await db.runTransaction(async (tx): Promise<Done<Configured> | Refusal> => {
    // Who may, asked again in the transaction that writes, as every writer in this library asks it.
    if (!canRunTerm(actor) && !isEligibleAdmissionsReviewer(actor)) return refuse(403, ONLY_ADMINS_CONFIGURE);
    const termSnap = await tx.get(termRef);
    if (!termSnap.exists) return refuse(404, NO_TERM);
    const stored = termSnap.data();
    if (isApplicationForm(stored)) return refuse(409, COMBINED_FORM);
    if (!isPerCourseTerm(stored)) return refuse(404, NO_TERM);
    // A term being destroyed, or archived, takes nothing more, an intake's
    // configuration included: asked of the term this transaction read.
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const term = normalisePerCourseTerm(termSnap.id, stored);
    const entry = own(term.programmes, intakeId);
    if (!entry) return refuse(404, NO_INTAKE);

    // Who may, asked of the entry this transaction read: the lead's standing is asked now, at use.
    const role = roleOnIntake(actor, { termId, intakeId, leadUid: entry.leadUid, coLeadUids: entry.coLeadUids, reviewerUids: entry.reviewerUids });
    if (role !== "admin" && role !== "lead") return refuse(403, ONLY_DECIDERS_CONFIGURE);
    if (role !== "admin" && adminOnlyKeysIn(change).length > 0) return refuse(403, ONLY_ADMINS_FIELDS);
    // Opening and closing applications are an admin's, and a date can do either.
    if (role !== "admin" && leadOpensOrCloses(entry, change, now)) return refuse(403, ONLY_ADMINS_FIELDS);
    if (entry.closed) return refuse(409, TAKEN_OFF);

    const settingsSnap = await tx.get(settingsRef);
    const settings = normaliseIntakeSettings(settingsRef.id, settingsSnap.exists ? settingsSnap.data() : {});

    // HELD ALONGSIDE: every id is another intake of THIS term, and one taken off its term is never newly ticked. The
    // other side of each tick that changes is read here, before any write, so both sides are written together.
    const alongside = change.heldAlongside !== undefined ? alongsideChange(term, intakeId, settings.heldAlongside, change.heldAlongside) : null;
    if (alongside && !alongside.ok) return refuse(400, NOT_ALONGSIDE);
    const otherSides = alongside?.ok
      ? await Promise.all(
          [...alongside.added, ...alongside.removed].map(async (other) => {
            const ref = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, other));
            const snap = await tx.get(ref);
            return { other, ref, snap };
          }),
        )
      : [];

    // The run: read once, for what is written to it below and for a caller's own check.
    const runRef = entry.runId !== null ? db.collection(RUNS_COLLECTION).doc(entry.runId) : null;
    const touchesRun = Boolean(change.week1) || change.groupsOutOn !== undefined;
    // Any of the four days changing asks the order of all four, and the day groups go out is the run's.
    const touchesDays =
      change.opensAt !== undefined ||
      change.applyBy !== undefined ||
      change.resultsBy !== undefined ||
      change.week1 !== undefined ||
      change.groupsOutOn !== undefined;
    const runSnap = runRef && (touchesRun || touchesDays || options.onlyIf) ? await tx.get(runRef) : null;
    const runData = runSnap?.exists ? (runSnap.data() ?? {}) : null;
    if (options.onlyIf) {
      const run = runRef && runData && runData.destroying !== true ? normalizeCourseRun(runRef.id, runData) : null;
      const why = options.onlyIf({ entry, settings, settingsData: settingsSnap.exists ? settingsSnap.data() : undefined, run });
      if (why) return refuse(409, why);
    }

    // A change of the lead carries the lead its page showed (`wasLead`): when that is no longer the stored lead, the
    // page is out of date, and nothing is written, so it never replaces or clears a lead it did not show.
    if (change.leadUid !== undefined && change.wasLead !== undefined && (entry.leadUid ?? null) !== change.wasLead) {
      return refuse(409, LEAD_CHANGED_SINCE);
    }

    // THE LEADS AFTER THIS SAVE: the lead, then the co-leads, never the lead again among them. A request changes ONE
    // lead (the lead replaced, one added, one taken off), applied to the list THIS transaction read, so a screen
    // that is out of date can never write back a list somebody else has since changed. When the lead is taken off
    // and co-leads remain, the first moves up into the lead's place in this same write. Each newly named lead's
    // live account is held to the lead's bar; who stands to lose or gain a flag follows below.
    const leadsBefore = leadsOf(entry);
    let leadAfter = change.leadUid === undefined ? entry.leadUid : newLead;
    let coLeadsAfter = entry.coLeadUids.filter((uid) => uid !== leadAfter);
    if (change.addLead !== undefined && !leadsBefore.includes(change.addLead)) {
      if (leadAfter === null) leadAfter = change.addLead;
      else coLeadsAfter = [...coLeadsAfter, change.addLead];
    }
    if (change.takeOffLead !== undefined) {
      if (leadAfter === change.takeOffLead) leadAfter = null;
      coLeadsAfter = coLeadsAfter.filter((uid) => uid !== change.takeOffLead);
    }
    if (leadAfter === null && coLeadsAfter.length > 0) {
      // The first co-lead who STILL meets the lead's bar moves up, read on their live account in this transaction,
      // never simply the first: one who has lost it leads nothing. With none who does, the intake has no lead, and
      // its co-leads stay listed until an admin takes them off.
      const next = firstWhoMayBeNamed(await tx.getAll(...coLeadsAfter.map((uid) => db.collection("users").doc(uid))));
      if (next !== null) {
        leadAfter = next;
        coLeadsAfter = coLeadsAfter.filter((uid) => uid !== next);
      }
    }
    if (coLeadsAfter.length > INTAKE_LIMITS.maxCoLeads) return refuse(400, TOO_MANY_LEADS);
    const coLeadsChange = !sameUids(coLeadsAfter, entry.coLeadUids);
    const leadChanges = leadAfter !== entry.leadUid || coLeadsChange;
    const newlyNamed = leadsOf({ leadUid: leadAfter, coLeadUids: coLeadsAfter }).filter((uid) => !leadsBefore.includes(uid));
    if (newlyNamed.length > 0) {
      const unnameable = cannotBeNamed(await tx.getAll(...newlyNamed.map((uid) => db.collection("users").doc(uid))));
      if (unnameable) return refuse(400, unnameable.error);
    }

    const opensAt = change.opensAt !== undefined ? change.opensAt : entry.opensAt;
    const applyBy = change.applyBy !== undefined ? change.applyBy : entry.applyBy;
    const rollingEndsAt = change.rollingEndsAt !== undefined ? change.rollingEndsAt : entry.rollingEndsAt;
    const joinMode = change.joinMode ?? entry.joinMode;
    if (opensAt && applyBy && applyBy.getTime() <= opensAt.getTime()) return refuse(400, CLOSE_AFTER_OPEN);

    // THE ORDER OF THE FOUR DAYS, as they will stand after this save, whenever it touches any of them: the apply-by
    // day in London, decisions by, the day groups go out (stored on the run) and week 1. A day not set is never
    // compared (`daysOutOfOrder`).
    const results = change.resultsBy !== undefined ? change.resultsBy : entry.resultsBy;
    const storedGroupsOut = typeof runData?.groupsGoOutOn === "string" ? runData.groupsGoOutOn : null;
    if (touchesDays) {
      const outOfOrder = daysOutOfOrder({
        applyByDay: applyBy ? londonDateKey(applyBy) : null,
        resultsBy: results,
        groupsOutOn: change.groupsOutOn !== undefined ? change.groupsOutOn : storedGroupsOut,
        week1: change.week1 !== undefined ? change.week1 : entry.week1,
      });
      if (outOfOrder) return refuse(400, outOfOrder);
    }
    // A first day, once set, is changed and never cleared: the run keeps the last one.
    if (change.week1 === null && entry.week1 !== null) return refuse(400, WEEK1_CANNOT_CLEAR);
    // The day offers ask to be answered by: never a day already gone, in London. Clearing it is always allowed.
    if (change.offerReplyBy && change.offerReplyBy < londonDateKey(now)) return refuse(400, REPLY_BY_PASSED);
    // The day rolling applications end, after the apply-by instant, when this save touches either.
    if (rollingEndsAt && (change.rollingEndsAt !== undefined || change.applyBy !== undefined)) {
      if (!applyBy) return refuse(400, ROLLING_NEEDS_APPLY_BY);
      if (rollingEndsAt.getTime() <= applyBy.getTime()) return refuse(400, ROLLING_BEFORE_DEADLINE);
    }

    // The switch.
    const from = entry.applications;
    const to = change.applications ?? from;
    if (to !== from) {
      if (to === "draft") return refuse(409, BACK_TO_DRAFT);
      if (to === "closed" && from === "draft") return refuse(409, UNOPENED_CLOSE);
    }
    if (to === "open") {
      if (joinMode === "invitation") return refuse(409, INVITATION_ONLY);
      if (from === "open") {
        // Open already: never held to what an opening waits for, only kept with an apply-by date.
        if (applyBy === null) return refuse(409, NEEDS_APPLY_BY);
      } else {
        // An opening names everything it still waits for, in one refusal. A FIRST opening also waits for a
        // reviewer, the questions and, on a copy, the dates; an intake opened before is never held to them.
        const waiting = openingWaitsFor({
          applyBy,
          resultsBy: results,
          confirmationTested: confirmationTestIsCurrent(settings),
          reviewerUids: entry.reviewerUids,
          questionsChecked: settings.checked.questions !== null,
          startedFrom: settings.startedFrom !== null,
          datesChecked: settings.checked.dates !== null,
          first: from === "draft",
        });
        if (waiting) return refuse(409, waiting);
      }
    }

    // The run: week 1 and the day groups go out are written to it, and the week plan made from the weeks.
    const week1 = change.week1 !== undefined ? change.week1 : entry.week1;
    const runUpdates: DocumentData = {};
    if (change.week1 && runRef) {
      const lockSnap = await tx.get(db.collection("courseNudges").doc(pressLockId(runRef.id)));
      if (!runData) return refuse(409, NO_RUN_FOR_START);
      if (runData.destroying === true) return refuse(409, RUN_BEING_DESTROYED);
      if (change.week1 !== runData.startDate) {
        // A run with no first day has nothing that started from one: week 1 can always be set the first time, whatever
        // the run's status (a run moved to Running from the older editor before its week 1 was set). Once the run holds
        // a whole first day, a running, completed or cancelled run keeps it.
        const started = typeof runData.startDate === "string" && isValidDateKey(runData.startDate);
        if (started && ["running", "completed", "cancelled"].includes(runData.status)) return refuse(409, RUN_STARTED);
        const held = startDateRefusal(runData, lockSnap.exists ? (lockSnap.data() ?? {}) : undefined);
        if (held) return refuse(409, held);
        runUpdates.startDate = change.week1;
      }
    }
    if (change.groupsOutOn !== undefined) {
      if (!runData || runData.destroying === true) return refuse(409, NO_RUN_FOR_GROUPS);
      // Its order with the other three days was asked above, with them.
      runUpdates.groupsGoOutOn = change.groupsOutOn;
    }
    let weekPlan: WeeksFromTimeline | null = null;
    if (change.writeWeekPlan && change.timeline) {
      const wanted = wantedWeeksOf(timelineToStore(change.timeline, settings.timeline.phases));
      if (!wanted) return refuse(400, WEEKS_NOT_IN_ORDER);
      if (entry.runId === null) return refuse(409, NO_RUN_FOR_WEEKS);
      const naming = { roundId: termId, programmeId: intakeId, leadUid: entry.leadUid, coLeadUids: entry.coLeadUids, shortName: entry.shortName || null, kind: entry.kind };
      weekPlan = await readWeeksFromTimeline(tx, db, entry.runId, naming, wanted, options.guideWeeksOf as GuideWeeksReader, now);
      if (!weekPlan.ok) return refuse(weekPlan.status, weekPlan.error === WEEK_PLAN_RUN_GONE ? NO_RUN_FOR_WEEKS : weekPlan.error);
    }

    // Taking the course off its term: never while anybody holds a place, on the intake or on its run.
    if (change.takeOff) {
      const held = countPlaces(entry.places, await readPlaceHolders(db, termId, intakeId, tx), { termId, intakeId }).held;
      const seats = entry.runId
        ? (await tx.get(db.collection("courseEnrolments").where("runId", "==", entry.runId))).docs.filter(
            (doc) => !["withdrawn", "removed"].includes(String((doc.data() ?? {}).status)),
          ).length
        : 0;
      const holding = Math.max(held, seats);
      if (holding > 0) return refuse(409, placesHeldWords(holding));
    }

    // Who the round names, before and after, as `setProgrammeRoles` works it out.
    const finalDecider = term.round.finalDeciderUid ? [term.round.finalDeciderUid] : [];
    const namedBefore = new Set([...term.round.reviewerUids, ...everyoneNamedOn(term), ...finalDecider]);
    const union = everyoneNamedOn({
      programmeIds: term.programmeIds,
      programmes: { ...term.programmes, [intakeId]: { ...entry, leadUid: leadAfter, coLeadUids: coLeadsAfter } },
    });
    const namedAfter = new Set([...union, ...finalDecider]);

    // ---- The writes, every read above done ----
    const at = `programmes.${intakeId}`;
    const updates: DocumentData = { updatedAt: FieldValue.serverTimestamp() };
    if (change.opensAt !== undefined) updates[`${at}.opensAt`] = change.opensAt;
    if (change.applyBy !== undefined) updates[`${at}.applyBy`] = change.applyBy;
    if (change.rollingEndsAt !== undefined) updates[`${at}.rollingEndsAt`] = change.rollingEndsAt;
    if (change.resultsBy !== undefined) updates[`${at}.resultsBy`] = change.resultsBy;
    if (change.week1 !== undefined) updates[`${at}.week1`] = week1;
    if (change.places !== undefined) updates[`${at}.places`] = change.places;
    if (change.joinMode !== undefined) updates[`${at}.joinMode`] = joinMode;
    if (change.applications !== undefined) updates[`${at}.applications`] = to;
    if (change.takeOff) updates[`${at}.closed`] = true;
    if (leadChanges) {
      updates[`${at}.leadUid`] = leadAfter;
      // Written only when the list changes, so an intake that never had co-leads keeps the shape it was made with.
      if (coLeadsChange) updates[`${at}.coLeadUids`] = coLeadsAfter;
      updates.reviewerUids = union;
    }
    tx.update(termRef, updates);
    if (runRef && Object.keys(runUpdates).length > 0) tx.update(runRef, { ...runUpdates, updatedAt: FieldValue.serverTimestamp() });
    if (weekPlan?.ok) weekPlan.apply(tx);

    const settingsUpdates: DocumentData = {};
    if (change.timeline) settingsUpdates.timeline = timelineToStore(change.timeline, settings.timeline.phases);
    if (change.peoplePerGroup !== undefined) settingsUpdates.peoplePerGroup = change.peoplePerGroup;
    if (change.sessionsMode !== undefined) settingsUpdates.sessionsMode = change.sessionsMode;
    if (change.offerReplyBy !== undefined) settingsUpdates.offerReplyBy = change.offerReplyBy;
    if (alongside?.ok) settingsUpdates.heldAlongside = alongside.after;
    if (change.startedFrom) {
      settingsUpdates.startedFrom = {
        termId: change.startedFrom.termId,
        intakeId: change.startedFrom.intakeId,
        at: FieldValue.serverTimestamp(),
        byUid: actor.uid,
      };
    }
    // A mark says who said the step is right and when; taking it back stores no mark.
    const marks: DocumentData = {};
    for (const step of CHECKED_STEPS) {
      const mark = change.checked?.[step];
      if (mark !== undefined) marks[step] = mark ? { byUid: actor.uid, at: FieldValue.serverTimestamp() } : null;
    }
    if (Object.keys(settingsUpdates).length > 0 || Object.keys(marks).length > 0) {
      if (settingsSnap.exists) {
        // Each mark by its own path, so the other mark is left as it is.
        const paths = Object.fromEntries(Object.entries(marks).map(([step, mark]) => [`checked.${step}`, mark]));
        tx.update(settingsRef, { ...settingsUpdates, ...paths, updatedAt: FieldValue.serverTimestamp() });
      } else {
        tx.create(settingsRef, { ...newSettings(termId, intakeId), ...settingsUpdates, ...(Object.keys(marks).length > 0 ? { checked: marks } : {}) });
      }
    }
    // The other side of each tick that changed, in this same transaction: added to its list, or taken off it.
    if (alongside?.ok) {
      for (const { other, ref, snap } of otherSides) {
        const theirs = normaliseIntakeSettings(ref.id, snap.exists ? snap.data() : {}).heldAlongside;
        const next = alongside.added.includes(other) ? [...theirs.filter((id) => id !== intakeId), intakeId] : theirs.filter((id) => id !== intakeId);
        if (snap.exists) tx.update(ref, { heldAlongside: next, updatedAt: FieldValue.serverTimestamp() });
        // No settings yet: made as a change that finds none makes them (`newSettings`), with the tick.
        else tx.create(ref, { ...newSettings(termId, other), heldAlongside: next });
      }
    }
    return {
      ok: true,
      value: {
        runId: entry.runId,
        added: leadChanges ? [...namedAfter].filter((uid) => !namedBefore.has(uid)) : [],
        removed: leadChanges ? [...namedBefore].filter((uid) => !namedAfter.has(uid)) : [],
        // A save that names a lead checks the flag of everybody named, so a retry after a failed flag write mends it.
        named: change.leadUid !== undefined || change.addLead !== undefined || change.takeOffLead !== undefined ? [...namedAfter] : [],
      },
    };
  });
  if (!outcome.ok) return outcome;
  await syncReviewerFlags(db, termId, outcome.value.added, outcome.value.removed);
  await ensureReviewerFlags(db, outcome.value.named);
  return outcome;
}

/**
 * THE DAY AN INTAKE'S GROUPS GO OUT, set from the Groups tab (`on`, a day or
 * null to clear it): written on the run the intake names, the field
 * `updateIntake` writes, once the order of the intake's four days is asked of
 * the term this transaction reads (`daysOutOfOrder`), so the order holds
 * whichever page changes the day. Clearing it is never out of order. A term
 * being destroyed or archived is refused (409), as `updateIntake` refuses it.
 * Who may is the route's to decide before this is called
 * (`loadHubProgrammeRun`); a term that no longer holds the intake is written
 * as before, with nothing to compare. Nobody is emailed.
 */
export async function setIntakeGroupsOut(
  db: Firestore,
  termId: string,
  intakeId: string,
  runId: string,
  on: string | null,
): Promise<Done<null> | Refusal> {
  return db.runTransaction(async (tx): Promise<Done<null> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const stored = termSnap.exists ? termSnap.data() : undefined;
    // A term being destroyed, or archived, takes nothing more, its intake's run included, as `updateIntake` refuses.
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const entry = stored && !isApplicationForm(stored) && isPerCourseTerm(stored) ? own(normalisePerCourseTerm(termSnap.id, stored).programmes, intakeId) : undefined;
    if (entry && on !== null) {
      const outOfOrder = daysOutOfOrder({
        applyByDay: entry.applyBy ? londonDateKey(entry.applyBy) : null,
        resultsBy: entry.resultsBy,
        groupsOutOn: on,
        week1: entry.week1,
      });
      if (outOfOrder) return refuse(400, outOfOrder);
    }
    tx.update(db.collection(RUNS_COLLECTION).doc(runId), { groupsGoOutOn: on });
    return { ok: true, value: null };
  });
}
