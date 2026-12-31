/**
 * WHERE ONE PIECE OF SOMEBODY'S WEEK STANDS, AS THE TEAM READS IT, AND THE ONE
 * WORD FOR THEIR WEEK: the only place either is decided. The Coursework grid,
 * the reading view of a person's week, the page of one question, Home's card
 * and whoever decides a certificate ask this file, and none of them decides
 * it again (`tests/course-piece-state.test.mjs` walks the tree for one that
 * does). Its words are `./pieceStateWords.ts`; the facts it reads are built
 * in one place too, `pieceFactsOf` in `./pieceFacts.ts`.
 *
 * (A group's page has a function of its own about a piece, `pieceStateOf` in
 * `src/lib/courses/groupWeekWork/model.ts`, which says whether it is DONE.
 * This one says whether it is READ, and is named for that: `readingStateOf`.)
 *
 * ## A course of a per-course term only
 *
 * The facts this reads come from the team's read marks
 * (`courseWeekWork.teamRead`, `./readMarks.ts`), which are kept only on a run
 * an intake of a per-course term names. A course of a combined form keeps its
 * cells, its flags and `firstReadAt` exactly as they were, and is never asked
 * about here.
 *
 * ## The pieces
 *
 * HANDED IN: a written answer (sent with Send), a task (finished with "Finish
 * the task") and a link box (done while it holds a link). TYPED: a reflection
 * and a fill-in box, read as they are typed and never sent. A tick is no
 * piece.
 *
 * ## A piece's version, and a mark of read
 *
 * A piece's VERSION (`pieceVersionOf`) is the later of its last save of what
 * its readers may read now and its latest hand-in. A mark of read stores the
 * version its reader read (`ReadMark.version`, sent back by the page that
 * drew it), so anything saved or handed in after that version is CHANGED,
 * never Read, whenever the press landed. A mark stored before marks kept a
 * version is compared by when it was made.
 *
 * ## What a piece's state is
 *
 * A handed-in piece:
 *  - `not-started`: nothing saved; `started`: something saved, not handed in;
 *  - `sent`: handed in by the session it was due at, and no mark;
 *  - `late`: first handed in after that session, and no mark;
 *  - `read`: marked by somebody on the team at its version now;
 *  - `changed`: saved or handed in again after the version marked. Never
 *    stored.
 *  - With an ask for it again (`AskFacts`, the latest one): `asked-again`
 *    while nothing has been handed in since the ask; `new-version` once
 *    something has, until somebody marks it read at or after that hand-in;
 *    then `read`, or `changed` for a save after that mark's version.
 *
 * A typed piece: `not-started` (nothing written), `written` (words, no mark),
 * `read`, `changed` (saved after the version marked). An ask is never for one.
 *
 * WHAT `savedAt` IS for a written answer: the save of the words its readers
 * may read now (`readableAnswer`), so a change they cannot read yet (an edit
 * not sent, before the session) never reads as changed.
 *
 * ## The week's one word (`weekCellOf`)
 *
 * Worked out from the pieces HANDED IN (a written answer sent, a task
 * finished, a link box holding a link, and a piece asked for again). A piece
 * not finished or not sent never hides one that is, and a typed piece is
 * never handed in. Among the pieces in, the word is the one that most needs a
 * reader, in this order: New version in, Changed, Late (handed in late and
 * not read yet), Sent, Asked again, Read. With nothing handed in, the week is
 * Started when anything is begun (a reflection written among them), else Not
 * started: never Sent. A piece handed in late keeps "Handed in late on {day}"
 * for ever; only the week's word stops being Late once that piece is read.
 *
 * ## The counts (`weekCountsOf`)
 *
 * People, one word each: read is Read and Asked again (a piece asked for again
 * was read); to read is Sent, Late, Changed and New version in; "{r} of {m}
 * read" has `m` as the two together.
 *
 * Pure, with no imports and no clock of its own: every time is the caller's.
 */

