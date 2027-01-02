import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { NameViewer } from "@/lib/names/staffName";
import { newVersionReadBy } from "../coursework/newVersionRead";
import type { HandedInKind } from "../coursework/pieceState";
import { weekWorkRef } from "../weekWork/own";
import { askFactsOf, askedSavedAtsOf, latestAskOf, readAsks, type AskEntry } from "./model";

/**
 * A PIECE ASKED FOR AGAIN, AS THE PERSON'S OWN SAVE ROUTES ASK ABOUT IT,
 * inside the save's own transaction and before any of its writes (the written
 * answer's save and Send, the task's save and Finish, the link box's save).
 *
 *  - `locked`: "You can change it until somebody reads it." is true on the
 *    server: once a new version handed in after the latest ask has been read
 *    since (the person's one door to the team's marks, `newVersionReadBy`),
 *    a change is refused with `READ_SINCE_LOCKED`. Decided by the mark
 *    against the latest hand-in after the ask, never against words saved and
 *    not sent, so it holds whatever the clock does: the session starting,
 *    which lets readers read words never sent on any other answer, never
 *    lifts it (`heldReadable` in `../coursework/pieceFacts.ts`). Every other
 *    piece, and a piece never asked for again, stays open as it always was.
 *  - `askedAbout`: the marks of the written answer's versions the asks were
 *    about, so the first change after an ask keeps the version asked about
 *    (`versionsToKeep`'s `askedAbout`).
 *  - `latest`: the latest ask for the piece again, or null: what a task's
 *    Finish asks whether an ask is still open (`askIsOpen`), which counts as
 *    a change to hand in.
 *
 * Reads the person's week record (and, for a piece asked for again, what the
 * door reads). A course of a combined form never holds an ask: nothing is
 * locked there.
 */
export async function ownAskIn(
  tx: Transaction,
  db: Firestore,
  input: { runId: string; uid: string; weekId: string; piece: { id: string; kind: HandedInKind }; dueAt: Date | null; viewer: NameViewer; now: Date },
): Promise<{ locked: boolean; askedAbout: Date[]; latest: AskEntry | null }> {
  const snap = await tx.get(weekWorkRef(db, input.runId, input.uid, input.weekId));
  const data = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
  // A record is the person's only when it says so.
  const asks = readAsks(data && data.uid === input.uid && data.runId === input.runId ? data : null);
  const latest = latestAskOf(asks, input.piece.id);
  if (!latest) return { locked: false, askedAbout: [], latest: null };
  const read = await newVersionReadBy(
    db,
    { runId: input.runId, uid: input.uid, weekId: input.weekId, piece: input.piece, ask: askFactsOf(latest), dueAt: input.dueAt, viewer: input.viewer, now: input.now },
    tx,
  );
  return { locked: read !== null, askedAbout: askedSavedAtsOf(asks, input.piece.id), latest };
}
