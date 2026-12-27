import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_DECIDE } from "@/lib/applications/intakes/decide/model";
import { parseDecideChange } from "@/lib/applications/intakes/decide/parse";
import { readDecisionPanel } from "@/lib/applications/intakes/decide/read";
import { changeDecision } from "@/lib/applications/intakes/decide/store";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * GET: one application's decide panel, for a decider alone (an admin, or this
 * intake's lead): what is chosen, what was sent, the term's other intakes, and
 * whether accepting them would be a second place. Anybody else, and the
 * applicant themselves, is told "Not found". A view-as session is refused
 * first.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId, uid } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const slow = throttleStaffRead(user.uid);
  if (slow) return slow;
  const db = getAdminDb();
  if (!db) return notConfigured();
  const view = await readDecisionPanel(db, user, roundId, programmeId, uid);
  if (!view.ok) return NextResponse.json({ error: view.error }, { status: view.status, headers: NOT_KEPT });
  return NextResponse.json({ panel: view.value }, { headers: NOT_KEPT });
}

/**
 * PUT: decide one application of an intake: choose an outcome, put it on hold,
 * clear it, or (after an interview was sent) tick Met. Nothing is emailed and
 * nothing of the applicant's own is written: a decision waits in Ready to
 * send until it is sent.
 *
 * In order: a view-as session is refused; the session (401); the ids; the
 * body (400); then ONE transaction that asks again whether the term takes
 * writes and whether the caller is a decider of this intake and not the
 * applicant ("Not found" otherwise). On a sent application an admin decides
 * alone, anybody else is refused 403 with the marker (`decide/adminFirst.ts`).
 */
export async function PUT(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId, uid } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseDecideChange(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await changeDecision(db, user, roundId, programmeId, uid, parsed.value);
    // A press refused because an admin decides it carries the marker, so the screen turns to it at once.
    if (!done.ok) return NextResponse.json({ error: done.error, ...(done.marker ? { marker: done.marker } : {}) }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, outcome: done.value.outcome, onHold: done.value.onHold }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] could not save a decision", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_DECIDE }, { status: 500, headers: NOT_KEPT });
  }
}
