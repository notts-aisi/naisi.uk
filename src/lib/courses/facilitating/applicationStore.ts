import "server-only";
import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import { aboutYouFromAccount } from "@/lib/applications/applicant/account";
import { usualConfirmedSince } from "@/lib/applications/availability/model";
import { cleanAnswer, questionProblem } from "@/lib/applications/intakes/apply/answers";
import { AVAILABILITY_COLLECTION, availabilityId, isIdPart } from "@/lib/applications/intakes/collections";
import type { FormQuestion } from "@/lib/applications/intakes/formModel";
import { questionToStore } from "@/lib/applications/intakes/formNormalise";
import type { IntakeEntry } from "@/lib/applications/intakes/model";
import { normalisePerCourseTerm } from "@/lib/applications/intakes/normalise";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import { isId, own } from "@/lib/applications/keys";
import { isApplicationForm, isPerCourseTerm } from "@/lib/applications/normalise";
import { formRef } from "@/lib/applications/repo";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { SessionUser } from "@/lib/firebase/session";
import { isAddressableId } from "@/lib/addressableId";
import {
  FACILITATING_COLLECTION,
  FACILITATOR_APPLICATION_KIND,
  facilitatorApplicationFor,
  facilitatorApplicationId,
  facilitatorApplicationSent,
  normaliseFacilitatorApplication,
  type FacilitatorAnswer,
  type FacilitatorApplication,
} from "./application";
import * as W from "./applyWords";
import { facilitatorFormIsOpen, normaliseFacilitatorForm, FACILITATOR_FORM_FIELD, type FacilitatorForm } from "./form";
import { facilitatorFormSettingsRef, lockFacilitatorFormIn } from "./formStore";
import { availabilityRecordOf } from "./standing";

/**
 * THE ONE WRITER, AND THE READERS, OF AN APPLICATION TO FACILITATE
 * (`./application.ts` says what one is). Nothing else in the tree writes a
 * document at `facilitatorApplicationId(…)` or with `kind: "application"` in
 * `courseFacilitating`, except the decision's own writer, which writes only
 * the decision's fields.
 *
 * ## Whose
 *
 * The caller's, always: the id is built from the SESSION's uid and the run the
 * intake names, so nothing in a path or a body names anybody else's record.
 * The person's routes call the applicant gate first (a view-as session, a
 * signed-out caller and a turned-down account are refused there).
 *
 * ## Who may apply, each a refusal that writes nothing, in order
 *
 * A per-course term with the intake on it and a run it names (404, the same
 * to everybody, before anything about the person is read); an intake that
 * has been shared: one never switched on whose form has no closing day is
 * the same 404 to a caller with no record at it (`unshared`); an approved
 * account (a member, committee or an admin: the accounts a facilitator may
 * be), 403 with "You can apply to facilitate once your account is approved."
 * for a waiting one (a collaborator's session, which approval never makes a
 * member's, is told "This account cannot apply."); a confirmed university email (403); then, inside the
 * transaction, the term and the run again (404, and a run being destroyed is
 * none), a term that takes writes (409), the course still on its term and
 * the form open (`facilitatorFormIsOpen`; 409, both told it is not open) and
 * nothing sent already (409).
 *
 * ## The draft, `saveFacilitatorDraft`
 *
 * Each answer is read by the question it answers (`cleanAnswer`, the course
 * application's own reader), and an answer to a question not on the form is
 * refused with its id. The first save CREATES the record (`startedAt`), so two
 * first saves at once make one; every later one writes only `answers`.
 *
 * ## Send, `sendFacilitatorApplication`
 *
 * In one transaction, after the refusals above: a record started; every
 * question answered as it asks (`questionProblem`, 400 with each problem); a
 * main campus said and the usual week confirmed SINCE the record was started
 * (`usualConfirmedSince`, from the person's own `availability/{uid}`, 409).
 * Then `sentAt`, the questions as they read now, the answers kept to those
 * questions, and, when the form is not yet locked, its lock
 * (`lockFacilitatorFormIn`). A closed form keeps every draft: nothing is
 * thrown away. Nobody is emailed.
 */

export class FacilitateRefusal extends Error {
  status: number;
  extra: Record<string, unknown>;
  constructor(status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = "FacilitateRefusal";
    this.status = status;
    this.extra = extra;
  }
}

/** A refusal as a route answers it: its sentence, its status, and only `questionId` or `issues` beside. Null for anything else. */
export function refusalBody(err: unknown): { status: number; body: Record<string, unknown> } | null {
  if (!(err instanceof FacilitateRefusal)) return null;
  const body: Record<string, unknown> = { error: err.message };
  if (typeof err.extra.questionId === "string") body.questionId = err.extra.questionId;
  if (Array.isArray(err.extra.issues)) body.issues = err.extra.issues;
  return { status: err.status, body };
}

