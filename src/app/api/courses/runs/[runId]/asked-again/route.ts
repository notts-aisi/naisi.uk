import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import { mayAskAgain } from "@/lib/courses/askAgain/access";
import { sendAskEmail } from "@/lib/courses/askAgain/email";
import {
  ASK_LIMITS,
  askIsOpen,
  asksFactsOf,
  asksPatch,
  parseAskBody,
  readAsks,
  remindOnOf,
  type AskBodyProblem,
  type AskCopy,
  type AskEntry,
  type AskReason,
} from "@/lib/courses/askAgain/model";
import { ASK_REMINDER_COLLECTION, askReminderId, askReminderRecord } from "@/lib/courses/askAgain/reminder";
import {
  ALREADY_ASKED,
  ASK_AGAIN_INTAKE_ONLY,
  ASK_NOT_SAVED,
  CHOOSE_A_DAY,
  NOT_HANDED_IN,
  SAY_WHATS_WANTED,
  SAY_WHICH_PIECE,
  askedThreeTimesWords,
  askedTooManyTodayWords,
} from "@/lib/courses/askAgain/words";
import { pieceFactsOf, weekPiecesOf } from "@/lib/courses/coursework/pieceFacts";
import { isHandedInKind } from "@/lib/courses/coursework/pieceState";
import { pieceChangedWords, pieceNameWords } from "@/lib/courses/coursework/pieceStateWords";
import { pieceMarksOf, readMarksOf, teamReadPatch } from "@/lib/courses/coursework/readMarks";
import { feedbackGate, feedbackWeekOf } from "@/lib/courses/feedback/access";
import { facilitatesOnRun } from "@/lib/courses/writtenAnswers/access";
import { firstNameOfUser } from "@/lib/courses/programmeLead";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { weekWorkRef } from "@/lib/courses/weekWork/own";
import { weekDueOf } from "@/lib/courses/weekWork/sessionDue";
import { DAY_MS, noticeSlotsIn } from "@/lib/email/noticeCaps";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { exerciseResponseId } from "@/lib/firestore/courseExercises";

/**
 * ASKING FOR A PIECE OF SOMEBODY'S WORK AGAIN:
 * `POST /api/courses/runs/[runId]/asked-again` with
 * `{ uid, weekId, itemId, version, why, wanted, wantedBy }` (the press "Ask
 * for a new version" on the staff's reading panel). One piece at a time.
 * `version` is the piece's version the asker's page drew
 * (`FactsOfPiece.version`: an ISO 8601 instant, or null), as the read marks'
 * route takes one.
 *
 * IN ORDER: view-as is refused first, then the session, then the body before
 * anything is read (whose work, which week, which piece, the version drawn, a
 * reason, what they would like to see in 1 to 1,000 characters, and a London
 * day from tomorrow to four weeks ahead); then the one gate on whose work (`feedbackGate`) and
 * who may ask (`mayAskAgain`: an admin, the course's lead, a facilitator
 * named on the person's group; a facilitator's own work the lead's and
 * admins' alone; never the person), every refusal the same 404, so no answer
 * says whose work exists or what kind of course the run is; then, for those
 * admitted, the run, which must be one an intake of a per-course term names
 * (409 otherwise); then the person's copy of the week, which must be written
 * as blocks and hold the piece as a written answer, a task or a link box
 * (404 otherwise).
 *
 * THEN, INSIDE ONE TRANSACTION: the piece's version is still the one the
 * asker's page drew (a piece changed while they read it is refused with the
 * read marks' own sentence, "{piece} changed while you were reading it. Open
 * it again to read the latest.", so nobody is asked about, or marked read at,
 * words nobody read), the piece is handed in and may be read in
 * full now (`readableInFull`), no ask on it is still open (an ask is open
 * while nothing has been handed in after it), fewer than three asks have
 * been made on it, and the caller has asked for fewer than 30 pieces again
 * in the last day (a durable count, `courseNudges`, `emailrate__askagain__`,
 * as the notice lane's are). Each refusal is 409 (429 for the day's limit)
 * and one sentence, and writes nothing. Then it writes the ask on the
 * person's week record (`src/lib/courses/askAgain/model.ts`), the team's
 * mark of read at the version asked about (asking is reading: the piece
 * reads Asked again and counts as read), and the one reminder's record for
 * the day before the day wanted (none when that day is today). Nothing is
 * written to the site's task system: course work lives on the course's
 * pages.
 *
 * After the commit, outside it, the ask's email goes to the person alone
 * (`sendAskEmail`, transactional, kind `course-asked-again`); a failed send
 * never fails the press, and `emailed` says whether it went.
 *
 * It answers `{ ok: true, ask: { id, at, wantedBy }, emailed }`.
 */

