import type { ByQuestionCard } from "@/lib/courses/coursework/byQuestionLoad";
import type { ReadingState } from "@/lib/courses/coursework/pieceState";
import type { PieceRead, PointOutChoice, SaveAndNextInput } from "../saveAndNext";

/**
 * WHAT EACH PRESS IN THE COLUMN SENDS (reading by question, on an intake),
 * kept apart from the column so the suite drives the very inputs the page
 * sends. Each is an input of the one "Save and next" (`../saveAndNext.ts`),
 * which decides the order once for both reading views: the rating for the
 * team before the marks, stopping at the first refusal, so a mark never lands
 * for a rating that was refused. No reads, no clock, no request of its own.
 *
 *  - A number: the rating for the team, then the mark of read at the version
 *    drawn (null for a piece with no time on record, which the marks' route
 *    takes). The rating's note goes with it only while the answer is the one
 *    the note was written about: a rating of an earlier version carries none.
 *  - Mark as read: the mark alone.
 *  - Standout or Needs a hand: the reader's own point-out on the piece, or
 *    null to take it off. Nothing is marked read by it.
 *  - Undo: the reader's own mark taken off (`unread`); the rating stays. The
 *    column offers it only for a press that made the mark (`madeTheMark`),
 *    and draws the card from the server's answer to it (`readingDrawn`)
 *    until the page hands the card afresh.
 *  - J and K: a step, and nothing sent.
 *
 * Each route asks its own gate; nothing here decides who may do what. The
 * column sends no feedback through here: the feedback writer saves its own.
 */

export type { PointOutChoice };

/** Where the column's presses go: the run, the week, the piece open. */
export type PressPlace = { runId: string; weekId: string; pieceId: string };

/** The mark of read at the version drawn, a piece with no time on record included. */
function readOf(card: Pick<ByQuestionCard, "version">, pieceId: string): PieceRead[] {
  return [{ id: pieceId, version: card.version }];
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

/** Undo: the reader's own mark taken off. */
export function undoPress(place: PressPlace, card: Pick<ByQuestionCard, "uid">): SaveAndNextInput {
  return { runId: place.runId, uid: card.uid, weekId: place.weekId, feedback: null, rating: null, read: [], unread: [place.pieceId] };
}

/**
 * WHETHER A PRESS THAT MARKS THIS CARD READ MAKES THE MARK, so Undo may take
 * it off: only for a piece drawn with no mark of the team's at all (sent, late,
 * or typed and not read yet). A piece drawn read, changed since its mark, or
 * with a new version in may carry somebody else's mark, which a press stamps
 * over and no Undo on this page may take away.
 */
export function madeTheMark(state: ReadingState): boolean {
  return state === "sent" || state === "late" || state === "written";
}

/** The server's answer to an Undo on a card: whether the piece is read now, by anybody (`read` of the marks' route). */
export type UndoAnswer = { read: boolean };

/**
 * WHAT A CARD SAYS OF ITS READING: whether it is drawn read (so no Mark as
 * read), and its chip. As the page handed the card; or, after an Undo and
 * until the page hands the card afresh, as the server's answer to the Undo
 * says wherever the two disagree: a card handed before that answer may still
 * carry the mark the Undo took off (the column was drawn again between the
 * press and the Undo), so it is drawn as the answer says, with no chip until
 * the fresh drawing brings the one a fresh load draws. Never a state kept from
 * before the card was drawn again.
 */
export function readingDrawn(card: Pick<ByQuestionCard, "state" | "stateLabel">, undone: UndoAnswer | null): { read: boolean; label: string | null } {
  if (!undone || undone.read !== madeTheMark(card.state)) return { read: card.state === "read", label: card.stateLabel };
  return { read: undone.read, label: null };
}

/** Whether the card as drawn carries no mark of the team's, so a press that marks it makes the mark and Undo may take it off. */
export function drawnWithNoMark(card: Pick<ByQuestionCard, "state">, undone: UndoAnswer | null): boolean {
  return undone ? !undone.read : madeTheMark(card.state);
}

/** The step a key takes the outlined card: J the next, K the one before, anything else none. Never with a modifier. */
export function keyStep(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): 1 | -1 | 0 {
  if (event.ctrlKey || event.metaKey || event.altKey) return 0;
  if (event.key === "j" || event.key === "J") return 1;
  if (event.key === "k" || event.key === "K") return -1;
  return 0;
}
