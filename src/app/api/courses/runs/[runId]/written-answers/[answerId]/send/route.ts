import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { ownAskIn } from "@/lib/courses/askAgain/lock";
import { READ_SINCE_LOCKED } from "@/lib/courses/askAgain/words";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { weekWrittenAnswers } from "@/lib/courses/weekBlocks/reader";
import { weekWorkWire, type WeekWorkWire } from "@/lib/courses/weekWork/model";
import { WorkClosedError, assertWeekTakesWork, logWork, ownSeatOn, shutWeekWords, weekStateIn } from "@/lib/courses/weekWork/own";
import { lastSentAt } from "@/lib/courses/weekWork/versions";
import { stopsSending, wordsAgainst, type WordRule } from "@/lib/courses/weekBlocks/wordRule";
import { NOTHING_TO_SEND, SEND_FAILED, closedWords, stoppedSendWords } from "@/lib/courses/weekWork/words";
import { wordRuleReader } from "@/lib/courses/wordRuleOfRun";
import { answerPiece, countWhereAskedTurnsOnRule, isWordCountedAnswer, readWrittenAnswerAsAsked } from "@/lib/courses/writtenAnswers/model";
import { writtenAnswerWire, type WrittenAnswerWire } from "@/lib/courses/writtenAnswers/wire";
import { ANSWER_NOT_HERE } from "@/lib/courses/writtenAnswerWords";
import { exerciseResponseId, isReflectionResponse } from "@/lib/firestore/courseExercises";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * SENDING ONE'S OWN WRITTEN ANSWER ("Send my answer", and again after
 * "Change my answer"): `POST /api/courses/runs/[runId]/written-answers/[answerId]/send`
 * with `{ weekId }`.
 *
 * WHO: the writer, for their OWN answer only (the row's id is built from the
 * caller's own uid): an active learner seat told its group, or a facilitator
 * of a live group as themselves, as the answer's own save route admits them
 * (`ownSeatOn`, without week 1's door: nobody writes an answer through it).
 * Nobody sends for anybody else.
 *
 * WHAT (the week stays open, privacy v17's "Changing your work"): the
 * answer's words as they stand, with words in it, held to its words by the
 * course's rule (`weekBlocks/wordRule.ts`, `wordRuleOfRun`): on an intake's
 * course at least its fewest, and over its most is sent; on any other course
 * no more than its most, as always. On an intake's course an answer already
 * sent and not changed since keeps the rule it was sent against: pressing
 * Send again sends nothing and refuses nothing, whatever its fewest is now.
 * Sending stamps `firstSentAt` the first time, with `submittedAt` (as every
 * reader of answers sent reads), and `sentAt` every time. It closes nothing:
 * the writer may change it and send it again until the programme closes.
 * Before the session the writer is due at, the people who read their work
 * read the answer as last sent; once it has started, they read the latest
 * words, sent or not (`readableAnswer`). Sending words already sent, with no
 * change since, writes nothing.
 *
 * Inside one transaction it reads where the week stands (a closed programme
 * refuses, with when it closed) and the answer's row, stamps the send and
 * logs it (`send`, or `send-again`). Every refusal comes before anything is
 * written: view-as first, the session, the address, the body, who is asking,
 * the week, then what is stored, read inside the transaction.
 *
 * ASKED FOR AGAIN (`src/lib/courses/askAgain/`): once a new version sent
 * after the latest ask for the answer again has been read, it is not sent
 * again (409, "This has been read since you sent your new version, so it
 * can’t be changed now.").
 */

/** Week doc ids are "w01".."w60" (`weekDocId`). */
const WEEK_ID = /^w(\d{2})$/;
const MAX_WEEK_NUMBER = 60;

export type SendAnswerAnswer = {
  ok: true;
  /** The answer as its writer reads it now. */
  written: WrittenAnswerWire;
  /** Where the week stands. */
  work: WeekWorkWire;
};

/** Thrown out of the transaction to refuse with a status. */
class SendRefusal extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ runId: string; answerId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId, answerId } = await ctx.params;
  if (!isAddressableId(runId) || !isAddressableId(answerId)) {
    return NextResponse.json({ error: ANSWER_NOT_HERE }, { status: 404 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ---- The body, before any document is read --------------------------------
  let body: { weekId?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Say which week the answer is on, like "w03".' }, { status: 400 });
  }
  const weekId = typeof body?.weekId === "string" ? body.weekId : "";
  const match = WEEK_ID.exec(weekId);
  const weekNumber = match ? Number(match[1]) : 0;
  if (weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) {
    return NextResponse.json({ error: 'Say which week the answer is on, like "w03".' }, { status: 400 });
  }

  // ---- Who: the writer, for their own answer ---------------------------------
  const seat = await ownSeatOn(db, actor, runId, weekNumber);
  if (!seat || seat.beforeGroups) {
    // A week shut to somebody taking part is refused in the one sentence (`shutWeekWords`), everybody else as before.
    const shut = seat ? null : await shutWeekWords(db, actor, runId, weekNumber);
    return NextResponse.json({ error: shut ?? "Only somebody taking part in this programme can send its written answers." }, { status: 403 });
  }

  // ---- Which answer: a written answer of the week as they read it ------------
  const { week } = await resolveWeekDoc(db, runId, seat.copyGroupId, weekId);
  const answer = week && isBlockWeek(week) ? (weekWrittenAnswers(week).find((candidate) => candidate.id === answerId) ?? null) : null;
  if (!answer) return NextResponse.json({ error: ANSWER_NOT_HERE }, { status: 404 });
  const ref = db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, actor.uid, weekId, answerId));
  const now = new Date();
  const logged = { runId, uid: actor.uid, weekId, weekNumber, itemKind: "writtenAnswer" as const, itemId: answerId };
  // The course's word rule, read before the transaction for an answer with a fewest or a most to be held to, and
  // inside it only when the two rules count its words differently (`countWhereAskedTurnsOnRule`): one read at most.
  const reader = wordRuleReader(db, runId);
  let rule: WordRule = "combined";
  if (answer.words) {
    try {
      rule = await reader.held();
    } catch (err) {
      console.error("[courses send answer] word rule unread", runId, err);
      return NextResponse.json({ error: SEND_FAILED }, { status: 500 });
    }
  }
  const asked = answer.boxes.map((box) => box.id);

  let sent: SendAnswerAnswer;
  try {
    sent = await db.runTransaction(async (tx) => {
      const [standing, snap] = await Promise.all([
        weekStateIn(tx, db, { runId, uid: actor.uid, weekId, weekNumber, source: seat.source, closesAt: seat.closesAt, staysOpen: seat.staysOpen, now }),
        tx.get(ref),
      ]);
      // Only a closed programme refuses.
      assertWeekTakesWork(standing.state);
      const data = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
      if (!data || isReflectionResponse(data) || !isWordCountedAnswer(data) || data.uid !== actor.uid) {
        throw new SendRefusal(NOTHING_TO_SEND, 409);
      }
      // Its words where the answer asks now, as the page counts them, by the course's rule: never a count kept from
      // the shape it had before staff changed its boxes, nor one made by a rule it is not held to.
      const counting = answer.words || !countWhereAskedTurnsOnRule(data, asked) ? rule : await reader.count();
      const record = readWrittenAnswerAsAsked(data, asked, counting);
      if (record.words === 0) throw new SendRefusal(NOTHING_TO_SEND, 409);
      const last = lastSentAt(answerPiece(record));
      const sentAsItStands = last !== null && record.savedAt !== null && record.savedAt.getTime() <= last.getTime();
      // Its words, by the course's rule: under the fewest on an intake's course, over the most on any other. On an
      // intake's course an answer sent and not changed since keeps the rule it was sent against: nothing is sent.
      const stand = wordsAgainst(record.words, answer.words);
      if (!(rule === "intake" && sentAsItStands) && (stand.kind === "under" || stand.kind === "over") && stopsSending(stand, rule)) {
        throw new SendRefusal(stoppedSendWords(stand), 409);
      }
      const work = weekWorkWire(standing.state, now);
      // Sent already, with no change since: nothing to write.
      if (sentAsItStands) {
        return { ok: true as const, written: writtenAnswerWire(record, new Map()), work };
      }
      // Asked for again: a new version once read is not sent again.
      const own = await ownAskIn(tx, db, { runId, uid: actor.uid, weekId, piece: { id: answerId, kind: "answer" }, dueAt: standing.due.at, viewer: actor, now });
      if (own.locked) throw new SendRefusal(READ_SINCE_LOCKED, 409);
      const first = record.firstSentAt === null;
      const at = FieldValue.serverTimestamp();
      // `firstSentAt` is stored once and never moved; `sentAt` moves with every send.
      tx.update(ref, first ? { firstSentAt: at, submittedAt: at, sentAt: at } : { sentAt: at });
      logWork(tx, db, { ...logged, kind: first ? "send" : "send-again" });
      const after = { ...record, sentAt: now, ...(first ? { firstSentAt: now } : {}) };
      return { ok: true as const, written: writtenAnswerWire(after, new Map()), work };
    });
  } catch (err) {
    if (err instanceof SendRefusal) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof WorkClosedError) return NextResponse.json({ error: closedWords(err.at) }, { status: 409 });
    console.error("[courses send answer] write failed", runId, weekId, answerId, err);
    return NextResponse.json({ error: SEND_FAILED }, { status: 500 });
  }
  return NextResponse.json(sent);
}
