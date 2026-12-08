import "server-only";
import type { DocumentData, Firestore } from "firebase-admin/firestore";
import type { HoldsCrest, ShownCrest } from "@/lib/crests/resolve";
import { crestForProgramme } from "@/lib/crests/resolve";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import {
  normalizeCourse,
  normalizeCourseRun,
  type CourseDoc,
  type ProgrammeColour,
} from "@/lib/firestore/courses";
import { own } from "../keys";
import { PER_COURSE_FORM_VERSION, type ProgrammeKind } from "../model";
import { isId } from "../normalise";
import {
  INTAKE_SETTINGS_COLLECTION,
  intakeSettingsId,
  type IntakeEntry,
  type JoinMode,
  type PerCourseTerm,
  type PhaseColour,
} from "./model";
import { normaliseIntakeSettings } from "./normalise";
import { intakeViewOf, readTerm, type IntakeRunFacts } from "./view";

/**
 * WHAT A VISITOR MAY BE TOLD ABOUT THE TERMS WHOSE COURSES EACH TAKE THEIR OWN
 * APPLICATIONS, AND THE COURSES ON THEM. The one public reader of that kind of
 * term. It is the sibling of `../lifecycle/publicTerm.ts`, which answers the
 * same questions for Autumn's combined form and is untouched.
 *
 * ## Safe for a page any visitor can load
 *
 * A term is stored on an admission round, and an intake on it carries who
 * leads and who reviews it, its places, and the settings beside it (how it is
 * reviewed, its email wording). This is read on the Admin SDK, so the rules
 * are no defence, and those things are kept in by PROJECTION: `PublicIntake`
 * is written out field by field in `projectIntake`, and nothing read here
 * leaves this file but what that function names. The only part of an
 * intake's settings read at all is its timeline. A field added to a term or
 * an intake later stays private until somebody names it here on purpose.
 *
 * It imports nothing that reads a review, a decision or an application, and
 * nothing that says who has a role on a term. `tests/intakes-public-reader.test.mjs`
 * walks its imports and plants values in every private field to hold that.
 *
 * ## What is shown
 *
 *  - AN INTAKE IS SHOWN when its course is published and it has not been taken
 *    off its term, and either people join it by application and its
 *    applications have been switched on at some point (the stored switch is
 *    `open` or `closed`, whatever its dates), or people join it by invitation
 *    and at least one OTHER intake of its term that takes applications is
 *    shown. A draft is never shown. A term that is archived shows nothing.
 *  - THE PUBLIC TERM is the term with at least one shown intake whose first
 *    day (`startsOn`) is latest. With none, a page asks `findPublicTerm` as
 *    it always has.
 *  - A COURSE'S CURRENT INTAKE is its shown intake on the public term, else
 *    its most recent shown intake.
 *
 * ## Where an intake is, for a visitor
 *
 * `intakeViewOf` works it out from the switch and the dates, failing closed
 * (a date nobody can read reads as closed). Here it is said in a visitor's
 * terms: `not-open` (switched on, the opening still ahead), `open`,
 * `past-apply-by` (open, after the apply-by date), `closed`, and
 * `invitation`, which has no application at all.
 */

/** Where an intake is, as a visitor's page draws it. */
export type PublicIntakeStage = "not-open" | "open" | "past-apply-by" | "closed" | "invitation";

/** One phase of an intake's timeline. */
export type PublicTimelinePhase = { id: string; name: string; colour: PhaseColour };

/** One week of it. */
export type PublicTimelineWeek = {
  number: number;
  title: string;
  phaseId: string | null;
  summary: string;
};

/**
 * One intake, as a visitor may know it: field by field. No lead, no reviewer,
 * no places, no group size, nothing of how it is reviewed or what its emails
 * say.
 */
export type PublicIntake = {
  termId: string;
  /** "Spring 2027". */
  termLabel: string;
  /** The term's first day, a civil date, or null. */
  termStartsOn: string | null;
  intakeId: string;
  /** The published course it is of. */
  courseId: string;
  kind: ProgrammeKind;
  /** The name the intake was added under. */
  name: string;
  /** A line of pitch: the intake's own, else its course's tagline. */
  pitch: string;
  /** The intake's facts line, as its lead wrote it. */
  facts: string;
  /** Its own crest, else its course's, else null for the NAISI emblem. */
  crest: ShownCrest;
  /** The course's programme colour, a crest key, or null. */
  colour: ProgrammeColour | null;
  /** The course's estimated hours a week, or null. */
  weeklyHours: number | null;
  joinMode: JoinMode;
  stage: PublicIntakeStage;
  opensAt: Date | null;
  applyBy: Date | null;
  /** The Monday of week 1, a civil date, or null. */
  week1: string | null;
  timeline: { phases: PublicTimelinePhase[]; weeks: PublicTimelineWeek[] };
};

/** A term a visitor may be told about: those of its intakes that are shown, in the term's order. */
export type PublicPerCourseTerm = {
  termId: string;
  label: string;
  startsOn: string | null;
  intakes: PublicIntake[];
};

