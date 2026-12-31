import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_TEMPLATES_COLLECTION, normalizeCourseTemplate } from "@/lib/firestore/courseTemplates";
import { COURSE_FIELD_LIMITS, normalizeCourseRun, normalizeCourseWeek, sanitizeWeekPlan, weekDocId, type CourseWeekDoc } from "@/lib/firestore/courses";
import { RUN_GUIDE_FIELDS, runGuideFields } from "../guide/model";
import { intakeLedBy } from "../intakeLead";
import { meetsLeadBar, namingProgrammeIn } from "../programmeLead";
import { isBlockWeek, weekItems, type IdPrefix, type WeekBlock } from "../weekBlocks/model";
import { SUMMARY_LONG } from "../weekSettings/words";
import { weekDocIsEmpty, weekNumberOfTemplateId } from "../weeksTab/fill";
import { COPIED_LINE, START_FROM_REFUSAL, STAY_REASON } from "../weeksTab/startFromWords";
import { loadTemplateList } from "../weeksTab/templates";
import { readWeekReach } from "./counts";
import { holdsOlderContent } from "./gate";
import { heldByAnother, heldRefusal, readHold, weekLockRef } from "./lock";
import { saveWeekBlocks, type StoredWeek } from "./save";
import { settleCopiedIds, titleAndSummary, type CopiedReMinted } from "./saveWeek";
import { weekToStore } from "./storeCheck";

/**
 * "START FROM ANOTHER TERM": the empty weeks of an intake's run filled from
 * an earlier term of the same course (another run of it) or from a saved set
 * of it (a template), each through the one save of a week, for
 * `/api/courses/runs/[runId]/start-from` (POST reads what would happen, PUT
 * fills).
 *
 * WHO (`startFromGate`): an admin, or the lead of the intake that names the
 * run while they stand (`intakeLedBy`), decided from the terms before
 * anything of the run is read. A run no intake of a per-course term names (a
 * programme of a combined form, Autumn's among them) is refused for everybody
 * in the gate's own word, as the editor's See it as refuses it: such a run
 * keeps "Copy weeks from the course" exactly as it was. Never a facilitator,
 * a reviewer or the lead of another course.
 *
 * WHAT COMES. Week N of the source goes to this run's `wNN` (the addressing
 * doctrine), and only:
 *  - where week N is a taught week of this run's plan; a source week past
 *    the plan is not copied, and said so (`pastPlan`);
 *  - where the source week is written as blocks; one written the older way is
 *    not copied, and said so (`older`);
 *  - where this run's week N is EMPTY (`weekDocIsEmpty`, the copy page's own
 *    rule, unchanged: no page, or a page holding only bookkeeping, and no
 *    group's own copy of it). Every taught week that is not empty stays as it
 *    is (`stays`), each with the source week it would be replaced from (null
 *    when the source has none written as blocks for it) and why it stays;
 *    whether to replace it is not asked here.
 *  - where nobody else has week N open: the read asks each week's lock and
 *    says a held week will not be filled, so the count before the press is
 *    the count the press can fill.
 *
 * Its title, its summary and its blocks come, the ids in them KEPT
 * (`settleCopiedIds`: a new one only for an id that is missing, unusable,
 * repeated, or already used by another week of this run or a group's own copy
 * of one). Dates, ready marks, owners, the way a week meets and anybody's
 * work do not: a filled week is unpublished, not ready, and its owner and way
 * of meeting are this run's.
 *
 * WHERE FROM. The course's other runs that hold at least one week with
 * something in it (`loadTermSources`, counted by those weeks), newest start
 * first, each said to be an earlier term only when both runs have a start
 * day and its is earlier; then the course's saved sets, each with who saved
 * it and the day. A source that is not there is refused as one of another
 * course is, so nothing is learnt of another course's ids.
 *
 * EACH WEEK IS A SAVE. Held to the week editor's Save's own checks
 * (`weekToStore`, the one function both call), asked of the source week as
 * the week before, so a week is copied as its source stands: what the source
 * already stores passes as it passes the source's own next Save, a This week
 * of its author's own comes with it, nothing is settled again, and only what
 * could not be stored as it is refuses a week. Then written through the one
 * save of a week
 * (`saveWeekBlocks`): refused while somebody else holds the week's lock, the
 * week as found kept first where there was a page, and one record in the
 * week's history, kind `copied`, whose line says where it started. Each week
 * is its own transaction, which checks again that the week is still empty:
 * one week refused never stops the rest, and the answer says which were
 * filled and why any was not.
 *
 * START HERE AND THE GLOSSARY come only with a fill that fills at least one
 * week (a press that fills none writes neither, and a read with none to fill
 * offers neither), and only where this run has none, each read through its
 * one reader (`runGuideFields`) and written onto the run through the Admin
 * SDK as the guide's own route writes it. They have no publish step: people
 * with a place read them at once, which the dialog says before the press, and
 * the line afterwards says which came.
 *
 * KNOWN LIMITS. The run's other weeks and its groups' copies are read once,
 * before the weeks are written: an id typed into another week in that moment
 * is not seen. An id this run's weeks held only in an earlier version (their
 * histories) is not read. A group's own copy of an empty week made in that
 * moment is not seen either. Nobody is emailed.
 */

