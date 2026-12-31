import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { isIdPart } from "@/lib/applications/intakes/collections";
import { askForAvailability } from "@/lib/courses/facilitating/add";
import * as W from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * "ASK FOR THEIR AVAILABILITY": the email to somebody added as a facilitator
 * by hand, sent again, from the list of facilitators with no group.
 *
 *   POST - `{ uid }`
 *
 * In order: a view-as session is refused first; signed in (401); who may (an
 * admin, or the intake's lead with standing), read from the term before the
 * body (404 for everybody else, a combined form's programme and an id that
 * names nothing); the body (400); a limit (429); then `askForAvailability`:
 * an account that is there (404); a run, the site's address and a test of the
 * email for this intake as it is worded now (409); and, in the email's claim
 * on the standing, a standing that holds, availability still needed, and no
 * ask yet this London day (409, each its own sentence). The email goes to that
 * one person; one that did not go is said so (502) and its claim taken back.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const PRESSES = 30;
const WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const gate = await readAddGate(db, user, roundId, programmeId);
  if (!gate) return NextResponse.json({ error: W.NOT_FOUND }, { status: 404 });

  const body = await readJsonBody(req);
  const uid = body?.uid;
  if (!isIdPart(uid)) return NextResponse.json({ error: W.SAY_WHO }, { status: 400 });

  const hit = rateLimit(`intake-facilitator-ask:${user.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  try {
    const outcome = await askForAvailability(db, user, { termId: roundId, intakeId: programmeId }, gate, uid, new Date());
    if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    if (outcome.fate.kind === "went") return NextResponse.json({ ok: true, emailed: true, said: W.asked(outcome.first, true) });
    if (outcome.fate.kind === "may-have-gone") return NextResponse.json({ ok: true, emailed: false, said: W.askMayHaveGone(outcome.first) });
    return NextResponse.json({ error: W.asked(outcome.first, false) }, { status: 502 });
  } catch (err) {
    console.error("[add a facilitator] the ask did not go", roundId, programmeId, err);
    return NextResponse.json({ error: W.COULD_NOT_ASK }, { status: 500 });
  }
}
