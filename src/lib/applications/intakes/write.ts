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
import { normalizeCourse } from "@/lib/firestore/courses";
import { slugify } from "@/lib/firestore/slugId";
import { currentAcademicYear } from "@/lib/firestore/users";
import { canRunTerm } from "../access";
import { mintId } from "../editor/ids";
import { RUNS_COLLECTION, newDraftRun, sameRunLabel } from "../handover/run";
import { own } from "../keys";
import {
  APPLICATION_LIMITS,
  FORM_VERSION,
  PER_COURSE_FORM_VERSION,
  QUESTION_SETS_SUBCOLLECTION,
  type QuestionSetDoc,
} from "../model";
import { isApplicationForm, isId, isPerCourseTerm, normaliseQuestionSet } from "../normalise";
import { formRef, questionSetRef } from "../repo";
import {
  INTAKE_LIMITS,
  INTAKE_SETTINGS_COLLECTION,
  intakeSettingsId,
  type IntakeEntryFields,
  type PerCourseTerm,
} from "./model";
import { normalisePerCourseTerm } from "./normalise";
import type { AddCourse, NewTerm } from "./parse";
import { readTerm, termStartKey, type TermRead } from "./view";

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
};

/** An intake's own fields as a new one stores them: a draft that takes applications by its form. */
const NEW_INTAKE: IntakeEntryFields = {
  opensAt: null,
  applyBy: null,
  resultsBy: null,
  week1: null,
  joinMode: "form",
  applications: "draft",
};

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
): Promise<QuestionSetDoc[]> {
  const termId = read.kind === "legacy" ? read.form.round.id : read.term.round.id;
  const order = read.kind === "legacy" ? read.form.questionSetIds : read.term.questionSetIds;
  const snap = await tx.get(formRef(db, termId).collection(QUESTION_SETS_SUBCOLLECTION));
  const sets: QuestionSetDoc[] = [];
  for (const doc of snap.docs) {
    const set = normaliseQuestionSet(doc.id, doc.data());
    if (set && set.scope.type === "programme" && set.scope.programmeId === intakeId) sets.push(set);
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
 *     (409: a combined form's programmes are added on its own form), and a
 *     round of the older kind is no term (404);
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
 *    run is made (`newDraftRun`), and named on the intake;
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
    let copied: { from: CopiedFrom; sets: QuestionSetDoc[] } | null = null;
    let takenSetIds: string[] = [
      ...new Set([...term.questionSetIds, ...storedSetOrder.filter((id): id is string => typeof id === "string")]),
    ];
    if (input.startFromLastIntake) {
      const reads = await everyTermIn(tx, db);
      const from = lastIntakeOf(reads, course.id, termId);
      const source = from ? reads.find((read) => (read.kind === "legacy" ? read.form.round.id : read.term.round.id) === from.termId) : null;
      if (from && source) copied = { from, sets: await setsOfIntake(tx, db, source, from.intakeId) };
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

    const intakeId = mintId(course.title || course.id, term.programmeIds);
    const { ref: runRef, data: runData } = newDraftRun(
      db,
      course.id,
      course.title,
      {
        label,
        academicYear: term.startsOn ? academicYearOf(term.startsOn) : term.round.academicYear,
        cohort: null,
        startDate: term.startsOn ?? "",
      },
      actor.uid,
    );
    const L = APPLICATION_LIMITS;
    const name = course.title.trim().slice(0, L.programmeName) || "Untitled course";
    const entry: DocumentData = {
      kind: course.kind,
      name,
      shortName: name.slice(0, L.programmeShortName).trim(),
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
    for (const set of copied?.sets ?? []) {
      const id = mintId(set.label || "Questions", [...takenSetIds, ...newSets.map((each) => each.id)]);
      newSets.push({
        id,
        data: {
          roundId: termId,
          role: set.role,
          scope: { type: "programme", programmeId: intakeId },
          label: set.label,
          intro: set.intro,
          applicantLine: set.applicantLine,
          // The same questions, under the same ids: an answer given to the
          // last intake's question is an answer to this one's.
          questions: set.questions.map((question) => ({ ...question, options: [...question.options] })),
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
      timeline: { phases: [], weeks: [] },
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
      },
    };
  });
}
