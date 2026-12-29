/**
 * WHICH ADMIN PAGES TAKE THE "ONE ADMIN USES A PAGE AT A TIME" LEASE.
 *
 * Every admin page does (`AdminLockUI.tsx`), because most of them are
 * editors whose saves would overwrite each other. The exception, and the only
 * ones, are an intake's review pages, its Ready to send page and its Offers page: several people review the same intake at
 * once, and every write there goes through a route whose transaction asks
 * again who may and whether a decision has been sent, and writes only the
 * caller's own review or an intake-wide setting by field. A lease on them
 * would turn reviewers away from the very pages they are appointed to use.
 * Offers' only writes are its Needs you buttons (Remind, Give more time,
 * Withdraw the offer, Remind everyone), each a route whose transaction asks
 * everything again and claims before it emails: a lease on it would only turn
 * the intake's lead away while an admin reads it.
 *
 * Pure, so a test holds both halves: these paths are exempt, and every other
 * page under `src/app/(app)/admin` still takes the lease.
 */

/** `/admin/admissions/forms/<term>/programmes/<intake>/review`, `/ready` or `/offers`, and anything under each. */
const REVIEW_PAGES = /^\/admin\/admissions\/forms\/[^/]+\/programmes\/[^/]+\/(?:review|ready|offers)(?:\/|$)/;

/** Whether the lease applies to this address. */
export function takesPageLease(pathname: string): boolean {
  if (!pathname.startsWith("/admin")) return false;
  return !REVIEW_PAGES.test(pathname);
}
