import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { roleOnIntake } from "@/lib/applications/intakes/access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "@/lib/applications/intakes/collections";
import type { FormQuestion, FormQuestionInput } from "@/lib/applications/intakes/formModel";
import { questionToStore } from "@/lib/applications/intakes/formNormalise";
import type { IntakeEntry } from "@/lib/applications/intakes/model";
import { normalisePerCourseTerm } from "@/lib/applications/intakes/normalise";
import { readTerm, termStartKey } from "@/lib/applications/intakes/view";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import { mintId } from "@/lib/applications/editor/ids";
import { isId, own } from "@/lib/applications/keys";
import { FORM_VERSION, QUESTION_SETS_SUBCOLLECTION } from "@/lib/applications/model";
import { isApplicationForm, isPerCourseTerm } from "@/lib/applications/normalise";
import { formRef } from "@/lib/applications/repo";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { SessionUser } from "@/lib/firebase/session";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { facilitatePath } from "./application";
import * as W from "./applyWords";
import {
  FACILITATOR_FORM_FIELD,
  facilitatorFormIsOpen,
  facilitatorFormLocked,
  normaliseFacilitatorForm,
  questionsFromCombined,
  type FacilitatorForm,
  type FacilitatorFormChange,
} from "./form";

/**
 * THE ONE WRITER, AND THE READERS, OF AN INTAKE'S FORM FOR APPLYING TO
 * FACILITATE (`./form.ts` says what it is): `intakeSettings.facilitatorForm`.
 *
 * Nothing else in the tree writes that field (`tests/facilitator-apply.test.mjs`
 * walks `src/` for it), and this file writes it BY FIELD PATH only, so every
 * other writer of the settings document (each by its own field) and this one
 * never meet. Nothing here writes through the intake's own writer.
 *
 *  - `loadFacilitatorFormCard`: what the Settings card draws, for an admin or
 *    the intake's lead.
 *  - `saveFacilitatorForm`: the questions and the closing day, the questions
 *    refused once locked, the day never.
 *  - `startFacilitatorFormFrom`: an earlier term's facilitating questions
 *    copied by text and type into an EMPTY form, never over questions there.
 *  - `lockFacilitatorFormIn`: the lock, inside the transaction of the first
 *    application to facilitate SENT (`./applicationStore.ts`).
 *
 * WHO MAY: an admin, or the intake's lead or a co-lead with standing (`roleOnIntake`),
 * asked of the term before anything else and again inside each write's own
 * transaction. Everybody else, a combined form's programme and an id that
 * names nothing alike are told "Not found". A term being destroyed or
 * archived takes no writes. The combined form's question sets are READ here,
 * never written. Nobody is emailed.
 */

type FormGate = {
  entry: IntakeEntry;
  termLabel: string;
  startKey: string;
  role: "admin" | "lead";
  /** Why nothing on the form may change, as the sentence a write is refused with: the term archived or being destroyed, or the course taken off its term. Null while it may. */
  fixed: string | null;
};

export type FormOutcome<T> = { ok: true; value: T } | { ok: false; status: 400 | 404 | 409; error: string };

const refuse = <T>(status: 400 | 404 | 409, error: string): FormOutcome<T> => ({ ok: false, status, error });

export function facilitatorFormSettingsRef(db: Firestore, termId: string, intakeId: string): DocumentReference {
  return db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
}

/** The form on a stored settings document, read by its own normaliser. */
export function facilitatorFormOf(settings: unknown): FacilitatorForm {
  const data = settings && typeof settings === "object" && !Array.isArray(settings) ? (settings as Record<string, unknown>) : {};
  return normaliseFacilitatorForm(data[FACILITATOR_FORM_FIELD]);
}

/** Who may set the form up, from the stored term: an admin or the intake's lead or a co-lead, on a per-course term with that intake. */
function formGateOf(actor: SessionUser, termId: string, intakeId: string, stored: unknown): FormGate | null {
  if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;
  const term = normalisePerCourseTerm(termId, stored);
  const entry = own(term.programmes, intakeId);
  if (!entry) return null;
  const role = roleOnIntake(actor, { termId, intakeId, leadUid: entry.leadUid, coLeadUids: entry.coLeadUids, reviewerUids: [...entry.reviewerUids] });
  if (role !== "admin" && role !== "lead") return null;
  return { entry, termLabel: term.round.label, startKey: term.startsOn ?? "", role, fixed: termRefusesWrites(stored) ?? (entry.closed ? W.TAKEN_OFF : null) };
}

