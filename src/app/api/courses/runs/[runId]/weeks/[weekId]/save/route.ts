import { NextResponse } from "next/server";
import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { blockCounts, peopleOn, readWeekReach, readWeekWork } from "@/lib/courses/weekEdit/counts";
import { loadEditWeek, weekEditGate } from "@/lib/courses/weekEdit/gate";
import { itemKindsInHistory, listWeekSaves, newestOf } from "@/lib/courses/weekEdit/history";
import { heldByAnother, heldRefusal, holderNameOf, readHold, weekLockRef } from "@/lib/courses/weekEdit/lock";
import { weekFingerprint } from "@/lib/courses/weekEdit/model";
import { saveWeekBlocks } from "@/lib/courses/weekEdit/save";
import {
  MAX_SAVE_CHARS,
  blocksChanged,
  changesNothing,
  dueChangedAfterSent,
  parseSaveBody,
  readSentWeek,
  saveLine,
  settleIds,
  takeOutOf,
  titleAndSummary,
  waitsForYes,
  type TakeOut,
} from "@/lib/courses/weekEdit/saveWeek";
import { EDIT_REFUSAL, SAVE_WORDS } from "@/lib/courses/weekEdit/words";
import { isBlockWeek, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import { answersOnRemoved } from "@/lib/courses/weekPaste";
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
 * the paste gives one. What the Save is, and every rule it is held to, is
 * `src/lib/courses/weekEdit/saveWeek.ts`; this route reads what those rules
 * need and answers.
 *
 * WHO: an admin, or the lead of the programme or intake that names the run
 * while they stand as one (`weekEditGate`), after a view-as session and a
 * missing session are refused, decided before the body or anything of the
 * run is read. Everybody else meets the same 403.
 *
 * REFUSED, and nothing written:
 *  - while somebody else holds the week's lock (409, naming them, the lock's
 *    own sentence);
 *  - when the week is no longer the one the editor opened: its blocks'
 *    fingerprint is not the `mark` sent (409, saying who changed it and when,
 *    from the newest record of its history);
 *  - a week with a page not written as blocks that holds the older kind of
 *    content (400, the Change panel's sentence: paste it instead), which a
 *    Save would hide;
 *  - a title, a summary or blocks that cannot be stored as sent, a changed
 *    link that does not say which reading it is, facilitator material (400);
 *  - a written answer's due rule changed once anybody has sent it (409);
 *  - THE ONE QUESTION: anything somebody has answered taken out, or turned
 *    into another kind, without the total the question showed (409, with the
 *    list, the total and the sentence that asks). Worked out again at every
 *    Save from what is stored and what people have done, so a total that
 *    changed since the question asks again.
 *
 * NOTHING IS DELETED. A Save writes the week and its history's record and
 * nothing else: every tick, answer, pick and record on whatever it takes out
 * stays where it is stored, kept with the person, and a restore of the
 * version before the Save brings it all back.
 *
 * ANSWERS: whether it saved, the record's id and its one line, the week's
 * new mark, its title, summary and blocks as stored, every id given a new
 * one and why (`reminted`, by where it sat in the blocks sent), and whether
 * the week is live (the page may then offer to tell people, `/tell`, which
 * words this record as the whole week updated). A Save that changes nothing
 * writes nothing and says so. Nobody is emailed.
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
      takeOut: SAVE_WORDS.takeOut(takeOut.rows.length),
      keep: SAVE_WORDS.keep(takeOut.rows.length),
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
  const stored: WeekBlock[] = isBlockWeek(loaded.week) ? loaded.week.blocks : [];

  // Somebody else is editing it, or it is not the week the editor opened.
  const now = new Date();
  const other = heldByAnother(readHold(await weekLockRef(db, runId, weekId).get()), actor.uid, now);
  if (other) return NextResponse.json(await heldRefusal(db, other, loaded.weekNumber), { status: 409 });
  if (weekFingerprint(stored) !== body.mark) return changedRefusal(db, runId, weekId);

  // What the Save would store, its ids settled against the week and its history.
  const [history, work, reach] = await Promise.all([
    itemKindsInHistory(db, runId, weekId),
    readWeekWork(db, runId, weekId, stored),
    readWeekReach(db, runId, weekId),
  ]);
  const settled = settleIds(body.blocks, stored, history, body.readings);
  if (!settled.ok) return NextResponse.json({ error: settled.error }, { status: 400 });
  const read = readSentWeek(settled.blocks, stored, { weekNumber: loaded.weekNumber, title: settings.title });
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  const next = read.blocks;

  // A sent answer keeps the due rule it was sent against.
  const sentFor = (id: string) => work.sent.get(id)?.size ?? 0;
  const due = dueChangedAfterSent(stored, next, sentFor);
  if (due) return NextResponse.json({ error: EDIT_REFUSAL.dueAfterSent(due.sent) }, { status: 409 });

  // The one question, worked out again from what is stored and what people have done now.
  const takeOut = takeOutOf(stored, next, settled.reminted, (ids) => peopleOn(work, ids));
  if (waitsForYes(takeOut, body.confirmTakesOut)) {
    return asked(takeOut, body.confirmTakesOut === null ? (takeOut.question ?? "") : SAVE_WORDS.countChanged);
  }

  const before = { title: loaded.week.title, summary: loaded.week.summary, blocks: stored };
  const after = { title: settings.title, summary: settings.summary, blocks: next };
  if (changesNothing(before, after)) {
    return NextResponse.json({ saved: false, saveId: null, summary: SAVE_WORDS.nothing, mark: body.mark, reminted: [] });
  }

  // What the record keeps: the answers on what it took out, and the ticks and answers on what it
  // changed. The paste's count of the rows on what goes, and beside it what that count does not
  // read: the words in a written answer's box (kept on the answer's own row) and each pick, case
  // given and ready mark (kept in the packs' store), so a notice never says nothing went.
  const rowsTakenOut = await answersOnRemoved(db, runId, weekId, takeOut.items);
  const besideRows = takeOut.items.reduce(
    (sum, item) => sum + (item.kind === "answerBox" ? (work.answers.get(item.id)?.size ?? 0) : 0) + (work.holds.get(item.id)?.size ?? 0),
    0,
  );
  const takenOut = [...rowsTakenOut.values()].reduce((sum, n) => sum + n, 0) + besideRows;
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
      build: (inside) => {
        // The week as stored now is the week the Save was worked out on, or nothing is written.
        if (weekFingerprint(inside.blocks ?? []) !== body.mark) return { ok: false, status: 409, body: { error: SAVE_WORDS.changed, changed: true } };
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
  if (!result.saved) return NextResponse.json({ saved: false, saveId: null, summary: SAVE_WORDS.nothing, mark: body.mark, reminted: [] });
  return NextResponse.json({
    saved: true,
    saveId: result.saveId,
    summary: line,
    mark: weekFingerprint(result.blocks),
    title: settings.title,
    weekSummary: settings.summary,
    blocks: result.blocks,
    reminted: settled.reminted,
    remintedLine: settled.reminted.length > 0 ? SAVE_WORDS.reminted(settled.reminted.length) : null,
    live: loaded.week.published === true,
  });
}
