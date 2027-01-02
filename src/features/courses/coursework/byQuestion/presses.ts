import type { ByQuestionCard } from "@/lib/courses/coursework/byQuestionLoad";
import type { ReadingState } from "@/lib/courses/coursework/pieceState";
import { READ_MARKS_NOT_SAVED } from "@/lib/courses/coursework/pieceStateWords";
import { RATING_NOT_SAVED } from "@/lib/courses/workRatings/words";

/**
 * WHAT EACH PRESS IN THE COLUMN SENDS (reading by question, on an intake),
 * and the one order they go in, kept apart from the column so the suite
 * drives the very requests the page sends. No reads, no clock, and no
 * request of its own: the caller hands in how a request goes out (`send`).
 *
 *  - A number: the rating for the team (its note kept as it is), then the
 *    mark of read at the version drawn: Save and next's order, rating before
 *    marks, so a mark never lands for a rating that was refused.
 *  - Mark as read: the mark alone.
 *  - Standout or Needs a hand: the reader's own point-out on the piece, or
 *    null to take it off. Nothing is marked read by it.
 *  - Undo: the reader's own mark taken off (`unread`); the rating stays. The
 *    column offers it only for a press that made the mark (`madeTheMark`).
 *  - J and K: a step, and nothing sent.
 *
 * Each route asks its own gate; nothing here decides who may do what. The
 * column sends no feedback through here: the feedback writer saves its own.
 */

export type PointOutChoice = "standout" | "needs-a-hand";

/** Where the column's presses go: the run, the week, the piece open. */
export type PressPlace = { runId: string; weekId: string; pieceId: string };

/** One press: a rating to save first, or none; then the marks and the point-outs. */
export type PressInput = {
  runId: string;
  uid: string;
  weekId: string;
  rating: { itemId: string; rating: number; comment: string } | null;
  read: ReadonlyArray<{ id: string; version: string }>;
  pointedOut?: Readonly<Record<string, PointOutChoice | null>>;
  unread?: readonly string[];
};

/** A piece the marks' route did not mark, or did not point out: why, and the sentence to show. */
export type PieceNotSaved = { id: string; why: "changed" | "not-finished" | "stale"; error: string };

export type PressOutcome =
  | { ok: true; ratingSaved: boolean; read: string[]; notSaved: PieceNotSaved[]; pointedOut: Record<string, PointOutChoice> }
  | { ok: false; ratingSaved: boolean; error: string };

/** How a request goes out, and what comes back. */
export type Send = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** The mark of read at the version drawn; none for a piece drawn with no version. */
function readOf(card: Pick<ByQuestionCard, "version">, pieceId: string): PressInput["read"] {
  return card.version ? [{ id: pieceId, version: card.version }] : [];
}

/** A number pressed on a written answer, by a reader who rates. Null for a card handed no rating. */
export function numberPress(place: PressPlace, card: Pick<ByQuestionCard, "uid" | "version" | "rating">, rating: number): PressInput | null {
  if (!card.rating) return null;
  return {
    runId: place.runId,
    uid: card.uid,
    weekId: place.weekId,
    rating: { itemId: card.rating.itemId, rating, comment: card.rating.comment },
    read: readOf(card, place.pieceId),
  };
}

/** Mark as read, alone. */
export function markReadPress(place: PressPlace, card: Pick<ByQuestionCard, "uid" | "version">): PressInput {
  return { runId: place.runId, uid: card.uid, weekId: place.weekId, rating: null, read: readOf(card, place.pieceId) };
}

/** The reader's own point-out set, or taken off with null. */
export function pointOutPress(place: PressPlace, card: Pick<ByQuestionCard, "uid">, next: PointOutChoice | null): PressInput {
  return { runId: place.runId, uid: card.uid, weekId: place.weekId, rating: null, read: [], pointedOut: { [place.pieceId]: next } };
}

/** Undo: the reader's own mark taken off. */
export function undoPress(place: PressPlace, card: Pick<ByQuestionCard, "uid">): PressInput {
  return { runId: place.runId, uid: card.uid, weekId: place.weekId, rating: null, read: [], unread: [place.pieceId] };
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

/** The step a key takes the outlined card: J the next, K the one before, anything else none. Never with a modifier. */
export function keyStep(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): 1 | -1 | 0 {
  if (event.ctrlKey || event.metaKey || event.altKey) return 0;
  if (event.key === "j" || event.key === "J") return 1;
  if (event.key === "k" || event.key === "K") return -1;
  return 0;
}

type Answer = { ok?: boolean; error?: unknown } & Record<string, unknown>;

/** One request, waited for: its answer when it says ok, or the words to show. Never the browser's own error text. */
async function call(send: Send, url: string, method: string, body: Record<string, unknown>, fallback: string): Promise<{ ok: true; answer: Answer } | { ok: false; error: string }> {
  const res = await send(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const answer = res ? ((await res.json().catch(() => null)) as Answer | null) : null;
  if (!res || !res.ok || !answer?.ok) return { ok: false, error: typeof answer?.error === "string" && answer.error ? answer.error : fallback };
  return { ok: true, answer };
}

function isChoice(value: unknown): value is PointOutChoice {
  return value === "standout" || value === "needs-a-hand";
}

function notSavedOf(value: unknown): PieceNotSaved[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const { id, why, error } = (entry ?? {}) as Record<string, unknown>;
    return typeof id === "string" && (why === "changed" || why === "not-finished" || why === "stale") && typeof error === "string" ? [{ id, why, error }] : [];
  });
}

/** ONE PRESS, IN ORDER: the rating (when there is one), then the marks; stopping at the first refusal with its own sentence. */
export async function pressInOrder(input: PressInput, send: Send): Promise<PressOutcome> {
  const base = `/api/courses/runs/${encodeURIComponent(input.runId)}`;
  let ratingSaved = false;
  if (input.rating) {
    const done = await call(send, `${base}/work-ratings`, "PUT", { uid: input.uid, weekId: input.weekId, ...input.rating }, RATING_NOT_SAVED);
    if (!done.ok) return { ok: false, ratingSaved, error: done.error };
    ratingSaved = true;
  }
  const done = await call(
    send,
    `${base}/work-read`,
    "POST",
    {
      uid: input.uid,
      weekId: input.weekId,
      read: input.read.map(({ id, version }) => ({ id, version })),
      ...(input.unread && input.unread.length > 0 ? { unread: [...input.unread] } : {}),
      ...(input.pointedOut && Object.keys(input.pointedOut).length > 0 ? { pointedOut: { ...input.pointedOut } } : {}),
    },
    READ_MARKS_NOT_SAVED,
  );
  if (!done.ok) return { ok: false, ratingSaved, error: done.error };
  const read = Array.isArray(done.answer.read) ? done.answer.read.filter((id): id is string => typeof id === "string") : [];
  const given = done.answer.pointedOut && typeof done.answer.pointedOut === "object" ? (done.answer.pointedOut as Record<string, unknown>) : {};
  const pointedOut = Object.fromEntries(Object.entries(given).filter((entry): entry is [string, PointOutChoice] => isChoice(entry[1])));
  return { ok: true, ratingSaved, read, notSaved: notSavedOf(done.answer.notSaved), pointedOut };
}
