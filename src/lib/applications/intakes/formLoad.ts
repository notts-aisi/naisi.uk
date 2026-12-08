import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { questionSegments, type QuestionSegment } from "@/lib/answers/questionMaths";
import { own } from "../keys";
import { QUESTION_SETS_SUBCOLLECTION } from "../model";
import { isId, isPerCourseTerm } from "../normalise";
import { formRef } from "../repo";
import { canEditIntakeSections, canEditSharedSections } from "./formAccess";
import { INTAKE_LOCKED, INTAKE_SETTINGS_UNREADABLE, SHARED_LOCKED, TERM_SETTINGS_UNREADABLE, type FormQuestion, type FormSet } from "./formModel";
import { formSetsInOrder, intakeSets, lockStateOf, normaliseFormSet, sharedSets } from "./formNormalise";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "./collections";
import { normalisePerCourseTerm } from "./normalise";

/**
 * WHAT THE FORM BUILDER'S SCREENS READ: a per-course term's sections in the
 * order the term asks them, each question with the segments of its text made
 * HERE, on the server (`questionSegments`), so maths is never drawn in a
 * browser. A caller gates first (the pages and routes ask `formAccess.ts`);
 * nothing here writes.
 */

export type QuestionView = FormQuestion & { segments: QuestionSegment[] };

export type SectionView = {
  id: string;
  /** The intake that owns it, or null for a shared section. */
  intakeId: string | null;
  label: string;
  intro: string;
  timeQuestion: boolean;
  questions: QuestionView[];
};

function viewOf(set: FormSet): SectionView {
  return {
    id: set.id,
    intakeId: set.scope.kind === "intake" ? set.scope.intakeId : null,
    label: set.label,
    intro: set.intro,
    timeQuestion: set.timeQuestion,
    questions: set.questions.map((question) => ({ ...question, segments: questionSegments(question.text) })),
  };
}

/** The sections of one scope, as the builder draws them. */
export async function loadSections(
  db: Firestore,
  termId: string,
  intakeId: string | null,
): Promise<{ sections: SectionView[]; hasGrid: boolean } | null> {
  if (!isId(termId)) return null;
  const termSnap = await formRef(db, termId).get();
  if (!termSnap.exists || !isPerCourseTerm(termSnap.data())) return null;
  const term = normalisePerCourseTerm(termSnap.id, termSnap.data());
  const snap = await formRef(db, termId).collection(QUESTION_SETS_SUBCOLLECTION).get();
  const sets: FormSet[] = [];
  for (const doc of snap.docs) {
    const set = normaliseFormSet(doc.id, termId, doc.data());
    if (set) sets.push(set);
  }
  const ordered = formSetsInOrder(term.questionSetIds, sets);
  const wanted = intakeId === null ? sharedSets(ordered) : intakeSets(ordered, intakeId);
  return {
    sections: wanted.map(viewOf),
    // Whether the term has its grid, anywhere: the builder keeps this current after a save.
    hasGrid: sets.some((set) => set.questions.some((question) => question.type === "grid")),
  };
}

export type FormScreen = {
  termId: string;
  termLabel: string;
  /** The intake this screen edits, or null on the term's own page. */
  intakeId: string | null;
  intakeName: string | null;
  shared: SectionView[];
  own: SectionView[];
  /** The sentence that says why the shared sections cannot change, or null when they can. */
  sharedLockWhy: string | null;
  /** The same for the course's own sections. */
  intakeLockWhy: string | null;
  canEditShared: boolean;
  canEditOwn: boolean;
  /** Whether a grid is already placed anywhere on the term. */
  hasGrid: boolean;
};

/**
 * The builder's screen for a term (`intakeId` null: the shared sections) or
 * one of its intakes (the shared ones, read-only, then the course's own).
 * Null for a term that is not a per-course term, an intake that is not on
 * it, and a caller who may edit nothing here.
 */
export async function loadFormScreen(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string | null,
): Promise<FormScreen | null> {
  if (!isId(termId)) return null;
  const termSnap = await formRef(db, termId).get();
  if (!termSnap.exists || !isPerCourseTerm(termSnap.data())) return null;
  const raw = termSnap.data() as Record<string, unknown>;
  const term = normalisePerCourseTerm(termSnap.id, termSnap.data());
  const canShared = canEditSharedSections(user);
  const canOwn = intakeId !== null && canEditIntakeSections(user, termId, term, intakeId);
  if (intakeId === null ? !canShared : !canOwn) return null;
  const entry = intakeId === null ? undefined : own(term.programmes, intakeId);
  const snap = await formRef(db, termId).collection(QUESTION_SETS_SUBCOLLECTION).get();
  const sets: FormSet[] = [];
  for (const doc of snap.docs) {
    const set = normaliseFormSet(doc.id, termId, doc.data());
    if (set) sets.push(set);
  }
  const ordered = formSetsInOrder(term.questionSetIds, sets);
  let intakeLockWhy: string | null = null;
  if (intakeId !== null && isIdPart(intakeId)) {
    const settings = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
    const state = settings.exists ? lockStateOf(settings.data(), "questionsLockedAt") : "unreadable";
    intakeLockWhy = state === "open" ? null : state === "locked" ? INTAKE_LOCKED : INTAKE_SETTINGS_UNREADABLE;
  }
  const sharedState = lockStateOf(raw, "sharedLockedAt");
  return {
    termId,
    termLabel: term.round.label,
    intakeId,
    intakeName: entry?.name ?? null,
    shared: sharedSets(ordered).map(viewOf),
    own: intakeId === null ? [] : intakeSets(ordered, intakeId).map(viewOf),
    sharedLockWhy: sharedState === "open" ? null : sharedState === "locked" ? SHARED_LOCKED : TERM_SETTINGS_UNREADABLE,
    intakeLockWhy,
    canEditShared: canShared,
    canEditOwn: canOwn,
    hasGrid: sets.some((set) => set.questions.some((question) => question.type === "grid")),
  };
}
