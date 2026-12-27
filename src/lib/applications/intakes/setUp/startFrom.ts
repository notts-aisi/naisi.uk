import "server-only";
import type { DocumentData, Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { addDaysToKey, daysBetween, isValidDateKey, londonWallClockOf, londonWallClockToInstant } from "@/lib/courses/weekPlan";
import { normalizeCourse, normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { canRunTerm } from "../../access";
import { own } from "../../keys";
import { PER_COURSE_FORM_VERSION } from "../../model";
import { isId } from "../../normalise";
import { formRef } from "../../repo";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import type { IntakeEntry, IntakeSettingsDoc, JoinMode, TimelinePhase, TimelineWeek } from "../model";
import { normaliseIntakeSettings } from "../normalise";
import type { IntakeChange } from "../parse";
import type { CopiedParts } from "./model";
import { readTerm, type TermRead } from "../view";
import { timelineFromThemes, updateIntake, type ConfigureOptions, type CopiedFrom, type IntakeAsRead, type Refusal } from "../write";

/**
 * "START FROM <EARLIER TERM>": an intake being set up filled in from its
 * course's latest intake on an EARLIER per-course term, the dates moved on to
 * this term. An admin's alone (it sets how people join, which is an admin's).
 *
 * WHICH INTAKE (`earlierIntakeOf`): the course's intake on the per-course term
 * that began last BEFORE this term's first day, never one taken off its term.
 * A term with one combined application form is never a source: its dates are
 * the form's, measured from a different day, and it has no weeks of its own
 * to bring. A course whose only earlier term is such a form has nothing to
 * start from.
 *
 * ONLY INTO NOTHING (`startRefusal`): it fills an intake that is still a
 * draft, was never started from another, and has nothing set that it would
 * fill (no dates, places, group size, sessions, way of joining other than the
 * form, or weeks of its own: a run's week plan, or a timeline other than the
 * course page's weekly themes a new intake starts with). Asked of the intake
 * the writing transaction itself read (`onlyIf`), so it never overwrites
 * anything, and a refusal changes nothing.
 *
 * WHAT IS COPIED: the dates (applications open, apply by, the day rolling
 * applications end, decisions by, the day groups go out, week 1), each moved
 * on by the whole number of weeks between the two terms' first days, so each
 * falls on the same weekday at the same London time; the places, the people
 * in a group and where sessions are held; how people join; and the plan of
 * weeks (its parts, their names and which weeks have no session, with the
 * run's week plan made from it), when the earlier intake has one.
 *
 * WHAT IS NOT: anything about a person (reviewers, the lead), tested emails
 * (each is tested again), the questions (copied when the course is added to
 * the term, if asked) and anything a week contains. The dates are left to
 * do (they were moved by arithmetic): somebody has to say they are right.
 * The questions' mark is left as it was. Nobody is emailed.
 */

export const NO_LAST_INTAKE = "There is nothing to start from: no earlier term took applications for this course on its own.";
export const ALREADY_STARTED = "This intake was started from another term already.";
export const ALREADY_OPENED = "Applications have been opened on this intake, so it can no longer be started from another term.";
export const ALREADY_SET = "This intake already has some of its dates, places or weeks set, and starting from another term never overwrites them.";
export const NO_TERM_START = "The term has no first day, so the dates cannot be moved on to it.";
export const ONLY_ADMINS_START = "Only an admin can start an intake from another term.";

export type StartedFromAnswer = { ok: true; value: { termLabel: string } & CopiedParts } | Refusal;

/** A timeline, as an intake's settings hold it. */
type Timeline = { phases: TimelinePhase[]; weeks: TimelineWeek[] };

/** An instant moved on by `days` whole days, at the same London time. */
function movedInstant(at: Date | null, days: number): Date | null {
  if (!at) return null;
  const wall = londonWallClockOf(at);
  return londonWallClockToInstant(addDaysToKey(wall.dateKey, days), wall.hhmm);
}

/** A civil date moved on by `days`. */
function movedDay(day: string | null, days: number): string | null {
  return day && isValidDateKey(day) ? addDaysToKey(day, days) : null;
}

/** How many weeks (1 and up) a timeline's plan has; null for none. */
export function planWeeksOf(timeline: Timeline): number | null {
  const weeks = timeline.weeks.filter((week) => week.number >= 1).length;
  return weeks > 0 ? weeks : null;
}

/**
 * THE INTAKE START FROM FILLS FROM: the course's intake, not taken off its
 * term, on the per-course term that began last before `startsOn` (then the
 * one made last). Null when there is none: a combined form is never one.
 */
export function earlierIntakeOf(reads: readonly TermRead[], courseId: string, exceptTermId: string, startsOn: string): CopiedFrom | null {
  let best: { from: CopiedFrom; start: string; made: number } | null = null;
  for (const read of reads) {
    if (read.kind !== "per-course") continue;
    const { term } = read;
    if (term.round.id === exceptTermId || !term.startsOn || term.startsOn >= startsOn) continue;
    const intakeId = term.programmeIds.find((id) => {
      const entry = own(term.programmes, id);
      return entry?.courseId === courseId && !entry.closed;
    });
    if (!intakeId) continue;
    const candidate = { from: { termId: term.round.id, intakeId }, start: term.startsOn, made: term.round.createdAt?.getTime() ?? 0 };
    if (best === null || candidate.start > best.start || (candidate.start === best.start && candidate.made > best.made)) best = candidate;
  }
  return best?.from ?? null;
}

/** Every per-course term, one equality on one field. */
async function perCourseTerms(db: Firestore): Promise<TermRead[]> {
  const snap = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get();
  return snap.docs.flatMap((doc) => {
    const read = readTerm(doc.id, doc.data());
    return read ? [read] : [];
  });
}

/**
 * The weeks a new intake of the course starts with (its page's weekly themes,
 * as adding the course to a term writes them), read as an intake's settings
 * read them: a timeline that is still exactly one of these is no plan of the
 * intake's own. Two, because the part they make is named from the course's
 * title: cut at a whole word now, and at the limit wherever that fell for an
 * intake made before.
 */
export async function courseWeeksOf(db: Firestore, courseId: string): Promise<Timeline[]> {
  const [courseSnap, pageSnap] = await Promise.all([db.collection("courses").doc(courseId).get(), db.collection("coursePages").doc(courseId).get()]);
  const title = courseSnap.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}).title : "";
  const page = pageSnap.exists ? pageSnap.data() : undefined;
  return (["whole-word", "at-limit"] as const).map((cut) => normaliseIntakeSettings("course-weeks", { timeline: timelineFromThemes(title, page, cut) }).timeline);
}

