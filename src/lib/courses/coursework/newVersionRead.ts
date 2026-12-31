import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { exerciseResponseId } from "@/lib/firestore/courseExercises";
import { accountNamesOf, nameForViewer, type NameViewer } from "@/lib/names/staffName";
import { londonDayLabel } from "../londonLabels";
import { weekWorkRef } from "../weekWork/own";
import { pieceFactsOf } from "./pieceFacts";
import { readingStateOf, type AskFacts, type HandedInKind } from "./pieceState";
import { markedByOf, markOf, pieceMarksOf, readMarksOf } from "./readMarks";

/**
 * THE ONE QUESTION THE PERSON'S OWN PAGES MAY ASK OF THE TEAM'S READ MARKS,
 * and the only door from them to `./readMarks.ts`
 * (`tests/course-read-marks.test.mjs` fails on a page or route of the
 * person's own that reaches the marks any other way, and on a second export
 * here).
 *
 * For ONE piece that was asked for again: whether its newest version, handed
 * in since the ask, has been read since it was handed in; and if so by whom,
 * as a name by the names rule for the person reading (`nameForViewer`; null
 * when that account is gone or holds no name), and on which day, in London
 * ("Mon 9 Nov"). For the person's own card ("{name} read your new version
 * on {day}, and there’s nothing more to do.") and for refusing a change once
 * that version is read.
 *
 * It answers null for a piece with no ask (`ask` is the asks' own reader's
 * answer for this piece), for a new version not read yet, and for one changed
 * since it was read. It answers nothing of point-outs, nothing of ratings or
 * the team's note, nothing of any other piece, and never a uid.
 *
 * Reads the person's week record and the piece's own row (inside `tx` when a
 * write's transaction asks), and the reader's account for their name.
 */
export async function newVersionReadBy(
  db: Firestore,
  input: {
    runId: string;
    /** Whose work: the person reading their own page. */
    uid: string;
    weekId: string;
    piece: { id: string; kind: HandedInKind };
    /** The latest ask for this piece again, or null. */
    ask: AskFacts;
    /** The start of the session the person was due at that week, or null. */
    dueAt: Date | null;
    /** Who is reading, for the names rule: the person themselves. */
    viewer: NameViewer;
    now: Date;
  },
  tx?: Transaction,
): Promise<{ name: string | null; day: string } | null> {
  if (!input.ask) return null;
  const owner = { runId: input.runId, uid: input.uid };
  const recordRef = weekWorkRef(db, input.runId, input.uid, input.weekId);
  const rowRef = db.collection("courseExerciseResponses").doc(exerciseResponseId(input.runId, input.uid, input.weekId, input.piece.id));
  const [record, row] = await Promise.all([tx ? tx.get(recordRef) : recordRef.get(), tx ? tx.get(rowRef) : rowRef.get()]);
  const stored = record.exists ? ((record.data() ?? {}) as Record<string, unknown>) : null;
  // A record is the person's only when it says so.
  const marks = readMarksOf(stored && stored.uid === input.uid && stored.runId === input.runId ? stored : null);
  const [facts] = pieceFactsOf({
    pieces: [{ id: input.piece.id, kind: input.piece.kind, title: "" }],
    rows: new Map([[input.piece.id, row.exists ? ((row.data() ?? {}) as Record<string, unknown>) : null]]),
    owner,
    dueAt: input.dueAt,
    now: input.now,
    marks: pieceMarksOf(marks),
    asks: new Map([[input.piece.id, input.ask]]),
  });
  const mark = markOf(marks, input.piece.id);
  if (!facts || !mark || readingStateOf(facts.piece, facts.ask) !== "read") return null;
  const byUid = markedByOf(marks, input.piece.id) ?? "";
  const account = byUid ? await (tx ? tx.get(db.collection("users").doc(byUid)) : db.collection("users").doc(byUid).get()) : null;
  const name = account?.exists ? nameForViewer(input.viewer, accountNamesOf(account.data() ?? {}), "") : "";
  return { name: name || null, day: londonDayLabel(mark.at) };
}
