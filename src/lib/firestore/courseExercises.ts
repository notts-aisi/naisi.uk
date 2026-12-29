/**
 * `courseExerciseResponses/{runId}__{uid}__{weekId}__{exerciseId}` — one
 * member's response to one weekly exercise. ALL writes go through server
 * routes (`allow write: if false` in rules): the response-type gate — a
 * "text" exercise must receive text, a "link" exercise a URL — compares the
 * submission against the exercise DEFINITION on the week doc, a cross-doc
 * check Firestore rules cannot express.
 *
 * The deterministic doc id makes one response per (run, member, week,
 * exercise) structural: the submit route upserts this exact path, so edits
 * replace rather than duplicate, and "editable until reviewed" is a status
 * check, not a query.
 *
 * Member content is plain text (`text`) or a validated URL (`linkUrl`) —
 * typed `string`, never `Block[]`, rendered as text nodes only. No rich
 * text, no uploads (locked product decision 7).
 *
 * ── THREE KINDS OF ROW ──────────────────────────────────────────────────────
 * The same store holds a week written as blocks' REFLECTIONS:
 * one row per reflection box, its id
 * `exerciseResponseId(runId, uid, weekId, promptId)`, `exerciseId` holding
 * the prompt's id and `kind: "reflection"`. It holds a block week's FILL-IN
 * BOXES the same way (week 6's action plan): one row
 * per box, `exerciseId` holding the box's id and `kind: "fillIn"`. A row with
 * no `kind` is an exercise answer, as every row stored before either is.
 *
 * A REFLECTION OR A FILL-IN BOX IS NEVER REVIEWED AND NEVER SENT: each is a
 * box its writer fills in as they type (its routes,
 * `runs/[runId]/reflections/[promptId]` and
 * `runs/[runId]/fill-in-boxes/[boxId]`), it never carries `submittedAt`, a
 * verdict or feedback, and nothing that reviews, queues or counts answers may
 * treat it as one. Every reader of this store says which kinds it reads: a
 * reader of answers leaves both out with `isOwnBoxResponse`, and a reader of
 * one kind asks for exactly that kind (`isReflectionResponse`,
 * `isFillInResponse`), because the two are read by different people and in
 * different ways (a reflection may be read out without its writer's name;
 * nothing says that of an action plan).
 *
 * ── A TASK AND A LINK BOX ───────────────────────────────────────────────────
 * Two more kinds of row, for a week in sections: a TASK (`kind: "task"`, one
 * row per person per Task block, `exerciseId` the block's id) holds the link
 * in `linkUrl` and the short answer in `text`, as typed, and is FINISHED by
 * "Finish the task", which stamps `firstSentAt` once and `sentAt` every
 * time, as a written answer's Send does; a task finished by a tick alone is
 * the same row with the stamps and nothing else. A LINK BOX (`kind:
 * "linkBox"`, one row per person per Link box) holds its link in `linkUrl`
 * and is done while it holds one: an emptied box deletes its row. Neither is
 * an answer: neither is reviewed, queued or counted as an answer sent, and
 * every reader of answers leaves both out with the same one question,
 * `isOwnBoxResponse`, which covers them. Whether one is handed in is
 * `isHandedIn`. Their routes are `runs/[runId]/tasks/[taskId]` (and its
 * `finish`) and `runs/[runId]/link-boxes/[boxId]`.
 * `tests/course-reflection-store-readers.test.mjs` walks the tree for a
 * reader that does not say. Deletion (an account's, and the run's destroy)
 * and the guards that refuse to renumber a run with answers read every row of
 * every kind, on purpose.
 */

/** What a row holds: an answer to an exercise (or a written answer), a reflection, a fill-in box, a task, or a link box. */
export type ResponseKind = "exercise" | "reflection" | "fillIn" | "task" | "linkBox";

/** Whether a stored row is a reflection. Only a stored "reflection" is one. */
export function isReflectionResponse(data: { kind?: unknown } | null | undefined): boolean {
  return data?.kind === "reflection";
}

/** Whether a stored row is a fill-in box. Only a stored "fillIn" is one. */
export function isFillInResponse(data: { kind?: unknown } | null | undefined): boolean {
  return data?.kind === "fillIn";
}

