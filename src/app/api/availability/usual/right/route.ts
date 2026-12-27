import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rateLimit";
import { APPLICANT_RATE_LIMITS, readJsonBody, tooManyAttempts } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { usualMarkOf, viewOf } from "@/lib/applications/availability/model";
import { AvailabilityError, campusSaveOf, confirmUsualWeek } from "@/lib/applications/availability/store";

/**
 * `POST { usual, days?, campus, weekdayCampuses, weekendCampuses }`: "Yes,
 * this is right" for the caller's own USUAL week, from the confirm step a
 * place leads to. `usual` is the usual week the page was drawn from; `days`,
 * when present, is the week as the person changed it there. In one
 * transaction: refused with the fresh view (409) when the stored usual week
 * has moved since the page was drawn; otherwise the changed week written as
 * the usual week, the campuses as ticked (`campusSaveOf`; a save without a
 * main campus is refused), and the mark, from the week as it now stands
 * (`confirmUsualWeek`). Their own record only: the id is the session's,
 * never the request's. A view-as session is refused first. Nothing is
 * emailed.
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
    const record = await confirmUsualWeek(db, user.uid, body?.days, body?.usual, now, campus);
    return NextResponse.json({ ok: true, availability: viewOf(record, now), confirmedAt: usualMarkOf(record).confirmedAt });
  } catch (err) {
    if (err instanceof AvailabilityError) return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
    console.error("[availability] usual week right failed", err);
    return NextResponse.json({ error: "Could not save your usual week." }, { status: 500 });
  }
}