export type AskedAgainBody = { uid: string; weekId: string; itemId: string; version: string | null; why: AskReason; wanted: string; wantedBy: string };

export type AskedAgainAnswer = { ok: true; ask: { id: string; at: string; wantedBy: string }; emailed: boolean };

const PROBLEM_WORDS: Record<AskBodyProblem, string> = {
  shape: SAY_WHICH_PIECE,
  wanted: SAY_WHATS_WANTED,
  day: CHOOSE_A_DAY,
};

/** Thrown out of the transaction to refuse with a status. */
class AskRefusal extends Error {
  constructor(
    message: string,
    public status: number,
    public threeTimes = false,
  ) {
    super(message);
  }
}

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function POST(req: Request, ctx: { params: Promise<{ runId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ---- The body, before any document is read --------------------------------
  const raw: unknown = await req.json().catch(() => null);
  const clock = new Date();
  const parsed = parseAskBody(raw, clock);
  if (!parsed.ok) return NextResponse.json({ error: PROBLEM_WORDS[parsed.problem] }, { status: 400 });
  const asked = parsed.body;
  const weekNumber = Number(asked.weekId.slice(1));

  const { runId } = await ctx.params;
  if (!isAddressableId(runId)) return notFound();

  try {
    // ---- The one gate on whose work, and who may ask, before anything of
    //      theirs is read and before anything is said about the run --------
    const gate = await feedbackGate(db, actor, runId, asked.uid);
    if (!gate.ok) return notFound();
    const may = mayAskAgain(actor, gate.facts, gate.owner, gate.liveGroups);
    if (!may) return notFound();

    // ---- A course of a per-course term alone ----------------------------------
    if (!(await runNamedByIntake(db, runId))) return NextResponse.json({ error: ASK_AGAIN_INTAKE_ONLY }, { status: 409 });

    // ---- The piece: a written answer, a task or a link box of the person's week
    const week = await feedbackWeekOf(db, gate, asked.weekId);
    const piece = week ? (weekPiecesOf(week.week).find((candidate) => candidate.id === asked.itemId) ?? null) : null;
    if (!week || !piece || !isHandedInKind(piece.kind)) return notFound();
    const kind = piece.kind;
    const dueAt = weekDueOf(week.source, weekNumber).at;

    const recordRef = weekWorkRef(db, runId, asked.uid, asked.weekId);
    const rowRef = db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, asked.uid, asked.weekId, asked.itemId));
    const askId = db.collection("courseWeekWork").doc().id;

    const made = await db.runTransaction(async (tx) => {
      const [recordSnap, rowSnap] = await Promise.all([tx.get(recordRef), tx.get(rowRef)]);
      const stored = recordSnap.exists ? ((recordSnap.data() ?? {}) as Record<string, unknown>) : null;
      // A record is the person's only when it says so.
      const theirs = stored && stored.uid === asked.uid && stored.runId === runId ? stored : null;
      const row = rowSnap.exists ? ((rowSnap.data() ?? {}) as Record<string, unknown>) : null;
      // With the team's marks and the asks, so a piece asked for again and read since is the version that was read, as the lock holds it.
      const [facts] = pieceFactsOf({
        pieces: [piece],
        rows: new Map([[piece.id, row]]),
        owner: { runId, uid: asked.uid },
        dueAt,
        now: clock,
        marks: pieceMarksOf(readMarksOf(theirs)),
        asks: asksFactsOf(readAsks(theirs)),
      });
      // The version the asker's page drew: a piece changed since is not asked about, and nothing is written.
      if (facts && facts.version !== asked.version) throw new AskRefusal(pieceChangedWords(pieceNameWords(kind, piece.title)), 409);
      const handedInAt = facts?.piece.handedInAt ?? null;
      if (!facts || !facts.markable || handedInAt === null) throw new AskRefusal(NOT_HANDED_IN, 409);

      const list = readAsks(theirs).get(piece.id) ?? [];
      const latest = list.length > 0 ? list[list.length - 1] : null;
      if (latest && askIsOpen(latest, handedInAt)) throw new AskRefusal(ALREADY_ASKED, 409);
      if (list.length >= ASK_LIMITS.perPiece) throw new AskRefusal("", 409, true);

      // The day's limit for whoever presses, read and claimed in this transaction.
      const limit = await noticeSlotsIn(tx, db, {
        windows: [{ key: `askagain__${actor.uid}`, limit: ASK_LIMITS.perPresserDay, windowMs: DAY_MS, refusal: askedTooManyTodayWords(ASK_LIMITS.perPresserDay) }],
        noun: "asks",
      });
      if (limit.refusal) throw new AskRefusal(limit.refusal.refusal ?? askedTooManyTodayWords(ASK_LIMITS.perPresserDay), 429);

      // Never dated before what it asks about: the send's stamp is the database's own, this clock the route's.
      const at = new Date(Math.max(clock.getTime(), handedInAt.getTime() + 1));
      const version = facts.version ? new Date(facts.version) : null;
      const copy: AskCopy | null =
        kind === "answer"
          ? null
          : { text: typeof row?.text === "string" ? row.text : "", linkUrl: typeof row?.linkUrl === "string" ? row.linkUrl : "", handedInAt };
      const entry: AskEntry = {
        id: askId,
        at,
        byUid: actor.uid,
        byRole: may.byRole,
        kind,
        why: asked.why,
        wanted: asked.wanted,
        wantedBy: asked.wantedBy,
        // A written answer's version as its readers read it now: what the first change after this keeps.
        aboutSavedAt: kind === "answer" ? facts.piece.savedAt : null,
        version,
        copy,
        remindedAt: null,
      };
      tx.set(
        recordRef,
        {
          runId,
          uid: asked.uid,
          weekId: asked.weekId,
          weekNumber,
          ...asksPatch(piece.id, [...list, entry]),
          // Asking is reading: the team's mark, at the version asked about.
          ...teamReadPatch({ read: [{ id: piece.id, version }], unread: [], byUid: actor.uid }),
        },
        { merge: true },
      );
      const remindOn = remindOnOf(asked.wantedBy);
      if (remindOn > londonDateKey(at)) {
        tx.set(
          db.collection(ASK_REMINDER_COLLECTION).doc(askReminderId({ runId, uid: asked.uid, askId })),
          askReminderRecord({ runId, uid: asked.uid, weekId: asked.weekId, itemId: piece.id, askId, remindOn, at }),
        );
      }
      limit.write();
      return entry;
    });

    // The email to the person alone, after the write and outside it: a failed send never fails the press.
    // A facilitator's own work, as `mayAskAgain` decided it: the email names its readers as the card does.
    const ownWork = facilitatesOnRun(asked.uid, gate.liveGroups);
    const emailed = await sendAskEmail(db, { runId, uid: asked.uid, weekNumber, title: piece.title, ask: made, ownWork });
    const answer: AskedAgainAnswer = { ok: true, ask: { id: made.id, at: made.at.toISOString(), wantedBy: made.wantedBy }, emailed };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof AskRefusal) {
      if (err.threeTimes) {
        const person = await db.collection("users").doc(asked.uid).get().catch(() => null);
        return NextResponse.json({ error: askedThreeTimesWords(person?.exists ? firstNameOfUser(person.data() ?? {}) : "") }, { status: err.status });
      }
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[courses asked again] not kept", runId, asked.weekId, err);
    return NextResponse.json({ error: ASK_NOT_SAVED }, { status: 500 });
  }
}
