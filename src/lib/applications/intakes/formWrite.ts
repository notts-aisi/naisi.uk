import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { mintId } from "../editor/ids";
import { QUESTION_SETS_SUBCOLLECTION } from "../model";
import { isApplicationForm, isId, isPerCourseTerm } from "../normalise";
import { formRef, questionSetRef } from "../repo";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "./collections";
import { canEditIntakeSections, canEditSharedSections, mayEditOnTerm, mayEditSomeQuestions } from "./formAccess";
import {
  GRID_BELONGS_IN_SHARED,
  INTAKE_LOCKED,
  INTAKE_SETTINGS_UNREADABLE,
  NEVER_SCORED,
  GOOGLE_ONLY_IS_LINKS,
  NOT_YOUR_COURSE,
  NO_INTAKE_HERE,
  NO_SECTION,
  ONE_GRID,
  ONE_TIME_QUESTION,
  ONLY_ADMINS_EDIT_SHARED,
  SHARED_LOCKED,
  TERM_SETTINGS_UNREADABLE,
  TIME_QUESTION_IS_COURSES,
  WRITTEN_TYPES,
  intakeFull,
  sharedFull,
  termOrderFull,
  type FormQuestion,
  type FormQuestionInput,
  type FormSet,
} from "./formModel";
import { lockStateOf, normaliseFormSet, questionToStore } from "./formNormalise";
import type { FormSetChange, NewFormSet } from "./formParse";
import { INTAKE_LIMITS, type PerCourseTerm } from "./model";
import { normalisePerCourseTerm } from "./normalise";
import { COMBINED_FORM, NO_TERM, type Done, type Refusal } from "./write";
import { termRefusesWrites } from "./writable";

/**
 * THE WRITERS OF A PER-COURSE TERM'S QUESTIONS: make a section, change one,
 * delete one. Every one runs in a single transaction that reads before it
 * writes and asks again, inside it, who may, whether the term takes writes
 * (`termRefusesWrites`), and whether the questions are locked. Nobody is
 * emailed.
 *
 * THE ORDER OF ANSWERS. Once the term is read, somebody who is not an admin
 * and leads no intake of that per-course term gets one 403 sentence whatever
 * the term or the section is: a combined form, no such round, a term closing
 * down and no such section all read the same to them. Only after that come
 * the other answers.
 *
 *  - WHO. A shared section is an admin's alone (`canEditTerm`). A course's
 *    own is an admin's or that intake's lead's (`isDecider`): a lead is
 *    refused on shared sections and on another intake's.
 *  - THE TERM must be a per-course term (a combined form is refused with the
 *    409 the other term writers give) and must not be being destroyed or
 *    archived.
 *  - THE LOCK is the combined form's own rule (`editor/lock.ts`): once a
 *    question has been answered in a sent application the section cannot be
 *    made, edited, reordered or deleted. Shared sections lock on the term's
 *    `sharedLockedAt`, a course's on its `intakeSettings` document's
 *    `questionsLockedAt`. A lock reads open only when its document is there
 *    and the field is present and exactly null: one that cannot be read
 *    refuses, as a lock does. Another package stamps both.
 *  - THE ORDER of a term's sections is added to (`arrayUnion`), removed from
 *    (`arrayRemove`) or, for a move, written back as it is STORED with two
 *    entries swapped: never rebuilt from a list a reader cut or cleaned.
 */

type Raw = Record<string, unknown>;

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/** What a transaction reads about the term before any of it decides. */
type Held = {
  term: PerCourseTerm;
  /** The term's stored order of sections, as stored. */
  order: unknown[];
  sets: FormSet[];
  sharedLock: ReturnType<typeof lockStateOf>;
  /** The lock of the intake being written to, when one was asked for. */
  intakeLock: ReturnType<typeof lockStateOf>;
};

/**
 * The first answer once the term is read, before anything about it is said:
 * null when this caller holds a role on the term's questions, and the one
 * refusal when not. An admin always holds one.
 */