/** The gate, from one read of the term. Null for a bad id, no term, a combined form, no such intake and no role alike. */
async function readFormGate(db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<FormGate | null> {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  const snap = await formRef(db, termId).get();
  return snap.exists ? formGateOf(actor, termId, intakeId, snap.data()) : null;
}

/**
 * WHO MAY SET THE FORM UP, asked of the term alone (one read) before a route
 * reads its body: an admin, or the intake's lead with standing. False for
 * everybody else, a combined form and an id that names nothing alike. It
 * hands nothing of the term on.
 */
export async function mayEditFacilitatorForm(db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<boolean> {
  return (await readFormGate(db, actor, termId, intakeId)) !== null;
}

/** The form of an intake, or the empty form when its settings are not there. */
export async function readFacilitatorForm(db: Firestore, termId: string, intakeId: string): Promise<FacilitatorForm> {
  if (!isId(termId) || !isIdPart(intakeId)) return facilitatorFormOf(null);
  const snap = await facilitatorFormSettingsRef(db, termId, intakeId).get();
  return facilitatorFormOf(snap.exists ? snap.data() : null);
}

// ---------------------------------------------------------------------------
// Earlier terms' facilitating questions
// ---------------------------------------------------------------------------

export type EarlierTerm = { termId: string; label: string };

/** The raw facilitating questions of a combined form, its facilitating sets in the form's own order. */
async function facilitatingQuestionsOf(db: Firestore, termId: string, setOrder: readonly string[]): Promise<unknown[]> {
  const snap = await formRef(db, termId).collection(QUESTION_SETS_SUBCOLLECTION).get();
  const sets = snap.docs
    .map((doc) => ({ id: doc.id, data: (doc.data() ?? {}) as Record<string, unknown> }))
    .filter((set) => ((set.data.scope ?? {}) as Record<string, unknown>).type === "facilitating" && Array.isArray(set.data.questions));
  const at = (id: string) => {
    const i = setOrder.indexOf(id);
    return i === -1 ? Number.POSITIVE_INFINITY : i;
  };
  sets.sort((a, b) => at(a.id) - at(b.id) || a.id.localeCompare(b.id));
  return sets.flatMap((set) => set.data.questions as unknown[]);
}

/** An earlier term the card offers, with the facilitating questions it would copy, as stored. */
type EarlierForm = EarlierTerm & { questions: unknown[] };

/**
 * The terms of the COMBINED form that ask facilitators questions, the latest
 * first (by when each opened, then when each was made), leaving out any that
 * began after this term, each with its facilitating questions as stored.
 * Read only: their sets are never written here.
 */
async function earlierFacilitatingForms(db: Firestore, startKey: string): Promise<EarlierForm[]> {
  const snap = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", FORM_VERSION).get();
  const forms: { termId: string; label: string; start: string; made: number; order: string[] }[] = [];
  for (const doc of snap.docs) {
    const read = readTerm(doc.id, doc.data());
    if (!read || read.kind !== "legacy") continue;
    const start = termStartKey(read);
    if (startKey && start && start > startKey) continue;
    forms.push({ termId: doc.id, label: read.form.round.label, start, made: read.form.round.createdAt?.getTime() ?? 0, order: [...read.form.questionSetIds] });
  }
  forms.sort((a, b) => (a.start === b.start ? b.made - a.made : a.start < b.start ? 1 : -1));
  const asked = await Promise.all(forms.map((form) => facilitatingQuestionsOf(db, form.termId, form.order)));
  return forms
    .map(({ termId, label }, at) => ({ termId, label, questions: asked[at] }))
    .filter((form) => questionsFromCombined(form.questions).questions.length > 0);
}

/** The earlier terms the card offers to start from, the latest first: `earlierFacilitatingForms` without their questions. */
export async function earlierFacilitatingTerms(db: Firestore, startKey: string): Promise<EarlierTerm[]> {
  return (await earlierFacilitatingForms(db, startKey)).map(({ termId, label }) => ({ termId, label }));
}

// ---------------------------------------------------------------------------
// What the Settings card draws
// ---------------------------------------------------------------------------

export type FacilitatorFormView = {
  questions: FormQuestion[];
  closesOn: string | null;
  /** Whether people can apply now: never while `fixed`. */
  open: boolean;
  locked: boolean;
  /**
   * Why nothing on the card may change, as its writes are refused (the term
   * archived or being destroyed, the course taken off its term), or null. The
   * card is drawn read only while it is set, as the rest of Settings is.
   */
  fixed: string | null;
  /** `/applications/<term>/<course>/facilitate`, built from ids. */
  path: string;
  /** Earlier terms to start from, the latest first: only while the form has no questions, is not locked and may change. */
  earlier: EarlierTerm[];
};

export async function loadFacilitatorFormCard(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  now: Date,
): Promise<FacilitatorFormView | null> {
  const gate = await readFormGate(db, actor, termId, intakeId);
  if (!gate) return null;
  const form = await readFacilitatorForm(db, termId, intakeId);
  const locked = facilitatorFormLocked(form);
  const earlier = form.questions.length === 0 && !locked && gate.fixed === null ? await earlierFacilitatingTerms(db, gate.startKey) : [];
  return {
    questions: form.questions,
    closesOn: form.closesOn,
    open: gate.fixed === null && facilitatorFormIsOpen(form, londonDateKey(now)),
    locked,
    fixed: gate.fixed,
    path: facilitatePath(termId, intakeId),
    earlier,
  };
}

// ---------------------------------------------------------------------------
// The writers
// ---------------------------------------------------------------------------

/**
 * The questions as they are stored, from what the card sent. A question keeps
 * its id only when the stored form already has it; any other is new, whatever
 * it claimed, and is given an id minted from its text. Never scored.
 */
function questionsToStore(given: readonly FormQuestionInput[], stored: readonly FormQuestion[]): Record<string, unknown>[] {
  const existing = new Set(stored.map((question) => question.id));
  const used = new Set<string>();
  for (const question of given) if (question.id && existing.has(question.id)) used.add(question.id);
  return given.map((question) => {
    const keeps = question.id !== null && existing.has(question.id);
    const id = keeps ? (question.id as string) : mintId(question.text, [...existing, ...used]);
    used.add(id);
    return questionToStore({ ...question, id, options: [...question.options], scored: false });
  });
}

/** The writes for these keys of the form: by field path, or the whole field when what is stored is not a map. */
function formWrites(stored: unknown, form: FacilitatorForm, keys: Partial<Record<keyof FacilitatorForm, unknown>>): Record<string, unknown> {
  const isMap = stored === undefined || (stored !== null && typeof stored === "object" && !Array.isArray(stored));
  if (isMap) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(keys)) out[`${FACILITATOR_FORM_FIELD}.${key}`] = value;
    return out;
  }
  return {
    [FACILITATOR_FORM_FIELD]: {
      questions: form.questions.map(questionToStore),
      closesOn: form.closesOn,
      startedFrom: form.startedFrom,
      lockedAt: form.lockedAt,
      ...keys,
    },
  };
}

