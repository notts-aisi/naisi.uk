import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rateLimit";
import { APPLICANT_RATE_LIMITS, readJsonBody, tooManyAttempts } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { viewOf } from "@/lib/applications/availability/model";
import { AvailabilityError, changeWeek, campusSaveOf } from "@/lib/applications/availability/store";

/**
 * `PUT { week, days, usual, campus, weekdayCampuses, weekendCampuses }`: write
 * one week of the caller's own record as painted, and their campuses with it
 * (a main campus, one of the three real campuses, and the two lists as
 * ticked: `campusSaveOf`; a save without a main campus is refused). `week` is
 * a Monday, this week or one of the next twelve. `usual` is the usual week the
 * page drew the week from: when the stored one is no longer that, nothing is
 * written and the refusal (409) carries the fresh view. Only the differences
 * from the usual week are kept, and a change clears the week's "right" mark.
 * Their own record only.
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
    const record = await changeWeek(db, user.uid, body?.week, body?.days, body?.usual, now, campus);
    return NextResponse.json({ ok: true, availability: viewOf(record, now) });
  } catch (err) {
    if (err instanceof AvailabilityError) return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
    console.error("[availability] week failed", err);
    return NextResponse.json({ error: "Could not save that week." }, { status: 500 });
  }
}
