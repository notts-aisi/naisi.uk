import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { COURSE_TEMPLATES_COLLECTION, normalizeCourseTemplate } from "@/lib/firestore/courseTemplates";
import { COURSE_FIELD_LIMITS, emptyWeekFields, normalizeCourseRun, normalizeCourseWeek, sanitizeWeekPlan, weekDocId, type CourseWeekDoc } from "@/lib/firestore/courses";
import { RUN_GUIDE_FIELDS, runGuideFields } from "../guide/model";
import { guidePageMark } from "../guide/pageSave";
import { intakeLedBy } from "../intakeLead";
import { groupsInWords } from "../programmeAttendance";
import { meetsLeadBar, namingProgrammeIn } from "../programmeLead";
import { allBlocks, isBlockWeek, partsOf, weekItems, type IdPrefix, type SourceBlock, type WeekBlock } from "../weekBlocks/model";
import { safeSourceUrl } from "../weekBlocks/prose";
import { dueLockedChanges } from "../weekBlocks/settle";
import { weekOpensTo } from "../weekOpens";
import { SUMMARY_LONG } from "../weekSettings/words";
import { weekDocIsEmpty, weekNumberOfTemplateId } from "../weeksTab/fill";
import { OUTLINE_WORDS } from "../weeksTab/outlineWords";
import {
  COPIED_LINE,
  REPLACED_LINE,
  REPLACE_REFUSAL,
  REPLACE_WORDS,
  START_FROM_REFUSAL,
  STAY_REASON,
  type CoursePage,
} from "../weeksTab/startFromWords";
import { loadTemplateList } from "../weeksTab/templates";
import { blockCounts, heldOnAnswersIn, readSaveWork, readWeekReach } from "./counts";
import { holdsOlderContent } from "./gate";
import { heldByAnother, heldRefusal, readHold, weekLockRef } from "./lock";
import { linkChanged } from "./model";
import { saveWeekBlocks, type StoredWeek } from "./save";
import {
  blocksChanged,
  changesNothing,
  saveMarkOf,
  settleCopiedIds,
  takeOutOf,
  titleAndSummary,
  waitsForYes,
  type CopiedReMinted,
  type ReMinted,
  type TakeOut,
} from "./saveWeek";
import { answersReshapedBy, writtenAnswerReshaped, type HeldWork } from "./stillShown";
import { weekToStore } from "./storeCheck";
import { EDIT_REFUSAL, SAVE_WORDS } from "./words";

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
 *    when the source has none written as blocks for it) and why it stays,
 *    unless the person marks it Replace (below).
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
 * KEEP OR REPLACE. A week that stays and that the source has a week for is
 * offered as Keep mine (chosen to start) or Replace; nothing is replaced
 * unless it was marked Replace and the press sent it. A replace is the
 * editor's Save of the source week over this one: its title (when it has
 * one), its summary and its blocks become the source's, the ids settled as a
 * fill settles them, except that an id the week holds as the same kind stays
 * (so work on it keeps showing) and one it holds as another kind is given a
 * new one (`settleCopiedIds` with the week's own ids). A reading the week
 * holds at another link is the same reading while nobody has ticked, rated
 * or written a note on it, and a different reading, given a new id and asked
 * about, once anybody has, as the editor's Save takes it. An id people have
 * work on that the week does not hold now (one an earlier save or replace
 * took out) is given a new id, as the Save gives one, so that work never
 * shows on what the source brings. It is held to the
 * editor's Save's refusals, each made of this week alone: somebody else has
 * it open (the lock's sentence); it changed since the read (its mark); it is
 * written the older way; a sent answer's due rule would change
 * (`dueLockedChanges`); a written answer somebody wrote in would change
 * between one box and labelled boxes (`writtenAnswerReshaped`, read again
 * inside the save). And to THE ONE QUESTION (`takeOutOf` and `waitsForYes`,
 * the very functions the Save asks): the read works out, for each week marked
 * Replace, what it would stop showing that people have done, block by block
 * with how many people and never who, and the mark of exactly that list; the
 * press carries each week's mark, and the server works it out again, so a
 * week whose list changed is refused alone, with the list as it is now. Each
 * replace is one save (`saveWeekBlocks`, kind `copied`, the week as found
 * kept first), its ready mark, published, owner and way of meeting its own,
 * so a ready week replaced is live at once. Nothing is deleted: what it stops
 * showing stays stored with the people, and a restore of the version before
 * brings it back. A group's own copy of the week is never touched.
 *
 * Start here and the Glossary, where this run has words and the source has
 * its own, are offered the same way (to the intake's lead as to an admin:
 * the lead saves both, as the course pages' save route admits them).
 * Neither keeps an earlier version, so a replace takes out the words it
 * replaces for good, which the dialog says; it is refused when the page
 * changed since the read (its mark, `guidePageMark`).
 *
 * KNOWN LIMITS. The run's other weeks and its groups' copies are read once,
 * before the weeks are written: an id typed into another week in that moment
 * is not seen. An id this run's weeks held only in an earlier version (their
 * histories) is not read (a replace gives a new id to any id people have work
 * on that the week does not hold, whatever the histories; a fill keeps an id
 * no week holds now). A group's own copy of an empty week made in that
 * moment is not seen either. What people have done on a week being replaced
 * is read just before its save, as the editor's Save reads it. Nobody is
 * emailed.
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

/**
 * A week marked Replace: its number; for the press, the mark of the week as
 * the dialog read it (`saveMarkOf`) and the mark of the question it was shown
 * (`confirmMarkOf`, null when it was shown none). A read sends the number
 * alone (both null), to be told what replacing it would do.
 */
export type ReplaceAsk = { weekNumber: number; mark: string | null; confirm: string | null };

/** A course page marked Replace, with the mark of the page as the dialog read it (`guidePageMark`). */
export type PageAsk = { page: CoursePage; mark: string };

export type StartFromBody = { source: SourceRef | null; replace: ReplaceAsk[]; pages: PageAsk[] };

/** A mark: sixteen hex characters, as every mark of a week or a page is. */
const MARK = /^[0-9a-f]{16}$/;

/** The most weeks or pages one body may name: more than any plan holds. */
const MAX_ASKS = 60;

const isWeekNumber = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 99;

/**
 * The weeks marked Replace. A read names them by number; the press names each
 * with its mark and the question's mark. Null for a list that is not one.
 */
function readReplaceAsks(value: unknown, press: boolean): ReplaceAsk[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_ASKS) return null;
  const out: ReplaceAsk[] = [];
  for (const entry of value) {
    if (!press) {
      if (!isWeekNumber(entry)) return null;
      out.push({ weekNumber: entry, mark: null, confirm: null });
      continue;
    }
    const ask = entry && typeof entry === "object" && !Array.isArray(entry) ? (entry as Record<string, unknown>) : null;
    const weekNumber = ask?.weekNumber;
    const mark = ask?.mark;
    const confirm = ask?.confirm ?? null;
    if (!isWeekNumber(weekNumber) || typeof mark !== "string" || !MARK.test(mark)) return null;
    if (confirm !== null && !(typeof confirm === "string" && MARK.test(confirm))) return null;
    out.push({ weekNumber, mark, confirm: typeof confirm === "string" ? confirm : null });
  }
  return new Set(out.map((ask) => ask.weekNumber)).size === out.length ? out : null;
}

/** The course pages marked Replace, each with its mark. Only the press sends them. Null for a list that is not one. */
function readPageAsks(value: unknown): PageAsk[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > RUN_GUIDE_FIELDS.length) return null;
  const out: PageAsk[] = [];
  for (const entry of value) {
    const ask = entry && typeof entry === "object" && !Array.isArray(entry) ? (entry as Record<string, unknown>) : null;
    const page: CoursePage | null = ask?.page === "startHere" ? "startHere" : ask?.page === "glossary" ? "glossary" : null;
    const mark = ask?.mark;
    if (page === null || typeof mark !== "string" || !MARK.test(mark)) return null;
    out.push({ page, mark });
  }
  return new Set(out.map((ask) => ask.page)).size === out.length ? out : null;
}