function noRole(actor: SessionUser, termId: string, stored: unknown): Refusal | null {
  if (canEditSharedSections(actor)) return null;
  const term = isPerCourseTerm(stored) && !isApplicationForm(stored) ? normalisePerCourseTerm(termId, stored) : null;
  if (mayEditOnTerm(actor, termId, term)) return null;
  return refuse(403, NOT_YOUR_COURSE);
}

/**
 * What the rest of the transaction reads, after the term has been asked what
 * it is: its sections, and the locks of the scope being written. `target` is
 * the intake a new section is for, or null for a shared one, or the id of an
 * existing section whose scope decides.
 */
async function holdRest(
  tx: Transaction,
  db: Firestore,
  termId: string,
  stored: unknown,
  snapId: string,
  target: { intakeId: string | null } | { setId: string },
): Promise<Held> {
  const termRef = formRef(db, termId);
  const setsSnap = await tx.get(termRef.collection(QUESTION_SETS_SUBCOLLECTION));
  const sets: FormSet[] = [];
  for (const doc of setsSnap.docs) {
    const set = normaliseFormSet(doc.id, termId, doc.data());
    if (set) sets.push(set);
  }
  let intakeId: string | null;
  if ("setId" in target) {
    const found = sets.find((each) => each.id === target.setId);
    intakeId = found?.scope.kind === "intake" ? found.scope.intakeId : null;
  } else intakeId = target.intakeId;
  let intakeLock: Held["intakeLock"] = "open";
  if (intakeId !== null && isIdPart(intakeId)) {
    const settings = await tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)));
    intakeLock = settings.exists ? lockStateOf(settings.data(), "questionsLockedAt") : "unreadable";
  }
  const raw = stored as Raw;
  return {
    term: normalisePerCourseTerm(snapId, stored),
    order: Array.isArray(raw.questionSetIds) ? raw.questionSetIds : [],
    sets,
    sharedLock: lockStateOf(raw, "sharedLockedAt"),
    intakeLock,
  };
}

/** Who may touch a section of this scope, and whether its questions have locked. Null when both are fine. */
function mayAndOpen(actor: SessionUser, termId: string, held: Held, scope: FormSet["scope"]): Refusal | null {
  if (scope.kind === "shared") {
    if (!canEditSharedSections(actor)) return refuse(403, ONLY_ADMINS_EDIT_SHARED);
    if (held.sharedLock === "locked") return refuse(409, SHARED_LOCKED);
    if (held.sharedLock === "unreadable") return refuse(409, TERM_SETTINGS_UNREADABLE);
    return null;
  }
  if (!canEditIntakeSections(actor, termId, held.term, scope.intakeId)) {
    // An admin asking after a course that is not on the term is told so;
    // everybody else is told it is not theirs, whether or not it exists.
    if (canEditSharedSections(actor)) return refuse(404, NO_INTAKE_HERE);
    return refuse(403, NOT_YOUR_COURSE);
  }
  if (held.intakeLock === "locked") return refuse(409, INTAKE_LOCKED);
  if (held.intakeLock === "unreadable") return refuse(409, INTAKE_SETTINGS_UNREADABLE);
  return null;
}

