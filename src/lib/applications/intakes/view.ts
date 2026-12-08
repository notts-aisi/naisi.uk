import { londonDateKey } from "@/lib/courses/weekPlan";
import { crestForProgramme, type HoldsCrest, type ShownCrest } from "@/lib/crests/resolve";
import type { CourseRunStatus } from "@/lib/firestore/courses";
import { own } from "../keys";
import type { ProgrammeKind } from "../model";
import { isApplicationForm, isPerCourseTerm, normaliseForm, type ApplicationForm } from "../normalise";
import type { IntakeStatus, IntakeTermKind, JoinMode, PerCourseTerm } from "./model";
import { normalisePerCourseTerm } from "./normalise";

/**
 * ONE INTAKE SHAPE FOR BOTH KINDS OF TERM.
 *
 * A course in a term is an intake. On a per-course term that is one of its
 * programme entries; on Autumn's combined form it is one of the form's
 * programmes, read as an intake WITHOUT ANYTHING OF THE FORM'S BEING WRITTEN
 * OR COPIED: the view is worked out from the form as it is stored.
 *
 *  - `termKind` says which: `legacy` for the combined form, `per-course` for
 *    the new kind.
 *  - The dates of a legacy intake are the form's own window: it opened when
 *    the form opened, applications were due when the form closed, and results
 *    were promised for the form's decision day. Its week 1 is its run's start.
 *    Everybody on the form applied by the form, so its join mode is `form`.
 *  - `status` is worked out, never stored (see `IntakeStatus`).
 *
 * Pure, with no Firestore import. The server's lookups that hand it a term and
 * the runs are in `./load.ts`.
 */

/** A term of either kind, read. */
export type TermRead =
  | { kind: "legacy"; form: ApplicationForm }
  | { kind: "per-course"; term: PerCourseTerm };

/**
 * A stored round read as a term of either kind, or null for a round of the
 * older kind and for anything else. Each kind is read by its own reader:
 * nothing of a combined form is read as a per-course term, or the other way.
 */
export function readTerm(id: string, data: unknown): TermRead | null {
  if (isApplicationForm(data)) return { kind: "legacy", form: normaliseForm(id, data) };
  if (isPerCourseTerm(data)) return { kind: "per-course", term: normalisePerCourseTerm(id, data) };
  return null;
}

/** What the view needs of an intake's run: its id, its status and its first day. */
export type IntakeRunFacts = { id: string; status: CourseRunStatus; startDate: string };

/** One intake, the same shape for both kinds of term. */
export type IntakeView = {
  termId: string;
  /** "Spring 2027". */
  termLabel: string;
  termKind: IntakeTermKind;
  intakeId: string;
  /** The course it is of, or null for a legacy programme tied to none. */
  courseId: string | null;
  /** The run its people go onto, or null while none is named. */
  runId: string | null;
  name: string;
  shortName: string;
  kind: ProgrammeKind;
  /** Its own crest, else its course's, else none (the NAISI emblem). */
  crest: ShownCrest;
  leadUid: string | null;
  reviewerUids: string[];
  places: number | null;
  joinMode: JoinMode;
  opensAt: Date | null;
  applyBy: Date | null;
  /** A civil date. */
  resultsBy: string | null;
  /** A civil date. */
  week1: string | null;
  status: IntakeStatus;
};

const after = (now: Date, at: Date | null) => at !== null && now.getTime() > at.getTime();

/**
 * Where a legacy intake stands by its form: a draft form is a draft, an open
 * one is open until its close and past the deadline after it, and a form that
 * has closed, is deciding, has settled or was cancelled is closed. So is a
 * programme taken off the form, and any programme on an archived form.
 */
function legacyStatus(form: ApplicationForm, closed: boolean, now: Date): IntakeStatus {
  const { status, archived, closesAt } = form.round;
  if (closed || archived) return "closed";
  if (status === "draft") return "draft";
  if (status === "open") return after(now, closesAt) ? "past-deadline" : "open";
  return "closed";
}

/**
 * Where a per-course intake stands by its own switch and its deadline. One
 * taken off its term, or on an archived term, is closed.
 */
function perCourseStatus(
  entry: { applications: "draft" | "open" | "closed"; applyBy: Date | null; closed: boolean },
  archived: boolean,
  now: Date,
): IntakeStatus {
  if (entry.closed || archived || entry.applications === "closed") return "closed";
  if (entry.applications === "draft") return "draft";
  return after(now, entry.applyBy) ? "past-deadline" : "open";
}

