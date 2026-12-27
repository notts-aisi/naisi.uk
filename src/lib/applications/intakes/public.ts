import "server-only";
import type { DocumentData, Firestore } from "firebase-admin/firestore";
import type { HoldsCrest, ShownCrest } from "@/lib/crests/resolve";
import { crestForProgramme } from "@/lib/crests/resolve";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import {
  normalizeCourse,
  normalizeCourseRun,
  type CourseDoc,
  type CourseKind,
  type ProgrammeColour,
} from "@/lib/firestore/courses";
import { COURSE_PAGES_COLLECTION, asCourseId, asInvitationLabel } from "@/lib/firestore/coursePages";
import { own } from "../keys";
import { PER_COURSE_FORM_VERSION, type ProgrammeKind } from "../model";
import { isId } from "../normalise";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "./collections";
import {
  JOIN_MODES,
  type IntakeEntry,
  type JoinMode,
  type PerCourseTerm,
  type PhaseColour,
} from "./model";
import { civilDate, normaliseIntakeSettings } from "./normalise";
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
 * The course an invitation-only intake invites from, as a visitor may know it: its id, its name and its kind, and
 * nothing else of it. `label` is the inviting course's own words for "By invitation only", from its course page,
 * and "" when it has none: a card carries no page, so the label travels here.
 */
export type InvitedFrom = { id: string; name: string; kind: CourseKind | null; label: string };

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
  /**
   * For an intake joined by invitation, the published course its course page
   * says it invites from: that course's id, name and kind and nothing else of
   * it. The kind is null when the course says none.
   * Null for any other intake, and when the page names none or the course it
   * names is not published.
   */
  invitesFrom: InvitedFrom | null;
  stage: PublicIntakeStage;
  opensAt: Date | null;
  applyBy: Date | null;
  /** When applicants hear back: a civil date ("YYYY-MM-DD", Europe/London), or null. */
  resultsBy: string | null;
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
  "id" | "title" | "tagline" | "estimatedWeeklyHours" | "colour" | "crest"
> & { kind?: CourseKind | null };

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
  /** What the stored values said that the shared reader smoothed over, by term id (see `suspectOf`). */
  suspect?: ReadonlyMap<string, Suspect>;
  /** The course each invitation-only intake's course invites from, by that intake's course id. */
  invites?: ReadonlyMap<string, InvitedFrom>;
  now: Date;
};

/**
 * WHAT A STORED TERM SAID THAT THE SHARED READER READ AS SOMETHING ELSE. The
 * shared normaliser reads a `joinMode` that is not one of the two values as
 * "form" and a `closed` or `archived` that is not a boolean as false. That is
 * the right way to fail for the staff screens and the wrong way for a page any
 * visitor can load, so this reader decides from the stored values: an intake
 * whose stored `joinMode` is present and not one of the two, or whose `closed`
 * is present and not a boolean, or a term whose `archived` is present and not
 * a boolean, is NOT SHOWN.
 */
export type Suspect = { term: boolean; intakes: ReadonlySet<string> };

/** A value that is stored (not absent, not null). */
const stored = (v: unknown): boolean => v !== undefined && v !== null;

/** The suspect parts of one stored term document. Pure. */
export function suspectOf(raw: unknown): Suspect {
  const doc = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const programmes = doc.programmes && typeof doc.programmes === "object" ? (doc.programmes as Record<string, unknown>) : {};
  const intakes = new Set<string>();
  for (const [id, entry] of Object.entries(programmes)) {
    const e = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    const badMode = stored(e.joinMode) && !JOIN_MODES.includes(e.joinMode as JoinMode);
    const badClosed = stored(e.closed) && typeof e.closed !== "boolean";
    if (badMode || badClosed) intakes.add(id);
  }
  return { term: stored(doc.archived) && typeof doc.archived !== "boolean", intakes };
}

/** True when an intake takes applications by its form and its switch has been turned on at some point. */
function switchedOn(entry: IntakeEntry): boolean {
  return entry.joinMode === "form" && (entry.applications === "open" || entry.applications === "closed");
}

/**
 * An intake that is on the term, readable, and whose course is on the site: a
 * candidate for being shown. Its id has to be one its settings' id can be
 * built from (`isIdPart`, stricter than `isId`), so an intake stored under an
 * id that cannot be one hides that intake alone and never reaches the builder,
 * which would throw and take the whole term off every page.
 */
function candidate(entry: IntakeEntry, courses: PublicInputs["courses"], suspect: Suspect | undefined): boolean {
  return (
    !entry.closed &&
    !suspect?.intakes.has(entry.id) &&
    isIdPart(entry.id) &&
    entry.courseId !== null &&
    courses.has(entry.courseId)
  );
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
    invitesFrom: entry.joinMode === "invitation" ? (input.invites?.get(courseId) ?? null) : null,
    stage: stageOf(entry, view.status),
    opensAt: view.opensAt,
    applyBy: view.applyBy,
    resultsBy: civilDate(view.resultsBy),
    week1: view.week1,
    timeline: {
      phases: stored ? stored.phases.map((p) => ({ id: p.id, name: p.name, colour: p.colour })) : [],
      weeks: stored
        ? stored.weeks.map((w) => ({ number: w.number, title: w.title, phaseId: w.phaseId, summary: w.summary }))
        : [],
    },
  };
}

