import "server-only";
import {
  FieldValue,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import {
  normalizeCourseApplication,
  type CourseApplicationDoc,
} from "@/lib/firestore/courseApplications";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import {
  COURSE_FIELD_LIMITS,
  EMPTY_APPLICATION_COUNTS,
  courseRunChannel,
  normalizeCourseRun,
  type CourseRunDoc,
  type RunCohort,
} from "@/lib/firestore/courses";
import { slugId } from "@/lib/firestore/slugId";
import { canRunTerm } from "../access";
import { own } from "../keys";
import { FORM_VERSION, PER_COURSE_FORM_VERSION } from "../model";
import { hubTermOf } from "../intakes/normalise";
import { isApplicationForm, isId, normaliseForm, type ApplicationForm } from "../normalise";
import { formRef } from "../repo";

/**
 * THE RUN A PROGRAMME PLACES ITS PEOPLE ON.
 *
 * A programme on the application form is for a course (`courseId`), and a
 * course is taught one run at a time. `programmes.<id>.runId` names the run
 * this term's accepted people go onto, and this module is its ONE WRITER
 * (`setProgrammeRun`). An admin sets it, and nobody else: placing people,
 * publishing a placement and looking after a roster are an admin's.
 *
 * ## Which run a programme can name
 *
 * One rule, `runStanding`, read by the picker that offers runs and by the
 * writer that stores one, so the route accepts what the screen offered:
 *
 *  1. it is a run of the course the programme is tied to. So a programme
 *     needs its course tie before it can name a run;
 *  2. it is not archived, not being destroyed, not cancelled and not
 *     completed: nobody can start on one of those;
 *  3. it takes people by placement. A run in open enrolment hands out its
 *     own seats from a session picker and has no allocation board;
 *  4. it holds no application of its own. From the moment a programme names
 *     a run the run's own apply page refuses (`runTakesPeopleFromForm` in
 *     `../lifecycle/openForm.ts`), so a run that starts with none only ever
 *     holds the rows a hand-over wrote. That is what makes "the people on
 *     this run's board are the people who hold a place on the programme" a
 *     fact about the data and not a hope;
 *  5. no other programme, on any form, names it. A board is one programme's.
 *
 * ## Once anybody has been handed over
 *
 * The run can no longer be changed or cleared here. The rows a hand-over
 * wrote sit on that run, and a programme pointed somewhere else would leave
 * them behind, on a run whose own apply page had just opened again.
 *
 * ## Asked inside the transaction that writes
 *
 * The form, the run, the run's rows and every other form are read through
 * the transaction, so a run that took an application, lost its course or was
 * named by another programme after the request began makes it run again and
 * meet the refusal.
 *
 * Staff only. This module reads rows of people who applied, so nothing that
 * builds an applicant's page may import it.
 */

export type Refusal = { ok: false; status: 400 | 403 | 404 | 409; error: string };
export type Done<T> = { ok: true; value: T };

function refuse(status: Refusal["status"], error: string): Refusal {
  return { ok: false, status, error };
}

export const NOT_AN_ADMIN = "Only an admin can say which course run a programme places people on.";
const NO_FORM = refuse(404, "There is no application form here.");
const NO_PROGRAMME = refuse(404, "That programme is not on this form.");

/** The run's own collection, and its applications'. Named once here for this folder. */
export const RUNS_COLLECTION = "courseRuns";
export const RUN_APPLICATIONS_COLLECTION = "courseApplications";

export function runRef(db: Firestore, runId: string): DocumentReference {
  return db.collection(RUNS_COLLECTION).doc(runId);
}

/**
 * A run as this folder reads one: the course side's own reading
 * (`normalizeCourseRun`), and the one flag that reader does not carry. A run
 * mid-destroy is refused to everybody by the member area, so it is no run to
 * place anybody on.
 */
export type RunRead = { run: CourseRunDoc; destroying: boolean };

export function readRun(id: string, data: DocumentData | undefined): RunRead | null {
  if (!data) return null;
  return { run: normalizeCourseRun(id, data), destroying: data.destroying === true };
}

/** A run, read in the caller's transaction, as `readRun` reads it, or null when there is none. */
export async function readRunIn(tx: Transaction, db: Firestore, runId: string): Promise<RunRead | null> {
  const snap = await tx.get(runRef(db, runId));
  return snap.exists ? readRun(snap.id, snap.data()) : null;
}

/**
 * Whether one person holds an ACTIVE learner's seat on a run, read in the
 * caller's transaction or, with none, alone: their one seat, at the id that
 * is theirs, asked of its status and role and of nothing else.
 */
export async function hasActiveSeat(db: Firestore, runId: string, uid: string, tx?: Transaction): Promise<boolean> {
  const ref = db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid));
  const snap = tx ? await tx.get(ref) : await ref.get();
  if (!snap.exists) return false;
  const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
  return seat.uid === uid && seat.runId === runId && seat.role === "learner" && seat.status === "active";
}

