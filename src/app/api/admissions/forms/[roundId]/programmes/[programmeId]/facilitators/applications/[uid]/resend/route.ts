import { NextResponse } from "next/server";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { sendDecisionEmailAgain } from "@/lib/courses/facilitating/applicationDecide";
import { decides, readFacilitatorGate } from "@/lib/courses/facilitating/applicationRead";
import * as D from "@/lib/courses/facilitating/decideWords";
import { TOO_MANY } from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * "SEND THE EMAIL AGAIN" ON A DECIDED APPLICATION TO FACILITATE whose email
 * did not go: the same one email for the decision on the record, with the
 * note on the record, to the account's own address.
 *
 *   POST - no body: everything it sends is read from the record.
 *
 * In order: a view-as session is refused first; the session (401); who may,
 * read from the term, the same gate as the decision: an admin or the intake's
 * lead with standing; a reviewer, everybody else, a combined form's programme
 * and an id that names nothing are told "Not found" (404); a limit on presses
 * for the caller (429); then `sendDecisionEmailAgain`, whose refusals each
 * write nothing and email nobody (404 or 409: nothing decided, the email gone
 * already, being sent now, the account, the test of that email, and a No to
 * somebody made a facilitator on the course since, "{Name} is already a
 * facilitator on this course."), and which
 * claims the email on the record in a transaction before it is sent, so two
 * presses at once send it once. Nobody else is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string; uid: string }> };

const PRESSES = 30;
const WINDOW_MS = 10 * 60 * 1000;

export async function POST(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId, uid } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!idsOk(roundId, programmeId)) return notFound();
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const gate = await readFacilitatorGate(db, user, roundId, programmeId);
  if (!gate || !decides(gate.role)) return NextResponse.json({ error: D.NOT_FOUND }, { status: 404 });

  const hit = rateLimit(`intake-facilitator-decision-again:${user.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: TOO_MANY }, { status: 429 });

  let outcome: Awaited<ReturnType<typeof sendDecisionEmailAgain>>;
  try {
    outcome = await sendDecisionEmailAgain(db, user, roundId, programmeId, uid);
  } catch (err) {
    console.error("[facilitator decision] could not send the email again", roundId, programmeId, err);
    return NextResponse.json({ error: D.COULD_NOT_SEND }, { status: 500 });
  }
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json({ ok: true, emailed: outcome.emailed, said: outcome.said });
}
