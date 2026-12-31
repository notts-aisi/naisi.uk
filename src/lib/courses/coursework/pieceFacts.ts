import "server-only";
import { FIRST_WRITTEN_FIELD } from "@/lib/legal/courseworkUse";
import {
  boxIsWritten,
  isFillInResponse,
  isHandedIn,
  isLinkBoxResponse,
  isOwnBoxResponse,
  isReflectionResponse,
  isTaskResponse,
} from "@/lib/firestore/courseExercises";
import { isBlockWeek } from "../weekBlocks/model";
import { weekFillInBoxes, weekLinkBoxes, weekReflectionPrompts, weekTaskBlocks, weekWrittenAnswers, type ReadableWeek } from "../weekBlocks/reader";
import { answerAsLastSent, holdsAny, lastSentAt, readableAnswer, type PieceFacts, type ReadVersion } from "../weekWork/versions";
import { answerPiece, instantOf, isWordCountedAnswer, readWrittenAnswer } from "../writtenAnswers/model";
import { pieceVersionOf, type AskFacts, type PieceKind, type ReadMark, type ReadingFacts, type ReadingPiece } from "./pieceState";

/**
 * THE ONE BUILDER OF THE FACTS `readingStateOf` READS, for every kind of
 * piece: from the person's stored rows of a week, the session they were due
 * at, the team's marks and the latest asks, to one `FactsOfPiece` a piece.
 * The Coursework grid, both reading views, the person's own card for a piece
 * asked for again, the read marks' route and its one door for the person all
 * build them here, so no two of them can disagree about the same piece
 * (`tests/course-piece-facts.test.mjs` walks the tree for a file that builds
 * them anywhere else).
 *
 * WHAT EACH FACT IS, kind by kind (a row is the person's own
 * `courseExerciseResponses` row for the piece; one that is not theirs, or not
 * of the piece's kind, reads as none):
 *  - A WRITTEN ANSWER. Its readers read the version `readableAnswer` gives
 *    (the latest words once the session they were due at has started; before
 *    it, the words as last sent), except one HELD at the version read: asked
 *    for again, sent since the ask and marked read since that send, its
 *    facts take the version that was read, whatever the clock does
 *    (`heldReadable`; only where the caller hands in both the marks and the
 *    asks, as every builder that hands in the marks does). `saved`: words
 *    written or a send.
 *    `savedAt`: that readable version's mark; null while they may read none
 *    of it. `firstHandedInAt`: its first send (`firstSentAt`, else the old
 *    Submit's `submittedAt`). `handedInAt`: its latest send while its readers
 *    may read a version of it, else null.
 *  - A TASK. `saved`: its row exists (words, a link, or finished by a tick).
 *    `savedAt`: the row's `updatedAt`. `firstHandedInAt`: its first finish
 *    (`firstSentAt`). `handedInAt`: its latest finish (`sentAt`) while it is
 *    finished.
 *  - A LINK BOX. `saved` and handed in while it holds a link (an emptied box
 *    has no row). `savedAt`: the row's `updatedAt`. `firstHandedInAt`: when
 *    the box first held this link (`firstWrittenAt`, kept across changes and
 *    gone with an emptied row), else `updatedAt`. `handedInAt`: `updatedAt`
 *    while it holds a link.
 *  - A REFLECTION OR A FILL-IN BOX. `saved` while it holds words
 *    (`boxIsWritten`); `savedAt` the row's `updatedAt`; never handed in.
 *  - `dueAt` is the caller's: the start of the session the person was due at
 *    that week, from their own group's calendar; null for no such session (a
 *    week before they were told their group among them), and then nothing
 *    is late.
 *
 * WHAT MAY BE MARKED READ (`markable`, by `readableInFull`, the one rule the
 * route and every page that draws a piece ask): a written answer whose
 * readable version holds words; a task finished; a link box holding a link;
 * a reflection with words in it; a fill-in box with words in it, for a reader
 * the boxes' own gate lets read them (`boxesRead`).
 *
 * `version` is the piece's version as an ISO 8601 instant (`pieceVersionOf`),
 * or null with nothing saved: what a page sends back with a mark of read, so
 * the route can refuse a mark made against a version that is no longer the
 * stored one.
 *
 * Pure: no reads, no clock of its own. Server only, beside the marks it is
 * handed.
 */