export function facilitatorApplicationRef(db: Firestore, runId: string, uid: string): DocumentReference {
  return db.collection(FACILITATING_COLLECTION).doc(facilitatorApplicationId(runId, uid));
}

/** One person's application to facilitate one run, or null for none (or a damaged one). */
export async function readFacilitatorApplication(db: Firestore, runId: string, uid: string): Promise<FacilitatorApplication | null> {
  if (!isAddressableId(runId) || !isAddressableId(uid)) return null;
  const snap = await facilitatorApplicationRef(db, runId, uid).get();
  return snap.exists ? facilitatorApplicationFor(snap.data(), runId, uid) : null;
}

/**
 * Every application to facilitate a run, DRAFTS INCLUDED, by one equality on
 * `runId`, the collection's other kinds and misplaced ids dropped. A draft is
 * the person's own until they send it: nothing staff read lists one, so a
 * reader for staff calls `readFacilitatorApplicationsOfRun` instead, and this
 * is for the steps that must see every record (a person's own, a count).
 */
export async function readFacilitatorApplicationsOfRunWithDrafts(db: Firestore, runId: string): Promise<FacilitatorApplication[]> {
  if (!isAddressableId(runId)) return [];
  const snap = await db.collection(FACILITATING_COLLECTION).where("runId", "==", runId).get();
  const out: FacilitatorApplication[] = [];
  for (const doc of snap.docs) {
    const data = doc.data() ?? {};
    if (data.kind !== FACILITATOR_APPLICATION_KIND) continue;
    const application = normaliseFacilitatorApplication(data);
    if (application && doc.id === facilitatorApplicationId(application.runId, application.uid)) out.push(application);
  }
  return out;
}

/** The SENT applications to facilitate a run, never a draft: what staff read and decide. The same one read as above. */
export async function readFacilitatorApplicationsOfRun(db: Firestore, runId: string): Promise<FacilitatorApplication[]> {
  return (await readFacilitatorApplicationsOfRunWithDrafts(db, runId)).filter(facilitatorApplicationSent);
}

/**
 * The OPEN OFFERS TO CO-FACILITATE on a run: sent applications decided `co-facilitator` that nobody has answered yet.
 * Three equalities (`runId`, `kind`, `decision`), so no declared index, and never a draft or any other kind of the
 * collection's documents; inside the caller's transaction when it hands one, so two offers made at once read each
 * other's. Staff alone: the one reader for staff (`./applicationRead.ts`) calls it, to count the places they hold.
 */
export async function readOpenCoFacilitatorOffersOfRun(db: Firestore, runId: string, tx?: Transaction): Promise<FacilitatorApplication[]> {
  if (!isAddressableId(runId)) return [];
  const query = db
    .collection(FACILITATING_COLLECTION)
    .where("runId", "==", runId)
    .where("kind", "==", FACILITATOR_APPLICATION_KIND)
    .where("decision", "==", "co-facilitator");
  const snap = tx ? await tx.get(query) : await query.get();
  const out: FacilitatorApplication[] = [];
  for (const doc of snap.docs) {
    const application = normaliseFacilitatorApplication(doc.data() ?? {});
    if (!application || doc.id !== facilitatorApplicationId(application.runId, application.uid) || application.runId !== runId) continue;
    if (facilitatorApplicationSent(application) && application.decision === "co-facilitator" && application.answer === null) out.push(application);
  }
  return out;
}

/** The accounts that may apply to facilitate: as a facilitator may be. */
const APPROVED_ROLES = ["member", "committee", "admin"] as const;
export const mayApplyToFacilitate = (user: Pick<SessionUser, "role">): boolean => APPROVED_ROLES.some((role) => role === user.role);

/** The intake's entry and the run it names, or "There is no application form here.": read before anything about the person, asked again in the transaction. */
function intakeOf(termId: string, intakeId: string, stored: unknown): { entry: IntakeEntry; runId: string } {
  if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) throw new FacilitateRefusal(404, W.NOT_HERE);
  const entry = own(normalisePerCourseTerm(termId, stored).programmes, intakeId);
  const runId = entry?.runId && isId(entry.runId) ? entry.runId : null;
  if (!entry || !runId) throw new FacilitateRefusal(404, W.NOT_HERE);
  return { entry, runId };
}

