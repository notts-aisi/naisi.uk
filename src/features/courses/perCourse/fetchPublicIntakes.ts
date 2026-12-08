import "server-only";
import { cache } from "react";
import {
  emptyPublicIntakeWorld,
  readPublicIntakes,
  runIsNamedByAnIntake,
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
async function readWorld(now: Date): Promise<PublicIntakeWorld> {
  const db = getAdminDb();
  if (!db) return emptyPublicIntakeWorld();
  try {
    return await readPublicIntakes(db, now);
  } catch (err) {
    console.error("[term] fetchPublicIntakes failed, drawing the page as if no term of its own existed", err);
    return emptyPublicIntakeWorld();
  }
}

/**
 * The public reader's answer for this request. `cache` shares it between
 * everything that asks inside one request (a page, and the footer under it),
 * so a page view reads the per-course terms once however many parts ask. A
 * caller that passes a clock reads afresh.
 */
const worldOfThisRequest = cache(() => readWorld(new Date()));

export function fetchPublicIntakes(now?: Date): Promise<PublicIntakeWorld> {
  return now ? readWorld(now) : worldOfThisRequest();
}

/**
 * Whether a run is the one an intake of a per-course term names, which takes
 * no application of its own. Fails closed: no database, or a read that fails,
 * answers yes, and the page then offers no application for that run.
 */
export async function fetchRunIsNamedByAnIntake(runId: string): Promise<boolean> {
  const db = getAdminDb();
  if (!db) return false;
  return runIsNamedByAnIntake(db, runId);
}
