import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { canManageTestimonials } from "./access";
import { applyChange, whatLine } from "./changes";
import { TESTIMONIALS_COLLECTION } from "./collection";
import { blankFields, FIELD_KEYS, LIMITS, type HistoryLine, type TestimonialDoc } from "./model";
import { inOrder, normalizeTestimonial } from "./normalise";
import type { NewTestimonial, TestimonialPatch } from "./validate";
import { HISTORY, REFUSALS } from "./words";

/**
 * EVERY READ AND WRITE OF `courseTestimonials` BUT THE PUBLIC READER'S.
 *
 * The collection is shut to every browser; this module and
 * `src/features/testimonials/fetchPublicTestimonials.ts` are the only code
 * that names it. Each write is one transaction that asks again, from the
 * account's own document, whether the caller is still an admin.
 */

export type Refusal = { ok: false; status: number; error: string };
export type Done<T> = { ok: true } & T;
const refuse = (status: number, error: string): Refusal => ({ ok: false, status, error });

/** A course's testimonials, in order, as stored. Admin-side: every value, shown or not. */
export async function listForCourse(db: Firestore, courseId: string): Promise<TestimonialDoc[]> {
  const snap = await db.collection(TESTIMONIALS_COLLECTION).where("courseId", "==", courseId).get();
  return inOrder(snap.docs.map((doc) => normalizeTestimonial(doc.id, doc.data() ?? {})));
}

export type AdminHistoryLine = HistoryLine & { by: string };
export type AdminTestimonial = Omit<TestimonialDoc, "history"> & { history: AdminHistoryLine[] };

/** The list as the admin screen draws it: each history line carries the name of who made it, newest first. */
export async function listForAdmin(db: Firestore, courseId: string): Promise<AdminTestimonial[]> {
  const docs = await listForCourse(db, courseId);
  const uids = [...new Set(docs.flatMap((doc) => doc.history.map((line) => line.byUid)).filter(Boolean))];
  const names = new Map<string, string>();
  if (uids.length > 0) {
    const refs = uids.map((uid) => db.collection("users").doc(uid));
    const snaps = await db.getAll(...refs);
    snaps.forEach((snap, index) => {
      const name = snap.exists ? snap.get("displayName") : null;
      names.set(uids[index], typeof name === "string" && name.trim() !== "" ? name.trim() : HISTORY.unknownPerson);
    });
  }
  return docs.map((doc) => ({
    ...doc,
    history: [...doc.history]
      .reverse()
      .map((line) => ({ ...line, by: names.get(line.byUid) ?? HISTORY.unknownPerson })),
  }));
}

/** Asked again inside a transaction, from the live account: still an admin? */
async function stillAdmin(tx: Transaction, db: Firestore, actor: SessionUser): Promise<boolean> {
  if (!canManageTestimonials(actor)) return false;
  const snap = await tx.get(db.collection("users").doc(actor.uid));
  return snap.exists && snap.get("role") === "admin" && canManageTestimonials({ ...actor, role: "admin" });
}

function line(actor: SessionUser, what: string, why: string): HistoryLine {
  return { byUid: actor.uid, at: new Date().toISOString(), what, why };
}