/**
 * The source asked for: none (the first offered, for a read), or a term or
 * saved set by its id; and what is marked Replace (`required` is the press,
 * which always names its source).
 */
export function readStartFromBody(text: string, required: boolean): ({ ok: true } & StartFromBody) | { ok: false; error: string } {
  if (text.trim() === "" && !required) return { ok: true, source: null, replace: [], pages: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: START_FROM_REFUSAL.body };
  }
  const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!body) return { ok: false, error: START_FROM_REFUSAL.body };
  const replace = readReplaceAsks(body.replace, required);
  const pages = required ? readPageAsks(body.pages) : [];
  if (replace === null || pages === null) return { ok: false, error: REPLACE_REFUSAL.body };
  const source = body.source;
  if (source === undefined || source === null) return required ? { ok: false, error: START_FROM_REFUSAL.body } : { ok: true, source: null, replace, pages };
  const ref = source && typeof source === "object" && !Array.isArray(source) ? (source as Record<string, unknown>) : null;
  const kind = ref?.kind === "term" ? "term" : ref?.kind === "saved" ? "saved" : null;
  const id = typeof ref?.id === "string" ? ref.id : "";
  if (kind === null || !isAddressableId(id)) return { ok: false, error: START_FROM_REFUSAL.body };
  return { ok: true, source: { kind, id }, replace, pages };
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
  /** This run's week pages as stored, by document id. A week with no page is not here. */
  weekDocs: Map<string, CourseWeekDoc>;
  /** Every id each week of this run holds now, its groups' own copies of it included, by the week's id. */
  idsByWeek: Map<string, Set<string>>;
  /** The names of the live groups that read their own copy of each week, by the week's id. */
  groupCopyNames: Map<string, string[]>;
  /** The course pages this caller may replace: those both this run and the source have words in. */
  replaceablePages: CoursePage[];
  /** This run's own two, as read. */
  runGuide: ReturnType<typeof runGuideFields>;
};