/**
 * An intake never switched on whose form for facilitators has no closing day has not been shared: to somebody with
 * no record at it, it is not there, as the course's own apply page answers it, so nothing names it to a caller who
 * only has its address.
 */
const unshared = (entry: IntakeEntry, storedForm: unknown, recordExists: boolean): boolean =>
  entry.applications === "draft" && !recordExists && !normaliseFacilitatorForm(storedForm).closesOn;

/** The course first, so a term that is not there (or not yet shared) answers the same to everybody; then the account. */
async function refuseFirst(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<void> {
  if (!isId(termId) || !isIdPart(intakeId)) throw new FacilitateRefusal(404, W.NOT_HERE);
  const term = await formRef(db, termId).get();
  const { entry, runId } = intakeOf(termId, intakeId, term.exists ? term.data() : null);
  if (entry.applications === "draft") {
    const [settings, record] = await Promise.all([
      facilitatorFormSettingsRef(db, termId, intakeId).get(),
      isIdPart(user.uid) ? facilitatorApplicationRef(db, runId, user.uid).get() : null,
    ]);
    const storedForm = settings.exists ? (settings.data() ?? {})[FACILITATOR_FORM_FIELD] : undefined;
    if (unshared(entry, storedForm, record?.exists === true)) throw new FacilitateRefusal(404, W.NOT_HERE);
  }
  await refuseTheAccount(db, user);
}

/**
 * Whether the session is an external collaborator's: their sign-in has a
 * `collaborators` document and no member's account, so it reads as waiting,
 * and it never becomes a member's by approval. Asked only of a session that
 * is not approved.
 */
export async function isCollaboratorSession(db: Firestore, uid: string): Promise<boolean> {
  if (!isAddressableId(uid)) return false;
  const snap = await db.collection("collaborators").where("uid", "==", uid).limit(1).get();
  return snap.docs.length > 0;
}

/** An approved account with a confirmed university email; a collaborator's session is told it cannot apply, never to wait. */
async function refuseTheAccount(db: Firestore, user: SessionUser): Promise<void> {
  if (!mayApplyToFacilitate(user)) throw new FacilitateRefusal(403, (await isCollaboratorSession(db, user.uid)) ? W.CANNOT_APPLY : W.APPROVED_FIRST);
  const account = await db.collection("users").doc(user.uid).get();
  if (!account.exists || !aboutYouFromAccount(account.data()).universityEmailVerified) throw new FacilitateRefusal(403, W.CONFIRM_UNI_EMAIL_FIRST);
}

/** What one transaction holds of the course: the intake, its run, its form as stored, and the person's record. */
type Held = {
  entry: IntakeEntry;
  runId: string;
  settingsRef: DocumentReference;
  storedForm: unknown;
  form: FacilitatorForm;
  ref: DocumentReference;
  record: FacilitatorApplication | null;
  recordExists: boolean;
};

/** `failed` is the sentence for a fault at our end: the save's own, or the send's. */
async function holdIn(tx: Transaction, db: Firestore, uid: string, termId: string, intakeId: string, now: Date, failed: string): Promise<Held> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(uid)) throw new FacilitateRefusal(404, W.NOT_HERE);
  const settingsRef = facilitatorFormSettingsRef(db, termId, intakeId);
  const [termSnap, settingsSnap] = await Promise.all([tx.get(formRef(db, termId)), tx.get(settingsRef)]);
  const stored = termSnap.exists ? termSnap.data() : null;
  const { entry, runId } = intakeOf(termId, intakeId, stored);
  const ref = facilitatorApplicationRef(db, runId, uid);
  const [runSnap, recordSnap] = await Promise.all([tx.get(db.collection("courseRuns").doc(runId)), tx.get(ref)]);
  if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true) throw new FacilitateRefusal(404, W.NOT_HERE);
  const storedForm = settingsSnap.exists ? (settingsSnap.data() ?? {})[FACILITATOR_FORM_FIELD] : undefined;
  if (unshared(entry, storedForm, recordSnap.exists)) throw new FacilitateRefusal(404, W.NOT_HERE);
  const closed = termRefusesWrites(stored);
  if (closed) throw new FacilitateRefusal(409, closed);
  // A course taken off its term takes no application to facilitate: it is not open, whatever its form says.
  if (entry.closed) throw new FacilitateRefusal(409, W.notOpen(entry.name));
  const form = normaliseFacilitatorForm(storedForm);
  if (!settingsSnap.exists || !facilitatorFormIsOpen(form, londonDateKey(now))) throw new FacilitateRefusal(409, W.notOpen(entry.name));
  const record = recordSnap.exists ? facilitatorApplicationFor(recordSnap.data(), runId, uid) : null;
  // A document at the id that is not this person's application is never written over.
  if (recordSnap.exists && record === null) throw new FacilitateRefusal(500, failed);
  if (record?.sentAt) throw new FacilitateRefusal(409, W.SENT_ALREADY);
  return { entry, runId, settingsRef, storedForm, form, ref, record, recordExists: recordSnap.exists };
}

