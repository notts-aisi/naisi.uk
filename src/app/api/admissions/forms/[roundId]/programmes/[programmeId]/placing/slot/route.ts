import { NextResponse } from "next/server";
import { loadStartSlot, parseSlotQuery } from "@/lib/applications/intakes/placing/slotLoad";
import { ASK_REFUSAL } from "@/lib/applications/intakes/whenFree/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * Who could come to a new group, for the placing board's "Start a group at
 * {campus}": for one day, start, length and campus, the count, the people it
 * would put in, who is free and can't get there, and the line under each
 * facilitator.
 *
 *   GET ?day=<0 to 6, 0 Sunday>&from=<HH:MM>&minutes=<length>&campus=<campus>&with=<uid>
 *     - read each time the dialog's day, times or campus change. `campus` is
 *       "" while none is chosen; `with` is the person the dialog was opened
 *       for from their panel, or "".
 *
 * For an admin or the intake's lead alone (`loadStartSlot`, the placing
 * reader's gate): a reviewer is refused (403); anybody else, a view-as
 * session included, as a course that is not there (404). Counts, names and
 * words only, never kept by a browser or a proxy. Nothing is written.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const NOT_KEPT = { "Cache-Control": "no-store" };

export async function GET(req: Request, ctx: Ctx) {
  const { roundId, programmeId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500, headers: NOT_KEPT });
  // The gate first: a question that does not read as a slot is said only to somebody it lets through.
  const outcome = await loadStartSlot(db, actor, roundId, programmeId, parseSlotQuery(new URL(req.url).searchParams));
  if (outcome.status === "not-yours") return NextResponse.json({ error: ASK_REFUSAL.notYours }, { status: 403, headers: NOT_KEPT });
  if (outcome.status === "none") return NextResponse.json({ error: ASK_REFUSAL.notHere }, { status: 404, headers: NOT_KEPT });
  if (outcome.status === "bad") return NextResponse.json({ error: outcome.error }, { status: 400, headers: NOT_KEPT });
  return NextResponse.json({ slot: outcome.slot }, { headers: NOT_KEPT });
}
