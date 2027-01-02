/**
 * THE PERSON'S OWN COUNTER OF CHANGES TO THEIR SESSIONS ON A RUN: the key of
 * its stored document (`courseNudges/emailrate__<key>`, judged by
 * `src/lib/email/noticeCaps.ts`). Every change to their sessions on that run,
 * their own swap and staff arranging or calling off a visit, is counted there
 * (`./limits.ts`). It holds the run and the uid in its key and no field of
 * either, so the account's deletion finds it from the person's places and the
 * run's destroy by the key's start (`visitPersonKey(runId, "")`).
 *
 * Pure, with no import, so the two deletions read the key without reaching
 * the limits' own writes.
 */
export function visitPersonKey(runId: string, personUid: string): string {
  return `visitperson__${runId}__${personUid}`;
}
