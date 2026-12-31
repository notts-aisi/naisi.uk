import { NextResponse } from "next/server";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { parseFind } from "@/lib/applications/intakes/byHand/find";
import { findFacilitatorsForAdd } from "@/lib/courses/facilitating/add";
import * as W from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * FIND AN ACCOUNT TO ADD AS A FACILITATOR, for the dialog "Add a facilitator"
 * on an intake's Groups tab.
 *
 *   GET `?q=` - a part of a name of at least two letters, or one whole address.
 *
 * In order: signed in (401); a view-as session, and everybody but an admin or
 * the intake's lead with standing, read from the term before the query, are
 * told "Not found" (404), as is a combined form's programme and an id that
 * names nothing; the query (400); a limit for the caller (429); then
 * `findFacilitatorsForAdd`, which answers at most eight approved accounts, each
 * with their uid, name, initials, first name and one line, and nothing else.
 * Nothing is written.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const NOT_KEPT = { "Cache-Control": "no-store" };
const SEARCHES = 120;
const WINDOW_MS = 10 * 60 * 1000;
const TYPE_TWO_LETTERS = "Type at least two letters of their name, or their whole email address.";

export async function GET(req: Request, ctx: Ctx) {
  const { roundId, programmeId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500, headers: NOT_KEPT });
  // A view-as session is the member it views: it finds nobody, as for a course that is not there.
  if (markerIsLive(await getImpersonator(), user.uid)) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404, headers: NOT_KEPT });
  const gate = await readAddGate(db, user, roundId, programmeId);
  if (!gate) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404, headers: NOT_KEPT });

  const wanted = parseFind(new URL(req.url).searchParams.get("q"));
  if (!wanted) return NextResponse.json({ error: TYPE_TWO_LETTERS }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-facilitator-find:${user.uid}`, SEARCHES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429, headers: NOT_KEPT });

  const found = await findFacilitatorsForAdd(db, user, gate, wanted);
  return NextResponse.json(
    { found: found.map((each) => ({ uid: each.uid, name: each.name, initials: each.initials, first: each.first, line: each.line, state: each.state })) },
    { headers: NOT_KEPT },
  );
}
