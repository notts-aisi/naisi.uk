import "server-only";
import { FieldValue, type CollectionReference, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { NamingProgramme } from "@/lib/courses/programmeLead";
import type { GuideWeeksReader } from "./guide";
import { marksDiffer, markedPlan, stepsToCount, taughtWeeks, type WantedWeeks } from "./fromTimeline";
import { WEEK_HISTORY_SUBCOLLECTION, WEEK_LOCK_SUBCOLLECTION } from "@/lib/courses/weekEdit/paths";
import { weekDocId, type WeekPlanEntry } from "@/lib/firestore/courses";
import {
  applyStep,
  breakLabelOf,
  finalSources,
  matchedPlan,
  planHasDrifted,
  numbersOutOfOrder,
  planKeyOf,
  putBackChange,
  touchedAddresses,
  type PlanAction,
  type PlanChange,
  type StepProblem,
} from "./model";
import {
  EMPTY_ADDRESS,
  docHolds,
  judgeChange,
  judgeMarks,
  judgeMatch,
  judgePutBack,
  judgeRemoveLeft,
  lockIsLive,
  readDone,
  runOf,
  standingOf,
  standingRefusal,
  stillNames,
  storedPlan,
  type AddressHolds,
  type PlanFacts,
} from "./facts";
import {
  BREAK_LABEL_PROBLEM,
  CANNOT_MOVE,
  LEFT_REMOVED,
  MATCHED,
  MOVED,
  NOT_NAMED,
  NO_SUCH_ENTRY,
  PLAN_FULL,
  PLAN_STALE,
  RUN_GONE,
  breakAddedWords,
  breakRemovedWords,
  putBackDoneWords,
  weekAddedWords,
  weekRemovedWords,
} from "./words";

/**
 * ONE STEP OF A RUN'S WEEK PLAN, TAKEN IN ONE TRANSACTION
 * (`POST /api/courses/runs/[runId]/week-plan`, after its gate).
 *
 * Read in the transaction, so a change that lands first makes it run again:
 * the run, that the programme still names it, the run's weeks, what every
 * touched address holds under it (its saved versions and its edit lock),
 * everything the owner's rule asks (`readDone`) and the guide's week numbers
 * (handed in by the route, `./guide.ts`, so this module never reaches the
 * guide's store).
 * Then `judgeChange`, the judgement the page asked, and only then the writes:
 *
 *  - each touched address is given exactly what its new week's address held
 *    (`finalSources`): the week's document as stored, every field kept, with
 *    the week number it now carries, and every saved version under it with
 *    its own id; whatever the address held that does not belong there is
 *    deleted, and every edit lock under it is let go (a live one refuses the
 *    whole step first);
 *  - a removed week's address is emptied only when the judgement found it
 *    holding no more than its title and settings and no saved version;
 *  - a week left where it was whose stored number is not its number is given
 *    its number;
 *  - the run's plan, each week's `weekId` its own number's address.
 *
 * Matching a plan to its pages writes the plan alone. Removing a page left
 * after the plan's last week deletes that page and its lock, and nothing
 * else. Putting one back adds a week at the end, its page moved there with
 * everything under it when it sat further on.
 *
 * Nothing else is written, the facilitators' guide never, and nobody is
 * emailed.
 */

export type PlanAnswer = { ok: true; message: string } | { ok: false; status: 400 | 404 | 409; error: string };

class Refusal extends Error {
  constructor(
    message: string,
    public status: 400 | 404 | 409,
  ) {
    super(message);
  }
}

const PROBLEM: Record<StepProblem, [400 | 409, string]> = {
  "no-such-entry": [409, NO_SUCH_ENTRY],
  "no-such-week": [409, NO_SUCH_ENTRY],
  "cannot-move": [400, CANNOT_MOVE],
  full: [409, PLAN_FULL],
  label: [400, BREAK_LABEL_PROBLEM],
};

type Stored = { doc: Record<string, unknown> | undefined; history: Map<string, Record<string, unknown>>; locks: Map<string, Record<string, unknown>> };

function sizeOf(value: unknown): number {
  try {
    return JSON.stringify(value)?.length ?? 0;
  } catch {
    return 0;
  }
}

/**
 * The run's week documents, and what each address in `touched` holds under
 * them (its saved versions and its edit locks), read in the transaction: what
 * the judgement asks of an address, and what a step's writes move.
 */
async function readAddresses(
  tx: Transaction,
  weeks: CollectionReference,
  touched: readonly string[],
  now: Date,
): Promise<{ docs: Map<string, Record<string, unknown>>; stored: Map<string, Stored>; holds: (weekId: string) => AddressHolds }> {
  const weekSnap = await tx.get(weeks);
  const docs = new Map(weekSnap.docs.map((doc) => [doc.id, (doc.data() ?? {}) as Record<string, unknown>] as const));
  const stored = new Map<string, Stored>();
  await Promise.all(
    [...new Set(touched)].map(async (weekId) => {
      const [history, locks] = await Promise.all([
        tx.get(weeks.doc(weekId).collection(WEEK_HISTORY_SUBCOLLECTION)),
        tx.get(weeks.doc(weekId).collection(WEEK_LOCK_SUBCOLLECTION)),
      ]);
      stored.set(weekId, {
        doc: docs.get(weekId),
        history: new Map(history.docs.map((doc) => [doc.id, (doc.data() ?? {}) as Record<string, unknown>] as const)),
        locks: new Map(locks.docs.map((doc) => [doc.id, (doc.data() ?? {}) as Record<string, unknown>] as const)),
      });
    }),
  );
  const holds = (weekId: string): AddressHolds => {
    const at = stored.get(weekId);
    const doc = at?.doc ?? docs.get(weekId);
    if (!at) return { ...EMPTY_ADDRESS, ...docHolds(doc) };
    return {
      ...docHolds(doc),
      history: at.history.size,
      locks: at.locks.size,
      liveLock: [...at.locks.values()].some((lock) => lockIsLive(lock, now)),
      bytes: sizeOf(doc) + [...at.history.values()].reduce((sum, record) => sum + sizeOf(record), 0),
    };
  };
  return { docs, stored, holds };
}

export async function changeWeekPlan(
  db: Firestore,
  runId: string,
  naming: NamingProgramme,
  step: PlanAction,
  planKey: string,
  guideWeeksOf: GuideWeeksReader,
  now: Date = new Date(),
): Promise<PlanAnswer> {
  const runRef = db.collection("courseRuns").doc(runId);
  const weeks = runRef.collection("weeks");
  try {
    return await db.runTransaction(async (tx): Promise<PlanAnswer> => {
      const runSnap = await tx.get(runRef);
      const raw = runSnap.exists ? ((runSnap.data() ?? {}) as Record<string, unknown>) : undefined;
      const run = runOf(runId, raw);
      if (!run || !raw) throw new Refusal(RUN_GONE, 404);
      if (!(await stillNames(db, naming, runId, tx))) throw new Refusal(NOT_NAMED, 409);
      const standing = standingOf(raw, run);
      const closed = standingRefusal(standing);
      if (closed) throw new Refusal(closed, 409);

      const plan = storedPlan(raw);
      if (planKeyOf(plan) !== planKey) throw new Refusal(PLAN_STALE, 409);
      const taught = plan.filter((entry) => entry.kind === "week").length;

      // The change, worked out before anything else is read. A page put back
      // is Add a week with that page as the new week's own: taken as it
      // stands at the next address, or moved there from further on.
      let change: PlanChange | null = null;
      if (step.kind === "put-back") {
        const back = putBackChange(plan, step.weekId);
        if (!back.ok) throw new Refusal(PROBLEM[back.why][1], PROBLEM[back.why][0]);
        change = back.change;
      } else if (step.kind !== "match-pages" && step.kind !== "remove-left") {
        const applied = applyStep(plan, step);
        if (!applied.ok) {
          const [status, error] = PROBLEM[applied.why];
          throw new Refusal(error, status);
        }
        change = applied.change;
      }
      const touched =
        step.kind === "remove-left" ? [step.weekId] : step.kind === "put-back" ? [step.weekId, weekDocId(taught + 1)] : change ? touchedAddresses(change) : [];

      const { docs, stored, holds } = await readAddresses(tx, weeks, touched, now);

      const [{ done, anybodyOnRun, ownCalendars, told, decisionDayBegun }, guideWeeks] = await Promise.all([
        readDone(db, run, naming, tx),
        guideWeeksOf(run.courseId, tx),
      ]);
      const facts: PlanFacts = {
        standing: told ? "gone-out" : standing,
        drifted: planHasDrifted(plan),
        outOfOrder: numbersOutOfOrder(plan),
        decisionDayBegun,
        done,
        anybodyOnRun,
        guideWeeks,
        ownCalendars,
        holds,
      };
      const refusal =
        step.kind === "match-pages"
          ? judgeMatch(facts)
          : step.kind === "put-back"
            ? judgePutBack(facts, plan, step.weekId, change as PlanChange)
            : step.kind === "remove-left"
              ? judgeRemoveLeft(facts, plan, step.weekId)
              : judgeChange(facts, change as PlanChange);
      if (refusal) throw new Refusal(refusal, 409);

      // ---- The writes ----
      const ref = (weekId: string): DocumentReference => weeks.doc(weekId);
      if (step.kind === "match-pages") {
        // The plan's addresses rewritten to the pages people see: no page moves, nothing is deleted.
        tx.update(runRef, { weekPlan: matchedPlan(plan), updatedAt: FieldValue.serverTimestamp() });
        return { ok: true, message: MATCHED };
      }
      if (step.kind === "remove-left") {
        // Only a page with no more than its title and settings and no saved version (`judgeRemoveLeft`).
        tx.delete(ref(step.weekId));
        for (const id of stored.get(step.weekId)?.locks.keys() ?? []) tx.delete(ref(step.weekId).collection(WEEK_LOCK_SUBCOLLECTION).doc(id));
        return { ok: true, message: LEFT_REMOVED };
      }
      const made = change as PlanChange;
      for (const [weekId, final] of finalSources(made)) {
        const here = stored.get(weekId);
        const from = final.from ? stored.get(final.from) : undefined;
        const doc = from?.doc;
        if (doc) tx.set(ref(weekId), { ...doc, weekNumber: final.weekNumber });
        else if (here?.doc) tx.delete(ref(weekId));
        const history = from?.history ?? new Map<string, Record<string, unknown>>();
        for (const id of here?.history.keys() ?? []) {
          if (!history.has(id)) tx.delete(ref(weekId).collection(WEEK_HISTORY_SUBCOLLECTION).doc(id));
        }
        for (const [id, record] of history) tx.set(ref(weekId).collection(WEEK_HISTORY_SUBCOLLECTION).doc(id), record);
        for (const id of here?.locks.keys() ?? []) tx.delete(ref(weekId).collection(WEEK_LOCK_SUBCOLLECTION).doc(id));
      }
      // A week left where it was carries its own number.
      const moved = new Set(touchedAddresses(made));
      for (const week of made.weeks) {
        if (moved.has(week.target)) continue;
        const doc = docs.get(week.target);
        if (doc && doc.weekNumber !== week.weekNumber) tx.update(ref(week.target), { weekNumber: week.weekNumber });
      }
      tx.update(runRef, { weekPlan: made.plan, updatedAt: FieldValue.serverTimestamp() });

      if (step.kind === "put-back") return { ok: true, message: putBackDoneWords(taught + 1) };
      if (step.kind === "add-week") {
        const added = made.weeks[made.weeks.length - 1];
        return { ok: true, message: weekAddedWords(added.weekNumber, docs.has(added.target) && !moved.has(added.target)) };
      }
      if (step.kind === "add-break") return { ok: true, message: breakAddedWords(breakLabelOf(step.label), step.afterWeek) };
      if (step.kind === "move") return { ok: true, message: MOVED };
      if (made.removed) return { ok: true, message: weekRemovedWords(made.removed.weekNumber) };
      const gone = plan[step.index];
      return { ok: true, message: breakRemovedWords(gone && gone.kind === "break" ? gone.label : "The break") };
    });
  } catch (err) {
    if (err instanceof Refusal) return { ok: false, status: err.status, error: err.message };
    throw err;
  }
}

// ---------------------------------------------------------------------------
// The plan an intake's weeks make
// ---------------------------------------------------------------------------

/** What reading the plan an intake's weeks ask for comes to: a refusal, or the writes, made after the caller's other reads. */
export type WeeksFromTimeline = { ok: true; changed: boolean; apply: (tx: Transaction) => void } | { ok: false; status: 404 | 409; error: string };

/** The plan's taught weeks numbered up to `count`, as entries: the weeks a change of count leaves where they are. */
function keptWeeks(plan: readonly WeekPlanEntry[], count: number): WeekPlanEntry[] {
  return plan.filter((entry) => entry.kind === "week" && entry.weekNumber <= count);
}

/**
 * THE RUN'S PLAN, MADE FROM AN INTAKE'S WEEKS, inside the transaction of the
 * intake's own writer (`updateIntake`), which has read everything else it
 * decides from. Reads the run, that the intake still names it, every address
 * a removed week leaves, what the owner's rule asks (`readDone`) and the
 * guide's week numbers, then judges each step exactly as the Weeks tab
 * judges it (`judgeChange`), a week at a time (`stepsToCount`), and a change
 * of which weeks have a session as a reshaping step is judged
 * (`judgeMarks`). Answers the writes to make once the caller's reads are all
 * done: the removed weeks' addresses emptied as the Weeks tab empties them
 * (only one the judgement found holding no more than its title and settings),
 * and the run's plan.
 *
 * Nothing is written when the plan already is what the weeks ask. Nobody is
 * emailed.
 */
export async function readWeeksFromTimeline(
  tx: Transaction,
  db: Firestore,
  runId: string,
  naming: NamingProgramme,
  wanted: WantedWeeks,
  guideWeeksOf: GuideWeeksReader,
  now: Date = new Date(),
): Promise<WeeksFromTimeline> {
  const runRef = db.collection("courseRuns").doc(runId);
  const weeks = runRef.collection("weeks");
  const runSnap = await tx.get(runRef);
  const raw = runSnap.exists ? ((runSnap.data() ?? {}) as Record<string, unknown>) : undefined;
  const run = runOf(runId, raw);
  if (!run || !raw) return { ok: false, status: 404, error: RUN_GONE };
  if (!(await stillNames(db, naming, runId, tx))) return { ok: false, status: 409, error: NOT_NAMED };

  const plan = storedPlan(raw);
  const steps = stepsToCount(plan, wanted.count);
  // The only step that can fail here is a week added to a full plan.
  if (!steps.ok) return { ok: false, status: 409, error: PROBLEM[steps.why][1] };
  const final = markedPlan(steps.plan, wanted.noSessions);
  // A week that was in the plan before and stays in it, whose mark changes: a week added is marked as it is added.
  const kept = Math.min(taughtWeeks(plan), wanted.count);
  const remarked = marksDiffer(keptWeeks(plan, kept), keptWeeks(final, kept));
  if (steps.changes.length === 0 && !marksDiffer(plan, final)) {
    return { ok: true, changed: false, apply: () => {} };
  }

  const removed = steps.changes.flatMap((change) => (change.removed?.source ? [change.removed.source] : []));
  const { docs, stored, holds } = await readAddresses(tx, weeks, removed, now);
  const [{ done, anybodyOnRun, ownCalendars, told, decisionDayBegun }, guideWeeks] = await Promise.all([
    readDone(db, run, naming, tx),
    guideWeeksOf(run.courseId, tx),
  ]);
  const standing = standingOf(raw, run);
  const facts: PlanFacts = {
    standing: told ? "gone-out" : standing,
    drifted: planHasDrifted(plan),
    outOfOrder: numbersOutOfOrder(plan),
    decisionDayBegun,
    done,
    anybodyOnRun,
    guideWeeks,
    ownCalendars,
    holds,
  };
  for (const change of steps.changes) {
    const refusal = judgeChange(facts, change);
    if (refusal) return { ok: false, status: 409, error: refusal };
  }
  if (remarked) {
    const refusal = judgeMarks(facts);
    if (refusal) return { ok: false, status: 409, error: refusal };
  }

  return {
    ok: true,
    changed: true,
    apply: (write: Transaction) => {
      for (const address of removed) {
        // Judged above to hold no more than its title and settings, and no saved version.
        if (docs.has(address)) write.delete(weeks.doc(address));
        for (const id of stored.get(address)?.locks.keys() ?? []) write.delete(weeks.doc(address).collection(WEEK_LOCK_SUBCOLLECTION).doc(id));
      }
      write.update(runRef, { weekPlan: final, updatedAt: FieldValue.serverTimestamp() });
    },
  };
}
