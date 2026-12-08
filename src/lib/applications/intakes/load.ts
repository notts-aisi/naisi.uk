import "server-only";
import type { DocumentData, Firestore } from "firebase-admin/firestore";
import type { HoldsCrest } from "@/lib/crests/resolve";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { normalizeCourse, normalizeCourseRun } from "@/lib/firestore/courses";
import { own } from "../keys";
import { FORM_VERSION, PER_COURSE_FORM_VERSION } from "../model";
import { isId } from "../normalise";
import { formRef } from "../repo";
import {
  intakeViewOf,
  listTermIntakes,
  readTerm,
  runIdsOf,
  termStartKey,
  type IntakeRunFacts,
  type IntakeView,
  type TermRead,
} from "./view";

/**
 * THE SERVER'S INTAKE LOOKUPS, for both kinds of term: one term's intakes, and
 * one course's intakes across every term. Each reads the terms, then the runs
 * and courses they name by id, and hands them to the pure view (`./view.ts`).
 *
 * Staff only: an intake names its lead and its reviewers. A caller gates
 * first; nothing here asks who is calling. Nothing here writes.
 *
 * Every query is one equality on one field (`formVersion`, once for each
 * kind), which needs no declared index. A site has a handful of terms over its
 * whole life, so the rest is done in memory.
 */

type Snap = { id: string; data: () => DocumentData | undefined };

/** Every term of either kind, read, whatever its state. */
export async function readEveryTerm(db: Firestore): Promise<TermRead[]> {
  const [forms, terms] = await Promise.all([
    db.collection(ROUNDS_COLLECTION).where("formVersion", "==", FORM_VERSION).get(),
    db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get(),
  ]);
  const out: TermRead[] = [];
  for (const doc of [...forms.docs, ...terms.docs] as Snap[]) {
    // Each stored document is asked what it is by `readTerm`, whatever the
    // query asked for.
    const read = readTerm(doc.id, doc.data());
    if (read) out.push(read);
  }
  return out;
}

/** The runs with these ids that are on the site, by id: what the view needs of each. */
export async function readRuns(db: Firestore, runIds: Iterable<string>): Promise<Map<string, IntakeRunFacts>> {
  const ids = [...new Set([...runIds].filter((id) => isId(id)))];
  const out = new Map<string, IntakeRunFacts>();
  if (ids.length === 0) return out;
  const snaps = await db.getAll(...ids.map((id) => db.collection("courseRuns").doc(id)));
  for (const snap of snaps) {
    if (!snap.exists) continue;
    const run = normalizeCourseRun(snap.id, snap.data() ?? {});
    out.set(run.id, { id: run.id, status: run.status, startDate: run.startDate });
  }
  return out;
}

/** The courses with these ids that are on the site, by id, for their crests. */
export async function readCourses(db: Firestore, courseIds: Iterable<string>): Promise<Map<string, HoldsCrest>> {
  const ids = [...new Set([...courseIds].filter((id) => isId(id)))];
  const out = new Map<string, HoldsCrest>();
  if (ids.length === 0) return out;
  const snaps = await db.getAll(...ids.map((id) => db.collection("courses").doc(id)));
  for (const snap of snaps) {
    if (snap.exists) out.set(snap.id, normalizeCourse(snap.id, snap.data() ?? {}));
  }
  return out;
}

/** The course one intake of a term is of, read by the term's OWN key, or null. */
function courseOf(read: TermRead, intakeId: string): string | null {
  const programme = read.kind === "legacy" ? own(read.form.programmes, intakeId) : own(read.term.programmes, intakeId);
  return programme?.courseId ?? null;
}

/** The course each intake of a term is of. */
function courseIdsOf(read: TermRead): string[] {
  return [...runIdsOf(read).keys()].map((id) => courseOf(read, id)).filter((id): id is string => id !== null);
}

/**
 * EVERY INTAKE OF ONE TERM, of either kind, in the term's order. Null when
 * there is no such term or the round is of the older kind.
 */
export async function loadTermIntakes(
  db: Firestore,
  termId: string,
  now: Date = new Date(),
): Promise<IntakeView[] | null> {
  if (!isId(termId)) return null;
  const snap = await formRef(db, termId).get();
  if (!snap.exists) return null;
  const read = readTerm(snap.id, snap.data());
  if (!read) return null;
  const runIds = [...runIdsOf(read).values()].filter((id): id is string => id !== null);
  const [runs, courses] = await Promise.all([readRuns(db, runIds), readCourses(db, courseIdsOf(read))]);
  return listTermIntakes(read, runs, now, courses);
}

/**
 * EVERY INTAKE OF ONE COURSE, across every term of either kind, newest term
 * first: each programme on a combined form tied to the course, and each intake
 * of a per-course term that is of it. Read the way `findFormsByCourse` reads
 * the forms (every term, whatever its state), and with nothing left out: which
 * of them a page may show is the page's to decide.
 */
export async function listCourseIntakes(
  db: Firestore,
  courseId: string,
  now: Date = new Date(),
): Promise<IntakeView[]> {
  if (!isId(courseId)) return [];
  const found: { read: TermRead; intakeId: string; runId: string | null }[] = [];
  for (const read of await readEveryTerm(db)) {
    for (const [intakeId, runId] of runIdsOf(read)) {
      if (courseOf(read, intakeId) === courseId) found.push({ read, intakeId, runId });
    }
  }
  if (found.length === 0) return [];
  const [runs, courses] = await Promise.all([
    readRuns(db, found.map((each) => each.runId).filter((id): id is string => id !== null)),
    readCourses(db, [courseId]),
  ]);
  const course = courses.get(courseId) ?? null;
  const views: { view: IntakeView; start: string }[] = [];
  for (const { read, intakeId, runId } of found) {
    const view = intakeViewOf(read, intakeId, runId === null ? null : (runs.get(runId) ?? null), now, course);
    if (view) views.push({ view, start: termStartKey(read) });
  }
  return views
    .sort((a, b) => b.start.localeCompare(a.start) || a.view.termId.localeCompare(b.view.termId))
    .map((each) => each.view);
}
