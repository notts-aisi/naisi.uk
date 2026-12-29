import { NextResponse } from "next/server";
import { replyToMoveRequest } from "@/lib/courses/moveRequest/decide";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * REPLY TO A REQUEST TO CHANGE GROUP FOR GOOD WITHOUT DECIDING IT: whoever
 * decides it, never the person who asked (an admin; on a run an intake names,
 * its lead too: `decidesMoveRequestsOn`). The body is `{ reply }`. The
 * request keeps waiting; the reply is kept on it and emailed to the person.
 * Anybody below the lead's bar is one 403 before anything is read; anybody
 * else who does not decide it is one 403 whether or not it is there; an admin
 * is told a missing request is missing.
 *
 * View-as is refused first, then the session. The work is
 * `src/lib/courses/moveRequest/decide.ts`.
 */
export async function POST(req: Request, ctx: { params: Promise<{ requestId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { requestId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // A body that is not JSON reads as an empty one: the gate answers first.
  const raw: unknown = await req.json().catch(() => null);
  const outcome = await replyToMoveRequest(db, actor, requestId, raw, new Date());
  if (!outcome.ok) return NextResponse.json({ error: outcome.error, ...(outcome.extra ?? {}) }, { status: outcome.status });
  return NextResponse.json({ ok: true, ...outcome.value });
}
