/**
 * THE ONE REMINDER OF A PIECE ASKED FOR AGAIN: its record, one per ask, in
 * `courseNudges` (closed to every browser), written by the asking route in
 * the ask's own transaction and read by the job that sends it
 * (`src/lib/scheduler/jobs/askedAgainReminders.ts`, which ships switched
 * off).
 *
 *   courseNudges/askagain__{runId}__{uid}__{askId}
 *   { kind: "ask-again-reminder", runId, uid, weekId, itemId, askId,
 *     remindOn (the London day before the day wanted, "YYYY-MM-DD"),
 *     createdAt, claimedAt (null until the job takes it), sentAt (null until
 *     it went), skipped (null, or why it was not sent) }
 *
 * The job finds the day's records by two equalities (`kind` and `remindOn`).
 * An ask wanted by tomorrow has no reminder: its day before is the day it was
 * asked, and the ask's own email says the day.
 *
 * WHAT TAKES IT AWAY: the person's account (by `uid`,
 * `deleteAskAgainReminders` in `src/lib/firestore/accountDeletion.ts`) and
 * the run's destroy (every `courseNudges` record of the run, by `runId`).
 *
 * Pure: no imports.
 */

export const ASK_REMINDER_KIND = "ask-again-reminder";

/** The job's id, as the scheduler's list names it. */
export const ASKED_AGAIN_REMINDERS_JOB_ID = "courses-asked-again-reminders";

export const ASK_REMINDER_COLLECTION = "courseNudges";

/** One ask's own id is unique, so the person and the run are named only to keep the record findable by eye. */
export function askReminderId(input: { runId: string; uid: string; askId: string }): string {
  return `askagain__${input.runId}__${input.uid}__${input.askId}`;
}

/** One reminder record, as the job reads it. */
export type AskReminder = {
  id: string;
  runId: string;
  uid: string;
  weekId: string;
  itemId: string;
  askId: string;
  remindOn: string;
  claimed: boolean;
  sent: boolean;
};

/** A stored record, or null for one not of the shape. */
export function readAskReminder(id: string, data: Record<string, unknown> | null | undefined): AskReminder | null {
  if (!data || data.kind !== ASK_REMINDER_KIND) return null;
  const text = (key: string) => (typeof data[key] === "string" ? (data[key] as string) : "");
  const reminder = {
    id,
    runId: text("runId"),
    uid: text("uid"),
    weekId: text("weekId"),
    itemId: text("itemId"),
    askId: text("askId"),
    remindOn: text("remindOn"),
    claimed: data.claimedAt != null,
    sent: data.sentAt != null,
  };
  return reminder.runId && reminder.uid && reminder.weekId && reminder.itemId && reminder.askId && reminder.remindOn ? reminder : null;
}

/** A new record, as the asking route writes it. */
export function askReminderRecord(input: { runId: string; uid: string; weekId: string; itemId: string; askId: string; remindOn: string; at: Date }): Record<string, unknown> {
  return {
    kind: ASK_REMINDER_KIND,
    runId: input.runId,
    uid: input.uid,
    weekId: input.weekId,
    itemId: input.itemId,
    askId: input.askId,
    remindOn: input.remindOn,
    createdAt: input.at,
    claimedAt: null,
    sentAt: null,
    skipped: null,
  };
}
