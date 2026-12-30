import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { parseGroupAskBody } from "@/lib/applications/intakes/apply/groupAsk";
import { recordGroupAsk } from "@/lib/applications/intakes/apply/groupAskStore";
import { COULD_NOT_RECORD_REPLY } from "@/lib/applications/intakes/apply/replyRules";
import { NOT_KEPT, answerRefusal, throttle } from "@/lib/applications/intakes/apply/routeKit";

/**
 * A person asks for a different group, on their own application to one
 * intake of a per-course term ("I’d like a different group").
 *
 *   POST - `{ tickedGroupIds, words? }`: the groups of the course they could
 *          make (at least one, never their own; a full one can be ticked),
 *          and an optional line
 *
 * Behind the intake applicant's gate, which refuses a view-as session before
 * anything is read. The body is checked before any document is read.
 * Everything else is decided inside one transaction from what it reads
 * (`recordGroupAsk`): the person is the SESSION's, the application and the
 * seat are theirs, Send groups asked them to accept their group and they
 * have not, no ask of theirs is open, and every group ticked still meets.
 * It writes one request; nothing on the seat, a group or a register. Sent
 * from an offer that names a group and is not answered yet, the same one
 * transaction also accepts the place and seats them in the offered group,
 * still asked about it, as "Sending this accepts your place" says.
 * THIS ROUTE EMAILS NOBODY: the ask waits under Needs you for the intake's
 * lead and the admins. There is no person in the address or the body, only
 * the session's own account.
 *
 * The answer is `{ ok }`, never the stored document.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "send");
  if (slowed) return slowed;

  const parsed = parseGroupAskBody(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });

  try {
    await recordGroupAsk(
      db,
      { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
      roundId,
      intakeId,
      parsed.value,
      new Date(),
    );
    return NextResponse.json({ ok: true }, { headers: NOT_KEPT });
  } catch (err) {
    const answered = answerRefusal(err);
    if (answered) return answered;
    console.error("[intake-apply] group ask failed", roundId, intakeId, err);
    return NextResponse.json({ error: COULD_NOT_RECORD_REPLY }, { status: 500, headers: NOT_KEPT });
  }
}