/**
 * The source a read starts on when none is chosen: the most recent term of
 * the course that starts before this one (the terms come newest start first),
 * else the first offered.
 */
export function defaultSource(sources: readonly StartFromSource[]): SourceRef | null {
  const first = sources.find((source) => source.kind === "term" && source.earlier) ?? sources[0];
  return first ? { kind: first.kind, id: first.id } : null;
}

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
  const source: SourceRef | null = asked ?? defaultSource(sources);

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
  const weekDocs = new Map<string, CourseWeekDoc>();
  const idsByWeek = new Map<string, Set<string>>();
  const groupCopyNames = new Map<string, string[]>();
  // Every id a week holds, by the week: its page's and every group's own copy of it.
  const holdIds = (weekId: string, week: CourseWeekDoc) => {
    const held = idsByWeek.get(weekId) ?? new Set<string>();
    for (const item of idsOfWeek(week)) {
      held.add(item);
      elsewhere.add(item);
    }
    idsByWeek.set(weekId, held);
  };
  for (const [id, data] of targetWeeks) {
    const week = normalizeCourseWeek(id, data);
    weekDocs.set(id, week);
    holdIds(id, week);
  }
  copies.forEach((list, at) => {
    const group = normalizeCourseGroup(groupSnap.docs[at].id, groupSnap.docs[at].data() ?? {});
    for (const doc of list.docs) {
      groupCopies.add(doc.id);
      holdIds(doc.id, normalizeCourseWeek(doc.id, doc.data() ?? {}));
      // A live group reads its copy: named on the week's row, which a replace on the course does not change.
      if (!group.archived) groupCopyNames.set(doc.id, [...(groupCopyNames.get(doc.id) ?? []), group.name.trim() || "Untitled group"]);
    }
  });

  const plan = source ? planStartFrom({ sourceWeeks, taught, targetWeeks, groupCopies }) : { fills: [], stays: [], older: [], pastPlan: [] };
  const runGuide = runGuideFields(raw);
  const guide = RUN_GUIDE_FIELDS.filter((field) => sourceGuide[field] !== undefined && runGuide[field] === undefined);
  // Where both have words: offered as keep or replace, to whoever the gate admits, as the course pages' save admits an admin and the intake's lead to both.
  const replaceablePages = RUN_GUIDE_FIELDS.filter((field) => sourceGuide[field] !== undefined && runGuide[field] !== undefined);
  return { runId, sources, source, sourceName, plan, guide, sourceGuide, elsewhere, weekDocs, idsByWeek, groupCopyNames, replaceablePages, runGuide };
}

// ---------------------------------------------------------------------------
// One week, as it would be stored
// ---------------------------------------------------------------------------

export type BuiltCopy = { ok: true; title: string; summary: string; blocks: WeekBlock[]; reminted: CopiedReMinted[] } | { ok: false; error: string };

/**
 * A source week's title and summary as a copy brings them: held to the
 * week's settings' limits, and a week with no title brings none (a save
 * never writes an empty title, so the week keeps whatever it has).
 */
function copiedSettings(week: CourseWeekDoc): { ok: true; title: string; summary: string } | { ok: false; error: string } {
  const summary = week.summary.trim();
  if (week.title.trim() !== "") return titleAndSummary({ title: week.title, summary: week.summary });
  if (summary.length > COURSE_FIELD_LIMITS.weekSummary) return { ok: false, error: SUMMARY_LONG };
  return { ok: true, title: "", summary };
}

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
  const settings = copiedSettings(fill.week);
  if (!settings.ok) return { ok: false, error: settings.error };
  const { title, summary } = settings;
  const before = isBlockWeek(fill.week) ? fill.week.blocks : null;
  const settled = settleCopiedIds(before ?? [], elsewhere, mint);
  const read = await weekToStore(db, runId, { sent: settled.blocks, stored: before, weekNumber: fill.weekNumber, title });
  if (!read.ok) return { ok: false, error: read.error };
  return { ok: true, title, summary, blocks: read.blocks, reminted: settled.reminted };
}

// ---------------------------------------------------------------------------
// One week, replaced
// ---------------------------------------------------------------------------

