import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import { asksFactsOf, readAsks } from "@/lib/courses/askAgain/model";
import { pieceFactsOf, weekPiecesOf, type FactsOfPiece, type PieceRef } from "@/lib/courses/coursework/pieceFacts";
import {
  READ_MARKS_INTAKE_ONLY,
  READ_MARKS_NOT_SAVED,
  READ_MARK_STALE,
  SAY_WHICH_PIECES,
  pieceChangedWords,
  pieceNameWords,
  pieceNotFinishedWords,
} from "@/lib/courses/coursework/pieceStateWords";
import {
  isPointOutKind,
  markedByOf,
  markedIdsOf,
  ownPointOuts,
  pieceMarksOf,
  pointOutPatch,
  readMarksOf,
  teamReadPatch,
  type PointOutKind,
  type PointOutRole,
} from "@/lib/courses/coursework/readMarks";
import { feedbackGate, feedbackWeekOf } from "@/lib/courses/feedback/access";
import { boxesReaderFor } from "@/lib/courses/fillInBoxes/access";
import { weekWorkRef } from "@/lib/courses/weekWork/own";
import { weekDueOf } from "@/lib/courses/weekWork/sessionDue";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { exerciseResponseId } from "@/lib/firestore/courseExercises";

/**
 * THE TEAM'S READ MARKS AND POINT-OUTS ON ONE PERSON'S WEEK:
 * `POST /api/courses/runs/[runId]/work-read` with
 * `{ uid, weekId, read?: { id, version: string | null }[], unread?: string[], pointedOut?: { [pieceId]: "standout" | "needs-a-hand" | null } }`,
 * the last of the presses "Save and next" makes
 * (`src/features/courses/coursework/saveAndNext.ts`). No form of its own.
 *
 *  - `read`: the pieces of the week the caller has read, each with the
 *    version of it their page drew (`version`, from `pieceFactsOf`), each
 *    marked read now for the whole team at that version, over any earlier
 *    mark. Asked piece by piece inside the write's transaction, by the same
 *    builder of the facts every page asks: a piece whose stored version is no
 *    longer the one sent is not marked ("{piece} changed while you were
 *    reading it."); a piece that may not be marked read in full
 *    (`readableInFull`: a task not finished, an answer not sent or empty, a
 *    box with nothing in it) is not marked ("{piece} isn’t finished yet");
 *    a piece the week no longer asks for, or a box this reader may no longer
 *    read, is not marked ("Somebody changed this since you opened it."). The
 *    rest are marked: a press is never refused whole for one piece.
 *  - `unread`: marks taken off, only where the caller made them (Undo).
 *  - `pointedOut`: the caller's own point-out on each piece named set, or
 *    taken off with null; a piece not named is left as it is. A piece the
 *    week no longer asks for is not pointed out, with the same sentence.
 * Times are the server's own. Nothing is emailed, and nothing here reaches
 * the person: the store is `src/lib/courses/coursework/readMarks.ts`.
 *
 * IN ORDER: view-as is refused first, then the session, then the body before
 * anything is read; then the one gate on whose work a reader may act on
 * (`feedbackGate`, asking `ownerFactsFromSeat` and `writtenReviewRole`): the
 * facilitators named on the person's group, the course's lead and admins,
 * never the person themselves, a facilitator's own work the lead's and
 * admins' alone, every refusal the same 404, so no answer says whose work
 * exists or what kind of course the run is; then, for those it admits, the
 * run, which must be one an intake of a per-course term names (409 and one
 * sentence otherwise: a course of a combined form keeps `firstReadAt` as it
 * was); then the person's week, 404 when it is not one written as blocks.
 *
 * It answers `{ ok: true, read, notSaved, pointedOut }`: the week's pieces
 * marked read now, by anybody; each piece named and not marked or not
 * pointed out, with why and the sentence to show; and the caller's own
 * point-outs on the week, by piece. Never anybody else's point-out, never who
 * marked what.
 */

/** Week doc ids are "w01".."w60" (`weekDocId`). */
const WEEK_ID = /^w(\d{2})$/;
const MAX_WEEK_NUMBER = 60;
/** More pieces than any week asks for. */
const MAX_PIECES = 60;
/** The longest id a call may name: an account's id is at most 128 characters, and a block's far shorter. */
const MAX_ID_LENGTH = 128;
/** A version as `pieceFactsOf` writes it: an ISO 8601 instant. */
const VERSION = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/** Why a piece named was not marked, or not pointed out. */
export type NotSavedWhy = "changed" | "not-finished" | "stale";