export type RunStanding =
  | { ok: true }
  | {
      ok: false;
      why: "no-course" | "gone" | "other-course" | "archived" | "over" | "open-enrolment";
    };

/**
 * Can this run take the people of a programme tied to `courseId`? Rules 1 to
 * 3 above: everything that can be read off the run itself. Rules 4 and 5 need
 * other documents, and are `runHasApplications` and `programmeNaming` below.
 *
 * It is asked when a run is named, and again every time people are handed
 * over, because nothing follows a run around: it can be archived, cancelled
 * or moved to another course's page after a programme names it.
 */
export function runStanding(read: RunRead | null, courseId: string | null): RunStanding {
  if (courseId === null) return { ok: false, why: "no-course" };
  if (!read) return { ok: false, why: "gone" };
  const { run, destroying } = read;
  if (run.courseId !== courseId) return { ok: false, why: "other-course" };
  if (destroying || run.archived) return { ok: false, why: "archived" };
  if (run.status === "cancelled" || run.status === "completed") return { ok: false, why: "over" };
  if (run.enrolMode !== "admissions") return { ok: false, why: "open-enrolment" };
  return { ok: true };
}

/** What each failing standing is told as, when it is the run being picked. */
const STANDING_SENTENCE: Record<Exclude<RunStanding, { ok: true }>["why"], string> = {
  "no-course":
    "Tie this programme to its course page first. The run has to be one of that course’s.",
  gone: "That run is not on the site.",
  "other-course": "That run belongs to another course than the one this programme is tied to.",
  archived: "That run has been archived, so nobody can be placed on it.",
  over: "That run has finished or was cancelled, so nobody can be placed on it.",
  "open-enrolment":
    "That run takes sign-ups from a session picker, so nobody is placed on it from the application form.",
};

export function standingSentence(standing: Exclude<RunStanding, { ok: true }>): string {
  return STANDING_SENTENCE[standing.why];
}

export const RUN_HAS_APPLICATIONS =
  "That run already has applications of its own. A run the application form places people on has to start with none, so make a new run for this term.";
export const RUN_TAKEN = "Another programme already places its people on that run.";
export const RUN_LOCKED =
  "People from this programme have been handed over to that run, so the run can no longer be changed here.";

/** Every row on a run's own applications list, read the course side's way. */
function rowsQuery(db: Firestore, runId: string) {
  return db.collection(RUN_APPLICATIONS_COLLECTION).where("runId", "==", runId);
}

function rowsOf(docs: readonly { id: string; data: () => DocumentData | undefined }[]): CourseApplicationDoc[] {
  return docs.map((doc) => normalizeCourseApplication(doc.id, doc.data() ?? {}));
}

/** Every row on a run's own applications list. One equality, so no declared index. */
export async function listRunRows(db: Firestore, runId: string): Promise<CourseApplicationDoc[]> {
  return rowsOf((await rowsQuery(db, runId).get()).docs);
}

/** A row this programme's hand-over wrote. */
export function isRowFrom(
  row: Pick<CourseApplicationDoc, "fromForm">,
  roundId: string,
  programmeId: string,
): boolean {
  return row.fromForm?.roundId === roundId && row.fromForm.programmeId === programmeId;
}

