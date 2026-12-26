import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rateLimit";
import { APPLICANT_RATE_LIMITS, readJsonBody, tooManyAttempts } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { viewOf } from "@/lib/applications/availability/model";
import { AvailabilityError, markWeekRight, campusSaveOf } from "@/lib/applications/availability/store";

/**
 * `POST { week, days, usual, campus, weekdayCampuses, weekendCampuses }`:
 * "This week is right", on the caller's own record, for the week as the
 * person sees it (`days`) and the usual week the page drew it from (`usual`):
 * saved if it differs from what is stored, and stamped, with their campuses
 * (`campusSaveOf`; a save without a main campus is refused), in one
 * transaction; refused with the fresh view if the usual week has changed
 * since. Nothing is emailed.
 */
export async function POST(req: Request) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const hit = rateLimit(`availability:write:${user.uid}`, APPLICANT_RATE_LIMITS.saveUidMax, APPLICANT_RATE_LIMITS.windowMs);
  if (!hit.ok) return tooManyAttempts(hit.retryAfterSeconds);

  const body = await readJsonBody(req);
  try {
    const campus = campusSaveOf(body);
    const now = new Date();
    const record = await markWeekRight(db, user.uid, body?.week, body?.days, body?.usual, now, campus);
    return NextResponse.json({ ok: true, availability: viewOf(record, now) });
  } catch (err) {
    if (err instanceof AvailabilityError) return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
    console.error("[availability] mark right failed", err);
    return NextResponse.json({ error: "Could not mark that week." }, { status: 500 });
  }
}
