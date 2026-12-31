import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { normalizeCourse, type CourseDoc, type CourseRunDoc } from "@/lib/firestore/courses";
import { readRunGlossary, readRunStartHere, type GlossaryDoc, type GuideLinks, type StartHereDoc } from "./model";
import { startHereFacts, startHereNames, type StartHereFacts } from "./slots";

/**
 * A run's Start here and Glossary, read on the server for a page: one read of
 * the run's document, then the one reader of each (`readRunStartHere`,
 * `readRunGlossary`). Who may see them is the page's own question, asked
 * before this is called; nothing here decides it.
 */
export async function loadRunGuide(db: Firestore, runId: string): Promise<{ startHere: StartHereDoc | null; glossary: GlossaryDoc | null }> {
  const snap = await db.collection("courseRuns").doc(runId).get();
  const data = snap.exists ? snap.data() : null;
  return { startHere: readRunStartHere(data), glossary: readRunGlossary(data) };
}

/**
 * What the week page and the programme page link to: each page only when its
 * document exists, and null when the run has neither, so a page with nothing
 * to link is handed nothing.
 */
export async function guideLinksOf(db: Firestore, runId: string): Promise<GuideLinks | null> {
  const { startHere, glossary } = await loadRunGuide(db, runId);
  if (!startHere && !glossary) return null;
  return { startHere: startHere !== null, glossaryTerms: glossary ? glossary.terms.length : null };
}

/**
 * The facts Start here's named dates are filled from (`./slots.ts`), for a
 * page that draws it: the run the page already holds (its start date and
 * plan), and the course's time for work due the day before, read from the
 * course only when Start here names `{due time}` and the page has not read
 * the course already (`course`, when it has). A Start here that names no
 * slot costs no read.
 */
export async function startHereFactsFor(db: Firestore, run: CourseRunDoc, doc: StartHereDoc | null, course?: CourseDoc | null): Promise<StartHereFacts> {
  let known = course;
  if (known === undefined) {
    known = null;
    if (doc && run.courseId && startHereNames(doc, "due time")) {
      const snap = await db.collection("courses").doc(run.courseId).get();
      known = snap.exists ? normalizeCourse(snap.id, snap.data() ?? {}) : null;
    }
  }
  return startHereFacts(run, known ? { dayBeforeTime: known.dayBeforeDueTime } : null);
}
