import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { ownAskIn } from "@/lib/courses/askAgain/lock";
import { askIsOpen } from "@/lib/courses/askAgain/model";
import { READ_SINCE_LOCKED } from "@/lib/courses/askAgain/words";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { answerUnchangedSinceAsk, finishProblem } from "@/lib/courses/handIns/model";
import { CHANGE_YOUR_ANSWER_FIRST, FINISH_FAILED, ONLY_TAKING_PART, TASK_NOT_HERE, finishProblemWords } from "@/lib/courses/handIns/words";
import { closesWithAnswer, isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { weekTaskBlocks } from "@/lib/courses/weekBlocks/reader";
import { taskWordRange, type WordRule } from "@/lib/courses/weekBlocks/wordRule";
import { wordRuleOfRun } from "@/lib/courses/wordRuleOfRun";
import { WorkClosedError, assertWeekTakesWork, logWork, ownSeatOn, shutWeekWords, weekStateIn } from "@/lib/courses/weekWork/own";
import { closedWords } from "@/lib/courses/weekWork/words";
import { instantOf } from "@/lib/courses/writtenAnswers/model";
import { exerciseResponseId, isTaskResponse } from "@/lib/firestore/courseExercises";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { firstWrittenFor } from "@/lib/legal/courseworkUseStamp";

/**
 * "FINISH THE TASK": `POST /api/courses/runs/[runId]/tasks/[taskId]/finish`
 * with `{ weekId }`. What finishes a task, whatever it asks for: a tick, a
 * link, a short answer, or a link and a short answer.
 *
 * WHO: the person, for their OWN task only (the row's id is built from the
 * caller's own uid), admitted as the task's save route admits them
 * (`ownSeatOn`). Nobody finishes a task for anybody else.
 *
 * WHAT: the task as it stands on the person's row must hold what the task
 * asks for (`finishProblem`): a link the box takes, an answer with words in
 * it held to the task's fewest and most by the course's word rule
 * (`wordRuleOfRun`): at least its fewest on an intake's course, no more than
 * its most on any other. A task finished by a tick alone needs
 * no row: this makes one, holding nothing but when it was finished. The
 * first finish stamps `firstSentAt` and every finish `sentAt`, as a written
 * answer's Send does, so "handed in" is one read for every kind of task
 * (`isHandedIn`). Finishing again with no change since writes nothing.
 *
 * It closes nothing: the person may change the link and the answer until the
 * programme closes, and the task stays finished. Inside one transaction it
 * reads where the week stands (a closed programme refuses, with when it
 * closed) and the row, stamps the finish and logs it (`send`, or
 * `send-again`). Every refusal comes before anything is written. It answers
 * when the task was first finished.
 *
 * ASKED FOR AGAIN (`src/lib/courses/askAgain/`): an ask with nothing handed
 * in since it (`askIsOpen`) is a change, so Finish hands the task in again
 * as it stands, with or without an edit, a task closed by a tick alone
 * among them: it stamps `sentAt` and logs `send-again`, as any finish
 * again does, and tells nobody anything a finish does not. Only the ask the
 * card drew Finish again for counts (`askedAt` in the body, its moment): a
 * press that names another ask, or none, as a page drawn before a later ask
 * does, finds no change unless there is an edit, and writes nothing. Two
 * presses at once write one finish: the second reads the first's `sentAt`,
 * after the ask. A task asked for again answers its latest finish, the day
 * its card shows. Once a new version handed in after the latest ask has been read, a
 * change is refused (409, "This has been read since you sent your new
 * version, so it can’t be changed now."). Every other piece stays open as
 * before.
 *
 * A TASK CLOSED BY A SHORT ANSWER ALONE (the owner, 2 Jan 2027) is handed in
 * again only once its answer differs from the one that stood when the latest
 * ask was made (`answerUnchangedSinceAsk`, against the ask's own copy): while
 * that ask is open and the words are the ones asked about, a press that would
 * hand it in is refused (409, "Change your answer, then finish the task to
 * hand it in again.") and writes nothing, whichever page sends it and whether
 * or not it names the ask, so an answer changed and changed back hands
 * nothing in. A press that finds nothing to write answers as before. A task
 * closed by a tick alone, and one closed by a link, are as they were.
 */

/** Week doc ids are "w01".."w60" (`weekDocId`). */
const WEEK_ID = /^w(\d{2})$/;
const MAX_WEEK_NUMBER = 60;

export type FinishTaskAnswer = { ok: true; finishedAt: string };

/** Thrown out of the transaction to refuse with a status. */
class FinishRefusal extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ runId: string; taskId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId, taskId } = await ctx.params;
  if (!isAddressableId(runId) || !isAddressableId(taskId)) {
    return NextResponse.json({ error: TASK_NOT_HERE }, { status: 404 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ---- The body, before any document is read --------------------------------
  let body: { weekId?: unknown; askedAt?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Say which week the task is on, like "w03".' }, { status: 400 });
  }
  const weekId = typeof body?.weekId === "string" ? body.weekId : "";
  const match = WEEK_ID.exec(weekId);
  const weekNumber = match ? Number(match[1]) : 0;
  if (weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) {
    return NextResponse.json({ error: 'Say which week the task is on, like "w03".' }, { status: 400 });
  }
  // The ask the card drew Finish again for, by its moment: anything else is no ask drawn, never a refusal.
  const drawnAsk = typeof body?.askedAt === "string" ? Date.parse(body.askedAt) : Number.NaN;
  const drawnAskAt = Number.isFinite(drawnAsk) ? drawnAsk : null;

  // ---- Who: somebody taking part, for their own task --------------------------
  const seat = await ownSeatOn(db, actor, runId, weekNumber);
  // A week shut to somebody taking part is refused in the one sentence (`shutWeekWords`), everybody else as before.
  if (!seat) return NextResponse.json({ error: (await shutWeekWords(db, actor, runId, weekNumber)) ?? ONLY_TAKING_PART }, { status: 403 });

  // ---- Which task: a Task block of the week as they read it -----------------
  const { week } = await resolveWeekDoc(db, runId, seat.copyGroupId, weekId);
  const task = week && isBlockWeek(week) ? (weekTaskBlocks(week).find((entry) => entry.block.id === taskId)?.block ?? null) : null;
  if (!task) return NextResponse.json({ error: TASK_NOT_HERE }, { status: 404 });

  const ref = db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, actor.uid, weekId, taskId));
  const now = new Date();
  const logged = { runId, uid: actor.uid, weekId, weekNumber, itemKind: "task" as const, itemId: taskId };
  // The course's word rule, read only for a short answer with a fewest or a most to be held to.
  let rule: WordRule = "combined";
  if (closesWithAnswer(task.closes) && taskWordRange(task) !== null) {
    try {
      rule = await wordRuleOfRun(db, runId);
    } catch (err) {
      console.error("[courses finish task] word rule unread", runId, err);
      return NextResponse.json({ error: FINISH_FAILED }, { status: 500 });
    }
  }

  let finishedAt: string;
  try {
    finishedAt = await db.runTransaction(async (tx): Promise<string> => {
      const [standing, snap] = await Promise.all([
        weekStateIn(tx, db, { runId, uid: actor.uid, weekId, weekNumber, source: seat.source, closesAt: seat.closesAt, staysOpen: seat.staysOpen, now }),
        tx.get(ref),
      ]);
      // Only a closed programme refuses.
      assertWeekTakesWork(standing.state);
      const prior = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
      if (prior && (!isTaskResponse(prior) || prior.uid !== actor.uid)) throw new FinishRefusal("That task holds something else.", 409);
      const linkUrl = typeof prior?.linkUrl === "string" ? prior.linkUrl : "";
      const text = typeof prior?.text === "string" ? prior.text : "";
      const problem = finishProblem(task, linkUrl, text, rule);
      if (problem) throw new FinishRefusal(finishProblemWords(problem), 409);
      const first = prior ? instantOf(prior.firstSentAt) : null;
      const last = prior ? instantOf(prior.sentAt) : null;
      const saved = prior ? instantOf(prior.updatedAt) : null;
      // Asked for again: the latest ask on the task, and whether a new version handed in since it has been read.
      const own = await ownAskIn(tx, db, { runId, uid: actor.uid, weekId, piece: { id: taskId, kind: "task" }, dueAt: standing.due.at, viewer: actor, now });
      // An ask with nothing handed in since it is a change to hand in, with or without an edit: the ask the card drew alone.
      const askOpen = own.latest !== null && own.latest.at.getTime() === drawnAskAt && askIsOpen(own.latest, last ?? first);
      // Finished already, with no change since and no ask open: nothing to write. A task asked for again answers its latest finish.
      if (first && last && (!saved || saved.getTime() <= last.getTime()) && !askOpen) return (own.latest ? last : first).toISOString();
      // A new version once read is not finished again.
      if (own.locked) throw new FinishRefusal(READ_SINCE_LOCKED, 409);
      // Closed by a short answer alone, with the latest ask open: the words asked about are not handed in again.
      if (own.latest !== null && askIsOpen(own.latest, last ?? first) && answerUnchangedSinceAsk(task, text, own.latest.copy?.text ?? null)) {
        throw new FinishRefusal(CHANGE_YOUR_ANSWER_FIRST, 409);
      }
      const at = FieldValue.serverTimestamp();
      if (prior) {
        // `firstSentAt` is stored once and never moved; `sentAt` moves with every finish.
        tx.update(ref, first ? { sentAt: at } : { firstSentAt: at, sentAt: at });
      } else {
        // A task finished by a tick alone: a row holding nothing but when.
        tx.set(ref, {
          runId,
          uid: actor.uid,
          weekId,
          weekNumber,
          exerciseId: taskId,
          kind: "task",
          responseType: "text",
          submittedAt: null,
          reviewStatus: "unreviewed",
          firstSentAt: at,
          sentAt: at,
          updatedAt: at,
          ...firstWrittenFor(null),
        });
      }
      logWork(tx, db, { ...logged, kind: first ? "send-again" : "send" });
      // The first finish, as the card says it; a task asked for again, this finish.
      return (first && !own.latest ? first : now).toISOString();
    });
  } catch (err) {
    if (err instanceof FinishRefusal) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof WorkClosedError) return NextResponse.json({ error: closedWords(err.at) }, { status: 409 });
    console.error("[courses finish task] write failed", runId, weekId, taskId, err);
    return NextResponse.json({ error: FINISH_FAILED }, { status: 500 });
  }
  const answer: FinishTaskAnswer = { ok: true, finishedAt };
  return NextResponse.json(answer);
}
