import "server-only";
import {
  emptyPublicIntakeWorld,
  readPublicIntakes,
  type PublicIntakeWorld,
} from "@/lib/applications/intakes/public";
import { getAdminDb } from "@/lib/firebase/admin";

/**
 * WHAT A PUBLIC PAGE MAY BE TOLD ABOUT THE TERMS WHOSE COURSES EACH TAKE
 * THEIR OWN APPLICATIONS (`@/lib/applications/intakes/public`), for a page to
 * ask. The sibling of `fetchPublicTerm`, which answers the same question for
 * Autumn's combined form.
 *
 * It never throws and never fails open: with no database, or a read that
 * fails, the answer is the empty world, and every page then draws exactly as
 * it did before such terms existed.
 */
export async function fetchPublicIntakes(now: Date = new Date()): Promise<PublicIntakeWorld> {
  const db = getAdminDb();
  if (!db) return emptyPublicIntakeWorld();
  try {
    return await readPublicIntakes(db, now);
  } catch (err) {
    console.error("[term] fetchPublicIntakes failed, drawing the page as if no term of its own existed", err);
    return emptyPublicIntakeWorld();
  }
}
