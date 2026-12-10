import { NextResponse } from "next/server";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { COULD_NOT_SEND } from "@/lib/applications/intakes/apply/model";
import { NOT_KEPT, answerRefusal, throttle } from "@/lib/applications/intakes/apply/routeKit";
import { sendIntakeApplication } from "@/lib/applications/intakes/apply/store";
import { sentLabelOf } from "@/lib/applications/intakes/apply/view";
import { applicationsPaused } from "@/lib/applications/applicant/requests";
import { sendIntakeConfirmation } from "@/lib/email/intakeConfirmation";

/**
 * Send the caller's own application to one intake of a term.
 *
 *   POST - no body. It takes NOTHING from the request.
 *
 * Everything is decided inside one transaction from what it reads
 * (`sendIntakeApplication`): the term takes writes, the intake is taking
 * applications NOW, the application is the caller's and has not been sent,
 * every required answer is there and inside its range, the order is given
 * where one is owed, and the two locks can be read. It then writes the stage,
 * the time, whether that was after the apply-by instant and a snapshot of the
 * shared answers, the About you fields and the usual week, and stamps the
 * intake's and the term's question locks.
 *
 * ## An account that is waiting to be approved and has no confirmed university email
 *
 * It is sent and locked like any other, and kept back (`keptBackFor`): no receipt goes now, and neither question
 * lock is stamped.
 *
 * ## The confirmation email
 *
 * After the transaction has committed, and only then, one email goes to the
 * address on the caller's SESSION, once per application: the transaction is
 * what lets one send through, so a second press is refused before this point.
 * A failure to send it is logged and does not undo the send.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "send");
  if (slowed) return slowed;

  try {
    const paused = await applicationsPaused(db);
    if (paused) return NextResponse.json({ error: paused }, { status: 503, headers: NOT_KEPT });
    const sent = await sendIntakeApplication(
      db,
      { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
      roundId,
      intakeId,
      new Date(),
    );
    // A send that is kept back for a check emails nobody: the address is unproved. The receipt goes, once, when an admin
    // lets the application through.
    if (sent.to && !sent.keptBack) {
      try {
        await sendIntakeConfirmation({
          to: sent.to,
          termId: roundId,
          intakeId,
          course: sent.course,
          term: sent.term,
          wording: sent.wording,
          actorUid: user.uid,
        });
      } catch (err) {
        console.error("[intake-apply] the confirmation email did not go", roundId, intakeId, mailFailureCodes(err));
      }
    }
    return NextResponse.json(
      {
        ok: true,
        sentLabel: sentLabelOf(sent.sentAt),
        href: `/applications/${encodeURIComponent(roundId)}/${encodeURIComponent(intakeId)}`,
        ...(sent.keptBack ? { keptBack: true } : {}),
      },
      { headers: NOT_KEPT },
    );
  } catch (err) {
    const answered = answerRefusal(err);
    if (answered) return answered;
    console.error("[intake-apply] send failed", roundId, intakeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND }, { status: 500, headers: NOT_KEPT });
  }
}