/** A piece handed in, and a piece typed. */
export const HANDED_IN_KINDS = ["answer", "task", "linkBox"] as const;
export const TYPED_KINDS = ["reflection", "fillIn"] as const;
export type HandedInKind = (typeof HANDED_IN_KINDS)[number];
export type TypedKind = (typeof TYPED_KINDS)[number];
export type PieceKind = HandedInKind | TypedKind;

/** Every state a piece can be in, for the team reading it. */
export const READING_STATES = ["not-started", "started", "sent", "late", "read", "changed", "asked-again", "new-version", "written"] as const;
export type ReadingState = (typeof READING_STATES)[number];

/** Every word a person's week can carry. */
export const WEEK_WORDS = ["not-started", "started", "sent", "late", "read", "changed", "asked-again", "new-version"] as const;
export type WeekWord = (typeof WEEK_WORDS)[number];

/**
 * The team's mark of read on a piece (`teamRead[pieceId]`), as far as its
 * state cares: when it was made, and the version of the piece it was made
 * against (null for a mark stored before marks kept one).
 */
export type ReadMark = { at: Date; version: Date | null };

/**
 * THE LATEST ASK FOR A PIECE AGAIN, handed in by the asks' own reader, or null
 * with none: when it was asked, and the London day it is wanted by
 * ("YYYY-MM-DD"). Only a handed-in piece is ever asked for again.
 */
export type AskFacts = { askedAt: Date; wantedBy: string } | null;

/** What a piece's state is worked out from: times and facts, never its words. Built by `pieceFactsOf` alone. */
export type ReadingFacts = {
  kind: PieceKind;
  /** Something is saved: words, a link, a tick of a task. */
  saved: boolean;
  /** The last save of what its readers may read now; null with nothing saved or no time stored. */
  savedAt: Date | null;
  /** A handed-in piece's first hand-in; null, never. Always null for a typed piece. */
  firstHandedInAt: Date | null;
  /** Its latest hand-in while it stands handed in; null when it is not handed in now. */
  handedInAt: Date | null;
  /** When the session it was due at starts; null with no such session (nothing is late). */
  dueAt: Date | null;
  /** The team's mark of read, or null. */
  mark: ReadMark | null;
};

export function isHandedInKind(kind: PieceKind): kind is HandedInKind {
  return (HANDED_IN_KINDS as readonly string[]).includes(kind);
}

export function isTypedKind(kind: PieceKind): kind is TypedKind {
  return (TYPED_KINDS as readonly string[]).includes(kind);
}

/** Whether `at` is strictly after `than`; never, with either missing. */
function after(at: Date | null, than: Date | null): boolean {
  return at !== null && than !== null && at.getTime() > than.getTime();
}

/**
 * A PIECE'S VERSION: the later of its last save of what its readers may read
 * now and its latest hand-in; null with neither. What a page sends back with
 * a mark of read, and what the mark stores.
 */
export function pieceVersionOf(piece: Pick<ReadingFacts, "savedAt" | "handedInAt">): Date | null {
  const { savedAt, handedInAt } = piece;
  if (!savedAt) return handedInAt;
  if (!handedInAt) return savedAt;
  return handedInAt.getTime() > savedAt.getTime() ? handedInAt : savedAt;
}

/** What a mark was made against: the version it stores, else when it was made. */
function markedAt(mark: ReadMark): Date {
  return mark.version ?? mark.at;
}

/**
 * HOW LATE A HANDED-IN PIECE WAS, in milliseconds after the start of the
 * session it was due at, by its FIRST hand-in; null when it was not late, was
 * never handed in, is typed, or has no such session.
 */
export function pieceLateBy(piece: ReadingFacts): number | null {
  if (!isHandedInKind(piece.kind) || !piece.firstHandedInAt || !piece.dueAt) return null;
  const by = piece.firstHandedInAt.getTime() - piece.dueAt.getTime();
  return by > 0 ? by : null;
}

