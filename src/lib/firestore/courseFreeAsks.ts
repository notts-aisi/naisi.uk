/**
 * ASKING ONE PERSON TO CHECK THEIR WEEK AND CAMPUSES ("Ask N people" on an
 * intake's "When people are free"): one small record per person and course
 * run, in `courseNudges`, kept so a press emails nobody twice and nobody
 * more often than the caps below.
 *
 *   courseNudges/freeconfirm__{runId}__{uid}
 *
 * WHERE, AND WHY THERE. `courseNudges` is where the estate's human-pressed
 * course sends keep their claims (the house rule in
 * `src/lib/firestore/schedulerMarkers.ts`), and `firestore.rules` already
 * refuses every browser both ways: written by the ask route alone, through
 * the Admin SDK, and read on the server alone. No rule changes for it, and it
 * needs no index: it is read by id. Its id has its own prefix, apart from the
 * reminder a combined form's Overview sends (`freeremind__…`, one a day).
 *
 * WHAT IT HOLDS, in the shape of a reminder by hand
 * (`./courseHandReminders.ts`): the run, the term and intake it was pressed
 * from, the person; `count`, how many asks are claimed and not let go (each
 * one that went, and one on its way); `day` and `dayCount`, the London day of
 * the latest claim and how many were claimed on it; `claimedAt`; and `at`
 * and `byUid` of the latest ask that went. Never an address, never a word of
 * the email.
 *
 * DELETED WITH THE PERSON'S ACCOUNT (`src/lib/firestore/accountDeletion.ts`,
 * the sweep of reminders by hand), found by the one equality on `uid` and
 * told apart by its `kind`; and with the run's other markers when the run is
 * destroyed. Pure: no runtime imports.
 */

export const FREE_ASKS_COLLECTION = "courseNudges";

/** The kind every record here carries, so a sweep by `uid` touches nothing else in the collection. */
export const FREE_ASK_KIND = "free-confirm-reminder";

/** THE CAPS, as one pair: at most this many asks to one person for one course in a London day, and this many in all. */
export const FREE_ASKS_PER_DAY = 1;
export const FREE_ASKS_IN_ALL = 3;

/** The record for one person on one run. CONSTRUCT-ONLY, NEVER PARSE: run ids already contain `__`. */
export function freeAskId(runId: string, uid: string): string {
  return `freeconfirm__${runId}__${uid}`;
}

export type FreeAskDoc = {
  runId: string;
  uid: string;
  /** Asks claimed and not let go: every one that went, and one on its way. */
  count: number;
  /** The London day (`YYYY-MM-DD`) of the latest claim, or "" for none. */
  day: string;
  /** How many were claimed on `day`. */
  dayCount: number;
  /** When the latest ask went, or null. */
  at: Date | null;
  /** Who pressed for it. */
  byUid: string | null;
  claimedAt: Date | null;
};

function instantOf(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const stamp = value as { toDate?: () => Date } | null | undefined;
  if (stamp && typeof stamp.toDate === "function") {
    const at = stamp.toDate();
    return at instanceof Date && !Number.isNaN(at.getTime()) ? at : null;
  }
  return null;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const whole = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** A stored record, read: anything missing reads as nothing asked. */
export function normalizeFreeAsk(data: Record<string, unknown>): FreeAskDoc {
  return {
    runId: text(data.runId),
    uid: text(data.uid),
    count: whole(data.count),
    day: /^\d{4}-\d{2}-\d{2}$/.test(text(data.day)) ? text(data.day) : "",
    dayCount: whole(data.dayCount),
    at: instantOf(data.at),
    byUid: text(data.byUid) || null,
    claimedAt: instantOf(data.claimedAt),
  };
}

/**
 * Which cap one more ask would pass, the day's first: `today` (as many as the
 * day allows already today), `in-all` (as many as there may ever be), or null.
 */
export function freeAskCapOf(record: Pick<FreeAskDoc, "count" | "day" | "dayCount"> | null, todayKey: string): "today" | "in-all" | null {
  if (!record) return null;
  if (record.day === todayKey && record.dayCount >= FREE_ASKS_PER_DAY) return "today";
  if (record.count >= FREE_ASKS_IN_ALL) return "in-all";
  return null;
}

/** Whether one more ask would pass a cap (`freeAskCapOf`). */
export function freeAskAtCap(record: Pick<FreeAskDoc, "count" | "day" | "dayCount"> | null, todayKey: string): boolean {
  return freeAskCapOf(record, todayKey) !== null;
}