export async function addTestimonial(
  db: Firestore,
  actor: SessionUser,
  courseId: string,
  input: NewTestimonial,
): Promise<Done<{ testimonial: TestimonialDoc }> | Refusal> {
  if (!canManageTestimonials(actor)) return refuse(403, REFUSALS.onlyAdmins);
  return db.runTransaction(async (tx) => {
    if (!(await stillAdmin(tx, db, actor))) return refuse(403, REFUSALS.onlyAdmins);
    const course = await tx.get(db.collection("courses").doc(courseId));
    if (!course.exists) return refuse(404, REFUSALS.noCourse);
    if (course.get("destroying") === true) return refuse(409, REFUSALS.courseBeingDeleted);
    const existing = await tx.get(db.collection(TESTIMONIALS_COLLECTION).where("courseId", "==", courseId));
    if (existing.docs.length >= LIMITS.perCourse) return refuse(409, REFUSALS.tooMany(LIMITS.perCourse));
    const order = existing.docs.reduce((top, doc) => Math.max(top, normalizeTestimonial(doc.id, doc.data() ?? {}).order), -1) + 1;

    const fields = blankFields();
    for (const key of FIELD_KEYS) {
      const patch = input.fields[key];
      const value = patch?.value ?? "";
      fields[key] = { value, shown: value !== "" && patch?.shown === true };
    }
    const ref = db.collection(TESTIMONIALS_COLLECTION).doc();
    const history = [line(actor, whatLine([HISTORY.added, ...(input.published ? [HISTORY.published] : [])]), "")];
    const stored = {
      courseId,
      quote: input.quote,
      intakeLabel: input.intakeLabel,
      published: input.published,
      order,
      consent: input.consent,
      fields,
      history,
    };
    tx.create(ref, { ...stored, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    return { ok: true as const, testimonial: normalizeTestimonial(ref.id, stored) };
  });
}

export async function changeTestimonial(
  db: Firestore,
  actor: SessionUser,
  courseId: string,
  id: string,
  patch: TestimonialPatch,
): Promise<Done<{ testimonial: TestimonialDoc }> | Refusal> {
  if (!canManageTestimonials(actor)) return refuse(403, REFUSALS.onlyAdmins);
  return db.runTransaction(async (tx) => {
    if (!(await stillAdmin(tx, db, actor))) return refuse(403, REFUSALS.onlyAdmins);
    const ref = db.collection(TESTIMONIALS_COLLECTION).doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists) return refuse(404, REFUSALS.noTestimonial);
    const current = normalizeTestimonial(snap.id, snap.data() ?? {});
    if (current.courseId !== courseId) return refuse(404, REFUSALS.noTestimonial);

    const applied = applyChange(current, patch);
    if (applied.what.length === 0) return refuse(400, REFUSALS.nothingToChange);
    // Switching a line off needs a reason, and the value stays stored.
    if (applied.switchedOff && patch.reason === "") return refuse(400, REFUSALS.reasonRequired);
    if (current.history.length >= LIMITS.history) return refuse(409, REFUSALS.historyFull);

    const history = [...current.history, line(actor, whatLine(applied.what), patch.reason)];
    const next = {
      quote: applied.quote,
      intakeLabel: applied.intakeLabel,
      published: applied.published,
      consent: applied.consent,
      fields: applied.fields,
      history,
    };
    tx.update(ref, { ...next, updatedAt: FieldValue.serverTimestamp() });
    return { ok: true as const, testimonial: normalizeTestimonial(id, { ...snap.data(), ...next }) };
  });
}

/** Set the order they drift past in: `ids` must be every testimonial of the course, once each. */
export async function reorderTestimonials(
  db: Firestore,
  actor: SessionUser,
  courseId: string,
  ids: readonly string[],
): Promise<Done<{ ids: string[] }> | Refusal> {
  if (!canManageTestimonials(actor)) return refuse(403, REFUSALS.onlyAdmins);
  return db.runTransaction(async (tx) => {
    if (!(await stillAdmin(tx, db, actor))) return refuse(403, REFUSALS.onlyAdmins);
    const snap = await tx.get(db.collection(TESTIMONIALS_COLLECTION).where("courseId", "==", courseId));
    const held = new Map(snap.docs.map((doc) => [doc.id, normalizeTestimonial(doc.id, doc.data() ?? {})]));
    if (held.size !== ids.length || !ids.every((id) => held.has(id))) return refuse(409, REFUSALS.orderMismatch);
    const writes: Array<{ id: string; order: number; history: HistoryLine[] }> = [];
    ids.forEach((id, order) => {
      const current = held.get(id)!;
      if (current.order === order) return;
      if (current.history.length >= LIMITS.history) return;
      writes.push({ id, order, history: [...current.history, line(actor, HISTORY.moved, "")] });
    });
    for (const write of writes) {
      tx.update(db.collection(TESTIMONIALS_COLLECTION).doc(write.id), {
        order: write.order,
        history: write.history,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return { ok: true as const, ids: [...ids] };
  });
}

/** Delete one for good: the document, history included. */
export async function deleteTestimonial(
  db: Firestore,
  actor: SessionUser,
  courseId: string,
  id: string,
): Promise<Done<{ id: string }> | Refusal> {
  if (!canManageTestimonials(actor)) return refuse(403, REFUSALS.onlyAdmins);
  return db.runTransaction(async (tx) => {
    if (!(await stillAdmin(tx, db, actor))) return refuse(403, REFUSALS.onlyAdmins);
    const ref = db.collection(TESTIMONIALS_COLLECTION).doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("courseId") !== courseId) return refuse(404, REFUSALS.noTestimonial);
    tx.delete(ref);
    return { ok: true as const, id };
  });
}
