import "server-only";
import type { SessionUser } from "@/lib/firebase/session";
import { own } from "../keys";
import { canEditTerm, isDecider, type IntakeAccess } from "./access";
import { isIdPart } from "./collections";
import type { PerCourseTermFields } from "./model";

/**
 * WHO MAY EDIT A PER-COURSE TERM'S QUESTIONS, asked of the shared predicates
 * (`./access.ts`) and never beside them:
 *
 *  - the SHARED sections are `canEditTerm`'s: an admin alone;
 *  - an intake's OWN sections are `isDecider`'s: an admin, or that intake's
 *    lead with standing, for that intake only.
 *
 * What this file adds is what the shared ones do not have: the shapes a
 * writer or a page hands them (a term, an intake id) read without trust, and
 * two questions asked before a term is read or when only a term is known.
 *
 * EVERY FUNCTION DENIES BY DEFAULT. Each answers yes only when it has
 * positively established the caller is an admin, or is the named lead of the
 * intake with standing, and every other case is a no: no session, a session
 * with no uid or no role, a term or intake that was not handed over or cannot
 * be read, a lead that is null or empty, a malformed argument, and anything
 * that throws. Each allowed case is one `return true`.
 */

type TermHeld = Pick<PerCourseTermFields, "programmeIds" | "programmes">;

/** The shape of a session this file will look at, and nothing looser. */
function isSession(user: unknown): user is SessionUser {
  if (!user || typeof user !== "object") return false;
  const { uid, role } = user as { uid?: unknown; role?: unknown };
  return typeof uid === "string" && uid !== "" && typeof role === "string" && role !== "";
}

/** May this caller edit the term's SHARED sections? An admin alone (`canEditTerm`). */
export function canEditSharedSections(user: unknown): boolean {
  try {
    if (!isSession(user)) return false;
    if (!canEditTerm(user)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * May this caller edit this intake's own sections? An admin, or one of its
 * leads with standing (`isDecider`), when the term holds the intake.
 */
export function canEditIntakeSections(user: unknown, termId: unknown, term: unknown, intakeId: unknown): boolean {
  try {
    if (!isSession(user)) return false;
    if (typeof termId !== "string" || termId === "") return false;
    if (!term || typeof term !== "object") return false;
    const held = term as Partial<TermHeld>;
    if (!Array.isArray(held.programmeIds)) return false;
    if (!held.programmes || typeof held.programmes !== "object") return false;
    if (!isIdPart(intakeId)) return false;
    if (!held.programmeIds.includes(intakeId)) return false;
    const entry = own(held.programmes, intakeId);
    if (!entry || typeof entry !== "object") return false;
    const access: IntakeAccess = {
      termId,
      intakeId,
      leadUid: typeof entry.leadUid === "string" && entry.leadUid !== "" ? entry.leadUid : null,
      // The co-leads lead the intake as the lead does, so they edit its own sections too.
      coLeadUids: Array.isArray(entry.coLeadUids) ? entry.coLeadUids.filter((uid): uid is string => typeof uid === "string" && uid !== "") : [],
      reviewerUids: [],
    };
    // An admin is a decider of every intake the term holds. Anybody else is
    // one only as one of the intake's named leads, so with none it is nobody.
    if (isDecider(user, access)) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * Could this caller edit questions at all: an admin, or somebody who meets
 * the bar a lead stands behind? The cheap question a route asks before it
 * reads anything, so a member is refused before the body is read. Asked of
 * the shared predicate with the caller named as the lead of a stand-in intake;
 * whether they lead THIS one is `canEditIntakeSections`'s answer.
 */
export function mayEditSomeQuestions(user: unknown): boolean {
  try {
    if (!isSession(user)) return false;
    if (canEditSharedSections(user)) return true;
    if (isDecider(user, { termId: "any-term", intakeId: "any-intake", leadUid: user.uid, coLeadUids: [], reviewerUids: [] })) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * Does this caller hold a role on this term's questions: an admin, or the
 * lead of any intake the term holds? It decides who is asked for a preview,
 * and who a writer answers with more than the one refusal. A term that cannot
 * be read gives no role to anybody, an admin included: a writer asks
 * `canEditSharedSections` of an admin on its own, before it reads further.
 */
export function mayEditOnTerm(user: unknown, termId: unknown, term: unknown): boolean {
  try {
    if (!isSession(user)) return false;
    if (!term || typeof term !== "object") return false;
    const ids = (term as Partial<TermHeld>).programmeIds;
    if (!Array.isArray(ids)) return false;
    if (canEditSharedSections(user)) return true;
    for (const id of ids) {
      if (canEditIntakeSections(user, termId, term, id)) return true;
    }
    return false;
  } catch {
    return false;
  }
}