export type GuideField = (typeof RUN_GUIDE_FIELDS)[number];

const FORBIDDEN = { ok: false, status: 403, error: "Forbidden" } as const;

export type StartFromGate = { ok: true; termLabel: string } | typeof FORBIDDEN;

/**
 * An admin, on a run an intake of a per-course term names; or that intake's
 * lead while they stand. Everybody else, and everybody on any other run, meets
 * the one 403. Reads only the terms, and those only for somebody who could
 * stand as a lead.
 */
export async function startFromGate(db: Firestore, actor: SessionUser, runId: string): Promise<StartFromGate> {
  if (!isAddressableId(runId)) return FORBIDDEN;
  const admin = actor.role === "admin";
  if (!admin && !meetsLeadBar(actor)) return FORBIDDEN;
  const terms = await listTermsForHub(db);
  let roundId: string | null = null;
  if (admin) {
    const naming = namingProgrammeIn(terms, runId);
    const term = naming ? terms.find((each) => each.round.id === naming.roundId) : undefined;
    roundId = term && isPerCourseReading(term) ? term.round.id : null;
  } else {
    roundId = (await intakeLedBy(db, actor, runId, { terms }))?.roundId ?? null;
  }
  if (roundId === null) return FORBIDDEN;
  const label = terms.find((each) => each.round.id === roundId)?.round.label.trim() ?? "";
  return { ok: true, termLabel: label || "this term" };
}

// ---------------------------------------------------------------------------
// The body
// ---------------------------------------------------------------------------

export type SourceRef = { kind: "term" | "saved"; id: string };

/** The source asked for: none (the first offered, for a read), or a term or saved set by its id. */
export function readStartFromBody(text: string, required: boolean): { ok: true; source: SourceRef | null } | { ok: false; error: string } {
  if (text.trim() === "" && !required) return { ok: true, source: null };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: START_FROM_REFUSAL.body };
  }
  const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!body) return { ok: false, error: START_FROM_REFUSAL.body };
  const source = body.source;
  if (source === undefined || source === null) return required ? { ok: false, error: START_FROM_REFUSAL.body } : { ok: true, source: null };
  const ref = source && typeof source === "object" && !Array.isArray(source) ? (source as Record<string, unknown>) : null;
  const kind = ref?.kind === "term" ? "term" : ref?.kind === "saved" ? "saved" : null;
  const id = typeof ref?.id === "string" ? ref.id : "";
  if (kind === null || !isAddressableId(id)) return { ok: false, error: START_FROM_REFUSAL.body };
  return { ok: true, source: { kind, id } };
}

// ---------------------------------------------------------------------------
// The plan: which weeks fill, which stay, which are not copied (pure)
// ---------------------------------------------------------------------------

/** One week of the source as stored: its document id and its fields. */
export type SourceWeekRaw = { id: string; data: Record<string, unknown> };

/** A week of this run that will be filled, and the source week that fills it. */
export type FillWeek = { weekNumber: number; weekId: string; week: CourseWeekDoc };

/** Why a week of this run stays as it is: its page holds something, or a group reads its own copy of it. */
export type StayReason = "hasSomething" | "groupCopy";

