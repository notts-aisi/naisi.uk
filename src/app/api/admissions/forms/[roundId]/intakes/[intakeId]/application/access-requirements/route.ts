import { NextResponse } from "next/server";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import {
  loadOwnTermAccessRequirements,
  readAccessInput,
  saveOwnTermAccessRequirements,
} from "@/lib/applications/intakes/apply/accessRequirements";
import { loadApplyContext, readerOf } from "@/lib/applications/intakes/apply/context";
import { NO_SUCH_FORM } from "@/lib/applications/intakes/apply/model";
import { NOT_KEPT, answerRefusal, throttle } from "@/lib/applications/intakes/apply/routeKit";
import { draftIsHiddenFrom } from "@/lib/applications/intakes/apply/store";
import { applicationsPaused, readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * One person's own access-requirements answer for a term whose courses each
 * take their own applications.
 *
 *   GET - what the caller wrote, to put back in their own box
 *   PUT - save what the caller has typed
 *
 * ONE ANSWER PER PERSON PER TERM, however many applications they make, kept
 * apart from every application, snapshot and saved answer
 * (`src/lib/applications/intakes/apply/accessRequirements.ts` says where and
 * why). The row's id is built from the term and the SESSION's uid: no id in
 * the path or the body names anybody else's. Only an admin reads it, through
 * a staff reader that records every read; this route serves its author alone,
 * so no read is logged here, and a view-as session is refused first (by the
 * applicant gate), the read included.
 *
 * A save is made only beside this application, while it is started and not
 * sent, and while the intake is taking applications.
 */

type Ctx = { params: Promise<{ roundId: string; intakeId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;
  try {
    const here = await loadApplyContext(db, readerOf(db), roundId, intakeId, new Date());
    if (!here.ok || (await draftIsHiddenFrom(db, readerOf(db), here.context, user.uid))) {
      return NextResponse.json({ error: NO_SUCH_FORM }, { status: 404, headers: NOT_KEPT });
    }
    const accessRequirements = await loadOwnTermAccessRequirements(db, roundId, user.uid);
    return NextResponse.json({ accessRequirements }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-apply] access requirements read failed", roundId, intakeId, err);
    return NextResponse.json({ error: "Could not load what you wrote under Access requirements." }, { status: 500, headers: NOT_KEPT });
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;
  const { roundId, intakeId } = await ctx.params;

  const slowed = throttle(req, user.uid, "save");
  if (slowed) return slowed;

  const body = await readJsonBody(req);
  const given = readAccessInput(body?.accessRequirements);
  if (!given.ok) return NextResponse.json({ error: given.error }, { status: 400, headers: NOT_KEPT });

  try {
    const paused = await applicationsPaused(db);
    if (paused) return NextResponse.json({ error: paused }, { status: 503, headers: NOT_KEPT });
    const accessRequirements = await saveOwnTermAccessRequirements(
      db,
      { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
      roundId,
      intakeId,
      given.value,
      new Date(),
    );
    return NextResponse.json({ ok: true, accessRequirements }, { headers: NOT_KEPT });
  } catch (err) {
    const answered = answerRefusal(err);
    if (answered) return answered;
    console.error("[intake-apply] access requirements save failed", roundId, intakeId, err);
    return NextResponse.json({ error: "Could not save what you wrote under Access requirements." }, { status: 500, headers: NOT_KEPT });
  }
}
