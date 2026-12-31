import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { placeSuggestedGroups, readSuggestedGroups } from "@/lib/applications/intakes/placing/suggest";
import { SUGGEST_REFUSAL } from "@/lib/applications/intakes/placing/suggestWords";
import { ASK_REFUSAL } from "@/lib/applications/intakes/whenFree/words";
import { startDoorsFor } from "@/lib/courses/groupTimes/startDoors";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * SUGGEST GROUPS ON AN INTAKE'S PLACING BOARD, campus by campus
 * (`src/lib/applications/intakes/placing/suggest.ts`):
 *
 *   GET  - the suggestion, as the dialog shows it: counts, names and words,
 *          the run's group ids where a press needs one, and the plan's
 *          fingerprint (`print`). Read when the dialog opens. Nothing is
 *          written. Never kept by a browser or a proxy.
 *   POST - "Use these groups", `{ print }`: the plan is worked out again, and
 *          when it is not the one shown, nothing is done and 409 answers the
 *          new one (`suggestion`) to be drawn again. Otherwise each new group
 *          is made through the one make-a-group function and everybody else
 *          is placed through the run's allocate route, each called with this
 *          request's session; `lines` says what was made and each refusal by
 *          name. Nobody is emailed.
 *
 * WHO MAY: the placing reader's own gate, an admin or the intake's lead. A
 * reviewer is refused (403); anybody else, a combined form's programme and a
 * view-as session's read, as a course that is not there (404). The press
 * turns a view-as session away first (403), then a session (401), then the
 * body (400) before anything is read.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const NOT_KEPT = { "Cache-Control": "no-store" };

export async function GET(_req: Request, ctx: Ctx) {
  const { roundId, programmeId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500, headers: NOT_KEPT });
  const outcome = await readSuggestedGroups(db, actor, roundId, programmeId);
  if (outcome.status === "not-yours") return NextResponse.json({ error: ASK_REFUSAL.notYours }, { status: 403, headers: NOT_KEPT });
  if (outcome.status === "none") return NextResponse.json({ error: ASK_REFUSAL.notHere }, { status: 404, headers: NOT_KEPT });
  return NextResponse.json({ suggestion: outcome.view }, { headers: NOT_KEPT });
}

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = await readJsonBody(req);
  const print = body?.print;
  if (typeof print !== "string" || !/^[0-9a-f]{64}$/.test(print)) return NextResponse.json({ error: SUGGEST_REFUSAL.body }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const outcome = await placeSuggestedGroups(db, actor, roundId, programmeId, print, startDoorsFor(req));
  if (outcome.ok) return NextResponse.json({ ok: true, lines: outcome.lines });
  if (outcome.status === 409) return NextResponse.json({ error: outcome.error, suggestion: outcome.suggestion }, { status: 409 });
  return NextResponse.json({ error: outcome.error }, { status: outcome.status });
}
