import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { unstable_cache } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getAdminDb } from "@/lib/firebase/admin";
import { decode, encode } from "./keepJson";

/**
 * A READ THAT IS KEPT FOR A MINUTE, AND NEVER KEPT WHEN THE DATABASE COULD NOT
 * BE ASKED.
 *
 * ## Why this and not `revalidate = 60` on the page
 *
 * The public pages (home, `/courses`, a course's page) read the database, and
 * several of the reads swallow a failure and answer "nothing": no database at
 * all, or a read that did not come back. A page kept for a minute by the
 * route's own `revalidate` would keep that "nothing", and `next build` (which
 * has no database) would make the first copy of every static one of them. So
 * the pages stay rendered per request (`dynamic = "force-dynamic"`) and the
 * READS are what is kept, with Next's own data cache (`unstable_cache`, which
 * stores a result only after the function it wraps has returned: one that
 * throws is not stored, and the next call runs it again).
 *
 * ## The rule
 *
 * `read` runs INSIDE the cache and must THROW when the database could not be
 * asked or the answer did not come back. Here that is: no database handle at
 * all, or any error from `read`. Only a return is kept, and a return is the
 * database saying something, including "there is nothing" (a term with no
 * form): that is kept for the minute.
 *
 * ## An answer is never older than a minute
 *
 * Next's data cache hands back an entry of ANY age on a page rendered per
 * request and refreshes it behind the request: an old entry is marked stale,
 * not dropped, so the first visitor after a quiet spell would be shown
 * whatever the database said hours ago. So the instant the database was asked
 * is kept INSIDE the value, and an entry older than `KEPT_FOR_SECONDS` is not
 * used: the wrapper reads `live` instead, while Next refreshes the entry
 * behind that call. A visitor gets an answer the database gave within the last
 * minute, or a live one.
 *
 * ## What is kept is bounded by what exists
 *
 * The page's arguments come from the address, so a read keyed by them would
 * store one entry for every made-up address, and nothing deletes them. A read
 * can say that an answer is used but not kept (`keep`): the answer is carried
 * out of the cache by a throw, so nothing is stored, and `live` is not asked
 * a second time. A course that is not there or not published is such an
 * answer, so what is stored is bounded by the courses and runs that exist.
 *
 * ## When the cache cannot answer
 *
 * Whatever goes wrong (no handle, an error, an entry that is too old), the
 * wrapper calls `live`, the read this page made before it was cached,
 * unchanged: it fails or answers as it always did (an error the old read
 * threw is thrown again, one it swallowed is swallowed again). Nothing but
 * the three pages, the footer and the menu's count (which an intake's head
 * and its Applications tab draw too) calls a wrapper made here, so every
 * other caller of `live` is untouched. Next's own errors (a redirect, a not-found)
 * are rethrown, never read as a failure.
 *
 * Names are keys: two reads with one name would share entries, so a name used
 * twice throws when the module loads.
 *
 * ## What is NOT decided by a kept read
 *
 * Whether somebody can apply. A page's Apply button is a link; the apply
 * routes decide, live, on the server, from the stored records, at the moment
 * somebody applies. A page up to a minute old can offer a link a route then
 * refuses, and can never let anybody in.
 *
 * The result is shared by every visitor and cannot depend on who is asking:
 * nothing here reads a cookie, a header or the address. A read whose answer
 * is one person's takes that person as an ARGUMENT, so they are part of the
 * key and nobody else is ever handed their entry: the menu's count of the
 * applications waiting for one reader on one intake
 * (`@/lib/applications/intakes/menuCounts.ts`) is the one such read.
 *
 * Values cross the cache as the string `keepJson.ts` makes, so a Date, a Map
 * and a Set survive it.
 */

/** Kept for a minute, like `/links`. */
export const KEPT_FOR_SECONDS = 60;

/** The database could not be asked. Thrown inside the cache so nothing is kept. */
export class DatabaseNotAsked extends Error {
  constructor(what: string) {
    super(`${what}: the database could not be asked`);
    this.name = "DatabaseNotAsked";
  }
}

/** An answer to use and not to keep. Thrown inside the cache so nothing is stored; it carries the answer out. */
class NotKept extends Error {
  encoded: string;
  constructor(encoded: string) {
    super("an answer that is not kept");
    this.name = "NotKept";
    this.encoded = encoded;
  }
}

const NAMES = new Set<string>();

type Options<T> = {
  /** Say false for an answer that is used and not kept (see above). */
  keep?: (answer: T) => boolean;
  /** `live` logs its own failure, so this does not log it a second time. */
  liveLogs?: boolean;
};

/**
 * @param name   what the read is, and the first part of its key; unique per read.
 * @param live   the read the page made before, called as it was when this one cannot answer.
 * @param read   the same question asked of an open database; throws on any failure. Defaults to `live` for a read that already throws.
 */
export function keptForAMinute<A extends unknown[], T>(
  name: string,
  live: (...args: A) => Promise<T>,
  read: (db: Firestore, ...args: A) => Promise<T> = (_db, ...args) => live(...args),
  options: Options<T> = {},
): (...args: A) => Promise<T> {
  // Under `next dev` a module is run again when it is edited, and its names with it.
  if (NAMES.has(name) && process.env.NODE_ENV !== "development") {
    throw new Error(`keptForAMinute: the name "${name}" is used twice, and a name is a key`);
  }
  NAMES.add(name);
  const kept = unstable_cache(
    async (...args: A): Promise<string> => {
      const db = getAdminDb();
      if (!db) throw new DatabaseNotAsked(name);
      const at = Date.now();
      const answer = await read(db, ...args);
      const encoded = encode(answer);
      if (options.keep && !options.keep(answer)) throw new NotKept(encoded);
      return JSON.stringify({ at, answer: encoded });
    },
    ["kept-for-a-minute", name],
    { revalidate: KEPT_FOR_SECONDS },
  );
  return async (...args: A): Promise<T> => {
    try {
      const { at, answer } = JSON.parse(await kept(...args)) as { at: number; answer: string };
      // An entry Next is still handing back after its minute is not an answer from the last minute.
      if (Date.now() - at <= KEPT_FOR_SECONDS * 1000) return decode<T>(answer);
    } catch (err) {
      unstable_rethrow(err);
      if (err instanceof NotKept) return decode<T>(err.encoded);
      const notAsked = err instanceof DatabaseNotAsked || (err as Error)?.name === "DatabaseNotAsked";
      if (!notAsked && !options.liveLogs) console.error(`[kept] ${name} failed, reading it live`, err);
    }
    return live(...args);
  };
}