/** Every per-course term with something shown, newest first, and which of them is the public term. */
export type PublicIntakeWorld = {
  terms: PublicPerCourseTerm[];
  /** The public term, or null when no per-course term has anything shown. */
  current: PublicPerCourseTerm | null;
};

/** The world with nothing in it: every page then draws as it did before per-course terms existed. */
export function emptyPublicIntakeWorld(): PublicIntakeWorld {
  return { terms: [], current: null };
}

// ---------------------------------------------------------------------------
// The pure half
// ---------------------------------------------------------------------------

/** What the reader needs of a course: the document, when it is published. */
export type PublishedCourseFacts = Pick<
  CourseDoc,
  "id" | "tagline" | "estimatedWeeklyHours" | "colour" | "crest"
>;

/** The timeline stored for one intake, when there is one. */
type StoredTimeline = { phases: PublicTimelinePhase[]; weeks: PublicTimelineWeek[] };

export type PublicInputs = {
  terms: readonly PerCourseTerm[];
  /** The runs the intakes name, by id. */
  runs: ReadonlyMap<string, IntakeRunFacts>;
  /** The PUBLISHED courses, by id. A course missing here is not published. */
  courses: ReadonlyMap<string, PublishedCourseFacts>;
  /** Each intake's stored timeline, by `intakeSettingsId`. */
  timelines: ReadonlyMap<string, StoredTimeline>;
  now: Date;
};

/** True when an intake takes applications by its form and its switch has been turned on at some point. */
function switchedOn(entry: IntakeEntry): boolean {
  return entry.joinMode === "form" && (entry.applications === "open" || entry.applications === "closed");
}

/** An intake that is on the term and whose course is on the site: a candidate for being shown. */
function candidate(entry: IntakeEntry, courses: PublicInputs["courses"]): boolean {
  return !entry.closed && entry.courseId !== null && courses.has(entry.courseId);
}

function stageOf(entry: IntakeEntry, status: string): PublicIntakeStage {
  if (entry.joinMode === "invitation") return "invitation";
  if (status === "draft") return "not-open";
  if (status === "open") return "open";
  if (status === "past-deadline") return "past-apply-by";
  return "closed";
}

/** One intake, projected field by field. */
function projectIntake(
  term: PerCourseTerm,
  entry: IntakeEntry,
  input: PublicInputs,
): PublicIntake | null {
  const courseId = entry.courseId;
  const course = courseId === null ? undefined : input.courses.get(courseId);
  if (courseId === null || !course) return null;
  const run = entry.runId === null ? null : (input.runs.get(entry.runId) ?? null);
  const view = intakeViewOf(
    { kind: "per-course", term },
    entry.id,
    run,
    input.now,
    course as HoldsCrest,
  );
  if (!view) return null;
  const stored = input.timelines.get(intakeSettingsId(term.round.id, entry.id));
  return {
    termId: term.round.id,
    termLabel: term.round.label,
    termStartsOn: term.startsOn,
    intakeId: entry.id,
    courseId,
    kind: entry.kind,
    name: entry.name,
    pitch: entry.pitch.trim() || course.tagline.trim(),
    facts: entry.facts,
    crest: crestForProgramme(entry, course as HoldsCrest),
    colour: course.colour,
    weeklyHours: course.estimatedWeeklyHours,
    joinMode: entry.joinMode,
    stage: stageOf(entry, view.status),
    opensAt: view.opensAt,
    applyBy: view.applyBy,
    week1: view.week1,
    timeline: {
      phases: stored ? stored.phases.map((p) => ({ id: p.id, name: p.name, colour: p.colour })) : [],
      weeks: stored
        ? stored.weeks.map((w) => ({ number: w.number, title: w.title, phaseId: w.phaseId, summary: w.summary }))
        : [],
    },
  };
}

/** The intakes of one term that are shown, in the term's order. */
function shownOf(term: PerCourseTerm, input: PublicInputs): PublicIntake[] {
  const entries = term.programmeIds
    .map((id) => own(term.programmes, id))
    .filter((entry): entry is IntakeEntry => entry !== undefined);
  const byApplication = entries.filter((entry) => candidate(entry, input.courses) && switchedOn(entry));
  const out: PublicIntake[] = [];
  for (const entry of entries) {
    if (!candidate(entry, input.courses)) continue;
    const shown =
      entry.joinMode === "invitation"
        ? byApplication.some((other) => other.id !== entry.id)
        : switchedOn(entry);
    if (!shown) continue;
    const projected = projectIntake(term, entry, input);
    if (projected) out.push(projected);
  }
  return out;
}

/** A term's first day as a key to order by: a term with none is the oldest. */
const startKey = (term: { startsOn: string | null }): string => term.startsOn ?? "";

/**
 * THE PUBLIC READ, pure. Terms that are archived show nothing; the rest show
 * the intakes above. Newest first by first day, the id settling a tie.
 */
