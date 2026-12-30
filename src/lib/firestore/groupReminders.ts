import { OFFER_REMINDERS_MOST, normalizeOfferReminder, type OfferReminderDoc } from "./offerReminders";

/**
 * CHASING ONE GROUP ANSWER BY HAND: one small record per person and group
 * email, in `courseNudges`, beside the records that chase an offer
 * (`./offerReminders.ts`), so "Remind" and "Remind everyone who hasn't
 * answered" email nobody twice and nobody more than three times about the
 * group email that asked them to accept their group.
 *
 *   courseNudges/groupremind__{runId}__{uid}__t{told}
 *
 * `told` is the moment the group email that asked them went (the seat's told
 * stamp, `allocatedEmailAt`, in milliseconds): a later group email to the same
 * person (taken off, put back and sent their group again) is another telling,
 * so another record and a count of its own, as a later offer is. CONSTRUCT-ONLY,
 * NEVER PARSE: run ids already contain `__`.
 *
 * THE SAME SHAPE AS AN OFFER'S RECORD, so the same reader reads it
 * (`normalizeOfferReminder`): the term, the intake, the run, the person and,
 * in place of the send, `told`; `count`, how many reminders went; `at` and
 * `byUid` of the latest; `reminders`, each one's `at` and `byUid` (at most
 * three); `claimedAt` and `claimedByUid`, a press's claim before its email
 * goes. No `moreTime`: a group answer is never given more time. Never an
 * address, never a word of an email.
 *
 * WHERE, AND WHY THERE: as an offer's record (`courseNudges` refuses every
 * browser both ways; written by the deciding package's routes alone through
 * the Admin SDK; read by id, so no index). No rule changes for it.
 *
 * DELETED WITH THE PERSON'S ACCOUNT (`accountDeletion.ts`, the sweep of
 * reminders by hand, by the one equality on `uid` and told apart by its
 * `kind`), and UNNAMED where it names the account as who pressed (the same
 * sweep that unnames an offer's record); and with the run's other markers
 * when the run is destroyed (`courseDeletion.ts`, by `runId`). Pure: no
 * runtime imports but the offer's record's own reader.
 */

/** The kind every record here carries, so a sweep by `uid` touches nothing else in the collection. */
export const GROUP_REMINDER_KIND = "group-remind-by-hand";

/** At most this many reminders go to one person about one group email: the offer's own cap. */
export const GROUP_REMINDERS_MOST = OFFER_REMINDERS_MOST;

/** Which telling a record chases: the told moment, in milliseconds. */
export function groupToldKey(toldAt: Date): string {
  return `t${toldAt.getTime()}`;
}

/** The record for one person's group email: the run, the person and the moment it went. */
export function groupReminderId(runId: string, uid: string, toldAt: Date): string {
  return `groupremind__${runId}__${uid}__${groupToldKey(toldAt)}`;
}

/** A stored record, read as an offer's is, with the telling it chases. */
export type GroupReminderDoc = OfferReminderDoc & { told: string };

/** A stored record, read: anything missing reads as nothing done. */
export function normalizeGroupReminder(data: Record<string, unknown>): GroupReminderDoc {
  return { ...normalizeOfferReminder(data), moreTime: [], told: typeof data.told === "string" ? data.told : "" };
}
