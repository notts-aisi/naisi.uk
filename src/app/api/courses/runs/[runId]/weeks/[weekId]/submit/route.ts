import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { weekWrittenAnswers } from "@/lib/courses/weekBlocks/reader";
import { weekAsksForWriting, weekWorkState, weekWorkWire, type WeekWorkWire } from "@/lib/courses/weekWork/model";
import { WorkClosedError, assertWeekTakesWork, logWork, ownSeatOn, shutWeekWords, weekStateIn, weekWorkRef } from "@/lib/courses/weekWork/own";
import { lastSentAt } from "@/lib/courses/weekWork/versions";
import { stopsSending, wordsAgainst, type WordRule } from "@/lib/courses/weekBlocks/wordRule";
import { NOTHING_TO_SUBMIT, NOT_A_SUBMIT_WEEK, closedWords, stoppedSendWords } from "@/lib/courses/weekWork/words";
import { wordRuleReader } from "@/lib/courses/wordRuleOfRun";
import { isReflectionResponse, exerciseResponseId } from "@/lib/firestore/courseExercises";
import { answerPiece, countWhereAskedTurnsOnRule, isWordCountedAnswer, readWrittenAnswerAsAsked } from "@/lib/courses/writtenAnswers/model";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { ownAskIn } from "@/lib/courses/askAgain/lock";
import { READ_SINCE_LOCKED } from "@/lib/courses/askAgain/words";

/**
 * THE WEEK'S OLD SUBMIT, kept for a page opened before the week stayed open:
 * `POST /api/courses/runs/[runId]/weeks/[weekId]/submit` with
 * `{ submit: true }`. The page drawn now sends each written answer with its
 * own Send (`../../../written-answers/[answerId]/send`) and has no Submit.
 *
 * WHO: somebody taking part, for their OWN week only, as every route that
 * writes a week admits them (`ownSeatOn`): an active learner seat told its
 * group, a facilitator of a live group as themselves, or, in week 1, somebody
 * holding a place before groups go out. Nobody submits for anybody else.
 *
 * WHAT. A week written as blocks that asks for something written (a
 * reflection, fill-in boxes or a written answer): a week with only things to
 * tick has no Submit, and is done once they are ticked.
 *
 * It SENDS every written answer of the week that has words and has not been
 * sent as it stands (never sent, or changed since it was last sent), as the
 * answer's own Send would: `firstSentAt` (with `submittedAt`) the first time,
 * `sentAt` every time, each logged as a send. An answer its words stop by the
 * course's rule (`weekBlocks/wordRule.ts`: under its fewest on an intake's
 * course, over its most on any other) stops it, and nothing is written. On
 * an intake's course only an answer it is about to send is held: one sent and
 * not changed since keeps the rule it was sent against, even where a fewest
 * has risen since. On any other course every answer is held, as always. It
 * CLOSES NOTHING: the week takes work until the programme closes, which alone
 * refuses it.
 *
 * An answer asked for again whose new version has been read since is not
 * sent again by this Submit, as by the answer's own Send (`ownAskIn`, asked
 * of each answer it is about to send): the press is refused with the same
 * 409 and nothing of it is written. A course of a combined form never holds
 * an ask, so nothing there is refused for it.
 *
 * It still stamps the week (`courseWeekWork`: `submittedAt` when, the first
 * time once, how many times) and logs the submit, so `submittedAt` keeps the
 * one meaning it always had: they pressed "Submit week N". A week submitted
 * this way is done once its ticks are (`weekDone`), as it always was. Pressing
 * it again sends what changed and stamps it again; nothing is refused for
 * having been submitted before.
 *
 * Every refusal comes before anything is written: view-as first, the
 * session, the body, the address, who is asking, the week, then where it
 * stands, read inside the transaction.
 */

/** Week doc ids are "w01".."w60" (`weekDocId`). */
const WEEK_ID = /^w(\d{2})$/;
const MAX_WEEK_NUMBER = 60;

export type SubmitWeekAnswer = {
  ok: true;
  work: WeekWorkWire;
  /** The written answers this submit sent, each with when (ISO 8601). */
  sent: Array<{ id: string; at: string }>;
};

