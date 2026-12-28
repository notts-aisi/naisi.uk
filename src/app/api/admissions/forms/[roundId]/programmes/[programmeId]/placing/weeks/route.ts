import { NextResponse } from "next/server";
import { loadPlacingCharts } from "@/lib/applications/intakes/placing/charts";
import { ASK_REFUSAL } from "@/lib/applications/intakes/whenFree/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "When they’re free" for the placing board's panel: each person holding a
 * place on an intake, their week as a chart with the run's groups outlined.
 *
 *   GET - read once, when somebody first opens a panel on the board.
 *
 * For an admin or the intake's lead alone (`loadPlacingCharts`, the placing
 * reader's gate): a reviewer is refused (403); anybody else, a view-as
 * session included, as a course that is not there (404). Never kept by a
 * browser or a proxy. Nothing is written.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const NOT_KEPT = { "Cache-Control": "no-store" };

export async function GET(_req: Request, ctx: Ctx) {
  const { roundId, programmeId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500, headers: NOT_KEPT });
  const outcome = await loadPlacingCharts(db, actor, roundId, programmeId);
  if (outcome.status === "not-yours") return NextResponse.json({ error: ASK_REFUSAL.notYours }, { status: 403, headers: NOT_KEPT });
  if (outcome.status === "none") return NextResponse.json({ error: ASK_REFUSAL.notHere }, { status: 404, headers: NOT_KEPT });
  return NextResponse.json({ charts: outcome.charts }, { headers: NOT_KEPT });
}