/** The entries of a term that are shown, in the term's order. Pure. */
export function shownEntries(
  term: PerCourseTerm,
  courses: PublicInputs["courses"],
  suspect: Suspect | undefined,
): IntakeEntry[] {
  // A term whose id is not id-shaped, or that is archived or has a stored
  // `archived` that is not a boolean, shows nothing.
  if (!isId(term.round.id) || term.round.archived || suspect?.term) return [];
  const entries = term.programmeIds
    .map((id) => own(term.programmes, id))
    .filter((entry): entry is IntakeEntry => entry !== undefined);
  const byApplication = entries.filter((entry) => candidate(entry, courses, suspect) && switchedOn(entry));
  return entries.filter((entry) => {
    if (!candidate(entry, courses, suspect)) return false;
    return entry.joinMode === "invitation" ? byApplication.some((other) => other.id !== entry.id) : switchedOn(entry);
  });
}

/** The intakes of one term that are shown, in the term's order. */
function shownOf(term: PerCourseTerm, input: PublicInputs): PublicIntake[] {
  const out: PublicIntake[] = [];
  for (const entry of shownEntries(term, input.courses, input.suspect?.get(term.round.id))) {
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

async function readTerms(db: Firestore): Promise<{ terms: PerCourseTerm[]; suspect: Map<string, Suspect> }> {
  const found = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get();
  const terms: PerCourseTerm[] = [];
  const suspect = new Map<string, Suspect>();
  for (const doc of found.docs as Snap[]) {
    const read = readTerm(doc.id, doc.data());
    if (!read || read.kind !== "per-course") continue;
    terms.push(read.term);
    suspect.set(read.term.round.id, suspectOf(doc.data()));
  }
  return { terms, suspect };
}

/**
 * The courses worth reading: those of intakes that could be shown. Not a
 * draft, not one taken off its term, not one whose stored values cannot be
 * trusted, and nothing of a term that is archived or whose id is no id. An
 * invitation-only intake counts only in a term that has an intake taking
 * applications, which is the only way it is shown.
 */
function couldBeShown(terms: readonly PerCourseTerm[], suspect: ReadonlyMap<string, Suspect>): string[] {
  const ids = new Set<string>();
  for (const term of terms) {
    const bad = suspect.get(term.round.id);
    if (!isId(term.round.id) || term.round.archived || bad?.term) continue;
    const entries = term.programmeIds
      .map((id) => own(term.programmes, id))
      // Held to the same id rule as `candidate`.
      .filter((entry): entry is IntakeEntry => entry !== undefined && !entry.closed && !bad?.intakes.has(entry.id) && isIdPart(entry.id));
    const taking = entries.some((entry) => switchedOn(entry) && isId(entry.courseId));
    for (const entry of entries) {
      if (!isId(entry.courseId)) continue;
      if (switchedOn(entry) || (entry.joinMode === "invitation" && taking)) ids.add(entry.courseId);
    }
  }
  return [...ids];
}

/**
 * Everything a visitor may be told about the per-course terms, at `now`.
 *
 * WHAT ONE PAGE VIEW COSTS in documents: one query for every per-course term
 * (a site has a handful over its whole life; one equality on one field, no
 * declared index), then one batched get of the courses of intakes that could
 * be shown, then one batched get of the runs and one of the settings of the
 * intakes that ARE shown. A draft, an intake taken off its term, an archived
 * term or an intake whose course is not published costs a course read at
 * most, and no run or settings read.
 */
export async function readPublicIntakes(db: Firestore, now: Date = new Date()): Promise<PublicIntakeWorld> {
  const { terms, suspect } = await readTerms(db);
  if (terms.length === 0) return emptyPublicIntakeWorld();

  const courseIds = couldBeShown(terms, suspect);
  const courseSnaps = courseIds.length > 0 ? await db.getAll(...courseIds.map((id) => db.collection("courses").doc(id))) : [];
  const courses = new Map<string, PublishedCourseFacts>();
  for (const snap of courseSnaps) {
    if (!snap.exists) continue;
    const course = normalizeCourse(snap.id, snap.data() ?? {});
    if (course.status !== "published") continue;
    courses.set(course.id, {
      id: course.id,
      title: course.title,
      kind: course.kind,
      tagline: course.tagline,
      estimatedWeeklyHours: course.estimatedWeeklyHours,
      colour: course.colour,
      crest: course.crest,
    });
  }

  const runIds = new Set<string>();
  const settingIds: { termId: string; intakeId: string }[] = [];
  for (const term of terms) {
    for (const entry of shownEntries(term, courses, suspect.get(term.round.id))) {
      if (isId(entry.runId)) runIds.add(entry.runId);
      settingIds.push({ termId: term.round.id, intakeId: entry.id });
    }
  }
  const [runSnaps, settingSnaps] = await Promise.all([
    runIds.size > 0 ? db.getAll(...[...runIds].map((id) => db.collection("courseRuns").doc(id))) : Promise.resolve([]),
    settingIds.length > 0
      ? db.getAll(
          ...settingIds.map(({ termId, intakeId }) =>
            db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)),
          ),
        )
      : Promise.resolve([]),
  ]);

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

  const invites = await readInvites(db, terms, courses, suspect);
  return buildPublicWorld({ terms, runs, courses, timelines, suspect, invites, now });
}

