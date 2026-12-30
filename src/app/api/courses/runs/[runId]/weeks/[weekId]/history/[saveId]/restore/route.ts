import { NextResponse } from "next/server";
import { readWeekReach, readWeekWork, weekCounts } from "@/lib/courses/weekEdit/counts";
import { whenWords } from "@/lib/courses/weekEdit/editor";
import { loadEditWeek, weekEditGate } from "@/lib/courses/weekEdit/gate";
import { isSaveId, readWeekSaveById } from "@/lib/courses/weekEdit/history";
import { weekFingerprint } from "@/lib/courses/weekEdit/model";
import { answersOn, itemsARestoreTakesOut } from "@/lib/courses/weekEdit/restore";
import { saveWeekBlocks } from "@/lib/courses/weekEdit/save";
import { saveMarkOf } from "@/lib/courses/weekEdit/saveWeek";
import { answersOnRemovedItems } from "@/lib/courses/weekPaste";
import { EDIT_REFUSAL, HISTORY_WORDS, RESTORE_WORDS } from "@/lib/courses/weekEdit/words";
import { isBlockWeek, weekBlocksProblems } from "@/lib/courses/weekBlocks/model";
import { dueLockedChanges } from "@/lib/courses/weekBlocks/settle";
import { courseWordProblems } from "@/lib/courses/wordRuleOfRun";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * BRINGING A VERSION OF A WEEK BACK, AS A NEW SAVE.
 *
 *   POST ...  { base, confirmAnswers? }: the chosen save's blocks (and title,
 *             and the week's one-line summary when the save kept one: a
 *             Save from the week editor does, and a save made before that
 *             or of another kind does not, which leaves the summary as it
 *             is) written back as the week, through the same transaction as an
 *             edit or a paste (`saveWeekBlocks`): refused while somebody else
 *             holds the week's lock, and recorded in the history as a restore
 *             of that version. Nothing earlier is overwritten: the history
 *             only grows.
 *
 * IDS AS THEY WERE. The version's blocks carry the ids they had, so ticks
 * and answers on anything it brings back are with their blocks again, and
 * anything removed since comes back with its answers. What it takes out
 * (whatever was added since) keeps its answers with the people who wrote
 * them; a restore that takes out answered items is refused (409, with the
 * count) until the body confirms that count, as a paste is.
 *
 * `base` is the mark of the week as the page looked at it: its title, its
 * one-line summary and its blocks (`saveMarkOf`, the week editor's own mark;
 * `history/[saveId]` hands it over as `restore.base`). A week whose blocks,
 * title or summary changed since is refused (409), checked before the save
 * and again inside it, so a restore never lands on a week nobody looked at,
 * nor writes a title or summary over one somebody changed meanwhile.
 *
 * A SENT ANSWER KEEPS ITS RULE. A version that would change what a written
 * answer somebody has sent is due by, its own due or its section's, is
 * refused (409), as a paste or an edit is (`dueLockedChanges`).
 *
 * WHO: an admin or the lead of the programme that names the run
 * (`weekEditGate`); a view-as session is refused first.
 */

type Params = { params: Promise<{ runId: string; weekId: string; saveId: string }> };