/** Whether two timelines say the same, as their normaliser reads them. */
function sameTimeline(a: Timeline, b: Timeline): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** What the start-from check reads of the intake: its entry, settings (as read and as stored) and run. */
export type StartFromRead = {
  entry: Pick<IntakeEntry, "applications" | "opensAt" | "applyBy" | "rollingEndsAt" | "resultsBy" | "week1" | "places" | "joinMode" | "datesUnreadable">;
  settings: Pick<IntakeSettingsDoc, "startedFrom" | "peoplePerGroup" | "timeline">;
  settingsData: DocumentData | undefined;
  run: Pick<CourseRunDoc, "groupsGoOutOn" | "weekPlan"> | null;
};

/** Whether the intake has anything set that Start from would fill. */
function somethingSet(read: StartFromRead, courseWeeks: readonly Timeline[]): boolean {
  const { entry, settings, settingsData, run } = read;
  const dates = [entry.opensAt, entry.applyBy, entry.rollingEndsAt, entry.resultsBy, entry.week1, run?.groupsGoOutOn ?? null].some((value) => value !== null);
  const places = entry.places !== null || settings.peoplePerGroup !== null || settingsData?.sessionsMode !== undefined;
  // A new intake joins by its form: any other way was set by somebody.
  const joining = entry.joinMode !== "form";
  const timeline = settings.timeline;
  const ownTimeline = (timeline.phases.length > 0 || timeline.weeks.length > 0) && !courseWeeks.some((weeks) => sameTimeline(timeline, weeks));
  const ownPlan = (run?.weekPlan ?? []).some((slot) => slot.kind === "week");
  return dates || entry.datesUnreadable || places || joining || ownTimeline || ownPlan;
}