/** One piece named and not marked read, or not pointed out: its id, why, and the sentence to show. */
export type NotSaved = { id: string; why: NotSavedWhy; error: string };

export type WorkReadAnswer = {
  ok: true;
  /** Every piece of the week marked read now, by anybody. */
  read: string[];
  /** Each piece named and not marked or not pointed out. */
  notSaved: NotSaved[];
  /** The caller's own point-outs on the week, by piece id. */
  pointedOut: Record<string, PointOutKind>;
};

type Asked = {
  uid: string;
  weekId: string;
  weekNumber: number;
  read: Array<{ id: string; version: string | null }>;
  unread: string[];
  /** Piece id to the point-out wanted, or null to take it off. */
  pointedOut: Map<string, PointOutKind | null>;
};

async function bodyOf(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await req.json()) as unknown;
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isPieceId(id: unknown): id is string {
  return typeof id === "string" && isAddressableId(id) && id.length <= MAX_ID_LENGTH;
}

/** A list of piece ids, or null for one that is not. Absent is none. */
function idsOf(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_PIECES) return null;
  if (!value.every(isPieceId)) return null;
  return [...new Set(value)];
}

/** Whether a version is as `pieceFactsOf` writes one: an ISO 8601 instant, or null for a piece with nothing saved. */
function isVersion(version: unknown): version is string | null {
  return version === null || (typeof version === "string" && VERSION.test(version) && !Number.isNaN(Date.parse(version)));
}

/** The pieces read, each with the version drawn, or null for a list that is not. One entry a piece. Absent is none. */
function readOf(value: unknown): Array<{ id: string; version: string | null }> | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_PIECES) return null;
  const out = new Map<string, string | null>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const { id, version } = entry as Record<string, unknown>;
    if (!isPieceId(id) || !isVersion(version)) return null;
    if (out.has(id) && out.get(id) !== version) return null;
    out.set(id, version);
  }
  return [...out].map(([id, version]) => ({ id, version }));
}

/** The point-outs wanted, by piece, or null for a map that is not. Absent is none. */
function pointedOutOf(value: unknown): Map<string, PointOutKind | null> | null {
  if (value === undefined) return new Map();
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > MAX_PIECES) return null;
  const out = new Map<string, PointOutKind | null>();
  for (const [id, kind] of entries) {
    if (!isPieceId(id) || (kind !== null && !isPointOutKind(kind))) return null;
    out.set(id, kind);
  }
  return out;
}

/** What the body asks, or null for a body that does not say. */
function askedOf(body: Record<string, unknown> | null): Asked | null {
  if (!body) return null;
  const uid = typeof body.uid === "string" ? body.uid : "";
  const weekId = typeof body.weekId === "string" ? body.weekId : "";
  const match = WEEK_ID.exec(weekId);
  const weekNumber = match ? Number(match[1]) : 0;
  if (!isAddressableId(uid) || uid.length > MAX_ID_LENGTH || weekNumber < 1 || weekNumber > MAX_WEEK_NUMBER) return null;
  const read = readOf(body.read);
  const unread = idsOf(body.unread);
  const pointedOut = pointedOutOf(body.pointedOut);
  if (!read || !unread || !pointedOut || read.some(({ id }) => unread.includes(id))) return null;
  return { uid, weekId, weekNumber, read, unread, pointedOut };
}

