import { londonDayLabel } from "../londonLabels";
import { lateWords } from "../weekWork/words";
import { isHandedInKind, pieceLateBy, type PieceKind, type ReadingFacts, type ReadingState, type WeekWord } from "./pieceState";

/**
 * THE WORDS OF A PIECE'S STATE AND OF A WEEK'S ONE WORD (`./pieceState.ts`),
 * for staff: the grid's key, the chips, the hand-in lines, how late, the
 * counts, pointing a piece out, and the read marks' route's refusals. One
 * file, so the grid, both reading views and whoever decides a certificate say
 * one thing. Nothing here is read by the person whose work it is.
 *
 * Never "grade" or "score", never "flag" (an admins' note, not this), and
 * never a word saying a tool found anything in somebody's writing. Days as
 * "Thu 8 Oct", in London.
 */

/** One word for each state, as a chip says it. A typed piece with words and no mark is not read yet. */
export const READING_STATE_LABEL: Record<ReadingState, string> = {
  "not-started": "Not started",
  started: "Started",
  sent: "Sent",
  late: "Late",
  read: "Read",
  changed: "Changed",
  "asked-again": "Asked again",
  "new-version": "New version in",
  written: "Not read yet",
};

/** A week's one word, as its cell says it. */
export function weekWordLabel(word: WeekWord): string {
  return READING_STATE_LABEL[word];
}

/** One line of the grid's key: the word, and what it means. */
export type KeyLine = { word: WeekWord; label: string; means: string };

/** THE GRID'S KEY, in the order it is drawn. */
export const KEY_LINES: readonly KeyLine[] = [
  { word: "sent", label: "Sent", means: "in time, and nobody has read it yet" },
  { word: "late", label: "Late", means: "sent after the session, not read yet" },
  { word: "changed", label: "Changed", means: "after feedback, so it needs reading again" },
  { word: "read", label: "Read", means: "by somebody on the team" },
  { word: "started", label: "Started", means: "something is saved but not sent" },
  { word: "not-started", label: "Not started", means: "nothing is saved" },
  { word: "asked-again", label: "Asked again", means: "sent back, and nothing new is in yet" },
  { word: "new-version", label: "New version in", means: "sent again after it was asked for again, not read yet" },
];

/** "Sent: in time, and nobody has read it yet". */
export function keyLineWords(line: KeyLine): string {
  return `${line.label}: ${line.means}`;
}

/** Beside a piece nobody on the team has read. */
export const NOT_READ_YET = "Not read yet";

/** "Handed in on Thu 8 Oct". */
export function handedInWords(at: Date): string {
  return `Handed in on ${londonDayLabel(at)}`;
}

/** "Handed in late on Fri 9 Oct". */
export function handedInLateWords(at: Date): string {
  return `Handed in late on ${londonDayLabel(at)}`;
}

/**
 * When a handed-in piece was first handed in, and whether that was late
 * against the session it was due at: "Handed in on Thu 8 Oct", "Handed in late
 * on Fri 9 Oct"; null for a piece never handed in, or typed.
 */
export function handedInLineOf(piece: ReadingFacts): string | null {
  if (!isHandedInKind(piece.kind) || !piece.firstHandedInAt) return null;
  return pieceLateBy(piece) !== null ? handedInLateWords(piece.firstHandedInAt) : handedInWords(piece.firstHandedInAt);
}

/** "Late by 1 day", "Late by 3 days", "Late by 5 hours": how late, the house's one way (`lateWords`). */
export function lateByWords(ms: number): string {
  return `Late by ${lateWords(ms)}`;
}

/** How late a handed-in piece was, in words, or null when it was not late. */
export function pieceLateWords(piece: ReadingFacts): string | null {
  const by = pieceLateBy(piece);
  return by === null ? null : lateByWords(by);
}

/** "4 of 11 read": people, read (Read and Asked again) of read and to read together. */
export function readCountWords(read: number, of: number): string {
  return `${read} of ${of} read`;
}

// ---------------------------------------------------------------------------
// Pointing a piece out to the team
// ---------------------------------------------------------------------------

/** The two ways of pointing a piece of somebody's work out to the team. */
export const POINT_OUT_WORDS = {
  heading: "Point out to the team",
  standout: "Standout",
  "needs-a-hand": "Needs a hand",
} as const;

// ---------------------------------------------------------------------------
// The read marks' route, to staff
// ---------------------------------------------------------------------------

/** A course of a combined form keeps its reading as it was. */
export const READ_MARKS_INTAKE_ONLY = "Reading marks are kept on a course’s new pages only.";

/**
 * A piece named that the week no longer asks for, or that this reader may no
 * longer read: the week, or the reader's place on it, changed since the page
 * was drawn. Said only for a change since the page was opened.
 */
export const READ_MARK_STALE = "Somebody changed this since you opened it. Open it again to read the latest.";

/**
 * A piece, named in a staff sentence: "The written answer", "The task
 * “Find a timetable”", "The link box “Your map”", "The reflection", "The box
 * “My first step”". `title` is the block's own (a task's title, a link box's
 * label, a fill-in box's label or heading); none for the rest.
 */
export function pieceNameWords(kind: PieceKind, title = ""): string {
  const named = title.trim();
  switch (kind) {
    case "answer":
      return "The written answer";
    case "reflection":
      return "The reflection";
    case "task":
      return named ? `The task “${named}”` : "The task";
    case "linkBox":
      return named ? `The link box “${named}”` : "The link box";
    case "fillIn":
      return named ? `The box “${named}”` : "The box";
  }
}

/** A mark sent against a version that is no longer the stored one: the piece changed between drawing and the press. */
export function pieceChangedWords(piece: string): string {
  return `${piece} changed while you were reading it. Open it again to read the latest.`;
}

/** A piece that cannot be marked read: a task not finished, an answer not sent or empty, a box with nothing in it. */
export function pieceNotFinishedWords(piece: string): string {
  return `${piece} isn’t finished yet, so it isn’t marked as read.`;
}

/** The body named no week, no person, or pieces that are not ids with their versions. */
export const SAY_WHICH_PIECES = "Say whose week, which week, and which of its pieces.";

/** The write failed. */
export const READ_MARKS_NOT_SAVED = "That didn’t save. Check your connection and try again.";
