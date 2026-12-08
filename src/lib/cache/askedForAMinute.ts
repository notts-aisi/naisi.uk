import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { unstable_cache } from "next/cache";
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
 * database saying something, including "there is nothing" (a course that is
 * not there, a term with no form): that is kept for the minute.
 *
 * Whatever goes wrong, the wrapper then calls `live`, the read this page
 * made before it was cached, unchanged: it fails or answers as it always did
 * (an error the old read threw is thrown again, one it swallowed is swallowed
 * again). Nothing but the three pages calls a wrapper made here, so every
 * other caller of `live` is untouched.
 *
 * ## What is NOT decided by a kept read
 *
 * Whether somebody can apply. A page's Apply button is a link; the apply
 * routes decide, live, on the server, from the stored records, at the moment
 * somebody applies. A page up to a minute old can offer a link a route then
 * refuses, and can never let anybody in.
 *
 * The result is shared by every visitor and cannot depend on who is asking:
 * nothing here reads a cookie, a header or the address.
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

/**
 * @param name   what the read is, and the first part of its key; unique per read.
 * @param live   the read the page made before, called as it was when this one cannot answer.
 * @param read   the same question asked of an open database; throws on any failure. Defaults to `live` for a read that already throws.
 */
export function keptForAMinute<A extends unknown[], T>(
  name: string,
  live: (...args: A) => Promise<T>,
  read: (db: Firestore, ...args: A) => Promise<T> = (_db, ...args) => live(...args),
): (...args: A) => Promise<T> {
  const kept = unstable_cache(
    async (...args: A): Promise<string> => {
      const db = getAdminDb();
      if (!db) throw new DatabaseNotAsked(name);
      return encode(await read(db, ...args));
    },
    ["kept-for-a-minute", name],
    { revalidate: KEPT_FOR_SECONDS },
  );
  return async (...args: A): Promise<T> => {
    try {
      return decode<T>(await kept(...args));
    } catch (err) {
      if (!(err instanceof DatabaseNotAsked) && (err as Error)?.name !== "DatabaseNotAsked") console.error(`[kept] ${name} failed, reading it live`, err);
      return live(...args);
    }
  };
}