export function buildPublicWorld(input: PublicInputs): PublicIntakeWorld {
  const terms: PublicPerCourseTerm[] = [];
  for (const term of input.terms) {
    if (term.round.archived) continue;
    const intakes = shownOf(term, input);
    if (intakes.length === 0) continue;
    terms.push({ termId: term.round.id, label: term.round.label, startsOn: term.startsOn, intakes });
  }
  terms.sort((a, b) => startKey(b).localeCompare(startKey(a)) || b.termId.localeCompare(a.termId));
  return { terms, current: terms[0] ?? null };
}

/**
 * A course's current intake: its shown intake on the public term, else its
 * most recent shown intake. Null when none of the course's intakes is shown.
 */
export function currentIntakeFor(world: PublicIntakeWorld, courseId: string): PublicIntake | null {
  const onCurrent = world.current?.intakes.find((intake) => intake.courseId === courseId);
  if (onCurrent) return onCurrent;
  for (const term of world.terms) {
    const found = term.intakes.find((intake) => intake.courseId === courseId);
    if (found) return found;
  }
  return null;
}

/**
 * Where `/incubator` should go: the course page of the public term's one
 * shown intake that is by invitation and of an incubator. Null with none, or
 * with more than one.
 */
export function incubatorForward(world: PublicIntakeWorld): PublicIntake | null {
  if (!world.current) return null;
  const invited = world.current.intakes.filter(
    (intake) => intake.joinMode === "invitation" && intake.kind === "incubator",
  );
  return invited.length === 1 ? invited[0] : null;
}

// ---------------------------------------------------------------------------
// The read
// ---------------------------------------------------------------------------

type Snap = { id: string; data: () => DocumentData | undefined; exists?: boolean };

async function readTerms(db: Firestore): Promise<PerCourseTerm[]> {
  const found = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get();
  const out: PerCourseTerm[] = [];
  for (const doc of found.docs as Snap[]) {
    const read = readTerm(doc.id, doc.data());
    if (read && read.kind === "per-course") out.push(read.term);
  }
  return out;
}

/** The ids of what the intakes of some terms name, by what each is. */
function namedBy(terms: readonly PerCourseTerm[]) {
  const courseIds = new Set<string>();
  const runIds = new Set<string>();
  const settingIds: { termId: string; intakeId: string }[] = [];
  for (const term of terms) {
    if (term.round.archived) continue;
    for (const id of term.programmeIds) {
      const entry = own(term.programmes, id);
      if (!entry) continue;
      if (entry.courseId !== null && isId(entry.courseId)) courseIds.add(entry.courseId);
      if (entry.runId !== null && isId(entry.runId)) runIds.add(entry.runId);
      if (isId(term.round.id) && isId(entry.id)) settingIds.push({ termId: term.round.id, intakeId: entry.id });
    }
  }
  return { courseIds: [...courseIds], runIds: [...runIds], settingIds };
}

/**
 * Everything a visitor may be told about the per-course terms, at `now`. Reads
 * every such term (a site has a handful over its whole life) and then the
 * courses and runs they name by id; the one query is one equality on one field
 * and needs no declared index.
 */
export async function readPublicIntakes(db: Firestore, now: Date = new Date()): Promise<PublicIntakeWorld> {
  const terms = await readTerms(db);
  if (terms.length === 0) return emptyPublicIntakeWorld();
  const named = namedBy(terms);

  const [courseSnaps, runSnaps, settingSnaps] = await Promise.all([
    named.courseIds.length > 0
      ? db.getAll(...named.courseIds.map((id) => db.collection("courses").doc(id)))
      : Promise.resolve([]),
    named.runIds.length > 0
      ? db.getAll(...named.runIds.map((id) => db.collection("courseRuns").doc(id)))
      : Promise.resolve([]),
    named.settingIds.length > 0
      ? db.getAll(
          ...named.settingIds.map(({ termId, intakeId }) =>
            db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)),
          ),
        )
      : Promise.resolve([]),
  ]);

  const courses = new Map<string, PublishedCourseFacts>();
  for (const snap of courseSnaps) {
    if (!snap.exists) continue;
    const course = normalizeCourse(snap.id, snap.data() ?? {});
    if (course.status !== "published") continue;
    courses.set(course.id, {
      id: course.id,
      tagline: course.tagline,
      estimatedWeeklyHours: course.estimatedWeeklyHours,
      colour: course.colour,
      crest: course.crest,
    });
  }

  const runs = new Map<string, IntakeRunFacts>();
  for (const snap of runSnaps) {
    if (!snap.exists) continue;
    const run = normalizeCourseRun(snap.id, snap.data() ?? {});
    runs.set(run.id, { id: run.id, status: run.status, startDate: run.startDate });
  }

  const timelines = new Map<string, StoredTimeline>();
  for (const snap of settingSnaps) {
    if (!snap.exists) continue;
    const settings = normaliseIntakeSettings(snap.id, snap.data() ?? {});
    timelines.set(snap.id, { phases: settings.timeline.phases, weeks: settings.timeline.weeks });
  }

  return buildPublicWorld({ terms, runs, courses, timelines, now });
}
