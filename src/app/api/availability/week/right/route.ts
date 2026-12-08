import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rateLimit";
import { APPLICANT_RATE_LIMITS, readJsonBody, tooManyAttempts } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { viewOf } from "@/lib/applications/availability/model";
import { AvailabilityError, markWeekRight } from "@/lib/applications/availability/store";

/**
 * `POST { week }`: "This week is right", on the caller's own record. Stamps
 * the week as it stands, the usual week included when it has no changes of
 * its own. Nothing is emailed.
 */
export async function POST(req: Request) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const hit = rateLimit(`availability:write:${user.uid}`, APPLICANT_RATE_LIMITS.saveUidMax, APPLICANT_RATE_LIMITS.windowMs);
  if (!hit.ok) return tooManyAttempts(hit.retryAfterSeconds);

  const body = await readJsonBody(req);
  try {
    const now = new Date();
    const record = await markWeekRight(db, user.uid, body?.week, now);
    return NextResponse.json({ ok: true, availability: viewOf(record, now) });
  } catch (err) {
    if (err instanceof AvailabilityError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[availability] mark right failed", err);
    return NextResponse.json({ error: "Could not mark that week." }, { status: 500 });
  }
}
