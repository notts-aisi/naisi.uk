import "server-only";
import { canRunTerm } from "@/lib/applications/access";
import type { SessionUser } from "@/lib/firebase/session";

/**
 * WHO MAY READ, WRITE, PUBLISH OR DELETE A COURSE'S TESTIMONIALS.
 *
 * Admins, and nobody else: not a course's author, not the lead of one of its
 * intakes, not committee. Every route asks this after the view-as guard and
 * the session check, and again inside its transaction; the page that draws
 * the tab asks it too. The public reader never does: it serves everybody and
 * returns only what is switched on. Today the answer is `canRunTerm` (role
 * admin); when the grant gets a name of its own, this is the one function
 * that changes.
 *
 * IT DENIES BY DEFAULT. It answers yes only after positively establishing an
 * admin: no session, no uid, no role, a role it does not know, an argument
 * of the wrong shape, or anything that throws is a no.
 */
export function canManageTestimonials(user: SessionUser | null | undefined): boolean {
  try {
    if (user === null || user === undefined) return false;
    if (typeof user !== "object") return false;
    if (typeof user.uid !== "string" || user.uid.length === 0) return false;
    if (typeof user.role !== "string") return false;
    if (user.role !== "admin") return false;
    if (canRunTerm(user) !== true) return false;
    return true;
  } catch {
    return false;
  }
}
