import { NextResponse } from "next/server";
import { applicationsPaused, readJsonBody } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { NOTHING_TO_SAVE } from "@/lib/applications/intakes/apply/model";
import { NOT_KEPT, throttle } from "@/lib/applications/intakes/apply/routeKit";
import * as W from "@/lib/courses/facilitating/applyWords";
import { parseDraft, refusalBody, saveFacilitatorDraft } from "@/lib/courses/facilitating/applicationStore";

/**
 * Save the caller's own draft of an application to facilitate the course an
 * intake names:
 *
 *   PUT - `{ kind: "start" }` or `{ kind: "answers", answers }` -> `{ ok, created, savedAt }`
 *
 * The applicant gate first (a view-as session, then a signed-out caller, 401,
 * and a turned-down account, 403); the body, before anything is read (400);
 * the limits on saves (429); the site's pause on applications (503); then the
 * draft's one writer (`saveFacilitatorDraft`): a term, an intake or a run that
 * is not there (404, the same to everybody), a waiting account or one with
 * no confirmed university email (403), a closed form or one already sent
 * (409), an answer the question would not take (400, with its id).
 *
 * The record is the caller's, always: its id is built from the SESSION's uid,
 * so nothing in the path or the body names anybody else's. Nobody is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function PUT(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const body = parseDraft(await readJsonBody(req));
  if (!body) return NextResponse.json({ error: NOTHING_TO_SAVE }, { status: 400, headers: NOT_KEPT });
  const slowed = throttle(req, user.uid, "save");
  if (slowed) return slowed;

  try {
    const paused = await applicationsPaused(db);
    if (paused) return NextResponse.json({ error: paused }, { status: 503, headers: NOT_KEPT });
    const now = new Date();
    const saved = await saveFacilitatorDraft(db, user, roundId, intakeId, body, now);
    return NextResponse.json({ ok: true, created: saved.created, savedAt: now.toISOString() }, { headers: NOT_KEPT });
  } catch (err) {
    const refused = refusalBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status, headers: NOT_KEPT });
    // Two first saves raced, and this one lost: the record exists now, and the next save goes through.
    if ((err as { code?: number }).code === 6) return NextResponse.json({ error: W.COULD_NOT_SAVE, retry: true }, { status: 409, headers: NOT_KEPT });
    console.error("[facilitate] save failed", roundId, intakeId, err);
    return NextResponse.json({ error: W.COULD_NOT_SAVE }, { status: 500, headers: NOT_KEPT });
  }
}
