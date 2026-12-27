import "server-only";
import { keptForAMinute } from "@/lib/cache/askedForAMinute";
import { getAdminDb } from "@/lib/firebase/admin";
import type { Role, SessionUser } from "@/lib/firebase/session";
import { readIntakeWaiting } from "./review/read";

/**
 * "REVIEW N" FOR ONE READER ON ONE INTAKE, KEPT FOR A MINUTE.
 *
 * The number is the Review tab's own (`readIntakeWaiting`), and reading it
 * reads the intake's applications, reviews and decisions, so the menu, which
 * asks on every full page load, keeps it with the repository's minute cache
 * (`keptForAMinute`, `@/lib/cache/askedForAMinute`, which says how). The
 * intake's head and the row of views on its Applications tab draw the same
 * kept copy (`reviewCountFor`, `./review/applicationsCounts.ts`), so the
 * three say one number from one reading.
 *
 * KEPT PER PERSON AND PER INTAKE, NEVER SHARED. The key is the reader (`Who`:
 * their account's id, role and SU recognition, the three facts their role on
 * an intake rests on) and the intake (its term's id and its own). Two people
 * never share an entry: a reviewer's number and a decider's differ, and so
 * may two reviewers'. A change of role or recognition is another key, so a
 * lead whose standing lapses is never handed the number they had. Nothing is
 * read from the request: the caller hands the reader in.
 *
 * WHAT IS KEPT: a whole number, and the instant it was read, for 60 seconds.
 * A read that fails is never kept (the cache keeps only a return), and
 * neither is "no role here" (null), so what is kept is bounded by the roles
 * people hold. The rest of the menu (which intakes are listed, and for whom)
 * is never kept: it is asked live on every load.
 */

/** Who is asking, as far as their role on an intake goes. */
export type Who = { uid: string; role: Role; suRecognised: boolean };

export function whoOf(user: Pick<SessionUser, "uid" | "role" | "suRecognised">): Who {
  return { uid: user.uid, role: user.role, suRecognised: user.suRecognised === true };
}

/**
 * The reader as the intake's predicates ask it: the account and its standing,
 * holding no grant. Nothing on the way to the number reads a grant.
 */
function readerOf(who: Who): SessionUser {
  return {
    uid: who.uid,
    email: null,
    role: who.role,
    suRecognised: who.suRecognised,
    permissions: {
      draftNewsletter: false,
      approveNewsletter: false,
      draftEvent: false,
      approveEvent: false,
      draftCourse: false,
      approveCourse: false,
      manageMembership: false,
      circulateWorksheet: false,
    },
  };
}

/** The number read now, or null when it cannot be: the menu then draws none. */
async function liveIntakeWaiting(who: Who, termId: string, intakeId: string): Promise<number | null> {
  const db = getAdminDb();
  if (!db) return null;
  try {
    return await readIntakeWaiting(db, readerOf(who), termId, intakeId);
  } catch (err) {
    console.error("[menu] could not count an intake's applications", termId, intakeId, err);
    return null;
  }
}

export const keptIntakeWaiting = keptForAMinute(
  "intake-waiting-for-reader",
  (who: Who, termId: string, intakeId: string) => liveIntakeWaiting(who, termId, intakeId),
  (db, who: Who, termId: string, intakeId: string) => readIntakeWaiting(db, readerOf(who), termId, intakeId),
  { keep: (answer) => answer !== null, liveLogs: true },
);