/** To read again since the mark: a save, or a hand-in, after the version it was made against. */
function changedSince(piece: ReadingFacts, mark: ReadMark): boolean {
  const against = markedAt(mark);
  return after(piece.savedAt, against) || after(piece.handedInAt, against);
}

/** WHERE ONE PIECE STANDS FOR THE TEAM READING IT (see the module comment). `ask` is the latest ask for it again, for a handed-in piece. */
export function readingStateOf(piece: ReadingFacts, ask: AskFacts = null): ReadingState {
  if (isTypedKind(piece.kind)) {
    if (!piece.saved) return "not-started";
    if (!piece.mark) return "written";
    return changedSince(piece, piece.mark) ? "changed" : "read";
  }
  if (ask) {
    // Nothing handed in since the ask: it was read, and nothing new is in.
    if (!after(piece.handedInAt, ask.askedAt)) return "asked-again";
    const mark = piece.mark;
    // Marked against a version before the new one came in, or not at all: it is to read.
    if (!mark || after(piece.handedInAt, markedAt(mark))) return "new-version";
    return changedSince(piece, mark) ? "changed" : "read";
  }
  if (!piece.handedInAt) return piece.saved ? "started" : "not-started";
  if (piece.mark) return changedSince(piece, piece.mark) ? "changed" : "read";
  return pieceLateBy(piece) !== null ? "late" : "sent";
}

/** Where a state sits in the counts: read, to read, or neither (nothing in to read). */
export function readingOf(state: ReadingState | WeekWord): "read" | "to-read" | null {
  if (state === "read" || state === "asked-again") return "read";
  if (state === "sent" || state === "late" || state === "changed" || state === "new-version" || state === "written") return "to-read";
  return null;
}

/** One piece of a week, with the latest ask for it again (absent or null for none). */
export type ReadingPiece = { piece: ReadingFacts; ask?: AskFacts };

/** The states of a piece handed in, in the order a week's word takes them: the one that most needs a reader first. */
const HANDED_IN_ORDER: readonly WeekWord[] = ["new-version", "changed", "late", "sent", "asked-again", "read"];

/**
 * A PERSON'S WEEK IN ONE WORD (see the module comment), from every piece the
 * week asks of them; null for a week that asks for nothing to be handed in or
 * written.
 */
export function weekCellOf(pieces: readonly ReadingPiece[]): WeekWord | null {
  if (pieces.length === 0) return null;
  const states = pieces.map(({ piece, ask }) => readingStateOf(piece, ask ?? null));
  // A piece is in when it is a piece to hand in and its state says it is handed in.
  const inStates = new Set(states.filter((state, index) => isHandedInKind(pieces[index].piece.kind) && (HANDED_IN_ORDER as readonly string[]).includes(state)));
  for (const word of HANDED_IN_ORDER) if (inStates.has(word)) return word;
  return states.some((state) => state !== "not-started") ? "started" : "not-started";
}

/** How a set of weeks reads: by word, and read and to read, people counted once each. */
export type WeekCounts = {
  byWord: Record<WeekWord, number>;
  /** Read and Asked again. */
  read: number;
  /** Sent, Late, Changed and New version in. */
  toRead: number;
  /** Read and to read together: the `m` of "{r} of {m} read". */
  of: number;
};

/** THE COUNTS of one word a person (null for a person whose week asks for nothing). */
export function weekCountsOf(words: readonly (WeekWord | null)[]): WeekCounts {
  const byWord = Object.fromEntries(WEEK_WORDS.map((word) => [word, 0])) as Record<WeekWord, number>;
  let read = 0;
  let toRead = 0;
  for (const word of words) {
    if (word === null) continue;
    byWord[word] += 1;
    const reading = readingOf(word);
    if (reading === "read") read += 1;
    else if (reading === "to-read") toRead += 1;
  }
  return { byWord, read, toRead, of: read + toRead };
}
