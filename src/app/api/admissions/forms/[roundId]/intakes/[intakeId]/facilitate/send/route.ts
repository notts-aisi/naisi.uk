import { NextResponse } from "next/server";
import { applicationsPaused } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { NOT_KEPT, throttle } from "@/lib/applications/intakes/apply/routeKit";
import * as W from "@/lib/courses/facilitating/applyWords";
import { refusalBody, sendFacilitatorApplication } from "@/lib/courses/facilitating/applicationStore";

/**
 * Send the caller's own application to facilitate the course an intake names:
 *
 *   POST - no body -> `{ ok, sentAt }`
 *
 * The applicant gate first (a view-as session, then a signed-out caller, 401,
 * and a turned-down account, 403); the limits on sends (429); the site's
 * pause on applications (503); then the send's one writer
 * (`sendFacilitatorApplication`), in one transaction: a term, an intake or a
 * run that is not there (404, the same to everybody), a waiting account or
 * one with no confirmed university email (403), a closed form, nothing
 * started or something already sent (409), an answer still to fix (400, with
 * each problem), no main campus or no confirmation of their week since they
 * started (409). Then the record is sent, with the questions as they read,
 * and the form's questions lock at the first. Its id is built from the
 * SESSION's uid. Nobody is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "send");
  if (slowed) return slowed;

  try {
    const paused = await applicationsPaused(db);
    if (paused) return NextResponse.json({ error: paused }, { status: 503, headers: NOT_KEPT });
    const sent = await sendFacilitatorApplication(db, user, roundId, intakeId, new Date());
    return NextResponse.json({ ok: true, sentAt: sent.sentAt.toISOString() }, { headers: NOT_KEPT });
  } catch (err) {
    const refused = refusalBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status, headers: NOT_KEPT });
    console.error("[facilitate] send failed", roundId, intakeId, err);
    return NextResponse.json({ error: W.COULD_NOT_SEND }, { status: 500, headers: NOT_KEPT });
  }
}
