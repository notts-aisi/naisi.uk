import { NextResponse } from "next/server";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { COULD_NOT_SAVE, NOTHING_TO_SAVE } from "@/lib/applications/intakes/apply/model";
import { NOT_KEPT, answerRefusal, throttle } from "@/lib/applications/intakes/apply/routeKit";
import { saveRanking } from "@/lib/applications/intakes/apply/store";
import { applicationsPaused, readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Put the caller's own applications in the order they would rather do them in.
 *
 *   PUT - `{ order: [intakeId, ...] }`, first choice first
 *
 * ONE RANKING PER PERSON PER TERM, whichever application it is saved from:
 * its id is built from the term and the SESSION's uid. It asks for every
 * course the caller has an application to, once each, and refuses anything
 * else. It changes no application, a sent one included: the order is its own
 * record, and each application reads it.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function PUT(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "save");
  if (slowed) return slowed;

  const body = await readJsonBody(req);
  if (!body || !Array.isArray(body.order)) {
    return NextResponse.json({ error: NOTHING_TO_SAVE }, { status: 400, headers: NOT_KEPT });
  }

  try {
    const paused = await applicationsPaused(db);
    if (paused) return NextResponse.json({ error: paused }, { status: 503, headers: NOT_KEPT });
    const saved = await saveRanking(
      db,
      { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
      roundId,
      intakeId,
      body.order,
      new Date(),
    );
    return NextResponse.json({ ok: true, order: saved.order }, { headers: NOT_KEPT });
  } catch (err) {
    const answered = answerRefusal(err);
    if (answered) return answered;
    console.error("[intake-apply] ranking failed", roundId, intakeId, err);
    return NextResponse.json({ error: COULD_NOT_SAVE }, { status: 500, headers: NOT_KEPT });
  }
}