/**
 * Why Start from may not fill this intake, or null when it may: a draft never
 * started from another, with nothing set it would fill. The guided page draws
 * Start from only when this is null; the writer asks it again of what its own
 * transaction read.
 */
export function startRefusal(read: StartFromRead, courseWeeks: readonly Timeline[]): string | null {
  if (read.entry.applications !== "draft") return ALREADY_OPENED;
  if (read.settings.startedFrom) return ALREADY_STARTED;
  if (somethingSet(read, courseWeeks)) return ALREADY_SET;
  return null;
}

/** What the earlier intake holds. */
type Source = {
  termLabel: string;
  start: string;
  opensAt: Date | null;
  applyBy: Date | null;
  rollingEndsAt: Date | null;
  resultsBy: string | null;
  week1: string | null;
  groupsOutOn: string | null;
  places: number | null;
  joinMode: JoinMode;
  settings: IntakeSettingsDoc | null;
  /** How many weeks its plan has; null for none. */
  weeks: number | null;
};

async function sourceOf(db: Firestore, read: TermRead, intakeId: string): Promise<Source | null> {
  if (read.kind !== "per-course" || !read.term.startsOn) return null;
  const entry = own(read.term.programmes, intakeId);
  if (!entry || !isIdPart(intakeId)) return null;
  const [runSnap, settingsSnap] = await Promise.all([
    entry.runId && isId(entry.runId) ? db.collection("courseRuns").doc(entry.runId).get() : Promise.resolve(null),
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(read.term.round.id, intakeId)).get(),
  ]);
  const run = runSnap?.exists && runSnap.data()?.destroying !== true ? normalizeCourseRun(runSnap.id, runSnap.data() ?? {}) : null;
  const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
  return {
    termLabel: read.term.round.label,
    start: read.term.startsOn,
    opensAt: entry.opensAt,
    applyBy: entry.applyBy,
    rollingEndsAt: entry.rollingEndsAt,
    resultsBy: entry.resultsBy,
    week1: entry.week1,
    groupsOutOn: run?.groupsGoOutOn ?? null,
    places: entry.places,
    joinMode: entry.joinMode,
    settings,
    weeks: settings ? planWeeksOf(settings.timeline) : null,
  };
}

/**
 * For the guided page, read by an admin while the intake is a draft: the
 * earlier term it could be started from, with how many weeks that intake's
 * plan has, or null when Start from would refuse (`startRefusal`) or there is
 * nothing to start from.
 */
export async function startFromOffer(
  db: Firestore,
  termId: string,
  startsOn: string | null,
  courseId: string | null,
  read: StartFromRead,
): Promise<({ termLabel: string } & CopiedParts) | null> {
  if (!startsOn || !courseId) return null;
  const [terms, courseWeeks] = await Promise.all([perCourseTerms(db), courseWeeksOf(db, courseId)]);
  if (startRefusal(read, courseWeeks)) return null;
  const from = earlierIntakeOf(terms, courseId, termId, startsOn);
  const fromRead = from ? terms.find((each) => each.kind === "per-course" && each.term.round.id === from.termId) : undefined;
  const source = from && fromRead ? await sourceOf(db, fromRead, from.intakeId) : null;
  return source ? { termLabel: source.termLabel, weeks: source.weeks, sessions: source.settings !== null } : null;
}

/**
 * Where an intake was started from, as the notice names it: the term's name,
 * how many weeks that intake's plan has, and whether its group size and
 * sessions came too (it has its settings). Read from that intake as it is
 * now: nothing of it is stored with the copy.
 */
