import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { lookMomentOf, markLookedAt } from "@/lib/firestore/courseLookedAt";
import { isFeedbackView } from "@/lib/surveys/feedbackTab/paths";

/**
 * "NEW SINCE YOU LAST LOOKED" ON A COURSE'S FEEDBACK TAB:
 * `POST /api/courses/runs/[runId]/looked-at` with
 * `{ view: "participants" | "facilitators" | "course", drawnAt }`, sent by the
 * view's page when the reader leaves the view (`LookedAtBeacon`). `drawnAt`
 * is the server's own time of the view's last draw, in milliseconds, as the
 * page handed it to its beacon. It records, on the caller's OWN record
 * (`courseLookedAt/{runId}__{uid}`), that they looked at that view as of the
 * EARLIER of `drawnAt` and the route's own clock (`lookMomentOf`), and never
 * moves a stored look back (`markLookedAt`: an older moment than the one
 * stored writes nothing). Nothing else is written, nobody is emailed, and
 * nothing is answered but `{ ok: true }`.
 *
 * WHY A TIME FROM A BROWSER CANNOT MARK SEEN WHAT WAS NEVER SHOWN: the record
 * is the caller's own and read for nobody else, and the moment stored is
 * never later than the route's clock when the post arrives (a later time is
 * refused). An honest beacon carries the moment of the last draw, so what
 * arrived after it stays new; any other value can only be earlier than the
 * clock, which keeps the caller's own marks new for longer.
 *
 * IN ORDER: a view-as session is refused first (`assertNotImpersonating`),
 * then the session (401), then the body before anything is read (400: no
 * view, or no `drawnAt` that is a time no later than now); then the tab's own
 * gate, every refusal the same 404 so no answer says what kind of course the
 * run is or who leads it: the run must be one an intake of a per-course term
 * names (`intakeNamingRun`), and the caller one that intake's Feedback tab
 * admits (`loadHubProgrammeRun`: an admin, or the intake's lead or a co-lead,
 * while they stand; never its reviewer, a facilitator or anybody taking part).
 *
 * A POST: no GET writes (`tests/get-handlers-readonly.test.mjs`).
 */

const NOT_FOUND = { error: "Not found" };

export async function POST(req: Request, ctx: { params: Promise<{ runId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  let view: unknown = null;
  let drawnAt: unknown = null;
  try {
    const body = (await req.json()) as unknown;
    const fields = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    view = fields.view ?? null;
    drawnAt = fields.drawnAt ?? null;
  } catch {
    view = null;
  }
  const at = lookMomentOf(drawnAt, new Date());
  if (!isFeedbackView(view) || !at) return NextResponse.json({ error: "Say which view of Feedback was looked at." }, { status: 400 });

  const { runId } = await ctx.params;
  if (!isAddressableId(runId)) return NextResponse.json(NOT_FOUND, { status: 404 });

  try {
    const intake = await intakeNamingRun(db, runId);
    if (!intake) return NextResponse.json(NOT_FOUND, { status: 404 });
    const outcome = await loadHubProgrammeRun(db, actor, intake.termId, intake.intakeId);
    if (outcome.status !== "ok" || outcome.view.run?.id !== runId) return NextResponse.json(NOT_FOUND, { status: 404 });
    await markLookedAt(db, runId, actor.uid, view, at);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[looked-at] failed:", runId, err);
    return NextResponse.json({ error: "That wasn’t saved." }, { status: 500 });
  }
}