/**
 * A week of this run's plan that stays as it is, with the source week it
 * would be replaced from (null when the source has none written as blocks
 * for it) and why it stays.
 */
export type StayWeek = { weekNumber: number; weekId: string; source: CourseWeekDoc | null; reason: StayReason };

export type StartFromPlan = {
  fills: FillWeek[];
  /** Every taught week of this run's plan that is not empty, lowest first: left as it is. */
  stays: StayWeek[];
  /** Source weeks written the older way, not as blocks. */
  older: number[];
  /** Source weeks past this run's plan. */
  pastPlan: number[];
};

/** A week not written as blocks that holds the older kind of content (`holdsOlderContent`, and the older list of questions). */
function writtenTheOlderWay(week: CourseWeekDoc): boolean {
  return !isBlockWeek(week) && (holdsOlderContent(week) || week.questions.length > 0);
}

/** Whether a week holds anything a copy brings: a title, a summary or blocks. An owner, a ready mark or a date alone is nothing to copy. */
function holdsWords(week: CourseWeekDoc): boolean {
  return week.title.trim() !== "" || week.summary.trim() !== "" || (isBlockWeek(week) && week.blocks.length > 0);
}

/** Whether a source week holds something: words a fill copies, or the older kind of content it says is not copied. */
function holdsSomething(week: CourseWeekDoc): boolean {
  return holdsWords(week) || writtenTheOlderWay(week);
}

/** Whether a stored source week, by its document id, is one a fill reads: a week's id, holding something. */
export function sourceWeekHoldsSomething(id: string, data: Record<string, unknown>): boolean {
  return weekNumberOfTemplateId(id) !== null && holdsSomething(normalizeCourseWeek(id, data));
}

/**
 * Where each of the source's weeks would go, read against this run's plan,
 * its week documents (raw, by id) and the ids of the weeks some group of the
 * run has its own copy of. Source weeks that hold nothing to copy are not
 * listed at all, nor one whose id names no week. Every taught week of this
 * run that is not empty stays, with the source week it would be replaced
 * from (null when the source has none written as blocks for it) and why.
 * Each list lowest first.
 */
export function planStartFrom(input: {
  sourceWeeks: readonly SourceWeekRaw[];
  taught: ReadonlySet<number>;
  targetWeeks: ReadonlyMap<string, Record<string, unknown>>;
  groupCopies: ReadonlySet<string>;
}): StartFromPlan {
  const byNumber = new Map<number, CourseWeekDoc>();
  for (const raw of input.sourceWeeks) {
    const n = weekNumberOfTemplateId(raw.id);
    if (n === null || byNumber.has(n)) continue;
    const week = normalizeCourseWeek(raw.id, raw.data);
    if (!holdsSomething(week)) continue;
    byNumber.set(n, week);
  }
  // Why a week of this run stays, or null when it is empty: its page first, then a group's own copy.
  const stayReason = (weekId: string): StayReason | null =>
    !weekDocIsEmpty(input.targetWeeks.get(weekId)) ? "hasSomething" : input.groupCopies.has(weekId) ? "groupCopy" : null;
  const plan: StartFromPlan = { fills: [], stays: [], older: [], pastPlan: [] };
  for (const n of [...byNumber.keys()].sort((a, b) => a - b)) {
    const week = byNumber.get(n) as CourseWeekDoc;
    if (!input.taught.has(n)) plan.pastPlan.push(n);
    else if (writtenTheOlderWay(week)) plan.older.push(n);
    else if (stayReason(weekDocId(n)) === null) plan.fills.push({ weekNumber: n, weekId: weekDocId(n), week });
  }
  for (const n of [...input.taught].sort((a, b) => a - b)) {
    const weekId = weekDocId(n);
    const reason = stayReason(weekId);
    if (reason === null) continue;
    const source = byNumber.get(n);
    plan.stays.push({ weekNumber: n, weekId, source: source && !writtenTheOlderWay(source) ? source : null, reason });
  }
  return plan;
}