/**
 * For each shown invitation-only intake, the course its course page says it
 * invites from, when that course is published and is not the intake's own. Reads
 * the course page of an invitation-only intake only, and the invited course
 * only when it is not already read; the name is the course's title.
 */
async function readInvites(
  db: Firestore,
  terms: readonly PerCourseTerm[],
  courses: ReadonlyMap<string, PublishedCourseFacts>,
  suspect: ReadonlyMap<string, Suspect>,
): Promise<Map<string, InvitedFrom>> {
  const invitation = new Set<string>();
  for (const term of terms) {
    for (const entry of shownEntries(term, courses, suspect.get(term.round.id))) {
      if (entry.joinMode === "invitation" && entry.courseId !== null) invitation.add(entry.courseId);
    }
  }
  const out = new Map<string, InvitedFrom>();
  if (invitation.size === 0) return out;
  const ids = [...invitation];
  const pages = await db.getAll(...ids.map((id) => db.collection(COURSE_PAGES_COLLECTION).doc(id)));
  const wanted = new Map<string, string>();
  const labels = new Map<string, string>();
  pages.forEach((snap, i) => {
    const page = snap.exists ? (snap.data() ?? {}) : {};
    const from = asCourseId(page.invitesFromCourseId);
    if (from !== null && from !== ids[i]) {
      wanted.set(ids[i], from);
      labels.set(ids[i], asInvitationLabel(page.invitationLabel));
    }
  });
  const extra = [...new Set(wanted.values())].filter((id) => !courses.has(id));
  const known = new Map<string, { title: string; kind: CourseKind | null }>();
  for (const [id, course] of courses) known.set(id, { title: course.title, kind: course.kind ?? null });
  if (extra.length > 0) {
    for (const snap of await db.getAll(...extra.map((id) => db.collection("courses").doc(id)))) {
      if (!snap.exists) continue;
      const course = normalizeCourse(snap.id, snap.data() ?? {});
      if (course.status === "published") known.set(course.id, { title: course.title, kind: course.kind });
    }
  }
  for (const [intakeCourse, from] of wanted) {
    const found = known.get(from);
    if (found && found.title.trim()) {
      out.set(intakeCourse, { id: from, name: found.title.trim(), kind: found.kind, label: labels.get(intakeCourse) ?? "" });
    }
  }
  return out;
}

/**
 * WHETHER A RUN IS THE ONE AN INTAKE NAMES, for the course page every other
 * course is drawn by. The run an intake names takes no application of its own
 * (`runTakesPeopleFromForm`), so that page must offer none for it even when
 * the intakes read above has failed and the page has fallen back to the old
 * path. Read from the stored documents directly, so a malformed field cannot
 * throw here; and it FAILS CLOSED: a read that fails answers yes.
 */
export async function runIsNamedByAnIntake(db: Firestore, runId: string): Promise<boolean> {
  return (await runsNamedByAnIntake(db, [runId])).has(runId);
}

/**
 * WHICH OF THESE RUNS AN INTAKE NAMES, with one read of the per-course terms
 * however many are asked about: the same answer as `runIsNamedByAnIntake`, for
 * a page that lists several runs. The older catalogue leaves these out, because
 * such a run is the intake's to describe (an offer leaves it at Applications
 * open for the whole term, and its own dates say nothing). Read from the
 * stored documents directly, and it FAILS CLOSED: a read that fails answers
 * every run asked about.
 */
export async function runsNamedByAnIntake(db: Firestore, runIds: Iterable<string>): Promise<Set<string>> {
  const asked = new Set(runIds);
  try {
    return await readRunsNamedByAnIntake(db, asked);
  } catch {
    return asked;
  }
}

/**
 * The same answer, for a read that must not swallow a failure: it THROWS when
 * the per-course terms could not be read. A kept read asks this, so a failed
 * answer is never kept (`@/lib/cache/askedForAMinute`), and its page falls
 * back to `runsNamedByAnIntake`, which fails closed.
 */
export async function readRunsNamedByAnIntake(db: Firestore, runIds: Iterable<string>): Promise<Set<string>> {
  const asked = new Set(runIds);
  if (asked.size === 0) return new Set();
  const found = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get();
  const named = new Set<string>();
  for (const doc of found.docs as Snap[]) {
    const raw = doc.data();
    const programmes = raw && typeof raw === "object" && raw.programmes && typeof raw.programmes === "object" ? raw.programmes : {};
    for (const entry of Object.values(programmes as Record<string, unknown>)) {
      const runId = entry && typeof entry === "object" ? (entry as { runId?: unknown }).runId : undefined;
      if (typeof runId === "string" && asked.has(runId)) named.add(runId);
    }
  }
  return named;
}
