import { READ_MARKS_NOT_SAVED } from "@/lib/courses/coursework/pieceStateWords";
import type { StaffFeedbackCard } from "@/lib/courses/feedback/model";
import { FEEDBACK_NOT_DELETED, FEEDBACK_NOT_SAVED } from "@/lib/courses/feedback/words";
import { RATING_NOT_CLEARED, RATING_NOT_SAVED } from "@/lib/courses/workRatings/words";

/**
 * "SAVE AND NEXT" IS ONE PRESS AND SEVERAL EXISTING ROUTES, in this order,
 * stopping at the first refusal with its own sentence and calling nothing
 * after it:
 *
 *  1. feedback to the person (`/api/courses/runs/[runId]/feedback`), only when
 *     the feedback box changed: a new piece, the reader's own piece changed,
 *     or the reader's own piece emptied and so deleted;
 *  2. the rating for the team (`/api/courses/runs/[runId]/work-ratings`), only
 *     for a reader the ratings' own gate admits (the lead and admins; the page
 *     knows from what it was sent) and only when the rating or its note
 *     changed;
 *  3. the team's read marks and the reader's point-outs
 *     (`/api/courses/runs/[runId]/work-read`), with every piece the view drew
 *     in full and the version of each it drew (and, for Undo on the page of
 *     one question, the reader's own marks to take off).
 *
 * THE OUTCOME SAYS WHAT WAS SAVED (`saved`), refused or not: the feedback as
 * its route answered it (so a new piece's id is never lost), the rating, and
 * the marks. After a refusal, the next press sends only what was not saved:
 * `leftToSave(input, outcome.saved)`, so the same feedback is never saved
 * twice (a box changed again since is the page's to send as a change of the
 * piece saved, by its id). Each press after a refusal is the press before it
 * less what that press saved (`leftToSave(lastInput, outcome.saved)`), never
 * the first press's input, or a feedback saved two presses back would be
 * saved again. The marks route marks what it may and answers each
 * piece it did not mark with its own sentence (`notSaved`); that is not a
 * refusal of the press.
 *
 * Each route keeps its own gate and its own refusals; nothing here decides
 * who may do what. The reading view of a person's week and the page of one
 * question both call it, so the order is decided once.
 */

export type PointOutChoice = "standout" | "needs-a-hand";

/** What changed in the feedback box: null when nothing did. */
export type FeedbackChange =
  | { kind: "create"; on: "writtenAnswer"; itemId: string; text: string }
  | { kind: "create"; on: "week"; text: string }
  | { kind: "change"; id: string; text: string }
  | { kind: "delete"; id: string };

/** What changed in the rating for the team: null when nothing did, or the reader rates nothing. */
export type RatingChange = { kind: "save"; itemId: string; rating: number; comment: string } | { kind: "clear" };

/** One piece the view drew in full, with its version as drawn (`FactsOfPiece.version`: null for a piece with no time on record, which the route takes). */
export type PieceRead = { id: string; version: string | null };

export type SaveAndNextInput = {
  runId: string;
  /** Whose week, and which ("w03"). */
  uid: string;
  weekId: string;
  feedback: FeedbackChange | null;
  rating: RatingChange | null;
  /** Every piece the view drew in full, with the version it drew, to mark read for the team. */
  read: readonly PieceRead[];
  /** The reader's own point-outs changed, by piece id: a choice, or null to take it off. Pieces left out are left as they are. */
  pointedOut?: Readonly<Record<string, PointOutChoice | null>>;
  /** Marks of the reader's own to take off (Undo on the page of one question); absent or empty: none, and none is sent. */
  unread?: readonly string[];
};

/** Which press refused. */
export type SaveAndNextStep = "feedback" | "rating" | "read";

/** What a press saved, whatever came after it. */
export type SaveAndNextSaved = {
  /** The feedback saved: the piece as its route answered it (created or changed; null when the answer held none), or the id of the piece deleted. Null when none was sent or it refused. */
  feedback: { kind: "create" | "change"; piece: StaffFeedbackCard | null } | { kind: "delete"; id: string } | null;
  /** The rating saved or cleared, as sent; null when none was sent or it refused. */
  rating: RatingChange | null;
  /** Whether the read marks' press was answered. */
  read: boolean;
};

