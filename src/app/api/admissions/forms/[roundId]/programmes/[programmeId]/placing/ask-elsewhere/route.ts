import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { isIdPart } from "@/lib/applications/intakes/collections";
import { askElsewhere } from "@/lib/applications/intakes/placing/elsewhere";
import { ELSEWHERE_REFUSAL } from "@/lib/applications/intakes/placing/words";
import { ASK_REFUSAL } from "@/lib/applications/intakes/whenFree/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * "Ask if they can get elsewhere" in the placing board's panel: one email,
 * now, to one person holding a place on an intake for whom no group is
 * possible at their main campus, with a button to the page where they tick
 * where else they can get to. It emails them and nobody else.
 *
 *   POST - `{ uid }`: the person the panel is open on.
 *
 * In order: a view-as session is refused first; signed in (401); the body
 * (400) before anything is read; then every rule of `askElsewhere`
 * (`src/lib/applications/intakes/placing/elsewhere.ts`): an admin or the
 * intake's lead, "No group possible at their campus" true of them now, the
 * email tested, an address we can email, no cap reached, and a claim made
 * before it goes. The answer is counts, never an address.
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
  if (!isIdPart(uid)) return NextResponse.json({ error: ELSEWHERE_REFUSAL.body }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const hit = rateLimit(`intake-elsewhere-ask:${actor.uid}`, 10, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: ASK_REFUSAL.tooMany }, { status: 429 });

  const outcome = await askElsewhere(db, actor, roundId, programmeId, uid);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  const { tally } = outcome;
  return NextResponse.json({ sent: tally.sent, held: tally.held, suppressed: tally.suppressed, failed: tally.failed });
}
