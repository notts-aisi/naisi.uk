import { NextResponse } from "next/server";
import type { Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { programmeLedBy } from "@/lib/courses/programmeLead";
import { weekToMarkdown } from "@/lib/courses/weekBlocks/markdownWrite";
import { isBlockWeek, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import { dueLockedChanges } from "@/lib/courses/weekBlocks/settle";
import { compareWeeks, comparisonLine, kindsIn } from "@/lib/courses/weekEdit/compare";
import { readSentAnswers, readWeekReach, readWeekWork, weekCounts } from "@/lib/courses/weekEdit/counts";
import { weekFingerprint } from "@/lib/courses/weekEdit/model";
import { saveWeekBlocks } from "@/lib/courses/weekEdit/save";
import { courseWordProblems } from "@/lib/courses/wordRuleOfRun";
import { EDIT_REFUSAL, HISTORY_WORDS } from "@/lib/courses/weekEdit/words";
import {
  answersOnRemovedItems,
  answersTakenOut,
  holdersFor,
  pasteAnswer,
  pasteBodyOf,
  readPasteAgainst,
  unconfirmedAnswers,
  type PasteBody,
} from "@/lib/courses/weekPaste";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { emptyWeekFields, normalizeCourse, normalizeCourseRun, normalizeCourseWeek, type CourseWeekDoc } from "@/lib/firestore/courses";

/**
 * LOADING A WEEK AS BLOCKS: the run's week
 * editor sends the week's Markdown here.
 *
 *   GET  ...  "Copy as Markdown": the stored block week, ids written in.
 *   POST ...  "Read it": what the Markdown holds, what to check, what stops a
 *             save (a sent answer's due rule changed among them), and the
 *             answers on whatever the paste would take out. Writes nothing.
 *   PUT  ...  "Save": the same read, then the blocks and the title written.
 *
 * WHY A ROUTE AND NOT THE EDITOR'S OWN WRITES. The rest of the week editor
 * writes client-direct, but a paste cannot: whether it may take an item out
 * depends on the answers people have given to it, which live in other
 * people's rows (ticks, written answers, reflections, facilitators' notes)
 * that no browser may read; and blocks are nested lists a rule cannot walk, so
 * only the server can hold them to `weekBlocksProblems`. The rules keep every
 * browser write off `blocks`, so this is the only way in.
 *
 * WHO. Admins, and the lead of the programme that names the run, while they
 * stand as one (`programmeLedBy`, the lead's half of the gate every run route
 * a lead passes asks): the run's week editor sends here for an admin, the
 * programme's Weeks tab for its lead and admins. The
 * gate is decided before anything of the run is read (only the forms, for
 * whether the caller leads the programme that names it); every other caller
 * meets the same 403. Everything below is asked of the lead exactly as of an
 * admin. A group's own copy of a week has its own route
 * (`/api/courses/groups/[groupId]/weeks/[weekId]/blocks`).
 *
 * WHAT SAVE CHECKS. The paste is read again against the week as stored at
 * that moment, so what is saved is what was read, with its ids settled. A
 * paste with a problem is refused (400). A paste that takes out items with
 * answers is refused (409) until the body confirms the count it was shown,
 * so a count that has grown since "Read it" asks again.
 *
 * WHO CHOOSES. The check lists each Choose one and Cases block with who
 * chooses and why (`whoChooses`), and the author may change it: the change
 * is sent with Read it and again with Save, applied to the paste as it is
 * read (`src/lib/courses/weekBlocks/whoChooses.ts`), after the gate like the
 * rest of the body. Where the change reaches a block people already hold a
 * pack in, the check counts them (`packHolders`), everybody on the
 * programme, which it says. Who has picked never stops a change: a Choose
 * one turned from picked to given out keeps every pick as the pack given,
 * somebody who facilitates a group included, so a save reads no holders,
 * and counts them only to answer a refused save with the check.
 *
 * THE CHECK SAYS WHAT CHANGES. "Read it" also answers what the pasted week
 * holds by kind (`kinds`) and how it differs from the live week, block by
 * block (`comparison`, `comparisonLine`: "Changed: 1 · Removed: 1, 2 answers
 * kept with the people who wrote them"), through the history's own compare
 * (`src/lib/courses/weekEdit/compare.ts`), so the page shows what a save would
 * do before anything is replaced.
 *
 * THE SAVE IS ONE TRANSACTION, AND IN THE WEEK'S HISTORY. Save goes through
 * the one save every change to a week's blocks goes through
 * (`saveWeekBlocks`): refused while somebody else holds the week's edit lock
 * (409, naming them), refused when the week changed after the paste was read
 * (409, read it again), refused when it would change what a written answer
 * somebody has sent is due by, its own due or its section's
 * (`dueLockedChanges`, 409), and recorded as a save in the week's history with
 * the week as it found it kept first, so a paste can be compared and undone
 * by a restore.
 *
 * A WEEK WITH NO PAGE YET (Zach, 26 October 2026). A week of the run's plan
 * that nobody has opened in the run's week editor is read as an empty one,
 * and its first save makes its page: the same document the week editor makes
 * (`emptyWeekFields`, unpublished), with the blocks and the title in it, so
 * the lead needs nobody else to start a week. `create` refuses if the page
 * was made since the read (409, read it again). A week that is not in the
 * plan and has no page is not a week of the run (404).
 */

type Params = { params: Promise<{ runId: string; weekId: string }> };

/** The week document id the plan uses: "w01" to "w60". */
const WEEK_ID = /^w\d\d$/;

function badRequest(error: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status: 400 });
}

