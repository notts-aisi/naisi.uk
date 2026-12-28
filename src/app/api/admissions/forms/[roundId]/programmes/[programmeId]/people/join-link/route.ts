import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { sendJoinLink } from "@/lib/applications/intakes/byHand/email";
import * as W from "@/lib/applications/intakes/byHand/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * "NO ACCOUNT? SEND THEM A LINK TO JOIN FIRST", in the dialog "Add somebody"
 * on an intake's People tab: one email, "Join NAISI", to the address typed,
 * asking its owner to make an account so they can be added once they have.
 * Nothing is stored about them, and nothing is automatic once they join.
 *
 *   POST - `{ email }`
 *
 * In order: a view-as session is refused first; signed in (401); who may (an
 * admin, or the intake's lead with standing), read from the term before the
 * body: everybody else, a combined form's programme and an id that names
 * nothing are told "Not found" (404); the body (400); a limit for the caller
 * (429); then `sendJoinLink`: the address's shape, and at most one link to one
 * address for one course in a London day, read from the email log.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

const LINKS = 20;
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
  const typed = body?.email;
  if (typeof typed !== "string" || !typed.trim()) return NextResponse.json({ error: W.TYPE_AN_ADDRESS }, { status: 400 });

  const hit = rateLimit(`intake-join-link:${user.uid}`, LINKS, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  const sent = await sendJoinLink(db, user, { termId: roundId, intakeId: programmeId }, gate, typed);
  if (!sent.ok) return NextResponse.json({ error: sent.error }, { status: sent.status });
  return NextResponse.json({ ok: true, said: W.linkSent(sent.to) });
}