/** Whether a stored row is a person's own Task. Only a stored "task" is one. */
export function isTaskResponse(data: { kind?: unknown } | null | undefined): boolean {
  return data?.kind === "task";
}

/** Whether a stored row is a person's own Link box. Only a stored "linkBox" is one. */
export function isLinkBoxResponse(data: { kind?: unknown } | null | undefined): boolean {
  return data?.kind === "linkBox";
}

/** Whether a stored row is something handed in: a task, or a link box. */
export function isHandInResponse(data: { kind?: unknown } | null | undefined): boolean {
  return isTaskResponse(data) || isLinkBoxResponse(data);
}

/**
 * Whether a stored row is a box its writer fills in (a reflection, a fill-in
 * box, a task or a link box) rather than an answer: never reviewed, never
 * counted as an answer sent. Every reader of answers leaves these out by
 * asking this, so a new kind of box is left out everywhere at once.
 */
export function isOwnBoxResponse(data: { kind?: unknown } | null | undefined): boolean {
  return isReflectionResponse(data) || isFillInResponse(data) || isHandInResponse(data);
}

/**
 * Whether a task's or a link box's row is handed in: a task once "Finish the
 * task" has stamped its first finish, a link box while its row holds a link
 * (an emptied box has no row, or one kept only for an earlier version). Read
 * by when, never by what it holds, so a reader projecting the words away is
 * answered all the same.
 */
export function isHandedIn(
  data: { kind?: unknown; firstSentAt?: unknown; emptiedAt?: unknown; linkUrl?: unknown } | null | undefined,
): boolean {
  if (isTaskResponse(data)) return data?.firstSentAt !== undefined && data?.firstSentAt !== null;
  if (isLinkBoxResponse(data)) {
    if (data?.emptiedAt !== undefined && data?.emptiedAt !== null) return false;
    return typeof data?.linkUrl !== "string" || data.linkUrl.trim() !== "";
  }
  return false;
}

/**
 * Whether a reflection or fill-in box's row holds something written. A row
 * exists only while its box holds something, except one kept, emptied, only
 * for an earlier version of its words (the week stays open,
 * `src/lib/courses/weekWork/versions.ts`): that row stores `emptiedAt` and
 * an empty `text`, and reads as nothing written. A reader that projects the
 * words away is answered by `emptiedAt` alone.
 */
export function boxIsWritten(data: { kind?: unknown; text?: unknown; emptiedAt?: unknown } | null | undefined): boolean {
  if (!isOwnBoxResponse(data)) return false;
  if (data?.emptiedAt !== undefined && data?.emptiedAt !== null) return false;
  return typeof data?.text !== "string" || data.text.trim() !== "";
}

/** The most a reflection box holds, in characters. */
export const REFLECTION_MAX_CHARS = 4000;

/** The most a task's short answer holds, in characters: a reflection box's measure (its words are held to the task's own most). */
export const TASK_ANSWER_MAX_CHARS = REFLECTION_MAX_CHARS;

/** The most one fill-in box holds, in characters: a reflection box's measure. */
export const FILL_IN_MAX_CHARS = REFLECTION_MAX_CHARS;

export type ExerciseReviewStatus = "unreviewed" | "seen" | "needs-work" | "approved";

export const REVIEW_STATUSES: ExerciseReviewStatus[] = [
  "unreviewed",
  "seen",
  "needs-work",
  "approved",
];

export const REVIEW_STATUS_LABEL: Record<ExerciseReviewStatus, string> = {
  unreviewed: "Unreviewed",
  seen: "Seen",
  "needs-work": "Needs work",
  approved: "Approved",
};

/**
 * Length budgets for submissions + review feedback. The submit/review routes
 * are the security boundary; these power the client counters.
 */
export const EXERCISE_LIMITS = {
  responseText: 4000,
  linkUrl: 500,
  reviewerComment: 2000,
} as const;

