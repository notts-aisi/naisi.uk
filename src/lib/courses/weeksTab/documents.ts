import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { readGuideChange, readRunGlossary, readRunStartHere, type GuideDocName } from "@/lib/courses/guide/model";
import { intakeLedBy } from "@/lib/courses/intakeLead";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { dayWords } from "@/lib/courses/sessionChange/words";
import { editCoursePagePath } from "@/lib/courses/weekEditor/pagePaths";
import { COURSE_PAGES_WORDS } from "@/lib/courses/weekEditor/words/coursePages";
import type { SessionUser } from "@/lib/firebase/session";
import { accountNamesOf, nameForViewer, type NameViewer } from "@/lib/names/staffName";
import type { CourseDocumentKey as GuideDocumentKey } from "@/lib/courses/facilitatorGuide/model";

/**
 * THE COURSE DOCUMENTS CARD, first on a programme's Weeks tab: the run's Start
 * here and Glossary, and the course's Handbook and Printables, each with
 * whose it is, whether it is loaded and when, and its loader.
 *
 * FOR AN ADMIN. The programme's lead is given one line instead ("Course
 * documents: an admin loads these.") and no row: the run's two are loaded
 * through an admins-only route, and the Handbook and Printables are shared by
 * every run of the course, live ones included, so a lead does not load them
 * here (the facilitator guide's loader reads, loads and replaces a
 * course-wide place for an admin only: `writerLoads`). The course's two are
 * read by the tab's page, after it has asked
 * that gate itself (`facilitatorGuideWriter`, then `readCourseDocumentsLoaded`),
 * and handed in here; this module never reaches the guide's store.
 *
 * WHEN. A course document keeps the time it was last saved (`updatedAt` on
 * its guide row), so it says "Loaded on Mon 19 Oct". The run's two are kept on
 * the run's own document, whose time any save of the run moves, so they say
 * only whether they are loaded. Nothing is written here.
 *
 * ON A COURSE AN INTAKE NAMES the card is "Course pages" (`pages`), for an
 * admin AND the intake's lead (`intakeLedBy`, the gate of the editor's course
 * pages): "These belong to {term}.", then for participants Start here and the
 * Glossary, each with when and by whom it was last saved from the editor
 * (`readGuideChange`: "Changed Thu 7 Jan by Robin Vale", the name by the
 * names rule for the reader, "somebody" for an account that is gone;
 * "Written" for a page stored before, as a load from Markdown stores one;
 * "Not written yet"),
 * Start here with Edit into the editor. The Glossary keeps today's loader, an
 * admin's; the lead is told an admin loads it. The facilitators' two stay an
 * admin's, as `rows`. A course of a combined form keeps the card above,
 * unchanged.
 */

export type CourseDocumentKey = "start-here" | "glossary" | "handbook" | "printables";

export type CourseDocumentRow = {
  key: CourseDocumentKey;
  /** "Start here", "Glossary", "Handbook", "Printables". */
  name: string;
  whose: "run" | "course";
  loaded: boolean;
  /** The title of a course document loaded now, for its loader to name; null for the run's two and a document not loaded. */
  title: string | null;
  /** "Mon 19 Oct", for a course document that keeps its time; null otherwise. */
  loadedOn: string | null;
};

/** One of a course's pages for participants, on the Course pages card. */
export type CoursePageRow = {
  key: GuideDocName;
  /** "Start here", "Glossary". */
  name: string;
  /** "Changed Thu 7 Jan by Robin Vale", "Written", "Not written yet". */
  line: string;
  /** Into the editor: Start here's own page; none for the Glossary, which is loaded on this tab for now. */
  editHref: string | null;
};

export type CourseDocuments = {
  /** The caller is an admin: they load all four. Nobody else is given a row. */
  admin: boolean;
  rows: CourseDocumentRow[];
  /** On a course an intake names, for an admin and the intake's lead: the Course pages card. Null on any other course. */
  pages: { term: string; participants: CoursePageRow[] } | null;
};

/** What the page read of the course's two, behind the facilitator guide's loader gate. */
export type CourseDocumentsRead = Array<{ key: GuideDocumentKey; title: string | null; savedAt: Date | null }>;