/** One piece the person's copy of a week asks of them, with its block's own title for naming it to staff. */
export type PieceRef = { id: string; kind: PieceKind; title: string };

/** Every piece a block week asks of the person, in page order: written answers, tasks, link boxes, reflections, fill-in boxes. A week written before blocks has none. */
export function weekPiecesOf(week: ReadableWeek): PieceRef[] {
  const out: PieceRef[] = [];
  if (!isBlockWeek(week)) return out;
  const seen = new Set<string>();
  const add = (id: string, kind: PieceKind, title: string) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({ id, kind, title });
  };
  for (const answer of weekWrittenAnswers(week)) add(answer.id, "answer", "");
  for (const { block } of weekTaskBlocks(week)) add(block.id, "task", block.title);
  for (const { block } of weekLinkBoxes(week)) add(block.id, "linkBox", block.label);
  for (const prompt of weekReflectionPrompts(week)) add(prompt.id, "reflection", "");
  for (const box of weekFillInBoxes(week)) add(box.id, "fillIn", box.label.trim() || box.heading);
  return out;
}

type Raw = Record<string, unknown>;

/** One piece's facts, with what a page and the route need beside its state. */
export type FactsOfPiece = ReadingPiece & {
  id: string;
  kind: PieceKind;
  title: string;
  /** The latest ask for it again, or null. */
  ask: AskFacts;
  /** Its version as an ISO 8601 instant, or null with nothing saved. */
  version: string | null;
  /** Whether a reader may mark it read now (`readableInFull`). */
  markable: boolean;
};

export type PieceFactsInput = {
  /** The pieces, as `weekPiecesOf` lists them (all of a week, or the few a page draws). */
  pieces: readonly PieceRef[];
  /** Each piece's stored row, by piece id; absent or null for none. */
  rows: ReadonlyMap<string, Raw | null>;
  /** Whose rows they must be. */
  owner: { runId: string; uid: string };
  /** The start of the session the person was due at that week, or null. */
  dueAt: Date | null;
  now: Date;
  /** The team's marks, by piece id (`pieceMarksOf`); absent or null for none, as on the person's own pages. */
  marks?: ReadonlyMap<string, ReadMark> | null;
  /** The latest ask on each piece asked for again, by piece id; absent for none. */
  asks?: ReadonlyMap<string, AskFacts> | null;
  /** Whether this reader may read the person's fill-in boxes (`boxesReaderFor`); absent, no. */
  boxesRead?: boolean;
};

/** What `readableInFull` reads of a piece: its kind, its row, and for a written answer the version its readers may read. */
export type ReadableInput = { kind: PieceKind; row: Raw | null; readable: ReadVersion | null; boxesRead: boolean };

/** THE ONE RULE OF WHAT MAY BE MARKED READ (see the module comment). `row` is the person's own row of the piece's kind, or null. */
export function readableInFull(input: ReadableInput): boolean {
  const { kind, row } = input;
  if (kind === "answer") return input.readable !== null && input.readable.words > 0;
  if (!row) return false;
  if (kind === "reflection") return isReflectionResponse(row) && boxIsWritten(row);
  if (kind === "fillIn") return input.boxesRead && isFillInResponse(row) && boxIsWritten(row);
  if (kind === "task") return isTaskResponse(row) && isHandedIn(row);
  return isLinkBoxResponse(row) && isHandedIn(row);
}

/** The person's own row of the piece's kind, or null. */
function ownRow(kind: PieceKind, data: Raw | null | undefined, owner: { runId: string; uid: string }): Raw | null {
  if (!data || data.uid !== owner.uid || data.runId !== owner.runId) return null;
  if (kind === "answer") return !isOwnBoxResponse(data) && isWordCountedAnswer(data) ? data : null;
  if (kind === "reflection") return isReflectionResponse(data) ? data : null;
  if (kind === "fillIn") return isFillInResponse(data) ? data : null;
  if (kind === "task") return isTaskResponse(data) ? data : null;
  return isLinkBoxResponse(data) ? data : null;
}