/** Thrown out of the transaction to refuse with a status. */
class SubmitRefusal extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ runId: string; weekId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ---- The body, before any document is read --------------------------------
  let body: { submit?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Say to submit the week: { \"submit\": true }." }, { status: 400 });
  }
  if (body?.submit !== true) {
    return NextResponse.json({ error: "Say to submit the week: { \"submit\": true }." }, { status: 400 });
  }

  const { runId, weekId } = await ctx.params;
  const match = WEEK_ID.exec(weekId);
  const weekNumber = match ? Number(match[1]) : 0;
  if (!isAddressableId(runId) || weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) {
    return NextResponse.json({ error: NOT_A_SUBMIT_WEEK }, { status: 404 });
  }

  // ---- Who: somebody taking part, for their own week ------------------------
  const seat = await ownSeatOn(db, actor, runId, weekNumber);
  if (!seat) {
    // A week shut to somebody taking part is refused in the one sentence (`shutWeekWords`), everybody else as before.
    const shut = await shutWeekWords(db, actor, runId, weekNumber);
    return NextResponse.json({ error: shut ?? "Only somebody taking part in this programme can submit its weeks." }, { status: 403 });
  }

  // ---- Which week: a week written as blocks, as they read it -----------------
  const { week } = await resolveWeekDoc(db, runId, seat.copyGroupId, weekId);
  if (!week || !isBlockWeek(week)) return NextResponse.json({ error: NOT_A_SUBMIT_WEEK }, { status: 404 });
  if (!weekAsksForWriting(week.blocks)) return NextResponse.json({ error: NOTHING_TO_SUBMIT }, { status: 409 });
  const answers = weekWrittenAnswers(week);
  const answerIds = answers.map((answer) => answer.id);
  const answerRefs = answers.map((answer) =>
    db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, actor.uid, weekId, answer.id)),
  );
  const now = new Date();
  // The course's word rule, read before the transaction when an answer has a fewest or a most to be held to, and
  // inside it only when the two rules count an answer's words differently: one read at most.
  const reader = wordRuleReader(db, runId);
  let rule: WordRule = "combined";
  if (answers.some((answer) => answer.words)) {
    try {
      rule = await reader.held();
    } catch (err) {
      console.error("[courses submit week] word rule unread", runId, err);
      return NextResponse.json({ error: "That didn’t submit. Check your connection and try again." }, { status: 500 });
    }
  }

  let sent: Array<{ id: string; at: string }>;
  let work: WeekWorkWire;
  try {
    ({ sent, work } = await db.runTransaction(async (tx) => {
      const [standing, ...rows] = await Promise.all([
        weekStateIn(tx, db, { runId, uid: actor.uid, weekId, weekNumber, source: seat.source, closesAt: seat.closesAt, staysOpen: seat.staysOpen, now }),
        ...answerRefs.map((ref) => tx.get(ref)),
      ]);
      // Only a closed programme refuses.
      assertWeekTakesWork(standing.state);
      const record = standing.record;
      // The written answers as they stand: an answer its words stop, by the course's rule, stops Submit. On a
      // combined form's course every answer is held, as it always was; on an intake's, only the answers this
      // Submit is about to send: one sent and not changed since keeps the rule it was sent against.
      const toSend: Array<{ index: number; first: boolean }> = [];
      const own = answers.map((_, index) => {
        const snap = rows[index];
        const data = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
        return !data || isReflectionResponse(data) || !isWordCountedAnswer(data) || data.uid !== actor.uid ? null : data;
      });
      // The rule the words are counted by: the one read above where an answer is held to its range; else read
      // only when the two rules count an answer's words differently (`countWhereAskedTurnsOnRule`).
      const turns = answers.some((answer, index) => {
        const data = own[index];
        return data !== null && countWhereAskedTurnsOnRule(data, answer.boxes.map((box) => box.id));
      });
      const counting: WordRule = answers.some((answer) => answer.words) ? rule : turns ? await reader.count() : "combined";
      answers.forEach((answer, index) => {
        const data = own[index];
        if (!data) return;
        // Its words where the answer asks now, as the page counts them: never a count kept from an older shape.
        const written = readWrittenAnswerAsAsked(data, answer.boxes.map((box) => box.id), counting);
        const last = lastSentAt(answerPiece(written));
        const unsent = last === null || (written.savedAt !== null && written.savedAt.getTime() > last.getTime());
        const stand = wordsAgainst(written.words, answer.words);
        const held = rule === "combined" || (written.words > 0 && unsent);
        if (held && (stand.kind === "under" || stand.kind === "over") && stopsSending(stand, rule)) {
          throw new SubmitRefusal(stoppedSendWords(stand), 409);
        }
        if (written.words > 0 && unsent) toSend.push({ index, first: !written.firstSentAt });
      });
      // Asked for again: a new version once read is not sent again, here as by the answer's own Send. Asked of
      // each answer this Submit is about to send, before anything is written.
      for (const { index } of toSend) {
        const own = await ownAskIn(tx, db, { runId, uid: actor.uid, weekId, piece: { id: answerIds[index], kind: "answer" }, dueAt: standing.due.at, viewer: actor, now });
        if (own.locked) throw new SubmitRefusal(READ_SINCE_LOCKED, 409);
      }

      const at = FieldValue.serverTimestamp();
      tx.set(
        weekWorkRef(db, runId, actor.uid, weekId),
        {
          runId,
          uid: actor.uid,
          weekId,
          weekNumber,
          submittedAt: at,
          // Stored once and never moved: the first time it was submitted.
          ...(record?.firstSubmittedAt ? {} : { firstSubmittedAt: at }),
          submitCount: FieldValue.increment(1),
          updatedAt: at,
        },
        { merge: true },
      );
      for (const { index, first } of toSend) {
        // `firstSentAt` is stored once and never moved; `sentAt` moves with every send.
        tx.update(answerRefs[index], first ? { firstSentAt: at, submittedAt: at, sentAt: at } : { sentAt: at });
        logWork(tx, db, { runId, uid: actor.uid, weekId, weekNumber, kind: first ? "send" : "send-again", itemKind: "writtenAnswer", itemId: answerIds[index] });
      }
      logWork(tx, db, { runId, uid: actor.uid, weekId, weekNumber, kind: "submit", itemKind: "week", itemId: "" });
      const after = weekWorkState({
        due: standing.due,
        closesAt: seat.closesAt,
        facts: { submittedAt: now, firstSubmittedAt: record?.firstSubmittedAt ?? now },
        now,
        staysOpen: seat.staysOpen,
      });
      return {
        sent: toSend.map(({ index }) => ({ id: answerIds[index], at: now.toISOString() })),
        work: weekWorkWire(after, now),
      };
    }));
  } catch (err) {
    if (err instanceof SubmitRefusal) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof WorkClosedError) return NextResponse.json({ error: closedWords(err.at) }, { status: 409 });
    console.error("[courses submit week] write failed", runId, weekId, err);
    return NextResponse.json({ error: "That didn’t submit. Check your connection and try again." }, { status: 500 });
  }

  const answer: SubmitWeekAnswer = { ok: true, work, sent };
  return NextResponse.json(answer);
}