export type CourseExerciseResponseDoc = {
  /** Firestore doc id: `exerciseResponseId(runId, uid, weekId, exerciseId)`. */
  id: string;
  runId: string;
  uid: string;
  /** Week doc id ("w03"), not a week number — stable across copy-forward. */
  weekId: string;
  /** The exercise's id, a reflection's prompt id or a fill-in box's id (see `kind`). */
  exerciseId: string;
  /** "reflection", "fillIn", "task" or "linkBox" only where stored; every other row is an exercise answer. */
  kind: ResponseKind;
  /**
   * Asserted by the submit route against the exercise definition — stored so
   * the review queue renders without re-reading the week doc.
   */
  responseType: "text" | "link";
  /**
   * The answer of a "text" exercise. Plain text (see module comment). Kept as
   * it was when the exercise is switched to a link answer. Its writer's own
   * read (my-exercises) sends it as stored, and their card shows only the
   * field the exercise asks for now, so after a switch back the words are in
   * the box they type in. Staff read it only through `exerciseAnswerFields`,
   * which sends it only while the row is "text".
   */
  text?: string;
  /** The answer of a "link" exercise. Passed `validateSubmissionUrl`. Kept, and read, the same way. */
  linkUrl?: string;
  submittedAt: Date | null;
  reviewStatus: ExerciseReviewStatus;
  /**
   * Singular by design — one facilitator owns a review verdict. Course code
   * deliberately never reuses the tasks vocabulary (`reviewerUids`).
   */
  reviewerUid?: string;
  /** Facilitator feedback shown to the member. */
  reviewerComment?: string;
  reviewedAt?: Date | null;
  updatedAt?: Date | null;
};

/**
 * The answer fields a row sends to STAFF (the group's queue, the review's
 * answer): for an exercise's answer, only the kind its row's type names
 * (`responseType`), so the other kind's words, left on the row when an author
 * switches the exercise between a text and a link answer, go to nobody but
 * their writer; every other kind of row (a reflection, a fill-in box, a task,
 * a link box) as stored. The writer's own read does not use this: it sends
 * both fields as stored, and the card shows the one the exercise asks for.
 */
export function exerciseAnswerFields(
  doc: Pick<CourseExerciseResponseDoc, "kind" | "responseType" | "text" | "linkUrl">,
): { text: string | null; linkUrl: string | null } {
  if (doc.kind !== "exercise") return { text: doc.text ?? null, linkUrl: doc.linkUrl ?? null };
  return {
    text: doc.responseType === "text" ? (doc.text ?? null) : null,
    linkUrl: doc.responseType === "link" ? (doc.linkUrl ?? null) : null,
  };
}

/**
 * Deterministic doc id — one response per (run, member, week, exercise),
 * structurally (see module comment). CONSTRUCT-ONLY — NEVER PARSE: every part
 * is stored as a field, and `__`-splitting is ambiguous because `slugId`-made
 * run ids already contain `__`.
 */
export function exerciseResponseId(
  runId: string,
  uid: string,
  weekId: string,
  exerciseId: string,
): string {
  return `${runId}__${uid}__${weekId}__${exerciseId}`;
}

type Raw = Record<string, unknown>;

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const obj = v as { toDate?: () => Date };
  return typeof obj?.toDate === "function" ? obj.toDate() : null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export function normalizeExerciseResponse(
  id: string,
  data: Raw,
): CourseExerciseResponseDoc {
  const reviewStatus = data.reviewStatus as ExerciseReviewStatus;
  const doc: CourseExerciseResponseDoc = {
    id,
    runId: str(data.runId),
    uid: str(data.uid),
    weekId: str(data.weekId),
    exerciseId: str(data.exerciseId),
    kind: isReflectionResponse(data) ? "reflection" : isFillInResponse(data) ? "fillIn" : isTaskResponse(data) ? "task" : isLinkBoxResponse(data) ? "linkBox" : "exercise",
    responseType: data.responseType === "link" ? "link" : "text",
    submittedAt: tsToDate(data.submittedAt),
    reviewStatus: REVIEW_STATUSES.includes(reviewStatus) ? reviewStatus : "unreviewed",
    updatedAt: tsToDate(data.updatedAt),
  };
  if (typeof data.text === "string" && data.text) {
    doc.text = data.text;
  }
  if (typeof data.linkUrl === "string" && data.linkUrl) {
    doc.linkUrl = data.linkUrl;
  }
  if (typeof data.reviewerUid === "string" && data.reviewerUid) {
    doc.reviewerUid = data.reviewerUid;
  }
  if (typeof data.reviewerComment === "string" && data.reviewerComment) {
    doc.reviewerComment = data.reviewerComment;
  }
  const reviewedAt = tsToDate(data.reviewedAt);
  if (reviewedAt) doc.reviewedAt = reviewedAt;
  return doc;
}
