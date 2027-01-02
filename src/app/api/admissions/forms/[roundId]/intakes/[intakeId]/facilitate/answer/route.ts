import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { NOT_KEPT, throttle } from "@/lib/applications/intakes/apply/routeKit";
import { answerCoFacilitatorOffer, answerIn } from "@/lib/courses/facilitating/coFacilitatorAnswer";
import * as C from "@/lib/courses/facilitating/coFacilitatorWords";

/**
 * THE PERSON'S OWN ANSWER TO AN OFFER TO CO-FACILITATE the course an intake
 * names: "Yes, I’ll co-facilitate" or "I’d rather take part as a
 * participant", on their own page of their application to facilitate.
 *
 *   POST - `{ answer: "yes" | "participant" }`, for the signed-in person's
 *          own application and nobody else's.
 *
 * In order: a view-as session is refused first, then the session, a rejected
 * account (`requireIntakeApplicant`); a limit on presses; the body (400);
 * then `answerCoFacilitatorOffer`, whose refusals each write nothing (403,
 * 404 or 409), and which writes the answer, the place it gives and the
 * standing it makes in one transaction, then sends the person the one email
 * confirming what they chose. Nobody else is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "send");
  if (slowed) return slowed;

  const body = await readJsonBody(req);
  const answer = answerIn(body?.answer);
  if (!answer) return NextResponse.json({ error: C.SAY_WHICH_ANSWER }, { status: 400, headers: NOT_KEPT });

  try {
    const outcome = await answerCoFacilitatorOffer(db, user, roundId, intakeId, answer, new Date());
    if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, answer: outcome.answer, said: outcome.line }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[co-facilitator] could not record the answer", roundId, intakeId, err);
    return NextResponse.json({ error: C.COULD_NOT_ANSWER }, { status: 500, headers: NOT_KEPT });
  }
}