/** A piece the marks' route did not mark, or did not point out: why, and the sentence to show. */
export type PieceNotSaved = { id: string; why: "changed" | "not-finished" | "stale"; error: string };

export type SaveAndNextOutcome =
  | { ok: true; saved: SaveAndNextSaved; read: string[]; notSaved: PieceNotSaved[]; pointedOut: Record<string, PointOutChoice> }
  | { ok: false; step: SaveAndNextStep; error: string; saved: SaveAndNextSaved };

/** How a request goes out: the browser's `fetch`, unless a caller hands another. */
export type Send = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

type Answer = { ok?: boolean; error?: string } & Record<string, unknown>;

/** One request, waited for: its answer when it says ok, or the words to show. Never the browser's own error text. */
async function press(send: Send, url: string, method: string, body: Record<string, unknown>, fallback: string): Promise<{ ok: true; answer: Answer } | { ok: false; error: string }> {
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

/** THE NEXT PRESS AFTER A REFUSAL: the same input with what was saved left out. */
export function leftToSave(input: SaveAndNextInput, saved: SaveAndNextSaved): SaveAndNextInput {
  return { ...input, feedback: saved.feedback ? null : input.feedback, rating: saved.rating ? null : input.rating };
}

// Each press outlives the page that made it: the reading view opens the next person once it is answered.
export async function saveAndNext(input: SaveAndNextInput, send: Send = (url, init) => fetch(url, { ...init, keepalive: true })): Promise<SaveAndNextOutcome> {
  const base = `/api/courses/runs/${encodeURIComponent(input.runId)}`;
  const saved: SaveAndNextSaved = { feedback: null, rating: null, read: false };

  if (input.feedback) {
    const change = input.feedback;
    const [method, body, fallback]: [string, Record<string, unknown>, string] =
      change.kind === "create"
        ? ["POST", { uid: input.uid, weekId: input.weekId, on: change.on, ...(change.on === "writtenAnswer" ? { itemId: change.itemId } : {}), text: change.text }, FEEDBACK_NOT_SAVED]
        : change.kind === "change"
          ? ["PATCH", { id: change.id, text: change.text }, FEEDBACK_NOT_SAVED]
          : ["DELETE", { id: change.id }, FEEDBACK_NOT_DELETED];
    const done = await press(send, `${base}/feedback`, method, body, fallback);
    if (!done.ok) return { ok: false, step: "feedback", error: done.error, saved };
    const piece = done.answer.piece && typeof done.answer.piece === "object" ? (done.answer.piece as StaffFeedbackCard) : null;
    saved.feedback = change.kind === "delete" ? { kind: "delete", id: change.id } : { kind: change.kind, piece };
  }

  if (input.rating) {
    const change = input.rating;
    const done =
      change.kind === "save"
        ? await press(send, `${base}/work-ratings`, "PUT", { uid: input.uid, weekId: input.weekId, itemId: change.itemId, rating: change.rating, comment: change.comment }, RATING_NOT_SAVED)
        : await press(send, `${base}/work-ratings`, "DELETE", { uid: input.uid, weekId: input.weekId }, RATING_NOT_CLEARED);
    if (!done.ok) return { ok: false, step: "rating", error: done.error, saved };
    saved.rating = change;
  }

  const done = await press(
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
  if (!done.ok) return { ok: false, step: "read", error: done.error, saved };
  saved.read = true;
  const read = Array.isArray(done.answer.read) ? done.answer.read.filter((id): id is string => typeof id === "string") : [];
  const given = done.answer.pointedOut && typeof done.answer.pointedOut === "object" ? (done.answer.pointedOut as Record<string, unknown>) : {};
  const pointedOut = Object.fromEntries(Object.entries(given).filter((entry): entry is [string, PointOutChoice] => isChoice(entry[1])));
  return { ok: true, saved, read, notSaved: notSavedOf(done.answer.notSaved), pointedOut };
}