/** Every application form, whatever its state. One equality on one field. */
function formsQuery(db: Firestore) {
  return db.collection(ROUNDS_COLLECTION).where("formVersion", "==", FORM_VERSION);
}

/** Every per-course term, whatever its state. One equality on one field. */
function perCourseTermsQuery(db: Firestore) {
  return db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION);
}

/** Each stored per-course term, as the hub reads a term (`hubTermOf`). */
function perCourseTermsOf(docs: readonly { id: string; data: () => DocumentData | undefined }[]): ApplicationForm[] {
  const terms: ApplicationForm[] = [];
  for (const doc of docs) {
    // The query asks the database for per-course terms; each stored document
    // is read by the hub's own door, which asks again.
    const term = hubTermOf(doc.id, doc.data());
    if (term) terms.push(term);
  }
  return terms;
}

function formsOf(docs: readonly { id: string; data: () => DocumentData | undefined }[]): ApplicationForm[] {
  const forms: ApplicationForm[] = [];
  for (const doc of docs) {
    // The query asks the database for forms, and each stored document is
    // asked the contract's own question as well.
    if (!isApplicationForm(doc.data())) continue;
    forms.push(normaliseForm(doc.id, doc.data()));
  }
  return forms;
}

/** The programme that names this run, on any form in any state, or null. */
export function programmeNaming(
  forms: readonly ApplicationForm[],
  runId: string,
): { roundId: string; programmeId: string } | null {
  for (const form of forms) {
    for (const programmeId of form.programmeIds) {
      if (own(form.programmes, programmeId)?.runId === runId) {
        return { roundId: form.round.id, programmeId };
      }
    }
  }
  return null;
}

/** Every application form, for the picker. The writer reads them in its own transaction. */
export async function listForms(db: Firestore): Promise<ApplicationForm[]> {
  return formsOf((await formsQuery(db).get()).docs);
}

/**
 * EVERY TERM OF EITHER KIND, whatever its state: the combined forms, as
 * `listForms` reads them, then the per-course terms, each in the hub's shape.
 * Two equalities on one field, one query each.
 *
 * For the questions asked about a RUN: which programme names it
 * (`programmeNaming`, the writer's rule 5) and who leads it
 * (`src/lib/courses/programmeLead.ts`). An intake's run is named by its
 * programme entry as a combined form's is, so it has to be seen by both. Every
 * other reader of `listForms` reads the combined forms alone.
 */
export async function listTermsForHub(db: Firestore): Promise<ApplicationForm[]> {
  const [forms, terms] = await Promise.all([formsQuery(db).get(), perCourseTermsQuery(db).get()]);
  return [...formsOf(forms.docs), ...perCourseTermsOf(terms.docs)];
}

/** `listTermsForHub`, read through the caller's transaction. */
async function listTermsIn(tx: Transaction, db: Firestore): Promise<ApplicationForm[]> {
  const forms = await tx.get(formsQuery(db));
  const terms = await tx.get(perCourseTermsQuery(db));
  return [...formsOf(forms.docs), ...perCourseTermsOf(terms.docs)];
}

/**
 * Name the run a programme places people on, or clear it. Admin only.
 *
 * `runId` is a run's id, or null for no run. The route has only checked its
 * shape: whether there is such a run and whether this programme can name it
 * is decided here, after the caller has been held to `canRunTerm`.
 */