type Actor = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/**
 * The gate and the address, before any document of the run is read. Each
 * handler has refused a missing session first. An admin, or the lead of the
 * programme that names the run, asked of the forms alone.
 */
async function gate(db: Firestore, actor: Actor, params: Params["params"]): Promise<{ runId: string; weekId: string; uid: string } | NextResponse> {
  const { runId, weekId } = await params;
  if (actor.role !== "admin" && (!isAddressableId(runId) || (await programmeLedBy(db, actor, runId)) === null)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!isAddressableId(runId)) return badRequest("That isn’t a run.");
  if (!WEEK_ID.test(weekId)) return badRequest("That isn’t a week of the run: weeks are w01 to w60.");
  return { runId, weekId, uid: actor.uid };
}

/** The Markdown in a request's body, or a 400 that says what is wrong with it. */
async function markdownOf(req: Request): Promise<PasteBody | NextResponse> {
  const sent = await pasteBodyOf(req);
  return "error" in sent ? badRequest(sent.error) : sent;
}

/** `exists` is false for a week of the plan with no page yet, read as an empty one. */
type Loaded = { week: CourseWeekDoc; weekNumber: number; dayBeforeTime: string | null; exists: boolean };

/** The run, its course's day-before time and the week, or a 404 that says which is missing. */
async function load(db: Firestore, runId: string, weekId: string): Promise<Loaded | NextResponse> {
  const runSnap = await db.collection("courseRuns").doc(runId).get();
  // A run being destroyed is no run to load: a save would put a week's history back behind the cascade.
  if (!runSnap.exists || runSnap.data()?.destroying === true) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const slot = run.weekPlan.find((entry) => entry.kind === "week" && entry.weekId === weekId);
  const planned = slot && slot.kind === "week" ? slot.weekNumber : null;
  const weekSnap = await db.collection("courseRuns").doc(runId).collection("weeks").doc(weekId).get();
  let week: CourseWeekDoc;
  if (weekSnap.exists) week = normalizeCourseWeek(weekSnap.id, weekSnap.data() ?? {});
  else if (planned !== null) week = normalizeCourseWeek(weekId, emptyWeekFields(planned));
  else return NextResponse.json({ error: "That week isn’t in this run’s week plan." }, { status: 404 });
  const courseSnap = run.courseId ? await db.collection("courses").doc(run.courseId).get() : null;
  const course = courseSnap?.exists ? normalizeCourse(courseSnap.id, courseSnap.data() ?? {}) : null;
  return { week, weekNumber: planned ?? week.weekNumber, dayBeforeTime: course?.dayBeforeDueTime ?? null, exists: weekSnap.exists };
}

function isAlreadyExists(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 6 || code === "already-exists" || code === "ALREADY_EXISTS";
}

/**
 * The paste, read against the week as stored, with the author's changes to
 * who chooses; with what this course may not set among its problems (a range
 * with one end alone, a task's fewest, on a course no intake names:
 * `courseWordProblems`), so the check says it before Save and Save refuses it.
 */
async function readAgainst(db: Firestore, runId: string, sent: PasteBody, loaded: Loaded) {
  const read = readPasteAgainst(sent, { blocks: loaded.week.blocks ?? null, weekNumber: loaded.weekNumber, dayBeforeTime: loaded.dayBeforeTime });
  read.problems.push(...(await courseWordProblems(db, runId, read.blocks, loaded.week.blocks ?? null)));
  return read;
}

export async function GET(_req: Request, ctx: Params) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const gated = await gate(db, actor, ctx.params);
  if (gated instanceof NextResponse) return gated;
  const loaded = await load(db, gated.runId, gated.weekId);
  if (loaded instanceof NextResponse) return loaded;
  if (!isBlockWeek(loaded.week)) {
    return NextResponse.json({ error: "This week isn’t written as blocks yet, so there is nothing to copy." }, { status: 404 });
  }
  const markdown = weekToMarkdown(
    { weekNumber: loaded.weekNumber, title: loaded.week.title, blocks: loaded.week.blocks },
    { dayBeforeTime: loaded.dayBeforeTime },
  );
  return NextResponse.json({ markdown });
}

