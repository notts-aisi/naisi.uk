import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { parseGroupAnswerBody } from "@/lib/applications/intakes/apply/groupAnswer";
import { recordGroupAnswer } from "@/lib/applications/intakes/apply/groupAnswerStore";
import { COULD_NOT_RECORD_REPLY, NOT_AN_ANSWER } from "@/lib/applications/intakes/apply/replyRules";
import { NOT_KEPT, answerRefusal, throttle } from "@/lib/applications/intakes/apply/routeKit";

/**
 * A person's answer to the group Send groups asked them to accept, on their
 * own application to one intake of a per-course term.
 *
 *   POST - `{ answer: "accept", groupId }`, `groupId` the group their page
 *          showed them ("Accept this group")
 *
 * Behind the intake applicant's gate, which refuses a view-as session before
 * anything is read. The body is checked before any document is read.
 * Everything else is decided inside one transaction from what it reads
 * (`recordGroupAnswer`): the person is the SESSION's, the application and the
 * seat are theirs, the seat was asked and has not answered, and the group is
 * the one they are in now. It writes when and which group on their own seat.
 * THIS ROUTE EMAILS NOBODY. Nobody answers for anybody else: there is no
 * person in the address or the body, only the session's own account.
 *
 * "I’d like a different group" is a page of its own, and "Decline" is the
 * reply route's "cannot".
 *
 * The answer is `{ ok, changed }`, never the stored document.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "send");
  if (slowed) return slowed;

  const parsed = parseGroupAnswerBody(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error || NOT_AN_ANSWER }, { status: 400, headers: NOT_KEPT });

  try {
    const recorded = await recordGroupAnswer(
      db,
      { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
      roundId,
      intakeId,
      parsed.groupId,
      new Date(),
    );
    return NextResponse.json({ ok: true, changed: recorded.changed }, { headers: NOT_KEPT });
  } catch (err) {
    const answered = answerRefusal(err);
    if (answered) return answered;
    console.error("[intake-apply] group answer failed", roundId, intakeId, err);
    return NextResponse.json({ error: COULD_NOT_RECORD_REPLY }, { status: 500, headers: NOT_KEPT });
  }
}