/** Every id a stored week holds, of every kind: a block's and an item's, and an older week's material, exercise and checklist item. */
export function idsOfWeek(week: CourseWeekDoc): string[] {
  const ids = isBlockWeek(week) ? weekItems(week.blocks).map((item) => item.id) : [];
  for (const item of [...week.materials, ...week.exercises, ...week.checklist]) if (typeof item.id === "string" && item.id) ids.push(item.id);
  return ids;
}

/** The week inside the save is still empty: the stored week, read, holding nothing but bookkeeping. */
export function stillEmpty(inside: StoredWeek): boolean {
  if (!inside.exists || !inside.doc) return true;
  const { id, ...rest } = inside.doc;
  void id;
  return weekDocIsEmpty(rest as unknown as Record<string, unknown>);
}

// ---------------------------------------------------------------------------
// The read
// ---------------------------------------------------------------------------

/**
 * A source offered. A term: its label with its academic year, its count of
 * weeks that hold something, and whether it starts before this run (both
 * with a start day). A saved set: its label, who saved it, and the day it was
 * saved (null when none is stored).
 */
export type StartFromSource =
  | { kind: "term"; id: string; label: string; weeks: number; earlier: boolean }
  | { kind: "saved"; id: string; label: string; by: string; savedOn: string | null };

/** The most runs of a course read for terms to start from: far more than a course has had, and a bounded read. */
const MAX_TERMS = 40;

/** Whether a run starts before another: only when both have a start day (each a stored civil date, so they compare as text). */
export function startsBefore(startDate: string, than: string): boolean {
  return startDate !== "" && than !== "" && startDate < than;
}

/**
 * The course's other runs offered as terms to start from, newest start
 * first: each that holds at least one week with something in it
 * (`sourceWeekHoldsSomething`), counted by those weeks, never by its week
 * pages. Not the older copy page's loader (`loadCopySources`), which that
 * page keeps as it is.
 */
export async function loadTermSources(db: Firestore, run: { id: string; courseId: string; startDate: string }): Promise<Extract<StartFromSource, { kind: "term" }>[]> {
  if (!run.courseId) return [];
  const snap = await db.collection("courseRuns").where("courseId", "==", run.courseId).get();
  const others = snap.docs
    .filter((doc) => doc.id !== run.id && (doc.data() ?? {}).destroying !== true)
    .map((doc) => normalizeCourseRun(doc.id, doc.data() ?? {}))
    .filter((other) => other.courseId === run.courseId)
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.id.localeCompare(b.id))
    .slice(0, MAX_TERMS);
  const counted = await Promise.all(
    others.map(async (other) => {
      const weeks = await db.collection("courseRuns").doc(other.id).collection("weeks").get();
      const label = other.label.trim() || other.courseTitle.trim() || "A term with no name";
      return {
        kind: "term" as const,
        id: other.id,
        label: other.academicYear.trim() ? `${label} (${other.academicYear.trim()})` : label,
        weeks: weeks.docs.filter((doc) => sourceWeekHoldsSomething(doc.id, (doc.data() ?? {}) as Record<string, unknown>)).length,
        earlier: startsBefore(other.startDate, run.startDate),
      };
    }),
  );
  return counted.filter((source) => source.weeks > 0);
}

export type StartFromRead = {
  runId: string;
  sources: StartFromSource[];
  /** The source read: the one asked for, or the first offered; null when the course has none. */
  source: SourceRef | null;
  /** The source's name for a filled week's history line. */
  sourceName: string;
  plan: StartFromPlan;
  /** What of Start here and the Glossary comes: those the source has and this run has not. */
  guide: GuideField[];
  /** The source's two, as read. */
  sourceGuide: ReturnType<typeof runGuideFields>;
  /** Every id this run's weeks and its groups' own copies hold now. */
  elsewhere: Set<string>;
};

type Refused = { status: number; error: string };

/** The name a term goes by in a filled week's history: its label, else its course's title. */
function termName(run: { label: string; courseTitle: string }): string {
  return run.label.trim() || run.courseTitle.trim() || "another term";
}

/**
 * The run, the course's sources, the source chosen (or the first offered),
 * its weeks and its guide, and this run's plan, weeks and groups' copies: all
 * a fill is worked out from. Refused with a status when the run, or the
 * source, is not one to fill from.
 */
