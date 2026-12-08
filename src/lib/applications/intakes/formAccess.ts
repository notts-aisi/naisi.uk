import "server-only";
import type { SessionUser } from "@/lib/firebase/session";
import { isEligibleAdmissionsReviewer } from "@/lib/firestore/users";
import { canRunTerm, roleOnProgramme } from "../access";
import { isId } from "../normalise";
import { own } from "../keys";
import type { PerCourseTermFields } from "./model";

/**
 * WHO MAY EDIT A PER-COURSE TERM'S QUESTIONS: the stand-in.
 *
 * This file is to be replaced by `isDecider` and `canEditTerm` from
 * `intakes/access.ts` when that module lands. Every caller goes through the
 * functions here and nowhere else, so the swap is this one file.
 *
 * EVERY FUNCTION DENIES BY DEFAULT. Each answers yes only when it has
 * positively established the caller is an admin, or is the named lead of the
 * intake with standing, and every other case is a no: no session, a session
 * with no uid or no role, a role not recognised, a term or intake that was
 * not handed over or cannot be read, a lead that is null or empty, a missing
 * or malformed argument, and anything that throws. Each allowed case is one
 * `return true`; nothing falls through to it.
 *
 * Whether the caller is the lead is `roleOnProgramme`'s answer, which asks
 * `isNamedWithStanding` (the combined form's own check): this file does not
 * check standing a second time.
 */

type TermHeld = Pick<PerCourseTermFields, "programmeIds" | "programmes">;

/** The shape of a session this file will look at, and nothing looser. */
function isSession(user: unknown): user is SessionUser {
  if (!user || typeof user !== "object") return false;
  const { uid, role } = user as { uid?: unknown; role?: unknown };
  return typeof uid === "string" && uid !== "" && typeof role === "string" && role !== "";
}

/** May this caller edit the term's SHARED sections? An admin alone. */
export function canEditSharedSections(user: unknown): boolean {
  try {
    if (!isSession(user)) return false;
    if (user.role !== "admin") return false;
    if (!canRunTerm(user)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Could this caller be somebody who edits questions at all: an admin, or a
 * person who meets the bar a lead is appointed behind? The cheap question a
 * route asks before it reads anything, so a member is refused before the body
 * is read. Whether they lead THIS intake is `canEditIntakeSections`'s answer.
 */
export function mayEditSomeQuestions(user: unknown): boolean {
  try {
    if (!isSession(user)) return false;
    if (canEditSharedSections(user)) return true;
    if (isEligibleAdmissionsReviewer(user)) return true;
    return false;
  } catch {
    return false;
  }
}

/** May this caller edit this intake's own sections? An admin, or its lead with standing. */
export function canEditIntakeSections(user: unknown, term: unknown, intakeId: unknown): boolean {
  try {
    if (!isSession(user)) return false;
    if (!term || typeof term !== "object") return false;
    const held = term as Partial<TermHeld>;
    if (!Array.isArray(held.programmeIds)) return false;
    if (!held.programmes || typeof held.programmes !== "object") return false;
    if (typeof intakeId !== "string" || !isId(intakeId)) return false;
    if (!held.programmeIds.includes(intakeId)) return false;
    const entry = own(held.programmes, intakeId);
    if (!entry || typeof entry !== "object") return false;
    if (user.role === "admin") return true;
    if (typeof entry.leadUid !== "string" || entry.leadUid === "") return false;
    if (roleOnProgramme(user, held as TermHeld, intakeId) === "lead") return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * May this caller open the term's form editor at all: an admin, or the lead
 * of any intake on it. It decides who is asked for a preview of a question,
 * and nothing is written on it.
 */
export function canUseFormPreview(user: unknown, term: unknown): boolean {
  try {
    if (!isSession(user)) return false;
    if (!term || typeof term !== "object") return false;
    const ids = (term as Partial<TermHeld>).programmeIds;
    if (!Array.isArray(ids)) return false;
    if (canEditSharedSections(user)) return true;
    for (const id of ids) {
      if (canEditIntakeSections(user, term, id)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Whether a term's stored document takes writes, as a sentence when it does
 * not and null when it does. A term it cannot read refuses. To be swapped for
 * the shared `termRefusesWrites` when that lands.
 */
export const TERM_BEING_CLOSED_DOWN =
  "This term is being deleted or has been archived, so its questions cannot change.";

export function termRefusesWritesHere(stored: unknown): string | null {
  try {
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return TERM_BEING_CLOSED_DOWN;
    const { destroying, archived } = stored as { destroying?: unknown; archived?: unknown };
    if (destroying !== undefined && destroying !== false) return TERM_BEING_CLOSED_DOWN;
    if (archived !== undefined && archived !== false) return TERM_BEING_CLOSED_DOWN;
    return null;
  } catch {
    return TERM_BEING_CLOSED_DOWN;
  }
}
