import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { ownAskIn } from "@/lib/courses/askAgain/lock";
import { READ_SINCE_LOCKED } from "@/lib/courses/askAgain/words";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { saveProblem, taskSaveParts } from "@/lib/courses/handIns/model";
import { ONLY_TAKING_PART, SAVE_FAILED, TASK_NOT_HERE, finishProblemWords } from "@/lib/courses/handIns/words";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { weekTaskBlocks } from "@/lib/courses/weekBlocks/reader";
import { WorkClosedError, assertWeekTakesWork, logSave, logWork, ownSeatOn, shutWeekWords, weekStateIn } from "@/lib/courses/weekWork/own";
import { closedWords } from "@/lib/courses/weekWork/words";
import { instantOf } from "@/lib/courses/writtenAnswers/model";
import { exerciseResponseId, isTaskResponse } from "@/lib/firestore/courseExercises";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { firstWrittenFor } from "@/lib/legal/courseworkUseStamp";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";

/**
 * A PERSON'S OWN TASK, SAVED AS THEY TYPE: `PUT /api/courses/runs/[runId]/tasks/[taskId]`
 * with `{ weekId, linkUrl?, text? }`, the task's link and its short answer as
 * they stand. Finishing it is its own route (`./finish/route.ts`).
 *
 * WHERE IT IS STORED. In `courseExerciseResponses`, as a row of its own kind
 * (`kind: "task"`, `courseExercises.ts`): addressed by
 * `exerciseResponseId(runId, uid, weekId, taskId)`, the link in `linkUrl`
 * and the answer in `text`, as typed (ends trimmed), drawn as text nodes
 * only. Never reviewed, never counted as an answer sent: the readers of
 * answers leave it out (`isOwnBoxResponse`), and no staff page reads what it
 * holds yet. When it was finished (`firstSentAt`, `sentAt`) is kept across
 * every save.
 *
 * WHO MAY WRITE, always their OWN task (the row's id is built from the
 * caller's own uid): somebody taking part, as every box's route admits them
 * (`ownSeatOn`: an active learner seat told its group, a facilitator of a live
 * group as themselves, or week 1's door before groups go out). Nobody writes
 * on anybody else's behalf: not the lead, not an admin.
 *
 * WHICH TASK. A Task block of the week as this person reads it (their group's
 * copy when it has one, the run's otherwise), by the one reader of a week
 * (`weekTaskBlocks`). A link the task asks for is taken only when it is one
 * the box takes (https, at most the store's length, and Google Drive or Docs
 * only when the task says so, by the check an application's link questions
 * use); an answer it asks for, at most the store's length. Over the task's
 * most words is saved, as typed, and refused only by Finish.
 *
 * A PART NOT SENT, OR NOT ASKED FOR NOW, IS LEFT AS IT IS STORED
 * (`taskSaveParts`). Once a task's "what finishes it" changes after somebody
 * saved, the part it no longer asks for is neither refused nor stored, and
 * whatever was saved for it stays as it was, so they can go on saving what it
 * does ask for. "" empties a part.
 *
 * THE WEEK STAYS OPEN, as every box's route: refused only once the programme
 * has closed, asked inside the transaction that writes. A row of any other
 * kind is never written over. Emptied and never finished, the row goes:
 * nothing written is nothing stored. *
 * ASKED FOR AGAIN (`src/lib/courses/askAgain/`): once a new version handed
 * in after the latest ask for the piece again has been read, a change is
 * refused (409, "This has been read since you sent your new version, so it
 * can’t be changed now."). Every other piece stays open as before.
 */

/** Week doc ids are "w01".."w60" (`weekDocId`). */
const WEEK_ID = /^w(\d{2})$/;
const MAX_WEEK_NUMBER = 60;

/** Thrown out of the transaction to refuse with a status. */
class TaskRefusal extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ runId: string; taskId: string }> }) {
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
  let body: { weekId?: unknown; linkUrl?: unknown; text?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Send the week, your link and your answer." }, { status: 400 });
  }
  const weekId = typeof body?.weekId === "string" ? body.weekId : "";
  const match = WEEK_ID.exec(weekId);
  const weekNumber = match ? Number(match[1]) : 0;
  if (weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) {
    return NextResponse.json({ error: 'Say which week the task is on, like "w03".' }, { status: 400 });
  }
  if ((body.linkUrl !== undefined && typeof body.linkUrl !== "string") || (body.text !== undefined && typeof body.text !== "string")) {
    return NextResponse.json({ error: "Send your link and your answer as text." }, { status: 400 });
  }

  // ---- Who: somebody taking part, for their own task --------------------------
  const seat = await ownSeatOn(db, actor, runId, weekNumber);
  // A week shut to somebody taking part is refused in the one sentence (`shutWeekWords`), everybody else as before.
  if (!seat) return NextResponse.json({ error: (await shutWeekWords(db, actor, runId, weekNumber)) ?? ONLY_TAKING_PART }, { status: 403 });