/** What a replace asks of the week: for the press, the mark of the week as read and the question's mark; for the read, neither. */
export type ReplaceCheck = { mark: string | null; confirm?: string | null };

export type BuiltReplace =
  | {
      ok: true;
      /** The source's title, or "" to leave the week's own (the source has none). */
      title: string;
      summary: string;
      blocks: WeekBlock[];
      reminted: CopiedReMinted[];
      /** The one question, worked out by the editor's Save's own function. */
      takeOut: TakeOut;
      /** The week as it stood when this was worked out: its blocks, and its mark, which the save checks again inside. */
      stored: WeekBlock[];
      opened: string;
      /** The ticks and answers on what it changed and kept, as the editor's Save counts them for its record. */
      counts: { ticks: number; answers: number };
      /** Written answers it turns between one box and labelled boxes, read again inside the save. */
      reshapedIds: string[];
    }
  | { ok: false; error: string };

/**
 * The question's ids, as the editor's Save's question reads them: an id used
 * by another week of the run is, for this week, one it does not hold.
 */
function asSaveRemints(reminted: readonly CopiedReMinted[]): ReMinted[] {
  return reminted.map((entry): ReMinted => ({ ...entry, why: entry.why === "otherWeek" ? "notHere" : entry.why }));
}

/**
 * The readings of the source week that this week holds under the same id as
 * a reading at another link, which anybody has ticked, rated or written a
 * note on (`held`, as the editor's Save counts them for its reading
 * question): each is a different reading, as the Save takes one it is told
 * is different, so it is given a new id and the reading it replaces is
 * listed in the one question. One nobody is on is kept as the same reading,
 * as the Save keeps it.
 */
function differentReadings(stored: readonly WeekBlock[], source: readonly WeekBlock[], held: HeldWork): Set<string> {
  const readings = new Map(
    allBlocks(stored)
      .filter((block): block is SourceBlock => block.type === "source")
      .map((block) => [block.id, block] as const),
  );
  const different = new Set<string>();
  for (const block of allBlocks(source)) {
    if (block.type !== "source") continue;
    const before = readings.get(block.id);
    if (before && linkChanged(before, { url: safeSourceUrl(block.url) ?? "" }) && (held.byId.get(block.id)?.size ?? 0) > 0) different.add(block.id);
  }
  return different;
}

/**
 * Every id people have work stored on, as the editor's Save's own read finds
 * it (`readSaveWork`): an item's or a block's id, and a pack's, a case's or a
 * box's inside its block. A replace gives a new id to each the week does not
 * hold now, as the Save gives one to every id the week does not hold
 * (`settleIds`), so work on a block an earlier save or replace took out never
 * shows on what the source brings under the same id.
 */
function idsWithWork(held: HeldWork): Set<string> {
  const ids = new Set<string>();
  for (const map of [held.byId, held.oneBox, held.taskLinks, held.taskAnswers, held.pairs]) for (const id of map.keys()) ids.add(id);
  for (const map of [held.packs, held.cases, held.boxes]) {
    for (const [outer, inner] of map) {
      ids.add(outer);
      for (const id of inner.keys()) ids.add(id);
    }
  }
  return ids;
}

/** The week marked Replace as stored now (a week with no page reads as the editor reads one, empty), and its mark. */
function weekAsStored(read: StartFromRead, stay: StayWeek): { week: CourseWeekDoc; exists: boolean; blocks: WeekBlock[]; mark: string } {
  const found = read.weekDocs.get(stay.weekId);
  const week = found ?? normalizeCourseWeek(stay.weekId, emptyWeekFields(stay.weekNumber));
  const blocks = isBlockWeek(week) ? week.blocks : [];
  return { week, exists: found !== undefined, blocks, mark: saveMarkOf({ title: week.title, summary: week.summary, blocks }) };
}

/**
 * THE SOURCE WEEK OVER THIS ONE, as the editor's Save would take it, every
 * refusal the Save makes made of this week alone, in the Save's own words:
 * somebody else has it open; it changed since the read (`check.mark`); it is
 * written the older way; the source week could not be stored as it is; a
 * sent answer's due rule would change; a written answer somebody wrote in
 * would change between one box and labelled boxes. Then the one question
 * (`takeOutOf`), and, for the press (`check.confirm` given), the Save's wait
 * for the yes (`waitsForYes`): a list that is not the one the yes was given
 * to refuses the week, with the list as it is now. `elsewhere` is every id
 * the run's other weeks hold. Writes nothing.
 */