export async function setProgrammeRun(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
  runId: string | null,
): Promise<Done<{ runId: string | null; changed: boolean }> | Refusal> {
  if (!canRunTerm(actor)) return refuse(403, NOT_AN_ADMIN);
  if (!isId(roundId)) return NO_FORM;
  if (!isId(programmeId)) return NO_PROGRAMME;
  if (runId !== null && !isId(runId)) return refuse(400, STANDING_SENTENCE.gone);
  const roundRef = formRef(db, roundId);
  return db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(roundRef);
    if (!snap.exists || !isApplicationForm(snap.data())) return NO_FORM;
    const form = normaliseForm(snap.id, snap.data());
    const programme = own(form.programmes, programmeId);
    if (!programme) return NO_PROGRAMME;
    if (programme.runId === runId) return { ok: true, value: { runId, changed: false } } as const;

    // The run it names now, if anybody from this programme is already on it.
    if (programme.runId !== null) {
      const there = rowsOf((await tx.get(rowsQuery(db, programme.runId))).docs);
      if (there.some((row) => isRowFrom(row, roundId, programmeId))) return refuse(409, RUN_LOCKED);
    }

    if (runId !== null) {
      const runSnap = await tx.get(runRef(db, runId));
      const standing = runStanding(
        runSnap.exists ? readRun(runSnap.id, runSnap.data()) : null,
        programme.courseId,
      );
      if (!standing.ok) {
        return refuse(standing.why === "no-course" ? 409 : 400, standingSentence(standing));
      }
      const rows = await tx.get(rowsQuery(db, runId));
      if (rows.docs.length > 0) return refuse(409, RUN_HAS_APPLICATIONS);
      // On any term of either kind: an intake's run is named the same way.
      const named = programmeNaming(await listTermsIn(tx, db), runId);
      if (named) return refuse(409, RUN_TAKEN);
    }

    tx.update(roundRef, {
      [`programmes.${programmeId}.runId`]: runId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true, value: { runId, changed: true } } as const;
  });
}

// ---------------------------------------------------------------------------
// Making a new run, named on the programme in the same act
// ---------------------------------------------------------------------------

/**
 * Two labels are the same label when a person would read them as one: the
 * same letters, whatever their case, with runs of spaces read as one and the
 * ends ignored. "AGI Strategy, Spring 2027" and "agi strategy,  spring 2027 "
 * are the same; "AGI Strategy Spring 2027" (no comma) is another.
 */
export function sameRunLabel(a: string, b: string): boolean {
  const key = (label: string) => label.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase("en-GB");
  return key(a) !== "" && key(a) === key(b);
}

/**
 * A label another run of the course already carries. "Name that one instead"
 * only when that run can be named here (`runStanding`, no application of its
 * own, no other programme naming it); otherwise only the other way out is said.
 */
export function runLabelTaken(label: string, nameable = true): string {
  return nameable
    ? `A run called ${label.trim()} already exists. Name that one instead, or give this one another label.`
    : `A run called ${label.trim()} already exists. Give this one another label.`;
}

/** The programme names a run already that nobody has been handed over to. */
export const RUN_NAMED_ALREADY = "This programme names a run already. Choose No run yet above to make a new one.";

/** The course the programme is tied to has gone. */
export const COURSE_GONE = "The course this programme is tied to is no longer on the site.";

/** What a new run is made with: the details form's fields, checked, with its start date. */
export type NewRunInput = {
  label: string;
  academicYear: string;
  cohort: RunCohort | null;
  startDate: string;
};

/**
 * A NEW DRAFT RUN OF A COURSE, as it is stored: exactly the fields the older
 * course editor's New run writes (`createRun` in
 * `src/features/courses/courseMutations.ts`): a draft, every server owned
 * field clean, the channel `cohort:<runId>`, `authorUid` as its author. The
 * one field beside them is the cohort, written only when one was given, as
 * the run's details save it; never a stored null.
 *
 * The reference and the data, for the caller's own transaction to create.
 * Used by `makeProgrammeRun` below and by adding a course to a per-course
 * term (`../intakes/write.ts`), so the two make the same run.
 */
