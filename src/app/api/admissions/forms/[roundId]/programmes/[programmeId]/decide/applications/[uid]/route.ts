import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_DECIDE } from "@/lib/applications/intakes/decide/model";
import { parseDecideChange } from "@/lib/applications/intakes/decide/parse";
import { changeDecision } from "@/lib/applications/intakes/decide/store";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";

/**
 * Decide one application of an intake: choose an outcome, put it on hold,
 * clear it, or (after an interview was sent) tick Met. Nothing is emailed and
 * nothing of the applicant's own is written: a decision waits in Ready to
 * send until it is sent.
 *
 * In order: a view-as session is refused; the session (401); the ids; the
 * body (400); then ONE transaction that asks again whether the term takes
 * writes and whether the caller is a decider of this intake and not the
 * applicant ("Not found" otherwise).
 */
export async function PUT(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId, uid } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseDecideChange(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await changeDecision(db, user, roundId, programmeId, uid, parsed.value);
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, outcome: done.value.outcome, onHold: done.value.onHold }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] could not save a decision", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_DECIDE }, { status: 500, headers: NOT_KEPT });
  }
}
