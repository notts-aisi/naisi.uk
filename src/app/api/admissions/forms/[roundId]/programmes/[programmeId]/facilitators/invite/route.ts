import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { isIdPart } from "@/lib/applications/intakes/collections";
import { lineIn, replyByIn } from "@/lib/courses/facilitating/invitation";
import { inviteToFacilitate } from "@/lib/courses/facilitating/invite";
import * as I from "@/lib/courses/facilitating/invitationWords";
import * as W from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * INVITE SOMEBODY TO FACILITATE AN INTAKE'S COURSE: "Invite and email {Name}"
 * in the dialog "Invite somebody to facilitate".
 *
 *   POST - `{ uid, line?, replyBy: "YYYY-MM-DD", emails: 1 }`
 *
 * In order: a view-as session is refused first; signed in (401); who may (an
 * admin, or the intake's lead with standing), read from the term before the
 * body: everybody else, a combined form's programme and an id that names
 * nothing are told "Not found" (404); the body (400: who, a day to answer by
 * from tomorrow on, a line of at most 600 characters, and the one email the
 * button names); a limit on presses (429); then `inviteToFacilitate`, whose
 * refusals each write nothing (404, 409). The invitation is CREATED, so two
 * presses at once make one, and only the first emails: one email, to that
 * one person, after the commit. An email that did not go is a 502, and the
 * invitation it made is nobody's. Nothing else is written and nobody else is
 * emailed.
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
  const now = new Date();
  const replyBy = replyByIn(body?.replyBy, now);
  if (!replyBy) return NextResponse.json({ error: I.CHOOSE_REPLY_BY }, { status: 400 });
  const line = lineIn(body?.line);
  if (line === null) return NextResponse.json({ error: I.LINE_TOO_LONG }, { status: 400 });
  if (body?.emails !== 1) return NextResponse.json({ error: I.WRONG_COUNT }, { status: 400 });

  const hit = rateLimit(`intake-facilitator-invite:${user.uid}`, PRESSES, WINDOW_MS);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  let outcome: Awaited<ReturnType<typeof inviteToFacilitate>>;
  try {
    outcome = await inviteToFacilitate(db, user, { termId: roundId, intakeId: programmeId }, gate, { uid, line, replyBy }, now);
  } catch (err) {
    console.error("[invite to facilitate] could not invite", roundId, programmeId, err);
    return NextResponse.json({ error: W.COULD_NOT_ASK }, { status: 500 });
  }
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  const said = outcome.fate === "went" ? I.invitedWords(outcome.first) : I.invitedMayHaveGone(outcome.first);
  return NextResponse.json({ ok: true, inviteId: outcome.inviteId, emailed: outcome.fate === "went", said });
}
