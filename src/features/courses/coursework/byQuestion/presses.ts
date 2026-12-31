import type { ByQuestionCard } from "@/lib/courses/coursework/byQuestionLoad";
import type { PointOutChoice, SaveAndNextInput } from "../saveAndNext";

/**
 * WHAT EACH PRESS IN THE COLUMN SENDS (reading by question, on an intake),
 * kept apart from the column so the suite asks the very inputs the page
 * sends. Plain: no reads, no clock, no browser.
 *
 *  - A number: the rating for the team (its note kept as it is), then the
 *    mark of read at the version drawn, through Save and next's one order.
 *  - Mark as read: the mark alone.
 *  - Standout or Needs a hand: the reader's own point-out on the piece, or
 *    null to take it off. Nothing is marked read by it.
 *  - Undo: the reader's own mark taken off (`unread`); the rating stays.
 *  - J and K: a step, and nothing sent.
 */

/** Where the column's presses go: the run, the week, the piece open. */
export type PressPlace = { runId: string; weekId: string; pieceId: string };

/** The mark of read at the version drawn; none for a piece drawn with no version. */
function readOf(card: Pick<ByQuestionCard, "version">, pieceId: string): SaveAndNextInput["read"] {
  return card.version ? [{ id: pieceId, version: card.version }] : [];
}

/** A number pressed on a written answer, by a reader who rates. Null for a card handed no rating. */
export function numberPress(place: PressPlace, card: Pick<ByQuestionCard, "uid" | "version" | "rating">, rating: number): SaveAndNextInput | null {
  if (!card.rating) return null;
  return {
    runId: place.runId,
    uid: card.uid,
    weekId: place.weekId,
    feedback: null,
    rating: { kind: "save", itemId: card.rating.itemId, rating, comment: card.rating.comment },
    read: readOf(card, place.pieceId),
  };
}

/** Mark as read, alone. */
export function markReadPress(place: PressPlace, card: Pick<ByQuestionCard, "uid" | "version">): SaveAndNextInput {
  return { runId: place.runId, uid: card.uid, weekId: place.weekId, feedback: null, rating: null, read: readOf(card, place.pieceId) };
}

/** The reader's own point-out set, or taken off with null. */
export function pointOutPress(place: PressPlace, card: Pick<ByQuestionCard, "uid">, next: PointOutChoice | null): SaveAndNextInput {
  return { runId: place.runId, uid: card.uid, weekId: place.weekId, feedback: null, rating: null, read: [], pointedOut: { [place.pieceId]: next } };
}

/** Undo: where it goes, and what it asks of the read marks' route. */
export function undoPress(place: PressPlace, card: Pick<ByQuestionCard, "uid">): { url: string; body: { uid: string; weekId: string; unread: string[] } } {
  return { url: `/api/courses/runs/${encodeURIComponent(place.runId)}/work-read`, body: { uid: card.uid, weekId: place.weekId, unread: [place.pieceId] } };
}

/** The step a key takes the outlined card: J the next, K the one before, anything else none. Never with a modifier. */
export function keyStep(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): 1 | -1 | 0 {
  if (event.ctrlKey || event.metaKey || event.altKey) return 0;
  if (event.key === "j" || event.key === "J") return 1;
  if (event.key === "k" || event.key === "K") return -1;
  return 0;
}