export async function POST(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const { runId, weekId, saveId } = await ctx.params;
  const gated = await weekEditGate(db, actor, { runId, weekId });
  if (!gated.ok) return NextResponse.json({ error: gated.error }, { status: gated.status });
  if (!isSaveId(saveId)) return NextResponse.json({ error: "That isn’t a save of this week." }, { status: 400 });

  let body: { base?: unknown; confirmAnswers?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: RESTORE_WORDS.body }, { status: 400 });
  }
  if (typeof body?.base !== "string" || !/^[0-9a-f]{16}$/.test(body.base)) {
    return NextResponse.json({ error: RESTORE_WORDS.base }, { status: 400 });
  }
  const base = body.base;
  const confirm = body.confirmAnswers;
  if (confirm !== undefined && confirm !== null && !(typeof confirm === "number" && Number.isInteger(confirm) && confirm >= 0)) {
    return NextResponse.json({ error: RESTORE_WORDS.confirm }, { status: 400 });
  }

  const loaded = await loadEditWeek(db, runId, weekId);
  if ("status" in loaded) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  if (!loaded.exists) return NextResponse.json({ error: EDIT_REFUSAL.noPage }, { status: 404 });
  const version = await readWeekSaveById(db, runId, weekId, saveId);
  if (!version) return NextResponse.json({ error: "That save isn’t in this week’s history." }, { status: 404 });

  const nowBlocks = isBlockWeek(loaded.week) ? loaded.week.blocks : [];
  if (saveMarkOf({ title: loaded.week.title, summary: loaded.week.summary, blocks: nowBlocks }) !== base) {
    return NextResponse.json({ error: RESTORE_WORDS.weekChanged }, { status: 409 });
  }
  if (
    weekFingerprint(version.blocks) === weekFingerprint(nowBlocks) &&
    (version.title === "" || version.title === loaded.week.title) &&
    (version.weekSummary === null || version.weekSummary === loaded.week.summary)
  ) {
    return NextResponse.json({ saved: false, saveId: null, summary: RESTORE_WORDS.same });
  }
  // The paste's own checks on the version as read. The history's reader has
  // already cut a version stored under an older cap to today's caps, so these
  // see what it kept; a week AS STORED that its reader cuts is refused in the
  // save itself (`readDropsItems`), so nothing on the live week is dropped.
  const problems = weekBlocksProblems(version.blocks);
  if (problems.length > 0) return NextResponse.json({ error: problems[0] }, { status: 400 });
  // What this course may not set: on a course no intake names, a range with one end alone or a task's fewest.
  const notHere = await courseWordProblems(db, runId, version.blocks, nowBlocks);
  if (notHere.length > 0) return NextResponse.json({ error: notHere[0] }, { status: 400 });

  const takesOut = itemsARestoreTakesOut(nowBlocks, version.blocks);
  const counted = await answersOn(db, runId, weekId, takesOut, version.blocks);
  if (counted.total > 0 && confirm !== counted.total) {
    const items = takesOut.filter((item) => (counted.byItem.get(item.id) ?? 0) > 0).length;
    return NextResponse.json({ error: RESTORE_WORDS.takesOut(counted.total, items), answers: counted.total }, { status: 409 });
  }

  const [work, reach] = await Promise.all([
    readWeekWork(db, runId, weekId, version.blocks),
    readWeekReach(db, runId, weekId),
  ]);
  const kept = weekCounts(version.blocks, work);
  const summary = HISTORY_WORDS.restored(whenWords(version.at));
  const result = await saveWeekBlocks(db, {
    runId,
    weekId,
    weekNumber: loaded.weekNumber,
    uid: actor.uid,
    kind: "restore",
    now: new Date(),
    reach: reach.saveReach,
    // What people wrote where a written answer no longer asks is asked about, never counted here: the notice says what it said.
    work: { ticks: kept.ticks, answers: kept.answers, takenOut: answersOnRemovedItems(takesOut, counted.byItem) },
    build: (stored) => {
      // The week as stored now (its title, its summary and its blocks) is the week the page looked at, or nothing is written.
      if (saveMarkOf({ title: stored.doc?.title ?? "", summary: stored.doc?.summary ?? "", blocks: stored.blocks ?? [] }) !== base) {
        return { ok: false, status: 409, body: { error: RESTORE_WORDS.weekChanged } };
      }
      // A sent answer keeps the rule it was sent against, whether a section's Due or its own sets it.
      const locked = dueLockedChanges(stored.blocks, version.blocks, work.sent);
      if (locked.length > 0) return { ok: false, status: 409, body: { error: EDIT_REFUSAL.dueAfterSent(locked[0].sent) } };
      return {
        ok: true,
        blocks: version.blocks,
        ...(version.title ? { title: version.title } : {}),
        // A version that kept the week's summary brings it back; one that kept none leaves it as it is.
        ...(version.weekSummary !== null ? { weekSummary: version.weekSummary } : {}),
        summary,
        restoredFrom: version.seq,
      };
    },
  });
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({ saved: result.saved, saveId: result.saved ? result.saveId : null, summary });
}