/** The run's own status wins once it is running or has finished. */
function withRun(status: IntakeStatus, run: IntakeRunFacts | null): IntakeStatus {
  if (run?.status === "running") return "running";
  if (run?.status === "completed") return "completed";
  return status;
}

/**
 * ONE INTAKE OF A TERM OF EITHER KIND, or null when the term holds no such
 * programme (read by the term's OWN key).
 *
 * `run` is the run the intake names, read by the caller, or null when it names
 * none or the run is not there; a run that is not the one the intake names is
 * ignored. `course` is the course it is of, for its crest, or null.
 */
export function intakeViewOf(
  read: TermRead,
  intakeId: string,
  run: IntakeRunFacts | null,
  now: Date,
  course: HoldsCrest = null,
): IntakeView | null {
  if (read.kind === "legacy") {
    const { form } = read;
    const programme = own(form.programmes, intakeId);
    if (!programme) return null;
    const named = run !== null && run.id === programme.runId ? run : null;
    return {
      termId: form.round.id,
      termLabel: form.round.label,
      termKind: "legacy",
      intakeId: programme.id,
      courseId: programme.courseId,
      runId: programme.runId,
      name: programme.name,
      shortName: programme.shortName,
      kind: programme.kind,
      crest: crestForProgramme(programme, course),
      leadUid: programme.leadUid,
      reviewerUids: [...programme.reviewerUids],
      places: programme.places,
      joinMode: "form",
      opensAt: form.round.opensAt,
      applyBy: form.round.closesAt,
      resultsBy: form.round.decisionsByDate,
      week1: named && named.startDate ? named.startDate : null,
      status: withRun(legacyStatus(form, programme.closed, now), named),
    };
  }
  const { term } = read;
  const entry = own(term.programmes, intakeId);
  if (!entry) return null;
  const named = run !== null && run.id === entry.runId ? run : null;
  return {
    termId: term.round.id,
    termLabel: term.round.label,
    termKind: "per-course",
    intakeId: entry.id,
    courseId: entry.courseId,
    runId: entry.runId,
    name: entry.name,
    shortName: entry.shortName,
    kind: entry.kind,
    crest: crestForProgramme(entry, course),
    leadUid: entry.leadUid,
    reviewerUids: [...entry.reviewerUids],
    places: entry.places,
    joinMode: entry.joinMode,
    opensAt: entry.opensAt,
    applyBy: entry.applyBy,
    resultsBy: entry.resultsBy,
    week1: entry.week1,
    status: withRun(perCourseStatus(entry, term.round.archived, now), named),
  };
}

/**
 * When a term begins, as a civil date, for putting terms in order: a
 * per-course term's first day, or the day a combined form opened. "" for a
 * term with neither.
 */
export function termStartKey(read: TermRead): string {
  if (read.kind === "per-course") return read.term.startsOn ?? "";
  return read.form.round.opensAt ? londonDateKey(read.form.round.opensAt) : "";
}

/** The intake ids of a term of either kind, in the term's own order. */
export function intakeIdsOf(read: TermRead): string[] {
  return read.kind === "legacy" ? [...read.form.programmeIds] : [...read.term.programmeIds];
}

/** The run each intake of a term names, by intake id; null where it names none. */
export function runIdsOf(read: TermRead): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const id of intakeIdsOf(read)) {
    const programme = read.kind === "legacy" ? own(read.form.programmes, id) : own(read.term.programmes, id);
    if (programme) out.set(id, programme.runId);
  }
  return out;
}

/**
 * EVERY INTAKE OF A TERM, in the term's order. `runs` holds whichever runs the
 * caller read, by id, and `courses` whichever courses, by id; an intake whose
 * run or course is not among them is read without it.
 */
export function listTermIntakes(
  read: TermRead,
  runs: ReadonlyMap<string, IntakeRunFacts>,
  now: Date,
  courses: ReadonlyMap<string, HoldsCrest> = new Map(),
): IntakeView[] {
  const out: IntakeView[] = [];
  for (const [id, runId] of runIdsOf(read)) {
    const programme = read.kind === "legacy" ? own(read.form.programmes, id) : own(read.term.programmes, id);
    const courseId = programme?.courseId ?? null;
    const view = intakeViewOf(
      read,
      id,
      runId === null ? null : (runs.get(runId) ?? null),
      now,
      courseId === null ? null : (courses.get(courseId) ?? null),
    );
    if (view) out.push(view);
  }
  return out;
}
