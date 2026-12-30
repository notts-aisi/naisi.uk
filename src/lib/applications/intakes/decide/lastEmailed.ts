import "server-only";
import type { Firestore } from "firebase-admin/firestore";

/**
 * WHEN EACH OF A FEW PEOPLE WAS LAST EMAILED, OF ANY KIND, read from the
 * email log (`emailSends`) for "Remind everyone who hasn't answered" on an
 * intake's Offers view: the hours are counted from the last email of any kind
 * to that person.
 *
 * ONE RANGE READ ON `sentAt` over the last 72 hours, as Sent reads
 * the log (`src/lib/messages/sent.ts`): one range on one field, so no index is
 * declared. Each row's address is matched here, on the server, against the
 * addresses of the people asked about (the address each offer went to, and
 * every address their account has on file, so an email that went to an
 * address they have changed to since they applied counts too), and
 * an email the log says never reached anybody (held on a copy of the site, or
 * kept back by the do-not-email list) is not counted.
 *
 * NOTHING OF THE LOG LEAVES THIS FILE but one moment per person asked about:
 * no address, no subject, no kind, no row, and nothing about anybody else.
 * What reaches a screen is less still: who a reminder reaches at each number
 * of hours and how many are left out (`./chase.ts`): a lead's press reads
 * the log for totals only. The table's "Last sent" and "When" come from the
 * offer's own records, never from here.
 *
 * Read for the intake's deciders alone, after the caller has asked who may.
 */

/** The longest window asked for. */
export const LAST_EMAILED_MOST_HOURS = 72;

const NEVER_REACHED = new Set(["held", "suppressed"]);

/** The log's rows over the last 72 hours, read on the first ask and kept for the next (`emailLogOnce`). */
export type EmailLogRead = () => Promise<readonly Record<string, unknown>[]>;

/**
 * THE LOG READ AT MOST ONCE for one Offers load or one press of Remind everyone, however many of its halves ask (the
 * offers' and the group answers'): each hands this to `lastEmailedWithin`, and only the first ask reads. Nothing is
 * read until somebody asks, so a half with nobody to remind still reads nothing. Kept only as long as the caller
 * keeps it: never between requests.
 */
export function emailLogOnce(db: Firestore, now: Date): EmailLogRead {
  let rows: Promise<readonly Record<string, unknown>[]> | null = null;
  return () => {
    if (!rows) {
      const since = new Date(now.getTime() - LAST_EMAILED_MOST_HOURS * 3_600_000);
      rows = db
        .collection("emailSends")
        .where("sentAt", ">=", since)
        .get()
        .then((snap) => snap.docs.map((doc) => (doc.data() ?? {}) as Record<string, unknown>));
    }
    return rows;
  };
}

/**
 * `addresses`: each person's account id and every address of theirs (the one their offer went to, and those their
 * account has on file). Answers the latest moment for each one emailed in the window. `log`: the log as this request
 * reads it once (`emailLogOnce`), or read here for this one ask.
 */
export async function lastEmailedWithin(
  db: Firestore,
  addresses: ReadonlyMap<string, readonly string[]>,
  now: Date,
  hours: number = LAST_EMAILED_MOST_HOURS,
  log: EmailLogRead = emailLogOnce(db, now),
): Promise<Map<string, Date>> {
  const out = new Map<string, Date>();
  const byAddress = new Map<string, string[]>();
  for (const [uid, theirs] of addresses) {
    for (const address of theirs) {
      const key = address.trim().toLowerCase();
      if (!key) continue;
      const known = byAddress.get(key) ?? [];
      if (!known.includes(uid)) byAddress.set(key, [...known, uid]);
    }
  }
  if (byAddress.size === 0) return out;
  const since = new Date(now.getTime() - Math.min(hours, LAST_EMAILED_MOST_HOURS) * 3_600_000);
  for (const data of await log()) {
    const to = typeof data.to === "string" ? data.to.trim().toLowerCase() : "";
    const uids = to ? byAddress.get(to) : undefined;
    if (!uids) continue;
    if (typeof data.status === "string" && NEVER_REACHED.has(data.status)) continue;
    const at = momentOf(data.sentAt);
    // The log is read over the longest window: a shorter one asked counts only its own hours.
    if (!at || at.getTime() > now.getTime() || at.getTime() < since.getTime()) continue;
    for (const uid of uids) {
      const had = out.get(uid);
      if (!had || at.getTime() > had.getTime()) out.set(uid, at);
    }
  }
  return out;
}

function momentOf(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const stamp = value as { toDate?: () => Date } | null;
  const at = stamp && typeof stamp.toDate === "function" ? stamp.toDate() : null;
  return at instanceof Date && !Number.isNaN(at.getTime()) ? at : null;
}