type Held = { gate: FormGate; settingsRef: DocumentReference; stored: unknown; form: FacilitatorForm };

/** Inside a write's transaction: who may again, a term that takes writes, a course still on its term, and the settings there. */
async function holdIn(tx: Transaction, db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<FormOutcome<Held>> {
  if (!isId(termId) || !isIdPart(intakeId)) return refuse(404, W.NOT_FOUND);
  const settingsRef = facilitatorFormSettingsRef(db, termId, intakeId);
  const [termSnap, settingsSnap] = await Promise.all([tx.get(formRef(db, termId)), tx.get(settingsRef)]);
  const gate = termSnap.exists ? formGateOf(actor, termId, intakeId, termSnap.data()) : null;
  if (!gate) return refuse(404, W.NOT_FOUND);
  // The term archived or being destroyed, then the course taken off its term: each with the sentence every other Settings write answers.
  if (gate.fixed) return refuse(409, gate.fixed);
  if (!settingsSnap.exists) return refuse(409, W.SETTINGS_UNREADABLE);
  const stored = (settingsSnap.data() ?? {})[FACILITATOR_FORM_FIELD];
  return { ok: true, value: { gate, settingsRef, stored, form: normaliseFacilitatorForm(stored) } };
}

/** Save the questions, the closing day, or both. The questions are refused once locked; the day never is. */
export async function saveFacilitatorForm(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  change: FacilitatorFormChange,
  now: Date,
): Promise<FormOutcome<FacilitatorFormView>> {
  const outcome = await db.runTransaction(async (tx): Promise<FormOutcome<FacilitatorForm>> => {
    const held = await holdIn(tx, db, actor, termId, intakeId);
    if (!held.ok) return held;
    const { form, stored, settingsRef } = held.value;
    if (change.questions !== undefined && facilitatorFormLocked(form)) return refuse(409, W.LOCKED);
    const keys: Partial<Record<keyof FacilitatorForm, unknown>> = {};
    if (change.questions !== undefined) keys.questions = questionsToStore(change.questions, form.questions);
    if (change.closesOn !== undefined) keys.closesOn = change.closesOn;
    tx.update(settingsRef, { ...formWrites(stored, form, keys), updatedAt: FieldValue.serverTimestamp() });
    return { ok: true, value: form };
  });
  if (!outcome.ok) return outcome;
  const view = await loadFacilitatorFormCard(db, actor, termId, intakeId, now);
  return view ? { ok: true, value: view } : refuse(404, W.NOT_FOUND);
}

/**
 * START FROM AN EARLIER TERM'S QUESTIONS: the facilitating questions of the
 * combined form `fromTermId`, copied by text and type (`questionsFromCombined`)
 * into this intake's form while it has NO questions and is not locked: never
 * over questions already there. `cut` says a question's text was cut to fit.
 *
 * ONLY A TERM THE CARD OFFERS (`earlierFacilitatingTerms` for this term) is
 * copied from: any other id, a later term's included, is refused as having
 * nothing to start from, and nothing of it is read beyond that list. (A
 * combined form with no opening day is offered and copied.)
 */
export async function startFacilitatorFormFrom(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  fromTermId: string,
  now: Date,
): Promise<FormOutcome<{ view: FacilitatorFormView; cut: boolean }>> {
  const gate = await readFormGate(db, actor, termId, intakeId);
  if (!gate) return refuse(404, W.NOT_FOUND);
  if (gate.fixed) return refuse(409, gate.fixed);
  if (!isId(fromTermId)) return refuse(400, W.SAY_WHICH_TERM);
  const offered = (await earlierFacilitatingForms(db, gate.startKey)).find((form) => form.termId === fromTermId);
  if (!offered) return refuse(409, W.NOTHING_TO_START_FROM);
  const copied = questionsFromCombined(offered.questions);
  if (copied.questions.length === 0) return refuse(409, W.NOTHING_TO_START_FROM);

  const outcome = await db.runTransaction(async (tx): Promise<FormOutcome<null>> => {
    const held = await holdIn(tx, db, actor, termId, intakeId);
    if (!held.ok) return held;
    const { form, stored, settingsRef } = held.value;
    if (facilitatorFormLocked(form)) return refuse(409, W.LOCKED);
    if (form.questions.length > 0) return refuse(409, W.QUESTIONS_THERE);
    const keys = {
      questions: questionsToStore(copied.questions, []),
      startedFrom: { termId: fromTermId, byUid: actor.uid, at: now },
    };
    tx.update(settingsRef, { ...formWrites(stored, form, keys), updatedAt: FieldValue.serverTimestamp() });
    return { ok: true, value: null };
  });
  if (!outcome.ok) return outcome;
  const view = await loadFacilitatorFormCard(db, actor, termId, intakeId, now);
  return view ? { ok: true, value: { view, cut: copied.cut } } : refuse(404, W.NOT_FOUND);
}

/**
 * THE LOCK, in the transaction of the first application to facilitate sent:
 * from now the questions never change. The caller read the settings in the
 * same transaction and found the form unlocked; `stored` is the field as read.
 */
export function lockFacilitatorFormIn(tx: Transaction, settingsRef: DocumentReference, stored: unknown, form: FacilitatorForm, now: Date): void {
  tx.update(settingsRef, formWrites(stored, form, { lockedAt: now }));
}
