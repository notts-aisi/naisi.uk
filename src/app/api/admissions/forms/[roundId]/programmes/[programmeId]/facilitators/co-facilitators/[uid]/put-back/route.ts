import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { idsOk, notFound } from "@/lib/applications/intakes/review/routeKit";
import { decides, readFacilitatorGate } from "@/lib/courses/facilitating/applicationRead";
import { putBackCoFacilitator, putBackNoteIn } from "@/lib/courses/facilitating/coFacilitatorPutBack";
import * as C from "@/lib/courses/facilitating/coFacilitatorWords";
import * as D from "@/lib/courses/facilitating/decideWords";
import { TOO_MANY } from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * PUT A CO-FACILITATOR BACK TO A PARTICIPANT: "Put {Name} back to a
 * participant and email them" on the Co-facilitators list of an intake's
 * Facilitators view.
 *
 *   POST - `{ note? }`: the sender's own words to the person (at most 1,000
 *          characters), a paragraph of the email when there are some.
 *
 * In order: a view-as session is refused first; the session (401); who may,
 * read from the term before the body: an admin or the intake's lead with
 * standing; a reviewer, everybody else, a combined form's programme and an id
 * that names nothing are told "Not found" (404); the body (400); a limit on
 * presses (429); then `putBackCoFacilitator`, whose refusals each write
 * nothing and email nobody (404 or 409), and which ends the standing in one
 * write, then emails that one person, always. Nobody else is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string; uid: string }> };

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

  const body = await readJsonBody(req);
  const note = putBackNoteIn(body?.note);
  if (note === null) return NextResponse.json({ error: D.NOTE_TOO_LONG }, { status: 400 });

  const hit = rateLimit(`intake-co-facilitator-put-back:${user.uid}`, 30, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: TOO_MANY }, { status: 429 });

  try {
    const outcome = await putBackCoFacilitator(db, user, roundId, programmeId, uid, note);
    if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    return NextResponse.json({ ok: true, emailed: outcome.emailed, said: outcome.said });
  } catch (err) {
    console.error("[co-facilitator] could not put back", roundId, programmeId, err);
    return NextResponse.json({ error: C.COULD_NOT_PUT_BACK }, { status: 500 });
  }
}
