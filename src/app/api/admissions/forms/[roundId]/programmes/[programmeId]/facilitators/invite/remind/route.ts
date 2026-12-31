import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { remindInvitation } from "@/lib/courses/facilitating/invite";
import * as I from "@/lib/courses/facilitating/invitationWords";
import * as W from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * REMIND SOMEBODY INVITED TO FACILITATE: the reminder dialog's "Email {Name}",
 * opened by "Remind {Name}" on the invited people of an intake's Facilitators
 * view, after the email has been read in it.
 *
 *   POST - `{ inviteId, emails: 1 }`
 *
 * In order: a view-as session is refused first; signed in (401); who may (an
 * admin, or the intake's lead with standing), read from the term before the
 * body (404 for everybody else and a combined form's programme); the body
 * (400); a limit (429); then `remindInvitation`: an invitation of this
 * intake's run that went (404 otherwise), still waiting for an answer, at most
 * three reminders and twelve hours after the last email about it, the email's
 * test for this intake as it is worded now (409 each). Counted before it
 * goes, so two presses send one. One email, to that one person.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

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
  const inviteId = body?.inviteId;
  if (typeof inviteId !== "string" || !isAddressableId(inviteId)) return NextResponse.json({ error: I.NO_INVITATION_TO_REMIND }, { status: 400 });
  if (body?.emails !== 1) return NextResponse.json({ error: I.WRONG_COUNT }, { status: 400 });

  const hit = rateLimit(`intake-facilitator-remind:${user.uid}`, 30, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  let outcome: Awaited<ReturnType<typeof remindInvitation>>;
  try {
    outcome = await remindInvitation(db, user, { termId: roundId, intakeId: programmeId }, gate, inviteId, new Date());
  } catch (err) {
    console.error("[invite to facilitate] could not remind", roundId, programmeId, err);
    return NextResponse.json({ error: W.COULD_NOT_ASK }, { status: 500 });
  }
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  const said = outcome.fate === "went" ? I.remindedWords(outcome.first) : I.reminderMayHaveGone(outcome.first);
  return NextResponse.json({ ok: true, emailed: outcome.fate === "went", said });
}