export async function startedFromOf(db: Firestore, from: { termId: string; intakeId: string }): Promise<{ termLabel: string } & CopiedParts> {
  if (!isId(from.termId) || !isIdPart(from.intakeId)) return { termLabel: "another term", weeks: null, sessions: false };
  const [termSnap, settingsSnap] = await Promise.all([
    formRef(db, from.termId).get(),
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(from.termId, from.intakeId)).get(),
  ]);
  const read = termSnap.exists ? readTerm(termSnap.id, termSnap.data()) : null;
  const termLabel = read ? (read.kind === "legacy" ? read.form.round.label : read.term.round.label) : "another term";
  const weeks = settingsSnap.exists ? planWeeksOf(normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()).timeline) : null;
  return { termLabel, weeks, sessions: settingsSnap.exists };
}

export async function startIntakeFrom(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  options: ConfigureOptions,
): Promise<StartedFromAnswer> {
  if (!canRunTerm(actor)) return { ok: false, status: 403, error: ONLY_ADMINS_START };
  if (!isId(termId) || !isIdPart(intakeId)) return { ok: false, status: 404, error: "There is no intake here." };

  // The intake, to find its source by: whether it may be filled is asked inside the writer's transaction.
  const snap = await formRef(db, termId).get();
  const read = snap.exists ? readTerm(snap.id, snap.data()) : null;
  if (!read || read.kind !== "per-course") return { ok: false, status: 404, error: "There is no intake here." };
  const entry = own(read.term.programmes, intakeId);
  if (!entry || !entry.courseId) return { ok: false, status: 404, error: "There is no intake here." };
  const startsOn = read.term.startsOn;
  if (!startsOn) return { ok: false, status: 409, error: NO_TERM_START };

  // The course's intake on the latest earlier per-course term, and the weeks a new intake of the course starts with.
  const [terms, courseWeeks] = await Promise.all([perCourseTerms(db), courseWeeksOf(db, entry.courseId)]);
  const from = earlierIntakeOf(terms, entry.courseId, termId, startsOn);
  const fromRead = from ? terms.find((each) => each.kind === "per-course" && each.term.round.id === from.termId) : undefined;
  const source = from && fromRead ? await sourceOf(db, fromRead, from.intakeId) : null;
  if (!from || !source) return { ok: false, status: 409, error: NO_LAST_INTAKE };

  // The whole number of weeks between the two terms' first days, so every day keeps its weekday.
  const days = Math.round(daysBetween(source.start, startsOn) / 7) * 7;
  const change: IntakeChange = {
    opensAt: movedInstant(source.opensAt, days),
    applyBy: movedInstant(source.applyBy, days),
    rollingEndsAt: movedInstant(source.rollingEndsAt, days),
    resultsBy: movedDay(source.resultsBy, days),
    places: source.places,
    joinMode: source.joinMode,
    startedFrom: from,
    // A copy's dates were moved by arithmetic, so they are to do until somebody says they are right. Its
    // questions are not copied here, so their mark is left as it is.
    checked: { dates: false },
  };
  // Week 1 and the day groups go out are the run's too, so they are written only when the earlier intake had them.
  const week1 = movedDay(source.week1, days);
  if (week1) change.week1 = week1;
  const groupsOut = movedDay(source.groupsOutOn, days);
  if (groupsOut) change.groupsOutOn = groupsOut;
  if (source.settings) {
    change.peoplePerGroup = source.settings.peoplePerGroup;
    change.sessionsMode = source.settings.sessionsMode;
    if (source.weeks !== null) {
      change.timeline = { phases: source.settings.timeline.phases.map((phase) => ({ ...phase })), weeks: source.settings.timeline.weeks.map((week) => ({ ...week })) };
      change.writeWeekPlan = true;
    }
  }

  // Only into an intake with nothing set, asked of what the writer's own transaction reads.
  const saved = await updateIntake(db, actor, termId, intakeId, change, {
    ...options,
    onlyIf: (asRead: IntakeAsRead) => startRefusal(asRead, courseWeeks),
  });
  if (!saved.ok) return saved;
  return { ok: true, value: { termLabel: source.termLabel, weeks: source.weeks, sessions: source.settings !== null } };
}
