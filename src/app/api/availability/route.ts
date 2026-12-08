import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rateLimit";
import { APPLICANT_RATE_LIMITS, tooManyAttempts } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { viewOf } from "@/lib/applications/availability/model";
import { readOwnAvailabilityState } from "@/lib/applications/availability/store";

/**
 * Somebody's own usual week and the weeks they can change, as the "When
 * you're free" page draws them. Their own record only: the id is the
 * session's, never the request's. A view-as session is refused first.
 */
export async function GET() {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const hit = rateLimit(`availability:read:${user.uid}`, APPLICANT_RATE_LIMITS.saveUidMax, APPLICANT_RATE_LIMITS.windowMs);
  if (!hit.ok) return tooManyAttempts(hit.retryAfterSeconds);
  try {
    const state = await readOwnAvailabilityState(db, user.uid);
    return NextResponse.json({ availability: viewOf(state.record, new Date(), state.exists) });
  } catch (err) {
    console.error("[availability] read failed", err);
    return NextResponse.json({ error: "Could not load when you’re free." }, { status: 500 });
  }
}