/** Why a piece read may not be marked at the version sent, or null when it may. */
function refusalOf(facts: FactsOfPiece | undefined, version: string | null): NotSaved | null {
  if (!facts) return null;
  const name = pieceNameWords(facts.kind, facts.title);
  if (facts.version !== version) return { id: facts.id, why: "changed", error: pieceChangedWords(name) };
  if (!facts.markable) return { id: facts.id, why: "not-finished", error: pieceNotFinishedWords(name) };
  return null;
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
  const asked = askedOf(await bodyOf(req));
  if (!asked) return NextResponse.json({ error: SAY_WHICH_PIECES }, { status: 400 });

  const { runId } = await ctx.params;
  if (!isAddressableId(runId)) return notFound();

  try {
    // ---- The one gate on whose work, before anything of theirs is read, and
    //      before anything is said about the run -----------------------------
    const gate = await feedbackGate(db, actor, runId, asked.uid);
    if (!gate.ok) return notFound();

    // ---- A course of a per-course term alone -------------------------------
    if (!(await runNamedByIntake(db, runId))) return NextResponse.json({ error: READ_MARKS_INTAKE_ONLY }, { status: 409 });

    const week = await feedbackWeekOf(db, gate, asked.weekId);
    if (!week) return notFound();
    const pieces = new Map<string, PieceRef>(weekPiecesOf(week.week).map((piece) => [piece.id, piece]));
    const named = [...new Set([...asked.read.map(({ id }) => id), ...asked.pointedOut.keys()])];
    const boxesRead = named.some((id) => pieces.get(id)?.kind === "fillIn") ? (await boxesReaderFor(db, actor, runId, asked.uid)) !== null : false;
    const dueAt = weekDueOf(week.source, asked.weekNumber).at;

    const ref = weekWorkRef(db, runId, asked.uid, asked.weekId);
    const now = new Date();
    const answer = await db.runTransaction(async (tx) => {
      const asking = asked.read.map(({ id }) => pieces.get(id)).filter((piece): piece is PieceRef => piece !== undefined);
      const [record, ...rows] = await Promise.all([
        tx.get(ref),
        ...asking.map((piece) => tx.get(db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, asked.uid, asked.weekId, piece.id)))),
      ]);
      const storedData = record.exists ? ((record.data() ?? {}) as Record<string, unknown>) : null;
      // A record is the person's only when it says so.
      const theirs = storedData && storedData.uid === asked.uid && storedData.runId === runId ? storedData : null;
      const stored = readMarksOf(theirs);
      const facts = new Map(
        pieceFactsOf({
          pieces: asking,
          rows: new Map(asking.map((piece, index) => [piece.id, rows[index]?.exists ? ((rows[index].data() ?? {}) as Record<string, unknown>) : null])),
          owner: { runId, uid: asked.uid },
          dueAt,
          now,
          marks: pieceMarksOf(stored),
          // With the asks, so a piece asked for again and read since is held at the version read, as the lock holds it.
          asks: asksFactsOf(readAsks(theirs)),
          boxesRead,
        }).map((piece) => [piece.id, piece]),
      );

      // ---- Piece by piece: what is marked, and what is not, with why --------
      const notSaved = new Map<string, NotSaved>();
      const stale = (id: string) => notSaved.set(id, { id, why: "stale", error: READ_MARK_STALE });
      const marking: Array<{ id: string; version: Date | null }> = [];
      for (const { id, version } of asked.read) {
        const piece = pieces.get(id);
        // Not a piece of the week now, or a box this reader may no longer read: the page was drawn before a change.
        if (!piece || (piece.kind === "fillIn" && !boxesRead)) {
          stale(id);
          continue;
        }
        const refusal = refusalOf(facts.get(id), version);
        if (refusal) notSaved.set(id, refusal);
        else marking.push({ id, version: version === null ? null : new Date(version) });
      }
      const pointing = new Map<string, { kind: PointOutKind; role: PointOutRole } | null>();
      for (const [id, kind] of asked.pointedOut) {
        if (!pieces.has(id)) {
          if (!notSaved.has(id)) stale(id);
          continue;
        }
        pointing.set(id, kind ? { kind, role: gate.byRole } : null);
      }

      // Undo takes off only the caller's own marks.
      const unread = asked.unread.filter((id) => markedByOf(stored, id) === actor.uid);
      const ownBefore = ownPointOuts(stored, actor.uid);
      const pointOutChanges = pointOutPatch(actor.uid, pointing, ownBefore);
      const readChanges = teamReadPatch({ read: marking, unread, byUid: actor.uid });
      if (Object.keys(readChanges).length > 0 || Object.keys(pointOutChanges).length > 0) {
        tx.set(ref, { runId, uid: asked.uid, weekId: asked.weekId, weekNumber: asked.weekNumber, ...readChanges, ...pointOutChanges }, { merge: true });
      }

      const readNow = new Set([...markedIdsOf(stored).filter((id) => !unread.includes(id)), ...marking.map(({ id }) => id)]);
      const ownNow = new Map(ownBefore);
      for (const [id, entry] of pointing) {
        if (entry) ownNow.set(id, entry.kind);
        else ownNow.delete(id);
      }
      const out: WorkReadAnswer = {
        ok: true,
        read: [...pieces.keys()].filter((id) => readNow.has(id)).sort(),
        notSaved: [...notSaved.values()],
        pointedOut: Object.fromEntries([...ownNow].filter(([id]) => pieces.has(id)).sort(([a], [b]) => a.localeCompare(b))),
      };
      return out;
    });
    return NextResponse.json(answer);
  } catch (err) {
    console.error("[courses work-read] not kept", runId, asked.weekId, err);
    return NextResponse.json({ error: READ_MARKS_NOT_SAVED }, { status: 500 });
  }
}