export async function buildReplace(
  db: Firestore,
  actor: SessionUser,
  read: StartFromRead,
  stay: StayWeek,
  elsewhere: ReadonlySet<string>,
  now: Date,
  check: ReplaceCheck,
  mint?: (prefix: IdPrefix) => string,
): Promise<BuiltReplace> {
  const source = stay.source;
  if (!source || !isBlockWeek(source)) return { ok: false, error: REPLACE_REFUSAL.noSourceWeek };
  const other = heldByAnother(readHold(await weekLockRef(db, read.runId, stay.weekId).get()), actor.uid, now);
  if (other) return { ok: false, error: (await heldRefusal(db, other, stay.weekNumber)).error };
  const target = weekAsStored(read, stay);
  if (check.mark !== null && check.mark !== target.mark) return { ok: false, error: REPLACE_REFUSAL.changedNow };
  if (target.exists && !isBlockWeek(target.week) && holdsOlderContent(target.week)) return { ok: false, error: EDIT_REFUSAL.notBlocks };
  const stored = target.blocks;
  const storedOrNone = isBlockWeek(target.week) ? target.week.blocks : null;

  const settings = copiedSettings(source);
  if (!settings.ok) return { ok: false, error: settings.error };
  // What people have done on the week now (the Save's own read): which of its readings the source holds at another link with
  // people on them, which ids people have work on that the week no longer holds, and the Save's own refusals and question.
  const { work, held } = await readSaveWork(db, read.runId, stay.weekId, stored);
  const own = new Map(weekItems(stored).map((item) => [item.id, item.kind] as const));
  const worked = new Set([...idsWithWork(held)].filter((id) => !own.has(id)));
  const settled = settleCopiedIds(source.blocks, elsewhere, mint, own, { different: differentReadings(stored, source.blocks, held), worked });
  const title = settings.title || target.week.title.trim();
  const built = await weekToStore(db, read.runId, { sent: settled.blocks, stored: source.blocks, weekNumber: stay.weekNumber, title });
  if (!built.ok) return { ok: false, error: built.error };
  const next = built.blocks;
  if (changesNothing({ title: target.week.title, summary: target.week.summary, blocks: stored }, { title, summary: settings.summary, blocks: next })) {
    return { ok: false, error: REPLACE_REFUSAL.same };
  }

  const locked = dueLockedChanges(storedOrNone, next, work.sent);
  if (locked.length > 0) return { ok: false, error: EDIT_REFUSAL.dueAfterSent(locked[0].sent) };
  const reshaped = writtenAnswerReshaped(stored, next, held);
  if (reshaped) return { ok: false, error: SAVE_WORDS.answerReshaped(reshaped.people) };
  const takeOut = takeOutOf(stored, next, asSaveRemints(settled.reminted), held);
  if (check.confirm !== undefined && waitsForYes(takeOut, check.confirm)) {
    return { ok: false, error: REPLACE_REFUSAL.countChanged(takeOut.rows.map((row) => row.line)) };
  }
  let ticks = 0;
  let answers = 0;
  for (const block of blocksChanged(stored, next)) {
    const counted = blockCounts(block, work);
    ticks += counted.ticks;
    answers += counted.answers;
  }
  return {
    ok: true,
    title: settings.title,
    summary: settings.summary,
    blocks: next,
    reminted: settled.reminted,
    takeOut,
    stored,
    opened: target.mark,
    counts: { ticks, answers },
    reshapedIds: answersReshapedBy(stored, next),
  };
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

/** What replacing a week marked Replace would do, as the read answers it under the week's row. */
export type ReplacePreview =
  | {
      ok: true;
      /** Each block whose people's work it would stop showing, in the editor's Save's own line, with how many people (never who). */
      takesOut: { line: string; people: number }[];
      /** The people on each block, summed: what the record keeps as taken out. */
      total: number;
      /** The mark of exactly that list, which the press carries back as the yes. */
      confirm: string;
      /** The question in words, or null when replacing it stops showing nothing. */
      question: string | null;
    }
  | { ok: false; why: string };

/**
 * A week that stays, as its row draws it: what `StayAnswer` says, and this
 * term's own title, what is in it in the outline's words ("{n} sections",
 * "Nothing in it"; null for a week written the older way), the line naming
 * the live groups that read their own copy of it (null when none does),
 * whether participants can open it now (`weekOpensTo`), the mark of the week
 * as read (`saveMarkOf`, which the press sends back), and, for a week marked
 * Replace that the source has a week for, what replacing it would do.
 */
export type StayRow = StayAnswer & {
  title: string;
  contents: string | null;
  groupLine: string | null;
  open: boolean;
  mark: string;
  replace: ReplacePreview | null;
};

/** A course page offered as keep or replace, with the mark of this run's page as read. */
export type PageRow = { page: CoursePage; mark: string };

export type WhatWouldHappen = {
  term: string;
  sources: StartFromSource[];
  source: SourceRef | null;
  fills: number[];
  stays: StayRow[];
  older: number[];
  pastPlan: number[];
  /**
   * Empty weeks that will not be filled, each with why: one somebody else has
   * open (the lock's own sentence), or one whose source week the Save would
   * not store as it is (the Save's own sentence).
   */
  refused: { weekNumber: number; why: string }[];
  guide: GuideField[];
  /** Start here and the Glossary where this run has words and the source has its own: each may be kept or replaced. */
  pages: PageRow[];
};

/** A staying week as the read answers it. */
export function stayAnswer(week: StayWeek): StayAnswer {
  return {
    weekNumber: week.weekNumber,
    source: week.source ? { weekNumber: week.weekNumber, title: week.source.title } : null,
    why: STAY_REASON[week.reason],
  };
}

/** What a week holds, in the outline's own words: null for a week written the older way, which has no sections to count. */
function contentsOf(week: CourseWeekDoc | null): string | null {
  if (week && !isBlockWeek(week) && holdsOlderContent(week)) return null;
  const blocks = week && isBlockWeek(week) ? week.blocks : [];
  if (blocks.length === 0) return OUTLINE_WORDS.nothingInIt;
  const sections = partsOf(blocks).length;
  return sections > 0 ? OUTLINE_WORDS.sections(sections) : OUTLINE_WORDS.noSectionsYet;
}

/** A staying week as its row draws it. */
export function stayRow(read: StartFromRead, week: StayWeek, replace: ReplacePreview | null): StayRow {
  const page = read.weekDocs.get(week.weekId) ?? null;
  const names = read.groupCopyNames.get(week.weekId) ?? [];
  return {
    ...stayAnswer(week),
    title: page?.title.trim() ?? "",
    contents: contentsOf(page),
    groupLine: names.length > 0 ? REPLACE_WORDS.groupCopy(groupsInWords(names), names.length, week.weekNumber) : null,
    // Only a run an intake names reaches here (the gate), so the per-course rule.
    open: weekOpensTo(page, "participant", true),
    mark: weekAsStored(read, week).mark,
    replace,
  };
}

/** A replace worked out, as its row says it. */
function previewOf(weekNumber: number, built: BuiltReplace): ReplacePreview {
  if (!built.ok) return { ok: false, why: built.error };
  const rows = built.takeOut.rows;
  const lines = rows.map((row) => ({ line: row.line, people: row.people, whole: row.change === "removed" || row.change === "kind" || row.change === "reading" }));
  return {
    ok: true,
    takesOut: rows.map((row) => ({ line: row.line, people: row.people })),
    total: built.takeOut.total,
    confirm: built.takeOut.confirm,
    question: rows.length > 0 ? REPLACE_WORDS.question(weekNumber, lines) : null,
  };
}

/** One week the press writes, in week order: a week filled, or a week replaced. */
type Step = { kind: "fill"; fill: FillWeek } | { kind: "replace"; stay: StayWeek; ask: ReplaceAsk };

/** Every week the press writes, lowest first: each empty week, and each week marked Replace that stays with a source week. */
function stepsOf(read: StartFromRead, asks: readonly ReplaceAsk[]): Step[] {
  const byNumber = new Map(asks.map((ask) => [ask.weekNumber, ask] as const));
  const steps: Step[] = read.plan.fills.map((fill) => ({ kind: "fill" as const, fill }));
  for (const stay of read.plan.stays) {
    const ask = byNumber.get(stay.weekNumber);
    if (ask && stay.source) steps.push({ kind: "replace", stay, ask });
  }
  const numberOf = (step: Step) => (step.kind === "fill" ? step.fill.weekNumber : step.stay.weekNumber);
  return steps.sort((a, b) => numberOf(a) - numberOf(b));
}

/**
 * Every id the run's OTHER weeks hold, their groups' copies included, with
 * every id the press has written so far: what a week may not take. For an
 * empty week it is every id of the run (it holds none of its own).
 */
function elsewhereFor(read: StartFromRead, weekId: string, written: ReadonlySet<string>): Set<string> {
  const out = new Set(written);
  for (const [id, held] of read.idsByWeek) if (id !== weekId) for (const item of held) out.add(item);
  return out;
}

/**
 * The read, answered: every week asked of its lock and built as the fill
 * would build it, in order, so the weeks said to fill are the weeks a fill
 * can write: a week somebody else has open is said, with the lock's own
 * sentence, and not counted. Each week marked Replace (`asks`) is worked out
 * as the press would work it out, in the same order, with its question.
 * Writes nothing. (The fill meets the lock again inside each week's save.)
 */
export async function whatWouldHappen(
  db: Firestore,
  actor: SessionUser,
  termLabel: string,
  read: StartFromRead,
  now: Date,
  asks: readonly ReplaceAsk[] = [],
): Promise<WhatWouldHappen> {
  const written = new Set<string>();
  const fills: number[] = [];
  const refused: { weekNumber: number; why: string }[] = [];
  const previews = new Map<number, ReplacePreview>();
  for (const step of stepsOf(read, asks)) {
    if (step.kind === "replace") {
      const built = await buildReplace(db, actor, read, step.stay, elsewhereFor(read, step.stay.weekId, written), now, { mark: null });
      previews.set(step.stay.weekNumber, previewOf(step.stay.weekNumber, built));
      if (built.ok) for (const block of weekItems(built.blocks)) written.add(block.id);
      continue;
    }
    const fill = step.fill;
    const other = heldByAnother(readHold(await weekLockRef(db, read.runId, fill.weekId).get()), actor.uid, now);
    if (other) {
      refused.push({ weekNumber: fill.weekNumber, why: (await heldRefusal(db, other, fill.weekNumber)).error });
      continue;
    }
    const built = await buildCopy(db, read.runId, fill, elsewhereFor(read, fill.weekId, written));
    if (!built.ok) {
      refused.push({ weekNumber: fill.weekNumber, why: built.error });
      continue;
    }
    fills.push(fill.weekNumber);
    for (const block of weekItems(built.blocks)) written.add(block.id);
  }
  return {
    term: termLabel,
    sources: read.sources,
    source: read.source,
    fills,
    stays: read.plan.stays.map((week) => stayRow(read, week, previews.get(week.weekNumber) ?? null)),
    older: read.plan.older,
    pastPlan: read.plan.pastPlan,
    refused,
    // Start here and the Glossary come only with a week filled: with none to fill, neither is offered.
    guide: fills.length > 0 ? read.guide : [],
    pages: read.replaceablePages.map((page) => ({ page, mark: guidePageMark(read.runGuide[page] ?? null) })),
  };
}

export type Filled = {
  filled: number[];
  notFilled: { weekNumber: number; why: string }[];
  guide: GuideField[];
  /** Each id given a new one, by the week it went into. */
  reminted: (CopiedReMinted & { weekNumber: number })[];
  /** The weeks replaced, and each week marked Replace that was not, with why. */
  replaced: number[];
  notReplaced: { weekNumber: number; why: string }[];
  /** The course pages replaced, and each marked Replace that was not, with why. */
  pages: CoursePage[];
  pagesNotReplaced: { page: CoursePage; why: string }[];
};

function isAlreadyExists(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 6 || code === "already-exists" || code === "ALREADY_EXISTS";
}

/** What the press asks to replace: weeks and course pages, each with its marks. */
export type ReplaceAsks = { replace: readonly ReplaceAsk[]; pages: readonly PageAsk[] };

/**
 * THE FILL: each empty week, and each week marked Replace, lowest first, as
 * its own save; then Start here and the Glossary where the run still has
 * none, and those marked Replace. A week refused (its source could not be
 * stored as it is, somebody else holds it, it is not empty any more, it
 * changed since the read, the list its replacing would take out is not the
 * one the yes was given to) is said with why, and the rest are written.
 */
export async function fillFromSource(
  db: Firestore,
  actor: SessionUser,
  read: StartFromRead,
  now: Date,
  asks: ReplaceAsks = { replace: [], pages: [] },
): Promise<Filled> {
  const written = new Set<string>();
  const out: Filled = { filled: [], notFilled: [], guide: [], reminted: [], replaced: [], notReplaced: [], pages: [], pagesNotReplaced: [] };
  const line = (n: number) => (read.source?.kind === "saved" ? COPIED_LINE.fromSaved(read.sourceName, n) : COPIED_LINE.fromTerm(read.sourceName, n));
  const replacedLine = (n: number) =>
    read.source?.kind === "saved" ? REPLACED_LINE.fromSaved(read.sourceName, n) : REPLACED_LINE.fromTerm(read.sourceName, n);
  const steps = stepsOf(read, asks.replace);
  // A week marked Replace that is neither replaced nor filled by this press: it has no source week now.
  for (const ask of asks.replace) {
    const covered = steps.some((step) => (step.kind === "fill" ? step.fill.weekNumber : step.stay.weekNumber) === ask.weekNumber);
    if (!covered) out.notReplaced.push({ weekNumber: ask.weekNumber, why: REPLACE_REFUSAL.noSourceWeek });
  }
  for (const step of steps) {
    if (step.kind === "replace") {
      const { stay, ask } = step;
      const built = await buildReplace(db, actor, read, stay, elsewhereFor(read, stay.weekId, written), now, { mark: ask.mark, confirm: ask.confirm });
      if (!built.ok) {
        out.notReplaced.push({ weekNumber: stay.weekNumber, why: built.error });
        continue;
      }
      const reach = await readWeekReach(db, read.runId, stay.weekId);
      let result: Awaited<ReturnType<typeof saveWeekBlocks>>;
      try {
        result = await saveWeekBlocks(db, {
          runId: read.runId,
          weekId: stay.weekId,
          weekNumber: stay.weekNumber,
          uid: actor.uid,
          kind: "copied",
          now,
          reach: reach.saveReach,
          // As the editor's Save keeps them: the ticks and answers on what it changed and kept, and the people whose work it stopped showing.
          work: { ticks: built.counts.ticks, answers: built.counts.answers, takenOut: built.takeOut.total },
          // Words typed into a written answer after the question was worked out would be lost by a change of its shape: read again inside.
          check:
            built.reshapedIds.length === 0
              ? undefined
              : async (tx) => {
                  const inside = writtenAnswerReshaped(built.stored, built.blocks, await heldOnAnswersIn(tx, db, read.runId, stay.weekId, built.reshapedIds));
                  return inside ? { status: 409, body: { error: SAVE_WORDS.answerReshaped(inside.people) } } : null;
                },
          build: (inside) => {
            // The week as stored now is the week this was worked out on, or nothing is written.
            const asStored = { title: inside.doc?.title ?? "", summary: inside.doc?.summary ?? "", blocks: inside.blocks ?? [] };
            if (saveMarkOf(asStored) !== built.opened) return { ok: false, status: 409, body: { error: REPLACE_REFUSAL.changedNow } };
            if (inside.exists && inside.blocks === null && inside.doc && holdsOlderContent(inside.doc)) {
              return { ok: false, status: 400, body: { error: EDIT_REFUSAL.notBlocks } };
            }
            return { ok: true, blocks: built.blocks, title: built.title, weekSummary: built.summary, summary: replacedLine(stay.weekNumber) };
          },
        });
      } catch (err) {
        if (!isAlreadyExists(err)) throw err;
        out.notReplaced.push({ weekNumber: stay.weekNumber, why: REPLACE_REFUSAL.changedNow });
        continue;
      }
      if (!result.ok) {
        out.notReplaced.push({ weekNumber: stay.weekNumber, why: String(result.body.error) });
        continue;
      }
      if (!result.saved) continue;
      out.replaced.push(stay.weekNumber);
      for (const entry of built.reminted) out.reminted.push({ weekNumber: stay.weekNumber, ...entry });
      for (const item of weekItems(result.blocks)) written.add(item.id);
      continue;
    }
    const fill = step.fill;
    const built = await buildCopy(db, read.runId, fill, elsewhereFor(read, fill.weekId, written));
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
    for (const item of weekItems(result.blocks)) written.add(item.id);
  }

  // The course pages marked Replace: only those offered (both have words).
  const offered = new Set(read.replaceablePages);
  const wanted: PageAsk[] = [];
  for (const ask of asks.pages) {
    if (offered.has(ask.page)) wanted.push(ask);
    else out.pagesNotReplaced.push({ page: ask.page, why: REPLACE_REFUSAL.pageNotOffered });
  }
  // Start here and the Glossary: those the run has none of, only when a week was filled, and those marked Replace, read again with the write.
  const filling = out.filled.length > 0 ? read.guide : [];
  if (filling.length > 0 || wanted.length > 0) {
    const runRef = db.collection("courseRuns").doc(read.runId);
    const done = await db.runTransaction(async (tx) => {
      const snap = await tx.get(runRef);
      const data = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
      if (!data || data.destroying === true) {
        return { guide: [] as GuideField[], pages: [] as CoursePage[], refused: wanted.map((ask) => ({ page: ask.page, why: START_FROM_REFUSAL.runGone })) };
      }
      const has = runGuideFields(data);
      const fields = filling.filter((field) => read.sourceGuide[field] !== undefined && has[field] === undefined);
      // A page replaced is the page the dialog read: one changed since (its mark) stays as it is.
      const replacing = wanted.filter((ask) => read.sourceGuide[ask.page] !== undefined && guidePageMark(has[ask.page] ?? null) === ask.mark).map((ask) => ask.page);
      const refusedPages = wanted.filter((ask) => !replacing.includes(ask.page)).map((ask) => ({ page: ask.page, why: REPLACE_REFUSAL.changedNow }));
      const writing = [...fields, ...replacing];
      if (writing.length > 0) {
        tx.update(runRef, { ...Object.fromEntries(writing.map((field) => [field, read.sourceGuide[field]])), updatedAt: FieldValue.serverTimestamp() });
      }
      return { guide: fields, pages: replacing, refused: refusedPages };
    });
    out.guide = done.guide;
    out.pages = done.pages;
    out.pagesNotReplaced.push(...done.refused);
  }
  return out;
}
