import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { NOT_KEPT, answerRefusal, throttle } from "@/lib/applications/intakes/apply/routeKit";
import { REPLY_FAILED, recordIntakeReply } from "@/lib/applications/intakes/apply/replyStore";
import { NOT_AN_ANSWER, parseReplyBody } from "@/lib/applications/intakes/apply/replyRules";
import { sentLabelOf } from "@/lib/applications/intakes/apply/view";

/**
 * A person's answer to what they were sent about one application to one
 * intake of a per-course term.
 *
 *   POST - `{ answer, reason? }`, `answer` one of "coming", "cannot" (to a
 *          place) or "accepted", "declined" (to an invitation); a yes to a
 *          place that names a group is `{ answer: "coming", groupId }`, and
 *          makes their seat in that group, settled, in the same transaction
 *          (`recordIntakeReply`); asking for a different group is sent from
 *          its own page and route, never here
 *
 * The body is checked before any document is read. Everything else is decided
 * inside one transaction from what it reads (`recordIntakeReply`): the person
 * is the SESSION's, the application is theirs, an outcome has been sent, the
 * answer fits it, and no final answer has been given. It writes the reply on
 * their own application and, for the two answers that move a place, the
 * place. THIS ROUTE EMAILS NOBODY.
 *
 * The answer is a projection written out field by field: the answer and the
 * day, never the stored document.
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
  const parsed = parseReplyBody(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error || NOT_AN_ANSWER }, { status: 400, headers: NOT_KEPT });

  try {
    const now = new Date();
    const recorded = await recordIntakeReply(
      db,
      { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
      roundId,
      intakeId,
      parsed.answer,
      parsed.reason,
      now,
      parsed.group,
    );
    return NextResponse.json(
      { ok: true, changed: recorded.changed, reply: { answer: recorded.answer, label: sentLabelOf(now) } },
      { headers: NOT_KEPT },
    );
  } catch (err) {
    const answered = answerRefusal(err);
    if (answered) return answered;
    console.error("[intake-apply] reply failed", roundId, intakeId, err);
    return NextResponse.json({ error: REPLY_FAILED }, { status: 500, headers: NOT_KEPT });
  }
}