export async function POST(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const gated = await gate(db, actor, ctx.params);
  if (gated instanceof NextResponse) return gated;
  const sent = await markdownOf(req);
  if (sent instanceof NextResponse) return sent;
  const loaded = await load(db, gated.runId, gated.weekId);
  if (loaded instanceof NextResponse) return loaded;
  const read = await readAgainst(db, gated.runId, sent, loaded);
  // Who holds a pack is counted among every row of the run, as the answers are.
  const [counts, holders, sentBy] = await Promise.all([
    answersTakenOut(db, gated.runId, gated.weekId, read.removed, read.blocks),
    holdersFor(db, gated.runId, read, null),
    readSentAnswers(db, gated.runId, gated.weekId),
  ]);
  const answer = pasteAnswer(read, counts, loaded.dayBeforeTime, holders, true);
  // What Save would refuse for a sent answer's rule, said before the press.
  const locked = dueLockedChanges(loaded.week.blocks ?? null, read.blocks, sentBy);
  if (locked.length > 0) answer.problems.push(EDIT_REFUSAL.dueAfterSent(locked[0].sent));
  // What it holds by kind, and what it changes in the live week, block by block.
  const compared = compareWeeks(
    { title: loaded.week.title, blocks: loaded.week.blocks ?? [] },
    { title: read.title || loaded.week.title, blocks: read.blocks },
  );
  // A block the paste adds has no id until it is saved (each read mints one
  // afresh), so an added row names none.
  const comparison = { ...compared, rows: compared.rows.map((row) => (row.state === "added" ? { ...row, blockId: "" } : row)) };
  return NextResponse.json({
    ...answer,
    kinds: kindsIn(read.blocks),
    comparison,
    // The line's "kept with the people who wrote them" counts the answers on what it removes, nothing else.
    comparisonLine: comparisonLine(comparison, answersOnRemovedItems(read.removed, counts)),
  });
}

/** The stored blocks a paste was read against, as one mark: a week with no blocks reads as none. */
function blocksMark(blocks: readonly WeekBlock[] | null | undefined): string {
  return blocks ? weekFingerprint(blocks) : "none";
}

export async function PUT(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const gated = await gate(db, actor, ctx.params);
  if (gated instanceof NextResponse) return gated;
  const sent = await markdownOf(req);
  if (sent instanceof NextResponse) return sent;
  const loaded = await load(db, gated.runId, gated.weekId);
  if (loaded instanceof NextResponse) return loaded;
  const read = await readAgainst(db, gated.runId, sent, loaded);
  // The save is decided by the paste and the answers it takes out alone; a
  // refusal, which the page shows as its check, counts who holds a pack too.
  const counts = await answersTakenOut(db, gated.runId, gated.weekId, read.removed, read.blocks);
  let answer = pasteAnswer(read, counts, loaded.dayBeforeTime, new Map(), true);
  const unconfirmed = unconfirmedAnswers(answer, sent.confirmAnswers);
  if (read.problems.length > 0 || unconfirmed) {
    answer = pasteAnswer(read, counts, loaded.dayBeforeTime, await holdersFor(db, gated.runId, read, null), true);
  }
  // What the paste itself holds stops it first: another week, facilitator material, a broken block.
  if (read.problems.length > 0) return badRequest(read.problems[0], answer);
  if (unconfirmed) return NextResponse.json({ error: unconfirmed, ...answer }, { status: 409 });
  // What the paste keeps of people's work, counted before the save, and who it reaches.
  const [work, reach] = await Promise.all([
    readWeekWork(db, gated.runId, gated.weekId, read.blocks),
    readWeekReach(db, gated.runId, gated.weekId),
  ]);
  const kept = weekCounts(read.blocks, work);
  const readAgainstMark = blocksMark(loaded.exists ? loaded.week.blocks : null);
  const CHANGED = "This week has just changed. Read it again, then save.";
  let result;
  try {
    result = await saveWeekBlocks(db, {
      runId: gated.runId,
      weekId: gated.weekId,
      weekNumber: loaded.weekNumber,
      uid: gated.uid,
      kind: "paste",
      now: new Date(),
      reach: reach.saveReach,
      // What people wrote where a written answer no longer asks is asked about, never counted here: the notice says what it said.
      work: { ticks: kept.ticks, answers: kept.answers, takenOut: answersOnRemovedItems(read.removed, counts) },
      build: (stored) => {
        // What is saved is what was read: a week made, or changed, since is read again.
        if (stored.exists !== loaded.exists || blocksMark(stored.blocks) !== readAgainstMark) {
          return { ok: false, status: 409, body: { error: CHANGED } };
        }
        // A sent answer keeps the rule it was sent against, whether a section's Due or its own sets it.
        const locked = dueLockedChanges(stored.blocks, read.blocks, work.sent);
        if (locked.length > 0) return { ok: false, status: 409, body: { error: EDIT_REFUSAL.dueAfterSent(locked[0].sent) } };
        // The week's first save makes its page, unpublished, as the week editor would.
        return {
          ok: true,
          blocks: read.blocks,
          ...(read.title ? { title: read.title } : {}),
          summary: HISTORY_WORDS.pasted(read.blocks.length),
        };
      },
    });
  } catch (err) {
    if (!isAlreadyExists(err)) throw err;
    return NextResponse.json({ error: CHANGED }, { status: 409 });
  }
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({
    saved: true,
    saveId: result.saved ? result.saveId : null,
    blockCount: read.blocks.length,
    kept: read.kept,
    minted: read.minted,
    removed: read.removed.length,
    answers: answer.answers,
  });
}