export function newDraftRun(
  db: Firestore,
  courseId: string,
  courseTitle: string,
  input: NewRunInput,
  authorUid: string,
): { ref: DocumentReference; data: DocumentData; label: string } {
  const title = courseTitle.trim().slice(0, COURSE_FIELD_LIMITS.title);
  const label = input.label.trim().slice(0, COURSE_FIELD_LIMITS.runLabel);
  const ref = db.collection(RUNS_COLLECTION).doc(slugId(`${title} ${label}`));
  return {
    ref,
    label,
    data: {
      courseId,
      courseTitle: title,
      label,
      academicYear: input.academicYear.trim().slice(0, COURSE_FIELD_LIMITS.academicYear),
      status: "draft",
      startDate: input.startDate,
      weekPlan: [],
      applicationForm: [],
      applicationsOpenAt: null,
      applicationsCloseAt: null,
      applicationCap: null,
      admissionsReviewerUids: [],
      runFacilitatorUids: [],
      trackLeadUids: [],
      applicationCounts: EMPTY_APPLICATION_COUNTS,
      groupCount: 0,
      enrolMode: "admissions",
      streams: [],
      enrolledCount: 0,
      channel: courseRunChannel(ref.id),
      authorUid,
      ...(input.cohort ? { cohort: input.cohort } : {}),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
  };
}

/**
 * MAKE A NEW RUN OF THE PROGRAMME'S COURSE AND NAME IT ON THE PROGRAMME, in
 * one transaction. Admin only, asked before anything is read.
 *
 * The run is written with exactly the fields the older course editor's New
 * run writes (`createRun` in `src/features/courses/courseMutations.ts`): a
 * draft, every server owned field clean, the channel `cohort:<runId>`, the
 * caller as its author. The one field beside them is the cohort, written
 * only when the form gave one, as the run's details save it; never a stored
 * null. Then `programmes.<id>.runId` names it, as `setProgrammeRun` would.
 *
 * Refused, in order: a programme not tied to a course (409); one that names
 * a run already, with the hand-over's own sentence when people have been
 * handed over to it (409); a course no longer on the site (409); and a label
 * another run of the course already carries, compared by `sameRunLabel`,
 * archived and cancelled runs included (409).
 *
 * TWO PRESSES AT ONCE. Both read and write the form's document, so the
 * second runs again once the first commits, finds the programme naming the
 * first one's run, and is refused: one run is made.
 *
 * Nobody is emailed. Undo is the run's own Destroy: a run made stays a draft
 * until somebody removes it.
 */
export async function makeProgrammeRun(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
  input: NewRunInput,
): Promise<Done<{ runId: string; label: string }> | Refusal> {
  if (!canRunTerm(actor)) return refuse(403, NOT_AN_ADMIN);
  if (!isId(roundId)) return NO_FORM;
  if (!isId(programmeId)) return NO_PROGRAMME;
  const roundRef = formRef(db, roundId);
  return db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(roundRef);
    if (!snap.exists || !isApplicationForm(snap.data())) return NO_FORM;
    const form = normaliseForm(snap.id, snap.data());
    const programme = own(form.programmes, programmeId);
    if (!programme) return NO_PROGRAMME;
    const courseId = programme.courseId;
    if (courseId === null) return refuse(409, STANDING_SENTENCE["no-course"]);
    if (programme.runId !== null) {
      const there = rowsOf((await tx.get(rowsQuery(db, programme.runId))).docs);
      return refuse(409, there.some((row) => isRowFrom(row, roundId, programmeId)) ? RUN_LOCKED : RUN_NAMED_ALREADY);
    }
    const courseSnap = await tx.get(db.collection("courses").doc(courseId));
    if (!courseSnap.exists) return refuse(409, COURSE_GONE);
    // One equality on one field: every run of the course, whatever its state.
    const runs = await tx.get(db.collection(RUNS_COLLECTION).where("courseId", "==", courseId));
    const clash = runs.docs.find((doc) => sameRunLabel(typeof doc.data()?.label === "string" ? doc.data().label : "", input.label));
    if (clash) {
      // Whether the run with that label is one this programme could name
      // instead, by the picker's own rules, so the refusal says only what works.
      const standing = runStanding(readRun(clash.id, clash.data()), courseId);
      const ownRows = standing.ok ? (await tx.get(rowsQuery(db, clash.id))).docs.length : 0;
      const named = standing.ok && ownRows === 0 ? programmeNaming(await listTermsIn(tx, db), clash.id) : null;
      return refuse(409, runLabelTaken(input.label, standing.ok && ownRows === 0 && named === null));
    }

    const rawTitle = (courseSnap.data() ?? {}).title;
    const { ref, data, label } = newDraftRun(db, courseId, typeof rawTitle === "string" ? rawTitle : "", input, actor.uid);
    tx.create(ref, data);
    tx.update(roundRef, {
      [`programmes.${programmeId}.runId`]: ref.id,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true, value: { runId: ref.id, label } } as const;
  });
}