  // ---- Which task: a Task block of the week as they read it -----------------
  const { week } = await resolveWeekDoc(db, runId, seat.copyGroupId, weekId);
  const task = week && isBlockWeek(week) ? (weekTaskBlocks(week).find((entry) => entry.block.id === taskId)?.block ?? null) : null;
  if (!task) return NextResponse.json({ error: TASK_NOT_HERE }, { status: 404 });
  // Only the parts the task asks for now: one it no longer asks for is neither refused nor stored.
  const parts = taskSaveParts(task, body);
  const problem = saveProblem(task, parts);
  if (problem) return NextResponse.json({ error: finishProblemWords(problem) }, { status: 400 });

  const id = exerciseResponseId(runId, actor.uid, weekId, taskId);
  const ref = db.collection("courseExerciseResponses").doc(id);
  const now = new Date();
  // What the transaction found, for the echo: when it was last saved and first finished, and what the row holds.
  const found: { savedAt: Date | null; finishedAt: Date | null; linkUrl: string; text: string } = { savedAt: now, finishedAt: null, linkUrl: "", text: "" };
  const logged = { runId, uid: actor.uid, weekId, weekNumber, itemKind: "task" as const, itemId: taskId };

  try {
    await db.runTransaction(async (tx) => {
      // A transaction that loses a race runs again: it starts from nothing found.
      found.savedAt = now;
      found.finishedAt = null;
      const [snap, standing] = await Promise.all([
        tx.get(ref),
        weekStateIn(tx, db, { runId, uid: actor.uid, weekId, weekNumber, source: seat.source, closesAt: seat.closesAt, staysOpen: seat.staysOpen, now }),
      ]);
      // Only a closed programme refuses: nothing closes at the session.
      assertWeekTakesWork(standing.state);
      const prior = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
      // A row of any other kind is never written over, whatever its id says.
      if (prior && !isTaskResponse(prior)) throw new TaskRefusal("That task holds something else.", 409);
      if (prior && prior.uid !== actor.uid) throw new TaskRefusal("That task holds something else.", 409);
      const firstSentAt = prior ? instantOf(prior.firstSentAt) : null;
      found.finishedAt = firstSentAt;
      // A part not sent, or not asked for now, stays as it is stored.
      const priorLink = typeof prior?.linkUrl === "string" ? prior.linkUrl : "";
      const priorText = typeof prior?.text === "string" ? prior.text : "";
      const linkUrl = parts.linkUrl ?? priorLink;
      const text = parts.text ?? priorText;
      found.linkUrl = linkUrl;
      found.text = text;
      const sameLink = priorLink === linkUrl;
      const sameText = priorText === text;
      // A save that changes nothing writes nothing: the last save stays the mark.
      if (prior && sameLink && sameText) {
        found.savedAt = instantOf(prior.updatedAt);
        return;
      }
      // Asked for again: a new version once read is not changed.
      const own = await ownAskIn(tx, db, { runId, uid: actor.uid, weekId, piece: { id: taskId, kind: "task" }, dueAt: standing.due.at, viewer: actor, now });
      if (own.locked) throw new TaskRefusal(READ_SINCE_LOCKED, 409);
      if (!linkUrl && !text) {
        if (!prior) {
          found.savedAt = null;
          return;
        }
        logWork(tx, db, { ...logged, kind: "cleared" });
        if (firstSentAt === null) {
          // Nothing written and never finished is nothing stored.
          tx.delete(ref);
          found.savedAt = null;
          return;
        }
      } else {
        logSave(tx, db, { ...logged, lastSavedAt: prior ? instantOf(prior.updatedAt) : null, now });
      }
      tx.set(ref, {
        runId,
        uid: actor.uid,
        weekId,
        // The number derived from the week's id, as every row of the store stores it.
        weekNumber,
        exerciseId: taskId,
        kind: "task",
        responseType: linkUrl ? "link" : "text",
        ...(linkUrl ? { linkUrl } : {}),
        ...(text ? { text } : {}),
        // Never reviewed, and never an answer sent: stated so a reader filtering on either finds nothing.
        submittedAt: null,
        reviewStatus: "unreviewed",
        // When it was finished goes on with the row (a whole write would drop it).
        ...(prior && prior.firstSentAt !== undefined ? { firstSentAt: prior.firstSentAt } : {}),
        ...(prior && prior.sentAt !== undefined ? { sentAt: prior.sentAt } : {}),
        updatedAt: FieldValue.serverTimestamp(),
        // When the row was first written, kept across every write after (courseworkUse.ts).
        ...firstWrittenFor(prior),
      });
    });
  } catch (err) {
    if (err instanceof TaskRefusal) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof WorkClosedError) return NextResponse.json({ error: closedWords(err.at) }, { status: 409 });
    console.error("[courses task] save failed", runId, weekId, taskId, err);
    return NextResponse.json({ error: SAVE_FAILED }, { status: 500 });
  }

  const { savedAt: saved, finishedAt: finished, linkUrl, text } = found;
  // Echoed from what was written: the task shows what it holds, to its writer.
  const response: ExerciseResponseWire = {
    id,
    weekId,
    weekNumber,
    exerciseId: taskId,
    kind: "task",
    savedAt: saved ? saved.toISOString() : null,
    finishedAt: finished ? finished.toISOString() : null,
    responseType: linkUrl ? "link" : "text",
    text: text || null,
    linkUrl: linkUrl || null,
    submittedAt: null,
    reviewStatus: "unreviewed",
    reviewerName: null,
    reviewerComment: null,
    reviewedAt: null,
  };
  return NextResponse.json({ ok: true, response });
}
