import "server-only";
import type { NextResponse } from "next/server";
import { requireApplicant, type Caller } from "@/lib/admissions/applicantSession";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";

/**
 * THE GATE OF EVERY ROUTE THAT SERVES AN APPLICANT TO AN INTAKE: their own
 * application, their saved answers, their ranking, their week.
 *
 *  - A VIEW-AS SESSION IS REFUSED FIRST (`assertNotImpersonating`). An
 *    application is its owner's, and view-as borrows the member's session,
 *    so whatever such a route read or wrote would be the member's own, read
 *    or written by somebody else.
 *  - Then the applicant lane's own bar (`requireApplicant`): a signed-out
 *    caller is refused (401), a rejected account is refused (403), and a
 *    pending account is let through, because the whole funnel is register,
 *    then apply.
 *
 * It is also a MARKER. `tests/applications-boundary.test.mjs` makes every file
 * that calls it a root of the walk that holds what the committee thinks and
 * does about applicants (`./staffCollections.ts`) out of an applicant's
 * reach, and fails a route under an applicant's path that reads an intake's
 * applications without calling it. So an applicant route for an intake MUST
 * gate through this, and nothing else: a route that gated some other way
 * would be walked by nobody.
 */
export async function requireIntakeApplicant(): Promise<Caller | NextResponse> {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  return requireApplicant();
}
