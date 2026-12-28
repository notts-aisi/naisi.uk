import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { isIdPart } from "@/lib/applications/intakes/collections";
import { setHeldBack } from "@/lib/applications/intakes/placing/holdBack";
import { HOLD_REFUSAL } from "@/lib/applications/intakes/placing/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * HOLD SOMEBODY BACK ON AN INTAKE'S PLACING BOARD, OR STOP: "Hold back for
 * now" and "Stop holding back" in the person's panel, and the end of a hold
 * the board asks for as it places somebody held back.
 *
 *   POST - `{ uid, held }`: hold them back (`held: true`) or stop.
 *
 * In order: a view-as session is refused first; signed in (401); the body
 * (400) before anything is read; then the placing board's gate and every
 * rule in `setHeldBack` (`src/lib/applications/intakes/placing/holdBack.ts`):
 * an admin or the intake's lead, somebody holding a place, in no group to be
 * held back, at most 50 held back at once. It writes the intake's settings
 * and nothing else, and emails nobody.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = await readJsonBody(req);
  const uid = body?.uid;
  const held = body?.held;
  if (!isIdPart(uid) || typeof held !== "boolean") return NextResponse.json({ error: HOLD_REFUSAL.body }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const outcome = await setHeldBack(db, actor, roundId, programmeId, uid, held);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json({ ok: true, held: outcome.held });
}