/**
 * Who last saved a page, named for the reader by the names rule (the card's
 * readers are an admin and the intake's lead, who are shown the full name);
 * "somebody" for an account that is gone or holds no name, as the refusal of
 * a stale Save says it.
 */
async function changedByName(db: Firestore, uid: string, viewer: NameViewer): Promise<string> {
  const snap = await db.collection("users").doc(uid).get();
  return snap.exists ? nameForViewer(viewer, accountNamesOf(snap.data() ?? {}), COURSE_PAGES_WORDS.somebody) : COURSE_PAGES_WORDS.somebody;
}

/** A page's line on the card: when and by whom it was last saved from the editor, "Written", or "Not written yet". */
async function pageLine(db: Firestore, raw: Record<string, unknown>, doc: GuideDocName, written: boolean, viewer: NameViewer): Promise<string> {
  if (!written) return COURSE_PAGES_WORDS.notWritten;
  const change = readGuideChange(raw, doc);
  if (!change.at || !change.byUid) return COURSE_PAGES_WORDS.written;
  const day = dayWords(londonDateKey(change.at));
  return day ? COURSE_PAGES_WORDS.changed(day, await changedByName(db, change.byUid, viewer)) : COURSE_PAGES_WORDS.written;
}

/** The Course pages card, once the caller has been found an admin on a course an intake names, or that intake's lead. */
async function coursePagesOf(db: Firestore, runId: string, raw: Record<string, unknown>, viewer: NameViewer): Promise<NonNullable<CourseDocuments["pages"]>> {
  const startHere = readRunStartHere(raw) !== null;
  const glossary = readRunGlossary(raw) !== null;
  const label = typeof raw.label === "string" ? raw.label.trim() : "";
  return {
    term: label,
    participants: [
      { key: "start-here", name: COURSE_PAGES_WORDS.startHere, line: await pageLine(db, raw, "start-here", startHere, viewer), editHref: editCoursePagePath(runId, "start-here") },
      { key: "glossary", name: COURSE_PAGES_WORDS.glossary, line: await pageLine(db, raw, "glossary", glossary, viewer), editHref: null },
    ],
  };
}

/**
 * The card, for the caller: an admin's rows, or no rows for anybody else (the
 * page draws the lead's one line). `course` is what the page read of the
 * course's two behind the loader's gate, or null when it read nothing.
 */
export async function loadCourseDocuments(
  db: Firestore,
  user: SessionUser,
  run: { runId: string },
  course: CourseDocumentsRead | null,
): Promise<CourseDocuments> {
  const admin = user.role === "admin";
  const rows: CourseDocumentRow[] = [];
  // A lead reads the run's two only on a course an intake names, and only once its gate has said so.
  if (!admin) {
    const intake = await intakeLedBy(db, user, run.runId);
    if (!intake) return { admin, rows, pages: null };
    const snap = await db.collection("courseRuns").doc(run.runId).get();
    return { admin, rows, pages: await coursePagesOf(db, run.runId, snap.data() ?? {}, user) };
  }
  const snap = await db.collection("courseRuns").doc(run.runId).get();
  const raw = snap.data() ?? {};
  rows.push({ key: "start-here", name: "Start here", whose: "run", loaded: readRunStartHere(raw) !== null, title: null, loadedOn: null });
  rows.push({ key: "glossary", name: "Glossary", whose: "run", loaded: readRunGlossary(raw) !== null, title: null, loadedOn: null });
  for (const doc of course ?? []) {
    if (doc.key !== "handbook" && doc.key !== "printables") continue;
    rows.push({
      key: doc.key,
      name: doc.key === "handbook" ? "Handbook" : "Printables",
      whose: "course",
      loaded: doc.title !== null,
      title: doc.title,
      loadedOn: doc.title !== null && doc.savedAt ? dayWords(londonDateKey(doc.savedAt)) || null : null,
    });
  }
  return { admin, rows, pages: (await intakeNamingRun(db, run.runId)) ? await coursePagesOf(db, run.runId, raw, user) : null };
}
