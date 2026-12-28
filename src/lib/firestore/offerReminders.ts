/**
 * CHASING ONE OFFER BY HAND: one small record per person and offer, in
 * `courseNudges`, kept so "Remind" and "Remind everyone who hasn't answered"
 * email nobody twice and nobody more than three times about one offer, and so
 * the Offers view and the decide panel can say who chased it and when.
 *
 *   courseNudges/offerremind__{runId}__{uid}__{send}
 *
 * `send` is which send of the decision the offer was (`s{reversals}_{index}`,
 * the key of that send's own email marker), so a later offer to the same
 * person, after a withdrawal or a reversal, has a record and a count of its
 * own. CONSTRUCT-ONLY, NEVER PARSE: run ids already contain `__`.
 *
 * WHERE, AND WHY THERE. `courseNudges` is where the estate's human-pressed
 * course sends keep their claims (the house rule in
 * `src/lib/firestore/schedulerMarkers.ts`), and `firestore.rules` already
 * refuses every browser both ways: written by the deciding package's routes
 * alone, through the Admin SDK, and read on the server alone. No rule changes
 * for it, and it needs no index: it is read by id.
 *
 * WHAT IT HOLDS: the term, the intake, the run, the person and the send it
 * chases; `count`, how many reminders went; `at` and `byUid` of the latest;
 * `reminders`, each one's `at` and `byUid` (at most `OFFER_REMINDERS_MOST`);
 * `claimedAt` and `claimedByUid`, a press's claim before its email goes, which
 * is what stops a second press within the claim's life from emailing them
 * again; and `moreTime`, each day given with who and when (the history says
 * each one, and the person's own application keeps only the latest who and
 * when), with each one's email claim under `claims`. Never an address, never a
 * word of an email. Each field is optional to a reader: a record missing one
 * reads as nothing done.
 *
 * DELETED WITH THE PERSON'S ACCOUNT (`src/lib/firestore/accountDeletion.ts`,
 * the sweep of reminders by hand), found by the one equality on `uid` and told
 * apart by its `kind`; and with the run's other markers when the run is
 * destroyed (`courseDeletion.ts`, by `runId`). Pure: no runtime imports.
 */

export const OFFER_REMINDERS_COLLECTION = "courseNudges";

/** The kind every record here carries, so a sweep by `uid` touches nothing else in the collection. */
export const OFFER_REMINDER_KIND = "offer-remind-by-hand";

/** At most this many reminders go to one person for one offer. */
export const OFFER_REMINDERS_MOST = 3;

/** At most this many times one offer is given more time: a bound on the record, far past any real need. */
export const OFFER_MORE_TIME_MOST = 12;

/** The record for one person's offer: the run, the person and which send of the decision it chases. */
export function offerReminderId(runId: string, uid: string, send: string): string {
  return `offerremind__${runId}__${uid}__${send}`;
}

/** Which send of a decision an offer was: the key of that send's own email marker. */
export function offerSendKey(reversals: number, index: number): string {
  return `s${reversals}_${index}`;
}

export type OfferChaseEntry = { at: Date | null; byUid: string | null };
export type OfferMoreTimeEntry = OfferChaseEntry & { replyBy: string | null };

export type OfferReminderDoc = {
  termId: string;
  intakeId: string;
  runId: string;
  uid: string;
  send: string;
  /** How many reminders went. */
  count: number;
  /** When the latest reminder went, and who pressed for it. */
  at: Date | null;
  byUid: string | null;
  /** Each reminder that went, the earliest first. */
  reminders: OfferChaseEntry[];
  /** When a press last claimed a reminder, sent or not. */
  claimedAt: Date | null;
  /** Each later day given to answer by, the earliest first. */
  moreTime: OfferMoreTimeEntry[];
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
const dayKey = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
const entries = (value: unknown, most: number): Record<string, unknown>[] =>
  Array.isArray(value) ? value.slice(0, most).filter((each): each is Record<string, unknown> => Boolean(each) && typeof each === "object") : [];

/** A stored record, read: anything missing reads as nothing done. */
export function normalizeOfferReminder(data: Record<string, unknown>): OfferReminderDoc {
  return {
    termId: text(data.termId),
    intakeId: text(data.intakeId),
    runId: text(data.runId),
    uid: text(data.uid),
    send: text(data.send),
    count: Math.min(whole(data.count), OFFER_REMINDERS_MOST),
    at: instantOf(data.at),
    byUid: text(data.byUid) || null,
    reminders: entries(data.reminders, OFFER_REMINDERS_MOST).map((each) => ({ at: instantOf(each.at), byUid: text(each.byUid) || null })),
    claimedAt: instantOf(data.claimedAt),
    moreTime: entries(data.moreTime, OFFER_MORE_TIME_MOST).map((each) => ({
      at: instantOf(each.at),
      byUid: text(each.byUid) || null,
      replyBy: dayKey(each.replyBy),
    })),
  };
}

/** How many reminders the offer has had: the count, or the list where the count is short of it (never more than three). */
export function remindersHad(record: Pick<OfferReminderDoc, "count" | "reminders"> | null): number {
  if (!record) return 0;
  return Math.min(Math.max(record.count, record.reminders.length), OFFER_REMINDERS_MOST);
}

/**
 * Whether anything of this chase reached the person, from the stored record: a reminder (counted only once its email
 * went), or a more time whose own email went (its claim under `claims` marked as gone; one kept back on a copy of the
 * site is not). A more time whose email did not go moved their day and told them nothing.
 */
export function chaseReachedThem(data: Record<string, unknown> | null | undefined): boolean {
  if (!data) return false;
  if (remindersHad(normalizeOfferReminder(data)) > 0) return true;
  const claims = data.claims;
  if (!claims || typeof claims !== "object") return false;
  return Object.values(claims as Record<string, unknown>).some((claim) => {
    if (!claim || typeof claim !== "object") return false;
    const { outcome, doneAt } = claim as Record<string, unknown>;
    return outcome === "went" || (doneAt !== undefined && doneAt !== null && outcome !== "held");
  });
}
