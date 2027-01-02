import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { markLookedAt } from "@/lib/firestore/courseLookedAt";
import { isFeedbackView } from "@/lib/surveys/feedbackTab/paths";

/**
 * "NEW SINCE YOU LAST LOOKED" ON A COURSE'S FEEDBACK TAB:
 * `POST /api/courses/runs/[runId]/looked-at` with
 * `{ view: "participants" | "facilitators" | "course" }`, sent by the view's
 * page when the reader leaves the view (`LookedAtBeacon`). It records, on the
 * caller's OWN record (`courseLookedAt/{runId}__{uid}`), that they looked at
 * that view now, by the server's clock. Nothing else is written, nobody is
 * emailed, and nothing is answered but `{ ok: true }`.
 *
 * IN ORDER: a view-as session is refused first (`assertNotImpersonating`),
 * then the session (401), then the body before anything is read (400); then
 * the tab's own gate, every refusal the same 404 so no answer says what kind
 * of course the run is or who leads it: the run must be one an intake of a
 * per-course term names (`intakeNamingRun`), and the caller one that intake's
 * Feedback tab admits (`loadHubProgrammeRun`: an admin, or the intake's lead
 * or a co-lead, while they stand; never its reviewer, a facilitator or
 * anybody taking part).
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
  try {
    const body = (await req.json()) as unknown;
    view = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).view : null;
  } catch {
    view = null;
  }
  if (!isFeedbackView(view)) return NextResponse.json({ error: "Say which view of Feedback was looked at." }, { status: 400 });

  const { runId } = await ctx.params;
  if (!isAddressableId(runId)) return NextResponse.json(NOT_FOUND, { status: 404 });

  try {
    const intake = await intakeNamingRun(db, runId);
    if (!intake) return NextResponse.json(NOT_FOUND, { status: 404 });
    const outcome = await loadHubProgrammeRun(db, actor, intake.termId, intake.intakeId);
    if (outcome.status !== "ok" || outcome.view.run?.id !== runId) return NextResponse.json(NOT_FOUND, { status: 404 });
    await markLookedAt(db, runId, actor.uid, view, new Date());
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[looked-at] failed:", runId, err);
    return NextResponse.json({ error: "That wasn’t saved." }, { status: 500 });
  }
}