export async function readStartFrom(db: Firestore, actor: SessionUser, runId: string, asked: SourceRef | null): Promise<StartFromRead | Refused> {
  const runRef = db.collection("courseRuns").doc(runId);
  const runSnap = await runRef.get();
  if (!runSnap.exists) return { status: 404, error: "Run not found" };
  const raw = (runSnap.data() ?? {}) as Record<string, unknown>;
  if (raw.destroying === true) return { status: 409, error: START_FROM_REFUSAL.runGone };
  const run = normalizeCourseRun(runSnap.id, raw);
  const courseId = run.courseId;

  const [terms, saved] = await Promise.all([loadTermSources(db, run), loadTemplateList(db, courseId, actor)]);
  const sources: StartFromSource[] = [...terms, ...saved.map((set) => ({ kind: "saved" as const, id: set.id, label: set.label, by: set.savedBy, savedOn: set.savedOn }))];
  const source: SourceRef | null = asked ?? (sources[0] ? { kind: sources[0].kind, id: sources[0].id } : null);

  // The source, checked as the older copies check theirs: another run of the same course, or a saved set of it.
  // One that is not there is answered as one of another course is, so nothing is learnt of another course's ids.
  let sourceWeeks: SourceWeekRaw[] = [];
  let sourceGuide: ReturnType<typeof runGuideFields> = {};
  let sourceName = "";
  if (source?.kind === "term") {
    if (source.id === runId) return { status: 400, error: START_FROM_REFUSAL.sameTerm };
    const snap = await db.collection("courseRuns").doc(source.id).get();
    const data = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
    const other = data ? normalizeCourseRun(snap.id, data) : null;
    if (!data || !other || !courseId || other.courseId !== courseId) return { status: 400, error: START_FROM_REFUSAL.otherCourse };
    if (data.destroying === true) return { status: 404, error: START_FROM_REFUSAL.termGone };
    const weeks = await db.collection("courseRuns").doc(source.id).collection("weeks").get();
    sourceWeeks = weeks.docs.map((doc) => ({ id: doc.id, data: (doc.data() ?? {}) as Record<string, unknown> }));
    sourceGuide = runGuideFields(data);
    sourceName = termName(other);
  } else if (source?.kind === "saved") {
    const ref = db.collection(COURSE_TEMPLATES_COLLECTION).doc(source.id);
    const snap = await ref.get();
    const template = snap.exists ? normalizeCourseTemplate(snap.id, snap.data() ?? {}) : null;
    if (!template || !courseId || template.courseId !== courseId) return { status: 400, error: START_FROM_REFUSAL.otherCourse };
    const weeks = await ref.collection("weeks").get();
    sourceWeeks = weeks.docs.map((doc) => ({ id: doc.id, data: (doc.data() ?? {}) as Record<string, unknown> }));
    sourceGuide = runGuideFields(snap.data() ?? {});
    sourceName = template.label.trim() || "A template with no name";
  }

  // This run: its plan's taught weeks, its week documents, and every group's own copies (archived groups' too).
  const taught = new Set<number>();
  for (const entry of sanitizeWeekPlan(raw.weekPlan)) if (entry.kind === "week") taught.add(entry.weekNumber);
  const [weekSnap, groupSnap] = await Promise.all([runRef.collection("weeks").get(), db.collection("courseGroups").where("runId", "==", runId).get()]);
  const targetWeeks = new Map(weekSnap.docs.map((doc) => [doc.id, (doc.data() ?? {}) as Record<string, unknown>] as const));
  const copies = await Promise.all(groupSnap.docs.map((group) => group.ref.collection("weeks").get()));
  const groupCopies = new Set<string>();
  const elsewhere = new Set<string>();
  for (const [id, data] of targetWeeks) for (const item of idsOfWeek(normalizeCourseWeek(id, data))) elsewhere.add(item);
  for (const list of copies) {
    for (const doc of list.docs) {
      groupCopies.add(doc.id);
      for (const item of idsOfWeek(normalizeCourseWeek(doc.id, doc.data() ?? {}))) elsewhere.add(item);
    }
  }

  const plan = source ? planStartFrom({ sourceWeeks, taught, targetWeeks, groupCopies }) : { fills: [], stays: [], older: [], pastPlan: [] };
  const runGuide = runGuideFields(raw);
  const guide = RUN_GUIDE_FIELDS.filter((field) => sourceGuide[field] !== undefined && runGuide[field] === undefined);
  return { runId, sources, source, sourceName, plan, guide, sourceGuide, elsewhere };
}