/** Make an empty section. */
export async function createFormSet(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  input: NewFormSet,
): Promise<Done<{ id: string; intakeId: string | null }> | Refusal> {
  if (!mayEditSomeQuestions(actor)) return refuse(403, NOT_YOUR_COURSE);
  if (!isId(termId)) return refuse(403, NOT_YOUR_COURSE);
  if (input.intakeId !== null && !isIdPart(input.intakeId)) return refuse(403, NOT_YOUR_COURSE);
  const scope: FormSet["scope"] = input.intakeId === null ? { kind: "shared" } : { kind: "intake", intakeId: input.intakeId };
  const termRef = formRef(db, termId);
  return db.runTransaction(async (tx): Promise<Done<{ id: string; intakeId: string | null }> | Refusal> => {
    const termSnap = await tx.get(termRef);
    const stored = termSnap.exists ? termSnap.data() : undefined;
    const nobody = noRole(actor, termId, stored);
    if (nobody) return nobody;
    if (!termSnap.exists) return refuse(404, NO_TERM);
    if (isApplicationForm(stored)) return refuse(409, COMBINED_FORM);
    if (!isPerCourseTerm(stored)) return refuse(404, NO_TERM);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const held = await holdRest(tx, db, termId, stored, termSnap.id, { intakeId: input.intakeId });
    const no = mayAndOpen(actor, termId, held, scope);
    if (no) return no;
    const mine = held.sets.filter((set) =>
      scope.kind === "shared" ? set.scope.kind === "shared" : set.scope.kind === "intake" && set.scope.intakeId === scope.intakeId,
    );
    if (scope.kind === "shared" && mine.length >= INTAKE_LIMITS.maxSharedSets) return refuse(409, sharedFull());
    if (scope.kind === "intake" && mine.length >= INTAKE_LIMITS.maxSetsPerIntake) return refuse(409, intakeFull());
    if (Math.max(held.order.length, held.sets.length) >= INTAKE_LIMITS.maxQuestionSets) return refuse(409, termOrderFull());
    const taken = [...held.sets.map((set) => set.id), ...held.order.filter((id): id is string => typeof id === "string")];
    const id = mintId(input.label, taken);
    tx.create(questionSetRef(db, termId, id), {
      roundId: termId,
      role: scope.kind === "shared" ? "general" : "stream",
      scope: scope.kind === "shared" ? { type: "everybody" } : { type: "programme", programmeId: scope.intakeId },
      label: input.label,
      intro: "",
      applicantLine: "",
      timeQuestion: false,
      questions: [],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(termRef, {
      questionSetIds: FieldValue.arrayUnion(id),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true, value: { id, intakeId: input.intakeId } };
  });
}

/**
 * The questions as they are stored, from what the editor sent. A question
 * keeps its id only when the stored section already has it; anything else is
 * new, whatever it claimed, and is given an id minted from its text, so a
 * score and an answer keep meaning the question they were given for.
 */
function questionsToStore(given: readonly FormQuestionInput[], stored: readonly FormQuestion[]): FormQuestion[] {
  const existing = new Set(stored.map((question) => question.id));
  const used = new Set<string>();
  for (const question of given) {
    if (question.id && existing.has(question.id)) used.add(question.id);
  }
  return given.map((question) => {
    const keeps = question.id !== null && existing.has(question.id);
    const id = keeps ? (question.id as string) : mintId(question.text, [...existing, ...used]);
    used.add(id);
    return { ...question, id, options: [...question.options] };
  });
}

/** Change one section: its name, its intro, its whole list of questions, its time-question mark, or its place among its own scope's sections. */
export async function changeFormSet(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  setId: string,
  change: FormSetChange,
): Promise<Done<{ intakeId: string | null }> | Refusal> {
  if (!mayEditSomeQuestions(actor)) return refuse(403, NOT_YOUR_COURSE);
  if (!isId(termId) || !isId(setId)) return refuse(403, NOT_YOUR_COURSE);
  const termRef = formRef(db, termId);
  return db.runTransaction(async (tx): Promise<Done<{ intakeId: string | null }> | Refusal> => {
    const termSnap = await tx.get(termRef);
    const stored = termSnap.exists ? termSnap.data() : undefined;
    const nobody = noRole(actor, termId, stored);
    if (nobody) return nobody;
    if (!termSnap.exists) return refuse(404, NO_TERM);
    if (isApplicationForm(stored)) return refuse(409, COMBINED_FORM);
    if (!isPerCourseTerm(stored)) return refuse(404, NO_TERM);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const held = await holdRest(tx, db, termId, stored, termSnap.id, { setId });
    const set = held.sets.find((each) => each.id === setId);
    if (!set || !held.order.includes(setId)) return refuse(404, NO_SECTION);
    const no = mayAndOpen(actor, termId, held, set.scope);
    if (no) return no;

    const update: Raw = {};
    if (change.label !== undefined) update.label = change.label;
    if (change.intro !== undefined) update.applicantLine = change.intro;

    if (change.timeQuestion !== undefined) {
      if (set.scope.kind !== "intake") return refuse(400, TIME_QUESTION_IS_COURSES);
      const intakeId = set.scope.intakeId;
      if (
        change.timeQuestion &&
        held.sets.some((other) => other.id !== setId && other.timeQuestion && other.scope.kind === "intake" && other.scope.intakeId === intakeId)
      ) {
        return refuse(409, ONE_TIME_QUESTION);
      }
      update.timeQuestion = change.timeQuestion;
    }

    if (change.questions !== undefined) {
      if (change.questions.some((q) => q.scored && !WRITTEN_TYPES.includes(q.type))) return refuse(400, NEVER_SCORED);
      if (change.questions.some((q) => q.googleOnly === true && q.type !== "link")) return refuse(400, GOOGLE_ONLY_IS_LINKS);
      const grids = change.questions.filter((q) => q.type === "grid").length;
      // The grid is the term's, and it is placed in a shared section: a
      // course's own section never holds it.
      if (grids > 0 && set.scope.kind === "intake") return refuse(400, GRID_BELONGS_IN_SHARED);
      const elsewhere = held.sets
        .filter((other) => other.id !== setId)
        .reduce((n, other) => n + other.questions.filter((q) => q.type === "grid").length, 0);
      if (grids + elsewhere > 1) return refuse(409, ONE_GRID);
      update.questions = questionsToStore(change.questions, set.questions).map(questionToStore);
    }

    if (change.move !== undefined) {
      // The stored order, with the section swapped with its neighbour of the
      // same scope. Every other entry stays where and as it is stored.
      const at = held.order.indexOf(setId);
      const scopeOf = (id: unknown): string | null => {
        const other = held.sets.find((each) => each.id === id);
        if (!other) return null;
        return other.scope.kind === "shared" ? "shared" : `intake:${other.scope.intakeId}`;
      };
      const mine = scopeOf(setId);
      const step = change.move === "up" ? -1 : 1;
      let to = at + step;
      while (to >= 0 && to < held.order.length && scopeOf(held.order[to]) !== mine) to += step;
      if (to >= 0 && to < held.order.length) {
        const next = [...held.order];
        [next[at], next[to]] = [next[to], next[at]];
        tx.update(termRef, { questionSetIds: next, updatedAt: FieldValue.serverTimestamp() });
      }
    }

    if (Object.keys(update).length > 0) {
      update.updatedAt = FieldValue.serverTimestamp();
      tx.update(questionSetRef(db, termId, setId), update);
    }
    return { ok: true, value: { intakeId: set.scope.kind === "intake" ? set.scope.intakeId : null } };
  });
}

/** Take a section off the term, with its questions. */
export async function deleteFormSet(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  setId: string,
): Promise<Done<{ intakeId: string | null }> | Refusal> {
  if (!mayEditSomeQuestions(actor)) return refuse(403, NOT_YOUR_COURSE);
  if (!isId(termId) || !isId(setId)) return refuse(403, NOT_YOUR_COURSE);
  const termRef = formRef(db, termId);
  return db.runTransaction(async (tx): Promise<Done<{ intakeId: string | null }> | Refusal> => {
    const termSnap = await tx.get(termRef);
    const stored = termSnap.exists ? termSnap.data() : undefined;
    const nobody = noRole(actor, termId, stored);
    if (nobody) return nobody;
    if (!termSnap.exists) return refuse(404, NO_TERM);
    if (isApplicationForm(stored)) return refuse(409, COMBINED_FORM);
    if (!isPerCourseTerm(stored)) return refuse(404, NO_TERM);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const held = await holdRest(tx, db, termId, stored, termSnap.id, { setId });
    const set = held.sets.find((each) => each.id === setId);
    if (!set || !held.order.includes(setId)) return refuse(404, NO_SECTION);
    const no = mayAndOpen(actor, termId, held, set.scope);
    if (no) return no;
    tx.delete(questionSetRef(db, termId, setId));
    tx.update(termRef, {
      questionSetIds: FieldValue.arrayRemove(setId),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true, value: { intakeId: set.scope.kind === "intake" ? set.scope.intakeId : null } };
  });
}
