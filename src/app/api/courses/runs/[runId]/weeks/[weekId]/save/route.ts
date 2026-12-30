import { NextResponse } from "next/server";
import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { blockCounts, heldOnAnswersIn, readSaveWork, readWeekReach } from "@/lib/courses/weekEdit/counts";
import { loadEditWeek, weekEditGate } from "@/lib/courses/weekEdit/gate";
import { listWeekSaves, newestOf } from "@/lib/courses/weekEdit/history";
import { heldByAnother, heldRefusal, holderNameOf, readHold, weekLockRef } from "@/lib/courses/weekEdit/lock";
import { weekFingerprint } from "@/lib/courses/weekEdit/model";
import { saveWeekBlocks } from "@/lib/courses/weekEdit/save";
import {
  MAX_SAVE_CHARS,
  SAID_REMINTS,
  blocksChanged,
  changesNothing,
  parseSaveBody,
  readSentWeek,
  saveLine,
  saveMarkOf,
  settleIds,
  takeOutOf,
  titleAndSummary,
  waitsForYes,
  type SayWhich,
  type TakeOut,
} from "@/lib/courses/weekEdit/saveWeek";
import { answersReshapedBy, writtenAnswerReshaped } from "@/lib/courses/weekEdit/stillShown";
import { EDIT_REFUSAL, SAVE_WORDS } from "@/lib/courses/weekEdit/words";
import { isBlockWeek, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import { dueLockedChanges } from "@/lib/courses/weekBlocks/settle";
import { courseWordProblems } from "@/lib/courses/wordRuleOfRun";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import type { CourseWeekDoc } from "@/lib/firestore/courses";

/**
 * SAVING A WEEK FROM THE WEEK EDITOR, WHOLE, IN PLACE.
 *
 *   PUT ...  { mark, title, summary, blocks, confirmTakesOut?, readings? }:
 *            the week as the editor holds it, saved at once through the one
 *            save every change to a week goes through (`saveWeekBlocks`),
 *            with one record in the week's history, kind `editor`.
 *
 * Nothing is stored until Save, and nothing waits: the Save is live the
 * moment it lands, on any week of the run's plan, ready or not, open or not.
 * A week of the plan with no page yet gets its page from its first Save, as
 * the paste gives one. What it stores is settled as every save of a week's
 * blocks is (`settleWeekBlocks`): times in words follow the minutes set on
 * the blocks, and a written answer in a section with a Due takes it. What the
 * Save is, and every rule it is held to, is
 * `src/lib/courses/weekEdit/saveWeek.ts`, and what it would stop showing is
 * `stillShown.ts`; this route reads what those rules need and answers.
 *
 * WHO: an admin, or the lead of the programme or intake that names the run
 * while they stand as one (`weekEditGate`), after a view-as session and a
 * missing session are refused, decided before the body or anything of the
 * run is read. Everybody else meets the same 403.
 *
 * REFUSED, and nothing written:
 *  - while somebody else holds the week's lock (409, naming them, the lock's
 *    own sentence);
 *  - when the week is no longer the one the editor opened: its title, its
 *    summary and its blocks are not what the `mark` sent was made from
 *    (`saveMarkOf`; 409, saying who changed it and when, from the newest
 *    record of its history), checked here and again inside the save;
 *  - a week with a page not written as blocks that holds the older kind of
 *    content (400, the Change panel's sentence: paste it instead), which a
 *    Save would hide;
 *  - a title, a summary or blocks that cannot be stored as sent, facilitator
 *    material, an answer's own due changed where its section sets one, a This
 *    week brought onto a week with sections (400);
 *  - a reading whose link changed, sent without saying which reading it is,
 *    that anybody has ticked, rated or written a note on by now (409, the
 *    sentence and each such reading with how many people, never who, as
 *    `sayWhich`): the page asks which it is and sends the Save again with the
 *    answer. With nobody on it, the Save keeps it as the same reading;
 *  - what a written answer somebody has sent is due by changed, its own due
 *    or its section's, a move into a section with another Due included
 *    (`dueLockedChanges`, the one check every writer of a week asks), and a
 *    written answer somebody has written in changed between one box and
 *    labelled boxes (409), the second checked again inside the save, where
 *    a word typed meanwhile is seen;
 *  - THE ONE QUESTION: anything a person made in the week that would no
 *    longer be shown to them where it was, without the mark the question
 *    came with (409, with the list, the total, the mark and the sentence
 *    that asks: counts by block, never who). Worked out again at every Save
 *    from what is stored and what people have done, so a list that changed
 *    since the question asks again.
 *
 * A KNOWN LIMIT: what people have done (the question's counts, and who has
 * sent each answer) is read just before the save, as the paste and a restore
 * read theirs, so a tick, a word or a first send landing in that moment is not
 * counted; only the shape check reads again inside the save.
 *
 * NOTHING IS DELETED. A Save writes the week and its history's record and
 * nothing else: every tick, answer, pick, note and pair on whatever it stops
 * showing stays where it is stored, kept with the person, and a restore of
 * the version before the Save brings it all back into view.
 *
 * ANSWERS: whether it saved, the record's id and its one line, the week's
 * new mark, its title, summary and blocks as stored, every id given a new
 * one and why (`reminted`, by where it sat in the blocks sent), every time in
 * words the save wrote from minutes, in the paste's own words
 * (`timesWritten`: "Section 2 said …; what it holds adds up to …"), and whether
 * the week is live (the page may then offer to tell people, `/tell`, which
 * words this record as the whole week updated). A Save that changes nothing
 * writes nothing and says so, with any time in words it put back
 * (`timesWritten`: a section's time typed by hand that its minutes overrule).
 * Nobody is emailed.
 */

type Params = { params: Promise<{ runId: string; weekId: string }> };

function isAlreadyExists(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 6 || code === "already-exists" || code === "ALREADY_EXISTS";
}

/** A page not written as blocks that holds the older kind of content, which a Save of blocks would hide. */
function holdsOlderContent(week: CourseWeekDoc): boolean {
  return week.guideBlocks.length > 0 || week.materials.length > 0 || week.exercises.length > 0 || week.checklist.length > 0;
}

/** The question's answer: the sentence, the list and the total, for the page to ask with. */
function asked(takeOut: TakeOut, error: string) {
  return NextResponse.json(
    {
      error,
      question: takeOut.question,
      takesOut: takeOut.rows.map((row) => ({
        blockId: row.blockId,
        type: row.type,
        label: row.label,
        people: row.people,
        change: row.change,
        line: row.line,
      })),
      total: takeOut.total,
      confirm: takeOut.confirm,
      takeOut: SAVE_WORDS.takeOut(takeOut.rows.length),
      keep: SAVE_WORDS.keep(takeOut.rows.length),
    },
    { status: 409 },
  );
}

/** The reading's question, in the one question's shape: the sentence, each reading with how many people (never who), the total. */
function askedWhich(error: string, rows: readonly SayWhich[]) {
  return NextResponse.json(
    {
      error,
      question: error,
      sayWhich: rows.map((row) => ({ blockId: row.blockId, type: "source", label: row.label, people: row.people })),
      total: rows.reduce((sum, row) => sum + row.people, 0),
    },
    { status: 409 },
  );
}

/**
 * The refusal of a Save from a week that changed since it was opened: who
 * changed it and when, from the newest record of its history, when that
 * record is what the week holds now; plainly otherwise.
 */
async function changedRefusal(db: NonNullable<ReturnType<typeof getAdminDb>>, runId: string, weekId: string) {
  const [loaded, saves] = await Promise.all([loadEditWeek(db, runId, weekId), listWeekSaves(db, runId, weekId)]);
  const newest = newestOf(saves);
  const now = "status" in loaded ? null : weekFingerprint(isBlockWeek(loaded.week) ? loaded.week.blocks : []);
  if (newest && newest.byUid && newest.at && newest.fingerprint === now) {
    const name = await holderNameOf(db, newest.byUid);
    return NextResponse.json(
      { error: SAVE_WORDS.changedBy(name, londonClockLabel(newest.at), londonDayLabel(newest.at)), changed: { name, at: newest.at.toISOString() } },
      { status: 409 },
    );
  }
  return NextResponse.json({ error: SAVE_WORDS.changed, changed: null }, { status: 409 });
}

export async function PUT(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const { runId, weekId } = await ctx.params;
  const gated = await weekEditGate(db, actor, { runId, weekId });
  if (!gated.ok) return NextResponse.json({ error: gated.error }, { status: gated.status });

  // The body, before anything of the run is read.
  let text: string;
  try {
    text = await req.text();
  } catch {
    return NextResponse.json({ error: SAVE_WORDS.body }, { status: 400 });
  }
  if (text.length > MAX_SAVE_CHARS) return NextResponse.json({ error: SAVE_WORDS.tooBig(MAX_SAVE_CHARS) }, { status: 400 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: SAVE_WORDS.body }, { status: 400 });
  }
  const body = parseSaveBody(raw);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400 });
  const settings = titleAndSummary(body);
  if (!settings.ok) return NextResponse.json({ error: settings.error }, { status: 400 });

  // The run and the week.
  const loaded = await loadEditWeek(db, runId, weekId);
  if ("status" in loaded) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  if (loaded.exists && !isBlockWeek(loaded.week) && holdsOlderContent(loaded.week)) {
    return NextResponse.json({ error: EDIT_REFUSAL.notBlocks }, { status: 400 });
  }
  // The week's blocks as stored: null for a week with none, where everything the Save brings is its own setting.
  const storedOrNone: WeekBlock[] | null = isBlockWeek(loaded.week) ? loaded.week.blocks : null;
  const stored: WeekBlock[] = storedOrNone ?? [];

  // Somebody else is editing it, or it is not the week the editor opened.
  const now = new Date();
  const other = heldByAnother(readHold(await weekLockRef(db, runId, weekId).get()), actor.uid, now);
  if (other) return NextResponse.json(await heldRefusal(db, other, loaded.weekNumber), { status: 409 });
  const opened = { title: loaded.week.title, summary: loaded.week.summary, blocks: stored };
  if (saveMarkOf(opened) !== body.mark) return changedRefusal(db, runId, weekId);

  // What the Save would store, its ids settled against the week as stored.
  const [{ work, held }, reach] = await Promise.all([readSaveWork(db, runId, weekId, stored), readWeekReach(db, runId, weekId)]);
  // A reading whose link changed with no word on which it is: kept as the same when nobody has a tick, a rating or a note on it now, asked about when anybody has.
  const settled = settleIds(body.blocks, stored, body.readings, undefined, (id) => held.byId.get(id)?.size ?? 0);
  if (!settled.ok && settled.sayWhich) return askedWhich(settled.error, settled.sayWhich);
  if (!settled.ok) return NextResponse.json({ error: settled.error }, { status: 400 });
  // Read, then settled against the week as stored: the question, the due check and the mark are all worked out on what will be stored.
  const read = readSentWeek(settled.blocks, storedOrNone, { weekNumber: loaded.weekNumber, title: settings.title });
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  const next = read.blocks;
  // What this course may not set: on a course no intake names, a range with one end alone or a task's fewest.
  const notHere = await courseWordProblems(db, runId, next, storedOrNone);
  if (notHere.length > 0) return NextResponse.json({ error: notHere[0] }, { status: 400 });

  // A sent answer keeps the rule it was sent against, whether a section's Due or its own sets it: the one check every writer of a week asks.
  const locked = dueLockedChanges(storedOrNone, next, work.sent);
  if (locked.length > 0) return NextResponse.json({ error: EDIT_REFUSAL.dueAfterSent(locked[0].sent) }, { status: 409 });
  // And words keep the shape they were written in.
  const reshaped = writtenAnswerReshaped(stored, next, held);
  if (reshaped) return NextResponse.json({ error: SAVE_WORDS.answerReshaped(reshaped.people) }, { status: 409 });
  const reshapedIds = answersReshapedBy(stored, next);

  // The one question, worked out again from what is stored and what people have done now.
  const takeOut = takeOutOf(stored, next, settled.reminted, held);
  if (waitsForYes(takeOut, body.confirmTakesOut)) {
    return asked(takeOut, body.confirmTakesOut === null ? (takeOut.question ?? "") : SAVE_WORDS.countChanged);
  }

  const before = opened;
  const after = { title: settings.title, summary: settings.summary, blocks: next };
  // Nothing to store; any time in words the editor typed that settling put back is still said, so the typing is not lost unseen.
  if (changesNothing(before, after)) {
    return NextResponse.json({ saved: false, saveId: null, summary: SAVE_WORDS.nothing, mark: body.mark, reminted: [], timesWritten: read.timesWritten });
  }

  // What the record keeps: the people whose work it stopped showing, block by block, as the
  // question counted them, and the ticks and answers on what it changed and kept.
  const takenOut = takeOut.total;
  let ticks = 0;
  let answers = 0;
  for (const block of blocksChanged(stored, next)) {
    const counts = blockCounts(block, work);
    ticks += counts.ticks;
    answers += counts.answers;
  }
  const line = saveLine(before, after, takenOut);

  let result;
  try {
    result = await saveWeekBlocks(db, {
      runId,
      weekId,
      weekNumber: loaded.weekNumber,
      uid: actor.uid,
      kind: "editor",
      now,
      reach: reach.saveReach,
      work: { ticks, answers, takenOut },
      // Words typed into a written answer after the question was worked out would be lost by a change
      // of its shape: read again inside the transaction, and refused there (a query per such answer).
      check:
        reshapedIds.length === 0
          ? undefined
          : async (tx) => {
              const inside = writtenAnswerReshaped(stored, next, await heldOnAnswersIn(tx, db, runId, weekId, reshapedIds));
              return inside ? { status: 409, body: { error: SAVE_WORDS.answerReshaped(inside.people) } } : null;
            },
      build: (inside) => {
        // The week as stored now (its title, its summary and its blocks) is the week the Save was worked out on, or nothing is written.
        const asStored = { title: inside.doc?.title ?? "", summary: inside.doc?.summary ?? "", blocks: inside.blocks ?? [] };
        if (saveMarkOf(asStored) !== body.mark) return { ok: false, status: 409, body: { error: SAVE_WORDS.changed, changed: true } };
        if (inside.exists && inside.blocks === null && inside.doc && holdsOlderContent(inside.doc)) {
          return { ok: false, status: 400, body: { error: EDIT_REFUSAL.notBlocks } };
        }
        return { ok: true, blocks: next, title: settings.title, weekSummary: settings.summary, summary: line };
      },
    });
  } catch (err) {
    if (!isAlreadyExists(err)) throw err;
    return changedRefusal(db, runId, weekId);
  }
  if (!result.ok) {
    if (result.body.changed === true) return changedRefusal(db, runId, weekId);
    return NextResponse.json(result.body, { status: result.status });
  }
  if (!result.saved) return NextResponse.json({ saved: false, saveId: null, summary: SAVE_WORDS.nothing, mark: body.mark, reminted: [], timesWritten: read.timesWritten });
  const said = settled.reminted.filter((entry) => SAID_REMINTS.includes(entry.why)).length;
  return NextResponse.json({
    saved: true,
    saveId: result.saveId,
    summary: line,
    mark: saveMarkOf({ title: result.title, summary: settings.summary, blocks: result.blocks }),
    title: result.title,
    weekSummary: settings.summary,
    blocks: result.blocks,
    reminted: settled.reminted,
    remintedLine: said > 0 ? SAVE_WORDS.reminted(said) : null,
    timesWritten: read.timesWritten,
    live: loaded.week.published === true,
  });
}