// ---------------------------------------------------------------------------
// One week, as it would be stored
// ---------------------------------------------------------------------------

export type BuiltCopy = { ok: true; title: string; summary: string; blocks: WeekBlock[]; reminted: CopiedReMinted[] } | { ok: false; error: string };

/**
 * The source week as this run's week would store it: its title and summary
 * held to the week's settings' limits (a week with no title is copied with
 * none), its ids kept unless used elsewhere on this run (`settleCopiedIds`),
 * and its blocks held to the editor's Save's own checks (`weekToStore`),
 * asked of the source week as the week before.
 */
export async function buildCopy(
  db: Firestore,
  runId: string,
  fill: FillWeek,
  elsewhere: ReadonlySet<string>,
  mint?: (prefix: IdPrefix) => string,
): Promise<BuiltCopy> {
  let title = "";
  let summary = fill.week.summary.trim();
  if (fill.week.title.trim() !== "") {
    const settings = titleAndSummary({ title: fill.week.title, summary: fill.week.summary });
    if (!settings.ok) return { ok: false, error: settings.error };
    title = settings.title;
    summary = settings.summary;
  } else if (summary.length > COURSE_FIELD_LIMITS.weekSummary) {
    return { ok: false, error: SUMMARY_LONG };
  }
  const before = isBlockWeek(fill.week) ? fill.week.blocks : null;
  const settled = settleCopiedIds(before ?? [], elsewhere, mint);
  const read = await weekToStore(db, runId, { sent: settled.blocks, stored: before, weekNumber: fill.weekNumber, title });
  if (!read.ok) return { ok: false, error: read.error };
  return { ok: true, title, summary, blocks: read.blocks, reminted: settled.reminted };
}

// ---------------------------------------------------------------------------
// What would happen, and the fill
// ---------------------------------------------------------------------------

/**
 * A week that stays, as the read answers it: its number; the source week it
 * would be replaced from, by its number and title, or null when the source
 * has none written as blocks for it; and why it stays, in the step's words
 * (`STAY_REASON`).
 */
export type StayAnswer = { weekNumber: number; source: { weekNumber: number; title: string } | null; why: string };

export type WhatWouldHappen = {
  term: string;
  sources: StartFromSource[];
  source: SourceRef | null;
  fills: number[];
  stays: StayAnswer[];
  older: number[];
  pastPlan: number[];
  /**
   * Empty weeks that will not be filled, each with why: one somebody else has
   * open (the lock's own sentence), or one whose source week the Save would
   * not store as it is (the Save's own sentence).
   */
  refused: { weekNumber: number; why: string }[];
  guide: GuideField[];
};

/** A staying week as the read answers it. */
export function stayAnswer(week: StayWeek): StayAnswer {
  return {
    weekNumber: week.weekNumber,
    source: week.source ? { weekNumber: week.weekNumber, title: week.source.title } : null,
    why: STAY_REASON[week.reason],
  };
}

/**
 * The read, answered: every week asked of its lock and built as the fill
 * would build it, in order, so the weeks said to fill are the weeks a fill
 * can write: a week somebody else has open is said, with the lock's own
 * sentence, and not counted. Writes nothing. (The fill meets the lock again
 * inside each week's save.)
 */
export async function whatWouldHappen(db: Firestore, actor: SessionUser, termLabel: string, read: StartFromRead, now: Date): Promise<WhatWouldHappen> {
  const elsewhere = new Set(read.elsewhere);
  const fills: number[] = [];
  const refused: { weekNumber: number; why: string }[] = [];
  for (const fill of read.plan.fills) {
    const other = heldByAnother(readHold(await weekLockRef(db, read.runId, fill.weekId).get()), actor.uid, now);
    if (other) {
      refused.push({ weekNumber: fill.weekNumber, why: (await heldRefusal(db, other, fill.weekNumber)).error });
      continue;
    }
    const built = await buildCopy(db, read.runId, fill, elsewhere);
    if (!built.ok) {
      refused.push({ weekNumber: fill.weekNumber, why: built.error });
      continue;
    }
    fills.push(fill.weekNumber);
    for (const block of weekItems(built.blocks)) elsewhere.add(block.id);
  }
  return {
    term: termLabel,
    sources: read.sources,
    source: read.source,
    fills,
    stays: read.plan.stays.map(stayAnswer),
    older: read.plan.older,
    pastPlan: read.plan.pastPlan,
    refused,
    // Start here and the Glossary come only with a week filled: with none to fill, neither is offered.
    guide: fills.length > 0 ? read.guide : [],
  };
}