export type DraftBody = { kind: "start" } | { kind: "answers"; answers: Record<string, unknown> };

/** Read what a draft save asks for: `{ kind: "start" }`, or `{ kind: "answers", answers }` (any `setId` beside it is ignored). */
export function parseDraft(raw: unknown): DraftBody | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  if (body.kind === "start") return { kind: "start" };
  if (body.kind === "answers" && body.answers && typeof body.answers === "object" && !Array.isArray(body.answers)) {
    return { kind: "answers", answers: body.answers as Record<string, unknown> };
  }
  return null;
}

/** Save the caller's draft: create it at the first save, then their answers as they type. */
export async function saveFacilitatorDraft(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  body: DraftBody,
  now: Date,
): Promise<{ created: boolean }> {
  await refuseFirst(db, user, termId, intakeId);
  return db.runTransaction(async (tx) => {
    const held = await holdIn(tx, db, user.uid, termId, intakeId, now, W.COULD_NOT_SAVE);
    const answers: Record<string, FacilitatorAnswer> = { ...(held.record?.answers ?? {}) };
    if (body.kind === "answers") {
      for (const [questionId, raw] of Object.entries(body.answers)) {
        const question = held.form.questions.find((each) => each.id === questionId);
        if (!question) throw new FacilitateRefusal(400, W.NOT_A_QUESTION, { questionId });
        const cleaned = cleanAnswer(question, raw);
        if (!cleaned.ok) throw new FacilitateRefusal(400, cleaned.error, { questionId });
        if (cleaned.value === null) delete answers[questionId];
        else answers[questionId] = cleaned.value;
      }
    }
    if (!held.recordExists) {
      tx.create(held.ref, {
        kind: FACILITATOR_APPLICATION_KIND,
        runId: held.runId,
        termId,
        intakeId,
        uid: user.uid,
        startedAt: now,
        answers,
        questions: [],
        sentAt: null,
        decision: null,
        byUid: "",
        decidedAt: null,
        toldAt: null,
        message: "",
      });
      return { created: true };
    }
    if (body.kind === "answers") tx.update(held.ref, { answers });
    return { created: false };
  });
}

/** Each question's problem with the answers as stored, in the form's order. */
export function problemsOf(questions: readonly FormQuestion[], answers: Readonly<Record<string, FacilitatorAnswer>>): { questionId: string; message: string }[] {
  const out: { questionId: string; message: string }[] = [];
  for (const question of questions) {
    const problem = questionProblem(question, own(answers, question.id));
    if (problem) out.push({ questionId: question.id, message: problem });
  }
  return out;
}

/** Send the caller's application to facilitate: once, with every refusal first, the form locked by the first. */
export async function sendFacilitatorApplication(db: Firestore, user: SessionUser, termId: string, intakeId: string, now: Date): Promise<{ sentAt: Date }> {
  await refuseFirst(db, user, termId, intakeId);
  return db.runTransaction(async (tx) => {
    const held = await holdIn(tx, db, user.uid, termId, intakeId, now, W.COULD_NOT_SEND);
    const weekSnap = await tx.get(db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(user.uid)));
    const record = held.record;
    if (!record) throw new FacilitateRefusal(409, W.NOTHING_YET);
    const issues = problemsOf(held.form.questions, record.answers);
    if (issues.length > 0) throw new FacilitateRefusal(400, W.ANSWERS_NEED_WORK, { issues });
    const week = weekSnap.exists ? availabilityRecordOf(weekSnap.data()) : null;
    if (week === null || week.mainCampus === null || record.startedAt === null || usualConfirmedSince(week, record.startedAt) === null) {
      throw new FacilitateRefusal(409, W.CONFIRM_WEEK_FIRST);
    }
    const kept: Record<string, FacilitatorAnswer> = {};
    for (const question of held.form.questions) {
      const value = own(record.answers, question.id);
      if (value !== undefined) kept[question.id] = value;
    }
    tx.update(held.ref, { sentAt: now, questions: held.form.questions.map(questionToStore), answers: kept });
    if (held.form.lockedAt === null) lockFacilitatorFormIn(tx, held.settingsRef, held.storedForm, held.form, now);
    return { sentAt: now };
  });
}