/**
 * A WRITTEN ANSWER HELD AT THE VERSION THAT WAS READ: asked for again, sent
 * since the latest ask, and marked read against that send or a later version.
 * Decided by the mark against the latest SEND after the ask, never against
 * words saved and not sent. From then on nobody's route changes it (the lock,
 * `askAgain/lock.ts`), so these facts go on taking the version that was read
 * as the one read whatever the clock does: the session starting never puts
 * words saved before the read and never sent in its place, so it never reads
 * as changed, and the lock never lifts, for words nobody sent. The version
 * read is the one `readableAnswer` gives now while the mark covers it; else
 * the words as last sent, which is what its readers read before the session.
 *
 * Only with both the asks and the marks handed in; without either, `readable`
 * as it is.
 */
function heldReadable(piece: PieceFacts, readable: ReadVersion | null, ask: AskFacts, mark: ReadMark | null): ReadVersion | null {
  const sent = lastSentAt(piece);
  if (!ask || !mark || !sent || sent.getTime() <= ask.askedAt.getTime()) return readable;
  const against = (mark.version ?? mark.at).getTime();
  // Sent again after the version marked: a new version, not read yet.
  if (sent.getTime() > against) return readable;
  const now = readable ? pieceVersionOf({ savedAt: readable.savedAt, handedInAt: sent }) : null;
  if (readable && now !== null && now.getTime() <= against) return readable;
  return answerAsLastSent(piece) ?? readable;
}

/** A piece's facts and, for a written answer, the version its readers read. */
function factsFor(
  kind: PieceKind,
  row: Raw | null,
  dueAt: Date | null,
  now: Date,
  held: { ask: AskFacts; mark: ReadMark | null } | null,
): { facts: Omit<ReadingFacts, "mark">; readable: ReadVersion | null } {
  const none = { kind, saved: false, savedAt: null, firstHandedInAt: null, handedInAt: null, dueAt };
  if (!row) return { facts: none, readable: null };
  if (kind === "answer") {
    const piece = answerPiece(readWrittenAnswer(row));
    const readableNow = readableAnswer(piece, dueAt, now);
    const readable = held ? heldReadable(piece, readableNow, held.ask, held.mark) : readableNow;
    const sent = lastSentAt(piece);
    return {
      facts: {
        kind,
        saved: holdsAny(piece) || sent !== null,
        savedAt: readable?.savedAt ?? null,
        firstHandedInAt: piece.firstSentAt ?? instantOf(row.submittedAt),
        handedInAt: readable ? sent : null,
        dueAt,
      },
      readable,
    };
  }
  const savedAt = instantOf(row.updatedAt);
  if (kind === "task") {
    const finished = isHandedIn(row);
    const first = instantOf(row.firstSentAt);
    return { facts: { kind, saved: true, savedAt, firstHandedInAt: first, handedInAt: finished ? (instantOf(row.sentAt) ?? first) : null, dueAt }, readable: null };
  }
  if (kind === "linkBox") {
    const holds = isHandedIn(row);
    return {
      facts: { kind, saved: holds, savedAt, firstHandedInAt: holds ? (instantOf(row[FIRST_WRITTEN_FIELD]) ?? savedAt) : null, handedInAt: holds ? savedAt : null, dueAt },
      readable: null,
    };
  }
  return { facts: { kind, saved: boxIsWritten(row), savedAt, firstHandedInAt: null, handedInAt: null, dueAt }, readable: null };
}

/** EVERY PIECE'S FACTS (see the module comment), in the order the pieces are given. */
export function pieceFactsOf(input: PieceFactsInput): FactsOfPiece[] {
  return input.pieces.map(({ id, kind, title }) => {
    const row = ownRow(kind, input.rows.get(id), input.owner);
    const mark = input.marks?.get(id) ?? null;
    // Held at the version read only where the caller hands in both the marks and the asks.
    const held = input.marks && input.asks ? { ask: input.asks.get(id) ?? null, mark } : null;
    const { facts, readable } = factsFor(kind, row, input.dueAt, input.now, held);
    const piece: ReadingFacts = { ...facts, mark };
    const version = pieceVersionOf(piece);
    return {
      id,
      kind,
      title,
      piece,
      ask: input.asks?.get(id) ?? null,
      version: version ? version.toISOString() : null,
      markable: readableInFull({ kind, row, readable, boxesRead: input.boxesRead === true }),
    };
  });
}