export type Filled = {
  filled: number[];
  notFilled: { weekNumber: number; why: string }[];
  guide: GuideField[];
  /** Each id given a new one, by the week it went into. */
  reminted: (CopiedReMinted & { weekNumber: number })[];
};

function isAlreadyExists(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 6 || code === "already-exists" || code === "ALREADY_EXISTS";
}

/**
 * THE FILL: each empty week, lowest first, as its own save; then Start here
 * and the Glossary where the run still has none. A week refused (its source
 * could not be stored as it is, somebody else holds it, it is not empty any
 * more) is said with why, and the rest are filled.
 */
export async function fillFromSource(db: Firestore, actor: SessionUser, read: StartFromRead, now: Date): Promise<Filled> {
  const elsewhere = new Set(read.elsewhere);
  const out: Filled = { filled: [], notFilled: [], guide: [], reminted: [] };
  const line = (n: number) => (read.source?.kind === "saved" ? COPIED_LINE.fromSaved(read.sourceName, n) : COPIED_LINE.fromTerm(read.sourceName, n));
  for (const fill of read.plan.fills) {
    const built = await buildCopy(db, read.runId, fill, elsewhere);
    if (!built.ok) {
      out.notFilled.push({ weekNumber: fill.weekNumber, why: built.error });
      continue;
    }
    const reach = await readWeekReach(db, read.runId, fill.weekId);
    let result: Awaited<ReturnType<typeof saveWeekBlocks>>;
    try {
      result = await saveWeekBlocks(db, {
        runId: read.runId,
        weekId: fill.weekId,
        weekNumber: fill.weekNumber,
        uid: actor.uid,
        kind: "copied",
        now,
        reach: reach.saveReach,
        // An empty week holds nobody's work: nothing is changed, kept or taken out.
        work: { ticks: 0, answers: 0, takenOut: 0 },
        build: (inside) => {
          if (!stillEmpty(inside)) return { ok: false, status: 409, body: { error: START_FROM_REFUSAL.notEmptyNow } };
          return { ok: true, blocks: built.blocks, title: built.title, weekSummary: built.summary, summary: line(fill.weekNumber) };
        },
      });
    } catch (err) {
      if (!isAlreadyExists(err)) throw err;
      out.notFilled.push({ weekNumber: fill.weekNumber, why: START_FROM_REFUSAL.notEmptyNow });
      continue;
    }
    if (!result.ok) {
      out.notFilled.push({ weekNumber: fill.weekNumber, why: String(result.body.error) });
      continue;
    }
    if (!result.saved) continue;
    out.filled.push(fill.weekNumber);
    for (const entry of built.reminted) out.reminted.push({ weekNumber: fill.weekNumber, ...entry });
    for (const item of weekItems(result.blocks)) elsewhere.add(item.id);
  }

  // Start here and the Glossary, only when a week was filled, each only where the run has none now, read again with the write.
  if (out.filled.length > 0 && read.guide.length > 0) {
    const runRef = db.collection("courseRuns").doc(read.runId);
    out.guide = await db.runTransaction(async (tx) => {
      const snap = await tx.get(runRef);
      const data = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
      if (!data || data.destroying === true) return [];
      const has = runGuideFields(data);
      const fields = read.guide.filter((field) => read.sourceGuide[field] !== undefined && has[field] === undefined);
      if (fields.length === 0) return [];
      tx.update(runRef, { ...Object.fromEntries(fields.map((field) => [field, read.sourceGuide[field]])), updatedAt: FieldValue.serverTimestamp() });
      return fields;
    });
  }
  return out;
}
