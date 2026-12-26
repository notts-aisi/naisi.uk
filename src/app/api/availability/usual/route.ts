import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rateLimit";
import { APPLICANT_RATE_LIMITS, readJsonBody, tooManyAttempts } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { viewOf } from "@/lib/applications/availability/model";
import { AvailabilityError, changeUsualWeek, campusSaveOf } from "@/lib/applications/availability/store";

/**
 * `PUT { days, campus, weekdayCampuses, weekendCampuses }`: write the caller's
 * own usual week (seven hex strings on the grid), their main campus (one of
 * the three real campuses, never Online) and where else they can get to on
 * weekdays and at weekends, as ticked when they saved (`campusSaveOf`), in one
 * transaction. A save with no main campus is refused: the form cannot be
 * saved without it. It creates the record when there is none and leaves every
 * stored week's differences as they are. Their own record only.
 */
export async function PUT(req: Request) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const hit = rateLimit(`availability:write:${user.uid}`, APPLICANT_RATE_LIMITS.saveUidMax, APPLICANT_RATE_LIMITS.windowMs);
  if (!hit.ok) return tooManyAttempts(hit.retryAfterSeconds);

  const body = await readJsonBody(req);
  try {
    const campus = campusSaveOf(body);
    const now = new Date();
    const record = await changeUsualWeek(db, user.uid, body?.days, now, campus);
    return NextResponse.json({ ok: true, availability: viewOf(record, now) });
  } catch (err) {
    if (err instanceof AvailabilityError) return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
    console.error("[availability] usual week failed", err);
    return NextResponse.json({ error: "Could not save your usual week." }, { status: 500 });
  }
}
