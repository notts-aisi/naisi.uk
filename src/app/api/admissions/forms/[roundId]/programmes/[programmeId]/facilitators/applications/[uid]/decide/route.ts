import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { decideFacilitatorApplication, parseDecide } from "@/lib/courses/facilitating/applicationDecide";
import { readFacilitatorGate, decides } from "@/lib/courses/facilitating/applicationRead";
import * as D from "@/lib/courses/facilitating/decideWords";
import { TOO_MANY } from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * DECIDE ONE APPLICATION TO FACILITATE AN INTAKE'S COURSE: "Make {Name} a
 * facilitator and email them", "Offer {Name} co-facilitator and email them"
 * and "Say no and email {Name}".
 *
 *   POST - `{ decision: "facilitator" | "co-facilitator" | "no", note?,
 *          answerBy?, anyway? }`, the note (at most 1,000 characters) only
 *          with No, as the decider's own words to the person in its email;
 *          `answerBy` (a day tomorrow or later) with an offer to
 *          co-facilitate, and `anyway: true` as the yes to the question an
 *          offer past the places set asks (answered with `question`).
 *
 * In order: a view-as session is refused first; the session (401); who may,
 * read from the term before the body: an admin or the intake's lead with
 * standing; a reviewer, everybody else, a combined form's programme and an
 * id that names nothing are told "Not found" (404); the body (400); a limit
 * on presses for the caller (429); then `decideFacilitatorApplication`,
 * whose refusals each write nothing and email nobody (403, 404, 409 or 429), and which
 * writes the decision once, with the standing it makes, in one transaction,
 * then emails that one person once. Nobody else is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string; uid: string }> };

const PRESSES = 30;
const WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: Request, ctx: Ctx) {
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

  const parsed = parseDecide(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const hit = rateLimit(`intake-facilitator-decide:${user.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: TOO_MANY }, { status: 429 });

  let outcome: Awaited<ReturnType<typeof decideFacilitatorApplication>>;
  try {
    outcome = await decideFacilitatorApplication(db, user, roundId, programmeId, uid, parsed.value);
  } catch (err) {
    console.error("[facilitator decision] could not decide", roundId, programmeId, err);
    return NextResponse.json({ error: D.COULD_NOT_DECIDE }, { status: 500 });
  }
  if (!outcome.ok) {
    // An offer past the places set asks its question; one an admin decides says which admins (`marker`).
    const asked = outcome.question ? { question: outcome.question } : {};
    const marker = outcome.marker ? { marker: outcome.marker } : {};
    return NextResponse.json({ error: outcome.error, ...asked, ...marker }, { status: outcome.status });
  }
  return NextResponse.json({ ok: true, decision: outcome.decision, emailed: outcome.emailed, said: outcome.said });
}
